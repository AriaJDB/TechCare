-- =============================================================================
-- TechCare - Migración de la Auditoría de TI: hallazgos de prioridad MEDIA
-- Archivo: supabase/migrations/20261130_03_hallazgos_prioridad_media.sql
--
-- Requiere haber ejecutado antes las migraciones 20261130_01 y 20261130_02.
--
-- Qué corrige:
--   M1  Dos técnicos podían abrir a la vez dos órdenes para el mismo equipo.
--       Ahora la base de datos solo admite UNA orden abierta por equipo; la app
--       reutiliza la existente si choca con esta regla.
--   M2  Las fechas se calculaban en UTC: una orden cerrada a las 19:00 en México
--       quedaba con fecha del día siguiente. Ahora el servidor usa la zona horaria
--       America/Mexico_City, igual que la app (fecha local del dispositivo).
--
-- ANTES DE EJECUTAR: comprueba si ya hay equipos con más de una orden abierta.
--   Si los hay, el índice único no se crea (la migración avisa y continúa).
--
--   SELECT id_equipo, COUNT(*) AS abiertas, array_agg(id_orden ORDER BY fecha_inicio) AS ordenes
--     FROM public.orden_servicio
--    WHERE cerrada = false
--    GROUP BY id_equipo
--   HAVING COUNT(*) > 1;
--
--   Resuélvelo dejando una sola orden abierta por equipo (por ejemplo, un
--   administrador elimina las duplicadas sin avance) y vuelve a ejecutar el bloque M1.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- M1. Una sola orden abierta por equipo
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM public.orden_servicio
     WHERE cerrada = false
     GROUP BY id_equipo
    HAVING COUNT(*) > 1
  ) THEN
    RAISE NOTICE 'Hay equipos con más de una orden abierta: resuélvelos (ver encabezado) y vuelve a ejecutar este bloque.';
  ELSE
    CREATE UNIQUE INDEX IF NOT EXISTS uq_orden_servicio_abierta_por_equipo
      ON public.orden_servicio (id_equipo)
      WHERE cerrada = false;
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- M2. Fechas en la zona horaria del negocio
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tg_fn_procesar_cierre_orden()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ciclo integer;
  v_fecha_cierre date;
BEGIN
  IF NEW.cerrada = true AND (OLD.cerrada IS DISTINCT FROM true) THEN
    IF NEW.fecha_cierre IS NULL THEN
      NEW.fecha_cierre := now();
    END IF;

    -- Día de calendario en México, no en UTC
    v_fecha_cierre := (NEW.fecha_cierre AT TIME ZONE 'America/Mexico_City')::date;
    v_ciclo := COALESCE(NEW.ciclo_meses, 6);

    NEW.proxima_fecha_mtto := (v_fecha_cierre + (v_ciclo || ' months')::interval)::date;
    NEW.estado_semaforo := 'verde';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.recalcular_semaforo_ordenes()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_hoy date := (now() AT TIME ZONE 'America/Mexico_City')::date;
BEGIN
  UPDATE public.orden_servicio
     SET estado_semaforo = CASE
           WHEN proxima_fecha_mtto < v_hoy THEN 'rojo'
           WHEN (proxima_fecha_mtto - v_hoy) <= 15 THEN 'amarillo'
           ELSE 'verde'
         END
   WHERE cerrada = true
     AND proxima_fecha_mtto IS NOT NULL;
END;
$$;

-- CREATE OR REPLACE conserva los permisos, pero se reafirma lo de la migración 02:
REVOKE EXECUTE ON FUNCTION public.recalcular_semaforo_ordenes() FROM PUBLIC, anon, authenticated;

COMMIT;

-- -----------------------------------------------------------------------------
-- Verificación rápida (ejecutar después):
--   SELECT indexname FROM pg_indexes WHERE indexname = 'uq_orden_servicio_abierta_por_equipo';
--   SELECT (now() AT TIME ZONE 'America/Mexico_City')::date AS hoy_mexico, CURRENT_DATE AS hoy_utc;
-- -----------------------------------------------------------------------------
