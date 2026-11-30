/**
 * Datos que la app guarda en el teléfono y su limpieza al cerrar sesión (hallazgo R-06).
 *
 * Antes, al cerrar sesión quedaban el perfil, el historial local, los borradores, las
 * notificaciones y el directorio: en un teléfono compartido el siguiente usuario los veía.
 */
import { registrarFallo } from '../utils/errores';

const PREFIJO_APP = 'techcare_';

/** Se conservan: la huella vinculada en este teléfono es una preferencia del dispositivo. */
const CLAVES_CONSERVADAS = ['techcare_bio_user_', 'techcare_last_biometric_email'];

const CLAVE_HISTORIAL = 'techcare_historial_mantenimientos';

/** Registros de mantenimiento que no se pudieron enviar al servidor y solo existen aquí. */
export function contarPendientesSinSincronizar(): number {
  try {
    if (typeof localStorage === 'undefined') return 0;
    const raw = localStorage.getItem(CLAVE_HISTORIAL);
    const registros: Array<{ sincronizado?: boolean }> = raw ? JSON.parse(raw) : [];
    return registros.filter((r) => r.sincronizado === false).length;
  } catch (err) {
    registrarFallo('sesionLocal.contarPendientesSinSincronizar', err);
    return 0;
  }
}

/** Borra los datos de TechCare de este teléfono, salvo la vinculación de huella. */
export function limpiarDatosLocales(): number {
  let borradas = 0;
  try {
    if (typeof localStorage === 'undefined') return 0;
    const claves: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(PREFIJO_APP) && !CLAVES_CONSERVADAS.some((c) => k.startsWith(c))) {
        claves.push(k);
      }
    }
    claves.forEach((k) => localStorage.removeItem(k));
    borradas = claves.length;
  } catch (err) {
    registrarFallo('sesionLocal.limpiarDatosLocales', err);
  }
  return borradas;
}
