-- =============================================================================
-- TechCare - Migración de la Auditoría de TI: hallazgos de urgencia ALTA
-- Archivo: supabase/migrations/20261130_02_hallazgos_urgencia_alta.sql
--
-- Requiere haber ejecutado antes 20261130_01_seguridad_roles_rls_evidencias.sql
-- (define public.es_admin()).
--
-- Qué corrige:
--   A2  El trigger de inmutabilidad cancelaba en silencio todos los DELETE de checklist_item.
--   A3  Las funciones SECURITY DEFINER no fijaban search_path, y cualquiera podía
--       ejecutar recalcular_semaforo_ordenes() por RPC.
--   A4  El semáforo del servidor nunca se recalculaba: se programa una tarea diaria (pg_cron).
--   A5  Restricción única para no duplicar avisos de vencimiento entre teléfonos.
--   A7  Vista directorio_ingenieros: el directorio sale de las cuentas registradas
--       (solo nombre y especialidad) en lugar de datos personales fijos en el código.
--   A8  Políticas RLS explícitas y versionadas para equipo, orden_servicio y mantenimiento.
--
-- ANTES DE EJECUTAR:
--   1. Pruébala primero en el proyecto de staging.
--   2. Respalda las políticas actuales (esta migración reemplaza TODAS las de equipo,
--      orden_servicio y mantenimiento). Guarda el resultado de:
--
--      SELECT tablename, policyname, cmd, roles, qual, with_check
--        FROM pg_policies
--       WHERE schemaname = 'public'
--         AND tablename IN ('equipo', 'orden_servicio', 'mantenimiento');
--
--   3. Confirma el nombre de la llave de equipo (R-04 de la segunda auditoría):
--
--      SELECT column_name FROM information_schema.columns
--       WHERE table_schema = 'public' AND table_name = 'equipo' AND column_name IN ('id', 'id_equipo');
--
--      La migración se adapta a cualquiera de los dos nombres.
--   4. Para versionar también el esquema real de equipo y orden_servicio (A8), genera
--      un volcado con la CLI de Supabase y guárdalo en supabase/migrations/:
--
--      npx supabase login
--      npx supabase link --project-ref <ref-del-proyecto>
--      npx supabase db dump --schema public -f supabase/migrations/20261001_00_esquema_base.sql
--
-- Reglas de acceso que se aplican (las mismas que ya asume la interfaz de la app):
--   equipo          Todos los autenticados lo consultan; solo administradores lo
--                   registran, editan o eliminan.
--   orden_servicio  Todos los autenticados consultan (historial); el técnico crea
--                   órdenes a su nombre y modifica solo las suyas mientras estén
--                   abiertas; un administrador puede todo.
--   mantenimiento   Todos los autenticados consultan y registran a su nombre;
--                   solo un administrador corrige o elimina registros.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- A2. Trigger de inmutabilidad: en BEFORE DELETE, NEW es NULL y "RETURN NEW"
--     cancelaba el borrado. Debe devolver OLD en ese caso.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tg_fn_bloquear_edicion_orden_cerrada()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cerrada boolean;
  v_id_orden uuid;
BEGIN
  v_id_orden := COALESCE(NEW.id_orden, OLD.id_orden);
  SELECT cerrada INTO v_cerrada
    FROM public.orden_servicio
   WHERE id_orden = v_id_orden;

  IF v_cerrada = true THEN
    RAISE EXCEPTION 'No se permite modificar ítems de una orden de servicio cerrada.'
      USING ERRCODE = 'P0001';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

-- -----------------------------------------------------------------------------
-- A3. search_path fijo en todas las funciones SECURITY DEFINER existentes
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  v_firma text;
BEGIN
  FOREACH v_firma IN ARRAY ARRAY[
    'public.tg_fn_bloquear_cierre_orden_incompleta()',
    'public.tg_fn_generar_checklist_parte1()',
    'public.tg_fn_generar_checklist_completo()',
    'public.tg_fn_procesar_cierre_orden()',
    'public.recalcular_semaforo_ordenes()'
  ]
  LOOP
    IF to_regprocedure(v_firma) IS NOT NULL THEN
      EXECUTE format('ALTER FUNCTION %s SET search_path = public', v_firma);
    END IF;
  END LOOP;
END $$;

-- Solo el servidor (pg_cron / service_role) debe recalcular el semáforo.
REVOKE EXECUTE ON FUNCTION public.recalcular_semaforo_ordenes() FROM PUBLIC, anon, authenticated;

