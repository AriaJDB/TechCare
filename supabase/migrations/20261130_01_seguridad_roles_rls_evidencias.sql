-- =============================================================================
-- TechCare - Migración de seguridad (Auditoría de TI, hallazgos C1, C3 y C4)
-- Archivo: supabase/migrations/20261130_01_seguridad_roles_rls_evidencias.sql
--
-- Qué corrige:
--   C1  El rol de administrador ya no se deduce del correo ('%admin%') ni de
--       user_metadata (editable por el propio usuario). Ahora se lee de
--       app_metadata, que solo puede modificar el servidor (service_role).
--   C3  Las tablas usuario, evidencia_fotografica y notificacion_vencimiento
--       dejan de tener políticas USING (true) para escritura.
--   C4  El bucket 'evidencias-servicio' pasa a ser privado y solo el técnico
--       dueño de la orden abierta (o un administrador) puede subir o borrar fotos.
--
-- ANTES DE EJECUTAR (obligatorio, o los administradores perderán sus permisos):
--   Paso 0. Asigna el rol de administrador a las cuentas reales que lo necesiten.
--           Ejecuta esto en el SQL Editor sustituyendo los correos:
--
--   UPDATE auth.users
--      SET raw_app_meta_data = COALESCE(raw_app_meta_data, '{}'::jsonb)
--                              || '{"rol": "administrador"}'::jsonb
--    WHERE email IN ('correo-admin-1@dominio.com', 'correo-admin-2@dominio.com');
--
--   Incluye también la cuenta TEST_ADMIN_EMAIL del proyecto de staging que usan
--   las pruebas de API. Después, esos usuarios deben cerrar sesión y volver a
--   entrar para que su token incluya el nuevo rol.
--
-- DESPUÉS DE EJECUTAR (recomendado):
--   Revisa si las tablas equipo y orden_servicio (creadas fuera de estas
--   migraciones) tienen políticas con '%admin%' o user_metadata:
--
--   SELECT tablename, policyname, qual, with_check
--     FROM pg_policies
--    WHERE schemaname IN ('public', 'storage')
--      AND (qual ILIKE '%admin%' OR with_check ILIKE '%admin%'
--           OR qual ILIKE '%user_metadata%' OR with_check ILIKE '%user_metadata%');
--
--   Si aparecen, reemplaza esa condición por public.es_admin().
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Funciones auxiliares de autorización
-- -----------------------------------------------------------------------------

-- Administrador verificado por el servidor (app_metadata no es editable por el usuario).
CREATE OR REPLACE FUNCTION public.es_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT COALESCE((auth.jwt() -> 'app_metadata' ->> 'rol') = 'administrador', false);
$$;

