-- =============================================================================
-- TechCare - Migración de la SEGUNDA auditoría de TI
-- Archivo: supabase/migrations/20261130_04_segunda_auditoria.sql
--
-- Requiere haber ejecutado antes 20261130_01, _02 y _03.
--
-- Qué corrige:
--   R-01  Cada servicio se registraba varias veces en mantenimiento. Ahora cada registro
--         guarda su orden (id_orden), no se admiten dos registros de la misma orden y se
--         limpian los duplicados que ya existan.
--   R-08  El ciclo y el semáforo manual del administrador pasan a la tabla equipo (antes
--         solo vivían en el teléfono). Un nuevo servicio borra el ajuste manual.
--   R-12  Los avisos de vencimiento solo admiten cambiar el campo "leida".
--   R-16  El directorio de ingenieros pasa de vista a función con search_path fijo.
--
-- ANTES DE EJECUTAR: respalda la tabla mantenimiento, porque se eliminan duplicados:
--   CREATE TABLE public.mantenimiento_respaldo_20261130 AS TABLE public.mantenimiento;
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- R-01. Un registro de mantenimiento por orden
-- -----------------------------------------------------------------------------
ALTER TABLE public.mantenimiento
  ADD COLUMN IF NOT EXISTS id_orden uuid REFERENCES public.orden_servicio(id_orden) ON DELETE SET NULL;

-- 1) Vincular los registros existentes con su orden (mismo equipo, día, subsistema y diagnóstico)
UPDATE public.mantenimiento m
   SET id_orden = o.id_orden
  FROM public.orden_servicio o
 WHERE m.id_orden IS NULL
   AND o.cerrada = true
   AND m.id_equipo::text = o.id_equipo::text
   AND m.fecha = (o.fecha_cierre AT TIME ZONE 'America/Mexico_City')::date
   AND COALESCE(m.subsistema, '') = COALESCE(o.subsistema_atendido, '')
   AND COALESCE(m.diagnostico, '') = COALESCE(o.diagnostico, '');

-- 2) Eliminar duplicados: misma orden, o mismo contenido sin orden. Se conserva el primero.
DELETE FROM public.mantenimiento a
 USING public.mantenimiento b
 WHERE a.ctid > b.ctid
   AND (
     (a.id_orden IS NOT NULL AND a.id_orden = b.id_orden)
     OR (
       a.id_orden IS NULL AND b.id_orden IS NULL
       AND a.id_equipo::text IS NOT DISTINCT FROM b.id_equipo::text
       AND a.fecha IS NOT DISTINCT FROM b.fecha
       AND COALESCE(a.subsistema, '') = COALESCE(b.subsistema, '')
       AND COALESCE(a.diagnostico, '') = COALESCE(b.diagnostico, '')
       AND COALESCE(a.tecnico, '') = COALESCE(b.tecnico, '')
     )
   );

-- 3) En adelante, una orden solo puede tener un registro (la app trata el choque como éxito)
CREATE UNIQUE INDEX IF NOT EXISTS uq_mantenimiento_id_orden
  ON public.mantenimiento (id_orden)
  WHERE id_orden IS NOT NULL;

-- -----------------------------------------------------------------------------
-- R-08. Ajustes del administrador en el servidor
-- -----------------------------------------------------------------------------
ALTER TABLE public.equipo
  ADD COLUMN IF NOT EXISTS ciclo_meses integer CHECK (ciclo_meses IN (3, 6, 12)),
  ADD COLUMN IF NOT EXISTS ciclo_actualizado_en timestamptz,
  ADD COLUMN IF NOT EXISTS semaforo_manual text CHECK (semaforo_manual IN ('verde', 'amarillo', 'rojo'));

-- Un servicio nuevo invalida el semáforo marcado a mano. Los técnicos no pueden editar
-- equipo (solo administradores), así que lo hace un trigger con permisos del dueño.
-- La llave primaria de equipo se detecta (id o id_equipo, ver R-04).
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
    RAISE EXCEPTION 'La tabla equipo no tiene llave primaria.';
  END IF;

  EXECUTE format($fn$
    CREATE OR REPLACE FUNCTION public.tg_fn_limpiar_semaforo_manual()
    RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $body$
    BEGIN
      UPDATE public.equipo
         SET semaforo_manual = NULL
       WHERE %I::text = NEW.id_equipo::text
         AND semaforo_manual IS NOT NULL;
      RETURN NEW;
    END;
    $body$
  $fn$, v_pk);
END $$;

DROP TRIGGER IF EXISTS trg_limpiar_semaforo_manual_mantenimiento ON public.mantenimiento;
CREATE TRIGGER trg_limpiar_semaforo_manual_mantenimiento
  AFTER INSERT ON public.mantenimiento
  FOR EACH ROW
  EXECUTE FUNCTION public.tg_fn_limpiar_semaforo_manual();

DROP TRIGGER IF EXISTS trg_limpiar_semaforo_manual_orden ON public.orden_servicio;
CREATE TRIGGER trg_limpiar_semaforo_manual_orden
  AFTER UPDATE OF cerrada ON public.orden_servicio
  FOR EACH ROW
  WHEN (NEW.cerrada = true AND OLD.cerrada IS DISTINCT FROM true)
  EXECUTE FUNCTION public.tg_fn_limpiar_semaforo_manual();

-- -----------------------------------------------------------------------------
-- R-12. Avisos de vencimiento: solo se puede marcar como leído
-- -----------------------------------------------------------------------------
REVOKE UPDATE ON public.notificacion_vencimiento FROM authenticated;
GRANT UPDATE (leida) ON public.notificacion_vencimiento TO authenticated;

-- -----------------------------------------------------------------------------
-- R-16. Directorio como función (sin vista con permisos del dueño)
-- -----------------------------------------------------------------------------
DROP VIEW IF EXISTS public.directorio_ingenieros;

CREATE OR REPLACE FUNCTION public.directorio_ingenieros()
RETURNS TABLE (id_usuario uuid, nombre text, especialidad text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT u.id_usuario, u.nombre, u.especialidad
    FROM public.usuario u
   WHERE auth.uid() IS NOT NULL
   ORDER BY u.nombre;
$$;

REVOKE EXECUTE ON FUNCTION public.directorio_ingenieros() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.directorio_ingenieros() TO authenticated;

COMMIT;

-- -----------------------------------------------------------------------------
-- Verificación rápida (ejecutar después):
--   SELECT id_orden, COUNT(*) FROM public.mantenimiento
--    WHERE id_orden IS NOT NULL GROUP BY id_orden HAVING COUNT(*) > 1;   -- sin filas
--   SELECT column_name FROM information_schema.columns
--    WHERE table_name = 'equipo' AND column_name IN ('ciclo_meses', 'semaforo_manual');
--   SELECT * FROM public.directorio_ingenieros() LIMIT 5;   -- con sesión iniciada
-- -----------------------------------------------------------------------------
