/**
 * Integración con API de terceros: Nager.Date (https://date.nager.at).
 *
 * API pública y gratuita, sin clave, que devuelve los días feriados oficiales por país y año.
 * TechCare la consume para avisar al técnico cuando la próxima fecha de mantenimiento cae en
 * un día inhábil (feriado oficial en México o fin de semana) y sugerirle el siguiente día hábil.
 *
 * Decisiones de diseño:
 * - Solo se envía el año y el código de país: ningún dato personal sale de la app.
 * - Las respuestas se guardan en caché (memoria + localStorage) por año, para no repetir
 *   peticiones y para que el aviso siga disponible sin conexión.
 * - Si la API falla o no hay red, el aviso se omite: la API es informativa y nunca bloquea
 *   el cierre de una orden ni altera la fecha que calcula el servidor.
 */
import { registrarFallo } from '../utils/errores';

export const NAGER_BASE_URL = 'https://date.nager.at/api/v3/PublicHolidays';
export const PAIS_FERIADOS = 'MX';
const TIMEOUT_MS = 8000;
const CLAVE_CACHE = 'techcare_feriados_';

export interface Feriado {
  /** Fecha en formato 'YYYY-MM-DD'. */
  fecha: string;
  /** Nombre del feriado en español (campo `localName` de la API). */
  nombre: string;
}

export interface EvaluacionFecha {
  fecha: string;
  esFeriado: boolean;
  nombreFeriado?: string;
  esFinDeSemana: boolean;
  esInhabil: boolean;
  /** Siguiente día que no es feriado ni fin de semana (igual a `fecha` si ya es hábil). */
  siguienteDiaHabil: string;
}

/** Respuesta cruda de la API (solo los campos que se usan). */
interface FeriadoNager {
  date?: unknown;
  localName?: unknown;
  name?: unknown;
  global?: unknown;
}

const cacheMemoria = new Map<number, Feriado[]>();

function leerCache(anio: number): Feriado[] | null {
  const enMemoria = cacheMemoria.get(anio);
  if (enMemoria) return enMemoria;
  try {
    const crudo = localStorage.getItem(CLAVE_CACHE + anio);
    if (!crudo) return null;
    const lista = JSON.parse(crudo);
    if (!Array.isArray(lista)) return null;
    const validos = lista.filter(
      (f): f is Feriado => typeof f?.fecha === 'string' && typeof f?.nombre === 'string'
    );
    cacheMemoria.set(anio, validos);
    return validos;
  } catch {
    return null;
  }
}

function guardarCache(anio: number, feriados: Feriado[]): void {
  cacheMemoria.set(anio, feriados);
  try {
    localStorage.setItem(CLAVE_CACHE + anio, JSON.stringify(feriados));
  } catch (err) {
    registrarFallo('feriadosService: no se pudo guardar la caché de feriados', err);
  }
}

/**
 * Valida y normaliza la respuesta de la API. Descarta registros mal formados y los feriados
 * que solo aplican a algunos estados (`global: false`).
 */
export function normalizarRespuesta(datos: unknown): Feriado[] {
  if (!Array.isArray(datos)) {
    throw new Error('La API de feriados devolvió un formato inesperado.');
  }
  return (datos as FeriadoNager[])
    .filter((f) => typeof f?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(f.date as string))
    .filter((f) => f.global !== false)
    .map((f) => ({
      fecha: f.date as string,
      nombre:
        (typeof f.localName === 'string' && f.localName) ||
        (typeof f.name === 'string' && f.name) ||
        'Día feriado',
    }));
}

/** Limpia la caché en memoria (uso en pruebas). */
export function limpiarCacheFeriados(): void {
  cacheMemoria.clear();
}

/**
 * Obtiene los feriados oficiales de México del año indicado.
 * Lanza un error si la API no responde y no hay caché disponible.
 */
export async function obtenerFeriados(anio: number): Promise<Feriado[]> {
  if (!Number.isInteger(anio) || anio < 2000 || anio > 2100) {
    throw new RangeError(`Año fuera de rango para consultar feriados: ${anio}`);
  }

  const enCache = leerCache(anio);
  if (enCache) return enCache;

  const controlador = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
  const temporizador = controlador ? setTimeout(() => controlador.abort(), TIMEOUT_MS) : undefined;
  try {
    const respuesta = await fetch(`${NAGER_BASE_URL}/${anio}/${PAIS_FERIADOS}`, {
      headers: { Accept: 'application/json' },
      signal: controlador?.signal,
    });
    if (!respuesta.ok) {
      throw new Error(`La API de feriados respondió con estado ${respuesta.status}.`);
    }
    const feriados = normalizarRespuesta(await respuesta.json());
    guardarCache(anio, feriados);
    return feriados;
  } finally {
    if (temporizador) clearTimeout(temporizador);
  }
}

function sumarDias(fechaISO: string, dias: number): string {
  const [a, m, d] = fechaISO.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().substring(0, 10);
}

function esFinDeSemana(fechaISO: string): boolean {
  const [a, m, d] = fechaISO.split('-').map(Number);
  const dia = new Date(Date.UTC(a, m - 1, d)).getUTCDay();
  return dia === 0 || dia === 6;
}

/**
 * Evalúa una fecha contra una lista de feriados (función pura, sin red).
 * Busca el siguiente día hábil hasta 14 días adelante.
 */
export function evaluarFechaConFeriados(fechaISO: string, feriados: Feriado[]): EvaluacionFecha {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaISO)) {
    throw new Error(`Fecha inválida: "${fechaISO}". Se espera el formato AAAA-MM-DD.`);
  }
  const porFecha = new Map(feriados.map((f) => [f.fecha, f.nombre]));
  const esInhabilDia = (f: string) => porFecha.has(f) || esFinDeSemana(f);

  let siguiente = fechaISO;
  for (let i = 0; i < 14 && esInhabilDia(siguiente); i++) {
    siguiente = sumarDias(siguiente, 1);
  }

  const nombreFeriado = porFecha.get(fechaISO);
  const finDeSemana = esFinDeSemana(fechaISO);
  return {
    fecha: fechaISO,
    esFeriado: nombreFeriado !== undefined,
    nombreFeriado,
    esFinDeSemana: finDeSemana,
    esInhabil: nombreFeriado !== undefined || finDeSemana,
    siguienteDiaHabil: siguiente,
  };
}

/**
 * Consulta la API y evalúa la fecha. Si la fecha está cerca de fin de año, también consulta
 * el año siguiente para encontrar el siguiente día hábil correcto.
 */
export async function evaluarFecha(fechaISO: string): Promise<EvaluacionFecha> {
  const anio = Number(fechaISO.substring(0, 4));
  const feriados = await obtenerFeriados(anio);
  let lista = feriados;
  if (fechaISO.substring(5, 7) === '12') {
    try {
      lista = [...feriados, ...(await obtenerFeriados(anio + 1))];
    } catch (err) {
      registrarFallo('feriadosService: no se pudieron obtener los feriados del año siguiente', err);
    }
  }
  return evaluarFechaConFeriados(fechaISO, lista);
}