-- ¿El usuario actual puede modificar la orden? (técnico dueño de la orden abierta o admin)
-- Replica exactamente la regla que ya aplica checklist_item, para no cambiar el uso de la app.
CREATE OR REPLACE FUNCTION public.puede_editar_orden(p_id_orden uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT public.es_admin() OR EXISTS (
    SELECT 1
      FROM public.orden_servicio os
     WHERE os.id_orden = p_id_orden
       AND os.id_tecnico = auth.uid()
       AND os.cerrada = false
  );
$$;

-- Variante para Storage: la ruta de cada foto es '<id_orden>/<etapa>_<timestamp>.jpg'.
CREATE OR REPLACE FUNCTION public.puede_editar_orden_por_ruta(p_carpeta text)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT public.es_admin() OR EXISTS (
    SELECT 1
      FROM public.orden_servicio os
     WHERE os.id_orden::text = p_carpeta
       AND os.id_tecnico = auth.uid()
       AND os.cerrada = false
  );
$$;

-- -----------------------------------------------------------------------------
-- 2. checklist_item: política de administrador sin correo ni user_metadata (C1)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Admin acceso total checklist_item" ON public.checklist_item;
CREATE POLICY "Admin acceso total checklist_item"
  ON public.checklist_item
  FOR ALL
  TO authenticated
  USING (public.es_admin())
  WITH CHECK (public.es_admin());

-- -----------------------------------------------------------------------------
-- 3. usuario: cada quien gestiona solo su perfil y no puede cambiar su rol (C1, C3)
--    La app hace upsert de su propio perfil (id_usuario = auth.uid()), que sigue funcionando.
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Usuarios autenticados gestionan perfiles" ON public.usuario;

CREATE POLICY "Usuario lee su perfil o admin lee todos"
  ON public.usuario FOR SELECT TO authenticated
  USING (id_usuario = auth.uid() OR public.es_admin());

CREATE POLICY "Usuario crea su propio perfil"
  ON public.usuario FOR INSERT TO authenticated
  WITH CHECK (id_usuario = auth.uid() OR public.es_admin());

CREATE POLICY "Usuario actualiza su propio perfil"
  ON public.usuario FOR UPDATE TO authenticated
  USING (id_usuario = auth.uid() OR public.es_admin())
  WITH CHECK (id_usuario = auth.uid() OR public.es_admin());

CREATE POLICY "Solo admin elimina perfiles"
  ON public.usuario FOR DELETE TO authenticated
  USING (public.es_admin());

-- El rol solo lo cambia un administrador. Si otro usuario lo intenta, se conserva el
-- valor anterior en silencio (así el upsert de la app no falla).
CREATE OR REPLACE FUNCTION public.tg_fn_proteger_rol_usuario()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF public.es_admin() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.rol := 'tecnico';
  ELSE
    NEW.rol := OLD.rol;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_proteger_rol_usuario ON public.usuario;
CREATE TRIGGER trg_proteger_rol_usuario
  BEFORE INSERT OR UPDATE ON public.usuario
  FOR EACH ROW
  EXECUTE FUNCTION public.tg_fn_proteger_rol_usuario();

-- -----------------------------------------------------------------------------
-- 4. evidencia_fotografica: lectura para el equipo técnico, escritura solo del dueño (C3)
--    La lectura se mantiene abierta a usuarios autenticados porque la ficha técnica
--    muestra el historial fotográfico de cualquier equipo.
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Permitir lectura de evidencias a usuarios autenticados" ON public.evidencia_fotografica;
DROP POLICY IF EXISTS "Permitir insertar evidencias a técnicos autenticados" ON public.evidencia_fotografica;
DROP POLICY IF EXISTS "Permitir actualizar evidencias a técnicos autenticados" ON public.evidencia_fotografica;
DROP POLICY IF EXISTS "Permitir eliminar evidencias a técnicos autenticados" ON public.evidencia_fotografica;

CREATE POLICY "Autenticados leen evidencias"
  ON public.evidencia_fotografica FOR SELECT TO authenticated
  USING (true);

CREATE POLICY "Tecnico dueño inserta evidencias en su orden abierta"
  ON public.evidencia_fotografica FOR INSERT TO authenticated
  WITH CHECK (public.puede_editar_orden(id_orden));

CREATE POLICY "Tecnico dueño actualiza evidencias de su orden abierta"
  ON public.evidencia_fotografica FOR UPDATE TO authenticated
  USING (public.puede_editar_orden(id_orden))
  WITH CHECK (public.puede_editar_orden(id_orden));

CREATE POLICY "Tecnico dueño elimina evidencias de su orden abierta"
  ON public.evidencia_fotografica FOR DELETE TO authenticated
  USING (public.puede_editar_orden(id_orden));

-- -----------------------------------------------------------------------------
-- 5. notificacion_vencimiento: sin borrado libre (C3)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Usuarios autenticados leen y registran notificaciones" ON public.notificacion_vencimiento;

CREATE POLICY "Autenticados leen notificaciones"
  ON public.notificacion_vencimiento FOR SELECT TO authenticated
  USING (true);

CREATE POLICY "Autenticados registran notificaciones"
  ON public.notificacion_vencimiento FOR INSERT TO authenticated
  WITH CHECK (true);

CREATE POLICY "Autenticados marcan notificaciones como leidas"
  ON public.notificacion_vencimiento FOR UPDATE TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Solo admin elimina notificaciones"
  ON public.notificacion_vencimiento FOR DELETE TO authenticated
  USING (public.es_admin());

-- -----------------------------------------------------------------------------
-- 6. Storage: bucket de evidencias privado (C4)
--    La app ya muestra las fotos con URLs firmadas (createSignedUrl), así que
--    seguirán viéndose para usuarios con sesión.
-- -----------------------------------------------------------------------------
UPDATE storage.buckets
   SET public = false
 WHERE id = 'evidencias-servicio';

DROP POLICY IF EXISTS "Acceso público de lectura a evidencias fotográficas" ON storage.objects;
DROP POLICY IF EXISTS "Permitir subida de evidencias a técnicos" ON storage.objects;
DROP POLICY IF EXISTS "Permitir eliminar evidencias del bucket" ON storage.objects;

CREATE POLICY "Autenticados leen evidencias del bucket"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'evidencias-servicio');

CREATE POLICY "Tecnico dueño sube evidencias de su orden abierta"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'evidencias-servicio'
    AND public.puede_editar_orden_por_ruta((storage.foldername(name))[1])
  );

-- Necesaria porque la app sube con upsert: true
CREATE POLICY "Tecnico dueño reemplaza evidencias de su orden abierta"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'evidencias-servicio'
    AND public.puede_editar_orden_por_ruta((storage.foldername(name))[1])
  )
  WITH CHECK (
    bucket_id = 'evidencias-servicio'
    AND public.puede_editar_orden_por_ruta((storage.foldername(name))[1])
  );

CREATE POLICY "Tecnico dueño elimina evidencias de su orden abierta"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'evidencias-servicio'
    AND public.puede_editar_orden_por_ruta((storage.foldername(name))[1])
  );

COMMIT;

-- -----------------------------------------------------------------------------
-- Verificación rápida (ejecutar después):
--   SELECT id, public FROM storage.buckets WHERE id = 'evidencias-servicio';  -- public = false
--   SELECT tablename, policyname, cmd FROM pg_policies
--    WHERE tablename IN ('usuario','evidencia_fotografica','notificacion_vencimiento','checklist_item')
--    ORDER BY tablename, cmd;
--   -- Revisa también que no haya perfiles con rol falsificado:
--   SELECT id_usuario, correo, rol FROM public.usuario WHERE rol = 'administrador';
-- -----------------------------------------------------------------------------
