/**
 * Manejo uniforme de errores.
 *
 * Antes había más de 100 bloques `catch {}` vacíos: si algo fallaba no quedaba rastro.
 * Ahora cada fallo que se decide tolerar se registra en la consola con su contexto,
 * para poder diagnosticarlo desde las herramientas de desarrollo o `adb logcat`.
 */

/** Extrae un mensaje legible de cualquier valor lanzado, sin usar `any`. */
export function mensajeDeError(err: unknown, porDefecto: string): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string' && err) return err;
  if (err && typeof err === 'object' && 'message' in err) {
    const mensaje = (err as { message?: unknown }).message;
    if (typeof mensaje === 'string' && mensaje) return mensaje;
  }
  return porDefecto;
}

/** Código de error de un plugin nativo o de Supabase, si existe. */
export function codigoDeError(err: unknown): string | number | undefined {
  if (err && typeof err === 'object' && 'code' in err) {
    const codigo = (err as { code?: unknown }).code;
    if (typeof codigo === 'string' || typeof codigo === 'number') return codigo;
  }
  return undefined;
}

function enPruebas(): boolean {
  const proceso = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  return !!proceso?.env?.JEST_WORKER_ID;
}

/**
 * Registra un fallo que la app tolera a propósito (sin conexión, almacenamiento
 * lleno, función nativa no disponible...). No interrumpe el flujo.
 */
export function registrarFallo(contexto: string, err: unknown): void {
  if (enPruebas()) return;
  console.warn(`[TechCare] ${contexto}:`, mensajeDeError(err, String(err)));
}

/**
 * Traduce un error de Supabase/PostgreSQL a un mensaje claro para el usuario.
 * Antes se mostraba "Error HTTP 403" para códigos de PostgreSQL, que no son HTTP.
 * @param accion verbo en infinitivo, p. ej. "registrar equipos"
 */
export function mensajeErrorSupabase(error: unknown, accion: string): string {
  const codigo = codigoDeError(error);
  switch (codigo) {
    case '42501': // insufficient_privilege (RLS)
      return `No tienes permiso para ${accion}. Esta acción es exclusiva de un administrador de TI.`;
    case '23505': // unique_violation
      return 'Ya existe un registro con esos datos (por ejemplo, el mismo número de serie).';
    case '23503': // foreign_key_violation
      return `No se puede ${accion} porque hay registros que dependen de él.`;
    case 'P0001': // excepción de un trigger de negocio
      return mensajeDeError(error, `No se pudo ${accion}.`);
  }
  const mensaje = mensajeDeError(error, '');
  if (/fetch|network|Failed to fetch/i.test(mensaje)) {
    return 'Sin conexión con el servidor. Revisa tu internet e intenta de nuevo.';
  }
  return mensaje ? `No se pudo ${accion}: ${mensaje}` : `No se pudo ${accion}.`;
}
