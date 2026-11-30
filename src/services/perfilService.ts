import { obtenerClienteSupabase as getSupabase } from './supabaseRef';
import { registrarFallo } from '../utils/errores';

export type RolUsuario = 'tecnico' | 'administrador';

export interface PerfilIngeniero {
  id: string;
  email: string;
  nombre: string;
  apellidos: string;
  nombreMostrar: string; // Nombre de usuario / firma técnica, ej: "Ing. Nombre Apellido"
  rol: RolUsuario;
  especialidad: string;
  telefono?: string;
  actualizadoEn: string;
}

const PROFILE_STORAGE_PREFIX = 'techcare_perfil_usuario_';
const ACTIVE_PROFILE_KEY = 'techcare_perfil_activo';
const ENGINEERS_ROSTER_KEY = 'techcare_directorio_ingenieros';

/**
 * Ya no se incluyen ingenieros reales en el código (nombres y correos personales quedaban
 * expuestos en el bundle público). El directorio se construye con las cuentas registradas
 * (vista `directorio_ingenieros` en Supabase) y con los integrantes que agregue cada usuario.
 */
export const INGENIEROS_PREDETERMINADOS: PerfilIngeniero[] = [];

// Identificadores de la plantilla fija que versiones anteriores guardaron en cada teléfono.
const IDS_DIRECTORIO_LEGADO = new Set(['ing-gabriel', 'ing-cinthia', 'ing-ariadna', 'ing-edgar']);

let memoryProfile: PerfilIngeniero | null = null;
let memoryRoster: PerfilIngeniero[] = [];

function hasLocalStorage(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null;
  } catch {
    return false;
  }
}

/**
 * Obtiene el directorio completo de ingenieros registrados para asignación en órdenes y mantenimientos.
 */