-- -----------------------------------------------------------------------------
-- A4. Recalcular el semáforo cada día a las 06:00 hora del centro de México (12:00 UTC)
--     Si pg_cron no está disponible, actívalo en Database > Extensions y vuelve a
--     ejecutar solo este bloque.
-- -----------------------------------------------------------------------------
-- Si algo falla aquí, solo se omite la programación: el resto de la migración continúa.
DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS pg_cron;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'techcare_recalcular_semaforo') THEN
    PERFORM cron.unschedule('techcare_recalcular_semaforo');
  END IF;
  PERFORM cron.schedule(
    'techcare_recalcular_semaforo',
    '0 12 * * *',
    'SELECT public.recalcular_semaforo_ordenes();'
  );
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'No se pudo programar pg_cron (%). Activa la extensión en Database > Extensions y ejecuta este bloque de nuevo.', SQLERRM;
END $$;

-- Ejecutar una vez ahora para dejar el semáforo al día
SELECT public.recalcular_semaforo_ordenes();

-- -----------------------------------------------------------------------------
-- A5. Un aviso por equipo y fecha de vencimiento (la app usa upsert con ignoreDuplicates)
-- -----------------------------------------------------------------------------
DELETE FROM public.notificacion_vencimiento a
 USING public.notificacion_vencimiento b
 WHERE a.id_equipo = b.id_equipo
   AND a.proxima_fecha_mtto = b.proxima_fecha_mtto
   AND a.estado_semaforo = b.estado_semaforo
   AND (COALESCE(a.fecha_envio, 'infinity'), a.id_notificacion)
     > (COALESCE(b.fecha_envio, 'infinity'), b.id_notificacion);

CREATE UNIQUE INDEX IF NOT EXISTS uq_notificacion_vencimiento_equipo_fecha
  ON public.notificacion_vencimiento (id_equipo, proxima_fecha_mtto, estado_semaforo);

-- -----------------------------------------------------------------------------
-- A7. Directorio de ingenieros: solo nombre y especialidad de cuentas registradas.
--     La vista se ejecuta con los permisos de su dueño para poder listar a todos sin
--     abrir la tabla usuario (que conserva sus políticas de "solo mi perfil").
--     No expone correo ni rol.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.directorio_ingenieros AS
  SELECT id_usuario, nombre, especialidad
    FROM public.usuario;

REVOKE ALL ON public.directorio_ingenieros FROM PUBLIC, anon;
GRANT SELECT ON public.directorio_ingenieros TO authenticated;

-- -----------------------------------------------------------------------------
-- A8. Tabla mantenimiento (la app la usa, pero no existía en las migraciones)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.mantenimiento (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  id_equipo uuid,
  codigo_qr text,
  numero_serie text,
  fecha date NOT NULL DEFAULT CURRENT_DATE,
  subsistema text NOT NULL DEFAULT 'General',
  diagnostico text NOT NULL DEFAULT '',
  causa_raiz text DEFAULT '',
  tecnico text NOT NULL DEFAULT '',
  tipo_intervencion text DEFAULT 'preventiva' CHECK (tipo_intervencion IN ('preventiva', 'correctiva')),
  ciclo_meses integer DEFAULT 6 CHECK (ciclo_meses IN (3, 6, 12)),
  proxima_fecha_mtto date,
  estado text DEFAULT 'completado',
  created_at timestamptz DEFAULT now()
);

-- Llave foránea hacia equipo según el nombre REAL de su llave primaria (id o id_equipo).
-- Antes se asumía "id"; si la columna se llamaba distinto, toda la migración se revertía (R-04).
DO $$
DECLARE
  v_pk text;
BEGIN
  SELECT a.attname INTO v_pk
    FROM pg_index i
    JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey)
   WHERE i.indrelid = 'public.equipo'::regclass
     AND i.indisprimary
   LIMIT 1;

  IF v_pk IS NULL THEN
    RAISE NOTICE 'equipo no tiene llave primaria: se omite la llave foránea de mantenimiento.';
  ELSIF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.mantenimiento'::regclass AND conname = 'fk_mantenimiento_equipo'
  ) THEN
    BEGIN
      EXECUTE format(
        'ALTER TABLE public.mantenimiento ADD CONSTRAINT fk_mantenimiento_equipo
           FOREIGN KEY (id_equipo) REFERENCES public.equipo(%I) ON DELETE CASCADE NOT VALID',
        v_pk
      );
    EXCEPTION WHEN OTHERS THEN
      -- p. ej. tipos distintos si mantenimiento ya existía: no bloquea el resto de la migración
      RAISE NOTICE 'No se creó la llave foránea de mantenimiento: %', SQLERRM;
    END;
  END IF;