export function obtenerDirectorioIngenieros(): PerfilIngeniero[] {
  if (!hasLocalStorage()) {
    return memoryRoster;
  }
  try {
    const raw = localStorage.getItem(ENGINEERS_ROSTER_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PerfilIngeniero[];
    if (!Array.isArray(parsed)) return [];
    // Purga la plantilla fija con datos personales que guardaban versiones anteriores.
    const limpios = parsed.filter((ing) => !IDS_DIRECTORIO_LEGADO.has(ing.id));
    if (limpios.length !== parsed.length) {
      localStorage.setItem(ENGINEERS_ROSTER_KEY, JSON.stringify(limpios));
    }
    return limpios;
  } catch {
    return [];
  }
}

/**
 * Registra el perfil del usuario actual en el servidor y en el directorio local, y
 * descarga el directorio de ingenieros registrados (solo nombre y especialidad).
 * Si no hay conexión, se conserva el directorio local.
 */
export async function cargarDirectorioDesdeServidor(session?: any): Promise<PerfilIngeniero[]> {
  if (session?.user) {
    const propio = obtenerPerfilUsuario(session);
    sincronizarIngenieroEnDirectorio(propio);
    const sb = getSupabase();
    if (sb && typeof sb.from === 'function') {
      try {
        await sb.from('usuario').upsert([
          {
            id_usuario: session.user.id,
            nombre: propio.nombreMostrar,
            correo: propio.email,
            especialidad: propio.especialidad,
          },
        ]);
      } catch (err) {
        // Sin conexión: se reintenta en el siguiente inicio
        registrarFallo('perfilService: Sin conexión: se reintenta en el siguiente inicio', err);
      }
    }
  }

  const sb = getSupabase();
  if (sb && typeof sb.from === 'function') {
    try {
      // Función del servidor (migración 04, R-16); si aún no existe, se usa la vista anterior
      let { data, error } = await sb.rpc('directorio_ingenieros');
      if (error) {
        ({ data, error } = await sb.from('directorio_ingenieros').select('id_usuario, nombre, especialidad'));
      }
      if (!error && Array.isArray(data)) {
        for (const fila of data) {
          if (!fila?.id_usuario || !fila?.nombre) continue;
          if (session?.user?.id === fila.id_usuario) continue; // el propio perfil ya está
          sincronizarIngenieroEnDirectorio({
            id: fila.id_usuario,
            email: '',
            nombre: fila.nombre,
            apellidos: '',
            nombreMostrar: fila.nombre,
            rol: 'tecnico',
            especialidad: fila.especialidad || 'Soporte Técnico y Mantenimiento Preventivo',
            actualizadoEn: new Date().toISOString(),
          });
        }
      }
    } catch (err) {
      // Sin conexión: se usa el directorio local
      registrarFallo('perfilService: Sin conexión: se usa el directorio local', err);
    }
  }
  return obtenerDirectorioIngenieros();
}

/**
 * Sincroniza un perfil dentro del directorio de ingenieros disponibles.
 */
export function sincronizarIngenieroEnDirectorio(perfil: PerfilIngeniero): PerfilIngeniero[] {
  const actual = obtenerDirectorioIngenieros();
  const emailLower = (perfil.email || '').toLowerCase().trim();
  const idx = actual.findIndex(
    (ing) =>
      (emailLower && ing.email.toLowerCase().trim() === emailLower) ||
      ing.id === perfil.id
  );

  let nuevaLista: PerfilIngeniero[];
  if (idx >= 0) {
    nuevaLista = [...actual];
    nuevaLista[idx] = { ...actual[idx], ...perfil };
  } else {
    nuevaLista = [perfil, ...actual];
  }

  memoryRoster = nuevaLista;
  if (hasLocalStorage()) {
    try {
      localStorage.setItem(ENGINEERS_ROSTER_KEY, JSON.stringify(nuevaLista));
    } catch (err) {
      // Ignorar errores de cuota
      registrarFallo('perfilService: Ignorar errores de cuota', err);
    }
  }
  return nuevaLista;
}

/**
 * Rol verificado por el servidor. Se lee de `app_metadata`, que solo puede modificar
 * un administrador desde Supabase (service_role). Nunca se usa `user_metadata` para
 * el rol porque el propio usuario puede editarlo con `auth.updateUser()`.
 */
export function obtenerRolVerificado(session?: any): RolUsuario {
  return session?.user?.app_metadata?.rol === 'administrador' ? 'administrador' : 'tecnico';
}

/**
 * Construye o recupera el perfil del usuario autenticado.
 * Si hay una sesión, el rol mostrado siempre es el verificado por el servidor.
 */
export function obtenerPerfilUsuario(session?: any): PerfilIngeniero {
  const perfil = construirPerfilUsuario(session);
  if (!session?.user) return perfil;
  return { ...perfil, rol: obtenerRolVerificado(session) };
}

function construirPerfilUsuario(session?: any): PerfilIngeniero {
  const user = session?.user;
  const email = (user?.email || '').toLowerCase().trim();

  // 1. Buscar perfil guardado específicamente para este correo
  if (email && hasLocalStorage()) {
    try {
      const savedRaw = localStorage.getItem(`${PROFILE_STORAGE_PREFIX}${email}`);
      if (savedRaw) {
        const saved = JSON.parse(savedRaw) as PerfilIngeniero;
        if (saved && saved.nombreMostrar) {
          return saved;
        }
      }
    } catch (err) {
      // Continuar
      registrarFallo('perfilService.construirPerfilUsuario: perfil guardado ilegible', err);
    }
  }

  // 2. Buscar perfil activo general si no se pasó sesión
  if (!email && hasLocalStorage()) {
    try {
      const activeRaw = localStorage.getItem(ACTIVE_PROFILE_KEY);
      if (activeRaw) {
        return JSON.parse(activeRaw) as PerfilIngeniero;
      }
    } catch (err) {
      // Continuar
      registrarFallo('perfilService.construirPerfilUsuario: perfil guardado ilegible', err);
    }
  }

  if (!email && memoryProfile) {
    return memoryProfile;
  }

  // 3. Verificar si coincide con alguno de los ingenieros predeterminados
  const predefinido = obtenerDirectorioIngenieros().find(
    (ing) => ing.email.toLowerCase().trim() === email
  );
  if (predefinido) {
    const metaNombre = user?.user_metadata?.nombreMostrar || user?.user_metadata?.username;
    const merged: PerfilIngeniero = {
      ...predefinido,
      id: user?.id || predefinido.id,
      nombre: user?.user_metadata?.nombre || predefinido.nombre,
      apellidos: user?.user_metadata?.apellidos || predefinido.apellidos,
      nombreMostrar: metaNombre || predefinido.nombreMostrar,
      rol: (user?.user_metadata?.rol as RolUsuario) || predefinido.rol,
      especialidad: user?.user_metadata?.especialidad || predefinido.especialidad,
    };
    return merged;
  }

  // 4. Construir perfil a partir de metadata de Supabase Auth o el correo
  const meta = user?.user_metadata || {};
  const nombre = meta.nombre || (email ? email.split('@')[0] : 'Ingeniero');
  const apellidos = meta.apellidos || '';
  const nombreCompleto = `${nombre} ${apellidos}`.trim();
  const nombreMostrar =
    meta.nombreMostrar ||
    meta.username ||
    (nombreCompleto.toLowerCase().startsWith('ing.') || nombreCompleto.toLowerCase().startsWith('téc.')
      ? nombreCompleto
      : `Ing. ${nombreCompleto}`);

  return {
    id: user?.id || `usr-${Date.now()}`,
    email: email || 'ingeniero@techcare.mx',
    nombre,
    apellidos,
    nombreMostrar,
    rol: (meta.rol as RolUsuario) || 'tecnico',
    especialidad: meta.especialidad || 'Soporte Técnico y Mantenimiento Preventivo',
    telefono: meta.telefono || '',
    actualizadoEn: new Date().toISOString(),
  };
}

/**
 * Actualiza el perfil del usuario (nombre de usuario/ingeniero, nombre, apellidos, rol y especialidad)
 * tanto en almacenamiento local como en Supabase Auth y en el directorio de ingenieros.
 */
export async function actualizarPerfilUsuario(
  datos: Partial<PerfilIngeniero> & { email?: string; id?: string }
): Promise<PerfilIngeniero> {
  const actual = obtenerPerfilUsuario(
    datos.email ? { user: { id: datos.id, email: datos.email } } : undefined
  );

  const nombre = (datos.nombre !== undefined ? datos.nombre : actual.nombre).trim();
  const apellidos = (datos.apellidos !== undefined ? datos.apellidos : actual.apellidos).trim();
  let nombreMostrar = (datos.nombreMostrar !== undefined ? datos.nombreMostrar : actual.nombreMostrar).trim();

  if (!nombreMostrar) {
    const base = `${nombre} ${apellidos}`.trim() || 'Ingeniero TechCare';
    nombreMostrar = base.startsWith('Ing.') || base.startsWith('Téc.') ? base : `Ing. ${base}`;
  }

  const perfilActualizado: PerfilIngeniero = {
    ...actual,
    ...datos,
    nombre: nombre || actual.nombre,
    apellidos,
    nombreMostrar,
    rol: datos.rol || actual.rol || 'tecnico',
    especialidad: datos.especialidad !== undefined ? datos.especialidad : actual.especialidad,
    actualizadoEn: new Date().toISOString(),
  };

  memoryProfile = perfilActualizado;

  if (hasLocalStorage()) {
    try {
      const emailKey = perfilActualizado.email.toLowerCase().trim();
      if (emailKey) {
        localStorage.setItem(`${PROFILE_STORAGE_PREFIX}${emailKey}`, JSON.stringify(perfilActualizado));
      }
      localStorage.setItem(ACTIVE_PROFILE_KEY, JSON.stringify(perfilActualizado));
    } catch (err) {
      // Ignorar errores de almacenamiento
      registrarFallo('perfilService: Ignorar errores de almacenamiento', err);
    }
  }

  // Sincronizar con el directorio de ingenieros para que aparezca en los selectores de asignación
  sincronizarIngenieroEnDirectorio(perfilActualizado);

  // Intentar sincronizar con Supabase Auth y tabla usuario
  try {
    const sb = getSupabase();
    if (sb) {
      if (sb.auth && typeof sb.auth.updateUser === 'function') {
        await sb.auth.updateUser({
          data: {
            nombre: perfilActualizado.nombre,
            apellidos: perfilActualizado.apellidos,
            nombreMostrar: perfilActualizado.nombreMostrar,
            username: perfilActualizado.nombreMostrar,
            // El rol NO se envía: user_metadata es editable por el usuario y no debe
            // usarse para autorización. El rol real vive en app_metadata (servidor).
            especialidad: perfilActualizado.especialidad,
          },
        });
      }
      if (typeof sb.from === 'function' && perfilActualizado.id) {
        // Tampoco se envía `rol`: la base de datos lo protege con un trigger y solo
        // un administrador puede cambiarlo.
        await sb.from('usuario').upsert([
          {
            id_usuario: perfilActualizado.id,
            nombre: perfilActualizado.nombreMostrar,
            correo: perfilActualizado.email,
            especialidad: perfilActualizado.especialidad,
          },
        ]);
      }
    }
  } catch (err) {
    // Continúa usando almacenamiento local si no hay red o la tabla no existe
    registrarFallo('perfilService.actualizarPerfilUsuario: guardado local', err);
  }

  return perfilActualizado;
}