END $$;

-- Quién capturó el registro (lo asigna el servidor, no la app)
ALTER TABLE public.mantenimiento
  ADD COLUMN IF NOT EXISTS creado_por uuid DEFAULT auth.uid();

CREATE INDEX IF NOT EXISTS idx_mantenimiento_id_equipo ON public.mantenimiento (id_equipo);
CREATE INDEX IF NOT EXISTS idx_mantenimiento_codigo_qr ON public.mantenimiento (codigo_qr);

-- -----------------------------------------------------------------------------
-- A8. Políticas explícitas: se eliminan las existentes (respáldalas antes) y se
--     crean las versionadas aquí.
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT tablename, policyname
      FROM pg_policies
     WHERE schemaname = 'public'
       AND tablename IN ('equipo', 'orden_servicio', 'mantenimiento')
  LOOP
    EXECUTE format('DROP POLICY %I ON public.%I', r.policyname, r.tablename);
  END LOOP;
END $$;

ALTER TABLE public.equipo ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orden_servicio ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mantenimiento ENABLE ROW LEVEL SECURITY;

-- equipo
CREATE POLICY "Autenticados consultan equipos"
  ON public.equipo FOR SELECT TO authenticated
  USING (true);

CREATE POLICY "Admin registra equipos"
  ON public.equipo FOR INSERT TO authenticated
  WITH CHECK (public.es_admin());

CREATE POLICY "Admin edita equipos"
  ON public.equipo FOR UPDATE TO authenticated
  USING (public.es_admin())
  WITH CHECK (public.es_admin());

CREATE POLICY "Admin elimina equipos"
  ON public.equipo FOR DELETE TO authenticated
  USING (public.es_admin());

-- orden_servicio
CREATE POLICY "Autenticados consultan ordenes"
  ON public.orden_servicio FOR SELECT TO authenticated
  USING (true);

CREATE POLICY "Tecnico crea ordenes a su nombre"
  ON public.orden_servicio FOR INSERT TO authenticated
  WITH CHECK (id_tecnico = auth.uid() OR public.es_admin());

-- USING exige que la orden siga abierta; WITH CHECK permite el cierre (cerrada = true).
CREATE POLICY "Tecnico modifica sus ordenes abiertas"
  ON public.orden_servicio FOR UPDATE TO authenticated
  USING ((id_tecnico = auth.uid() AND cerrada = false) OR public.es_admin())
  WITH CHECK (id_tecnico = auth.uid() OR public.es_admin());

CREATE POLICY "Admin elimina ordenes"
  ON public.orden_servicio FOR DELETE TO authenticated
  USING (public.es_admin());

-- mantenimiento
CREATE POLICY "Autenticados consultan mantenimientos"
  ON public.mantenimiento FOR SELECT TO authenticated
  USING (true);

CREATE POLICY "Autenticados registran mantenimientos a su nombre"
  ON public.mantenimiento FOR INSERT TO authenticated
  WITH CHECK (creado_por = auth.uid() OR public.es_admin());

CREATE POLICY "Admin corrige mantenimientos"
  ON public.mantenimiento FOR UPDATE TO authenticated
  USING (public.es_admin())
  WITH CHECK (public.es_admin());

CREATE POLICY "Admin elimina mantenimientos"
  ON public.mantenimiento FOR DELETE TO authenticated
  USING (public.es_admin());

COMMIT;

-- -----------------------------------------------------------------------------
-- Verificación rápida (ejecutar después):
--   SELECT jobname, schedule FROM cron.job WHERE jobname = 'techcare_recalcular_semaforo';
--   SELECT tablename, policyname, cmd FROM pg_policies
--    WHERE tablename IN ('equipo', 'orden_servicio', 'mantenimiento') ORDER BY 1, 3;
--   SELECT proname, proconfig FROM pg_proc
--    WHERE proname LIKE 'tg_fn_%' OR proname = 'recalcular_semaforo_ordenes';
-- -----------------------------------------------------------------------------
