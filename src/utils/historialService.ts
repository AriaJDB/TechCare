import { obtenerClienteSupabase as getSupabase } from '../services/supabaseRef';
import {
  obtenerBorradorEvidencias,
  obtenerEvidenciasPorEquipoLocal,
  obtenerSignedUrlSegura,
  type EvidenciaItem,
} from '../services/evidenciasService';
import { valorFiltroPostgrest } from './filtrosSupabase';
import { llaveEquipo } from './equipo';
import {
  calcularProximaFecha,
  calcularSemaforo,
  fechaCalendarioLocal,
  fechaLocalISO,
  type CicloMeses,
  type EstadoSemaforo,
} from './mantenimiento';
import { registrarFallo, mensajeDeError, mensajeErrorSupabase } from './errores';


export interface MantenimientoRecord {
  id: string;
  id_orden?: string;
  id_equipo?: string;
  /** Usuario (auth.uid) que hizo el servicio: identifica al responsable sin depender del nombre. */
  id_tecnico?: string;
  codigo_qr?: string;
  numero_serie?: string;
  fecha: string; // ISO date 'YYYY-MM-DD'
  subsistema: string;
  diagnostico: string;
  causa_raiz?: string;
  tecnico: string;
  tipo_intervencion?: 'preventiva' | 'correctiva';
  ciclo_meses?: CicloMeses;
  proxima_fecha_mtto?: string;
  costo_estimado?: string;
  estado?: 'completado' | 'en_proceso' | 'pendiente';
  evidencias?: EvidenciaItem[];
  /** false si el registro no se pudo guardar en el servidor y solo existe en este teléfono. */
  sincronizado?: boolean;
}

export interface AlertaFallaRecurrente {
  subsistema: string;
  totalIncidencias: number;
  causasRaizPrevias: string[];
  ultimaFecha: string;
  ultimoTecnico: string;
  sugerenciaRevision: string;
}

export interface MetricasFiabilidadEquipo {
  totalIntervenciones: number;
  preventivas: number;
  correctivas: number;
  indiceFiabilidad: number; // 0 - 100%
  ultimoIngeniero: string;
  ultimaFechaServicio: string | null;
  subsistemaMasCritico: string | null;
  alertasRecurrentes: AlertaFallaRecurrente[];
}

export interface ResumenSemaforoEquipo {
  estadoSemaforo: EstadoSemaforo;
  esManual: boolean;
  proximaFecha: string;
  diasRestantes: number;
  cicloMeses: CicloMeses;
  ultimoIngeniero: string;
  /** auth.uid del responsable del último servicio, si se conoce (avisos por id, R-09). */
  ultimoIdTecnico?: string;
  ultimaFechaServicio: string;
}

const STORAGE_KEY = 'techcare_historial_mantenimientos';
const SEMAFORO_OVERRIDE_KEY = 'techcare_semaforo_overrides';
const CICLO_EQUIPO_KEY = 'techcare_ciclo_equipos';

// Sugerencias de causa raíz por subsistema (HU9)
const SUGERENCIAS_SUBSISTEMA: Record<string, string> = {
  refrigeracion:
    'Verificar rodamiento de ventiladores, obstrucción en disipador de cobre, degradación de thermal pads y curva PWM en BIOS.',
  almacenamiento:
    'Revisar sectores reasignados S.M.A.R.T., cableado/conector SATA o M.2 NVMe, temperatura del controlador y salud de celdas NAND.',
  alimentacion:
    'Inspeccionar estabilidad de rieles de voltaje en fuente de poder, desgaste de celdas de batería y circuito de carga.',
  placa:
    'Inspeccionar soldaduras frías en puertos físicos, capacitores VRM, sulfatación en placa base y protección ESD.',
  pantalla:
    'Revisar cable flex LVDS/eDP, bisagras mecánicas, conector de video en motherboard y chip gráfico.',
  sistema:
    'Auditar versión de microcódigo UEFI/BIOS, controladores firmados y registros de Kernel Power en sistema operativo.',
};

function obtenerSugerenciaPorSubsistema(subsistema: string): string {
  const s = subsistema.toLowerCase();
  if (s.includes('refriger') || s.includes('térmic') || s.includes('termic') || s.includes('ventilador')) {
    return SUGERENCIAS_SUBSISTEMA.refrigeracion;
  }
  if (s.includes('almacenamiento') || s.includes('ssd') || s.includes('disco')) {
    return SUGERENCIAS_SUBSISTEMA.almacenamiento;
  }
  if (s.includes('fuente') || s.includes('bater') || s.includes('alimenta')) {
    return SUGERENCIAS_SUBSISTEMA.alimentacion;
  }
  if (s.includes('placa') || s.includes('puerto') || s.includes('conector')) {
    return SUGERENCIAS_SUBSISTEMA.placa;
  }
  if (s.includes('pantalla') || s.includes('video')) {
    return SUGERENCIAS_SUBSISTEMA.pantalla;
  }
  return SUGERENCIAS_SUBSISTEMA.sistema;
}

/**
 * Clave que identifica un mismo servicio aunque llegue por dos vías (la orden y su
 * registro de mantenimiento). Evita contar un servicio dos o tres veces (hallazgo R-01).
 */
export function claveServicio(r: Pick<MantenimientoRecord, 'id_orden' | 'fecha' | 'subsistema' | 'diagnostico'>): string {
  if (r.id_orden) return `orden:${r.id_orden}`;
  return `sin-orden:${r.fecha}|${(r.subsistema || '').trim().toLowerCase()}|${(r.diagnostico || '').trim().toLowerCase()}`;
}

/** true si el id corresponde a una orden real del servidor (UUID), no a un id temporal. */
function esIdOrdenServidor(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}

/** Texto mostrado cuando un registro no tiene técnico; nunca se atribuye a una persona real. */
export const TECNICO_NO_REGISTRADO = 'Técnico no registrado';

const memoryRecords: MantenimientoRecord[] = [];
const memoryOverrides: Record<string, EstadoSemaforo> = {};
const memoryCiclos: Record<string, CicloMeses> = {};

function getLocalRecords(): MantenimientoRecord[] {
  try {
    if (typeof localStorage === 'undefined') return memoryRecords;
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return memoryRecords;
    const parsed: MantenimientoRecord[] = JSON.parse(raw);
    // Purga los registros de ejemplo ("seed-") que versiones anteriores guardaban como reales.
    const reales = parsed.filter((r) => !String(r.id).startsWith('seed-'));
    if (reales.length !== parsed.length) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(reales));
    }
    return reales;
  } catch {
    return memoryRecords;
  }
}

function saveLocalRecords(records: MantenimientoRecord[]): void {
  try {
    if (typeof localStorage === 'undefined') {
      memoryRecords.length = 0;
      memoryRecords.push(...records);
      return;
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  } catch (err) {
    console.warn('No se pudo guardar en localStorage', err);
  }
}

/** Fila de la tabla mantenimiento tal como la devuelve Supabase (incluye nombres heredados). */
interface FilaMantenimiento {
  id?: string;
  id_orden?: string | null;
  id_equipo?: string;
  creado_por?: string | null;
  codigo_qr?: string;
  numero_serie?: string;
  fecha?: string;
  subsistema?: string;
  sistema?: string;
  diagnostico?: string;
  descripcion?: string;
  observaciones?: string;
  causa_raiz?: string;
  tecnico?: string;
  nombre_tecnico?: string;
  tipo_intervencion?: 'preventiva' | 'correctiva';
  ciclo_meses?: number;
  proxima_fecha_mtto?: string;
  estado?: MantenimientoRecord['estado'];
  evidencias?: EvidenciaItem[];
}

/** Fila de orden_servicio con sus evidencias embebidas. */
interface FilaOrden {
  id_orden: string;
  id_equipo?: string;
  id_tecnico?: string | null;
  fecha_cierre?: string | null;
  fecha_inicio?: string | null;
  subsistema_atendido?: string;
  diagnostico?: string;
  causa_raiz?: string;
  nombre_tecnico?: string;
  tipo_intervencion?: 'preventiva' | 'correctiva';
  ciclo_meses?: number;
  proxima_fecha_mtto?: string;
  cerrada?: boolean;
  evidencia_fotografica?: EvidenciaItem[];
}

type EquipoRef = {
  id?: string;
  id_equipo?: string;
  numero_serie?: string;
  codigo_qr?: string;
};

/** Clave por contenido: detecta el mismo servicio aunque uno de los registros no traiga id_orden. */
function claveContenido(r: Pick<MantenimientoRecord, 'fecha' | 'subsistema' | 'diagnostico'>): string {
  return `${r.fecha}|${(r.subsistema || '').trim().toLowerCase()}|${(r.diagnostico || '').trim().toLowerCase()}`;
}

function mapearFilaMantenimiento(item: FilaMantenimiento): MantenimientoRecord {
  return {
    id: item.id || `sup-${Math.random()}`,
    id_orden: item.id_orden || undefined,
    id_equipo: item.id_equipo,
    id_tecnico: item.creado_por || undefined,
    codigo_qr: item.codigo_qr,
    numero_serie: item.numero_serie,
    fecha: item.fecha ? item.fecha.substring(0, 10) : fechaLocalISO(),
    subsistema: item.subsistema || item.sistema || 'General',
    diagnostico: item.diagnostico || item.descripcion || item.observaciones || 'Mantenimiento registrado',
    causa_raiz: item.causa_raiz || '',
    tecnico: item.tecnico || item.nombre_tecnico || TECNICO_NO_REGISTRADO,
    tipo_intervencion: item.tipo_intervencion || 'preventiva',
    ciclo_meses: (item.ciclo_meses as CicloMeses) || 6,
    proxima_fecha_mtto: item.proxima_fecha_mtto,
    estado: item.estado || 'completado',
    evidencias: item.evidencias || [],
  };
}

function mapearOrden(ord: FilaOrden, equipo: EquipoRef, idEquipo: string): MantenimientoRecord {
  const evs = Array.isArray(ord.evidencia_fotografica) ? ord.evidencia_fotografica : [];
  return {
    id: `ord-${ord.id_orden}`,
    id_orden: ord.id_orden,
    id_equipo: idEquipo,
    id_tecnico: ord.id_tecnico || undefined,
    codigo_qr: equipo.codigo_qr,
    numero_serie: equipo.numero_serie,
    fecha: fechaLocalISO(new Date(ord.fecha_cierre || ord.fecha_inicio || Date.now())),
    subsistema: ord.subsistema_atendido || 'Mantenimiento Integral (Checklist)',
    diagnostico: ord.diagnostico || 'Orden de servicio documentada con bitácora fotográfica.',
    causa_raiz: ord.causa_raiz || '',
    tecnico: ord.nombre_tecnico || TECNICO_NO_REGISTRADO,
    tipo_intervencion: ord.tipo_intervencion || 'preventiva',
    ciclo_meses: (ord.ciclo_meses as CicloMeses) || 6,
    proxima_fecha_mtto: ord.proxima_fecha_mtto,
    estado: ord.cerrada ? 'completado' : 'en_proceso',
    evidencias: evs,
  };
}

/**
 * Une en un solo historial, sin duplicados, los registros de mantenimiento, las órdenes
 * de servicio y lo guardado en el teléfono. Un mismo servicio solo cuenta una vez (R-01).
 */
async function construirHistorial(
  equipo: EquipoRef,
  filasMantenimiento: FilaMantenimiento[],
  filasOrdenes: FilaOrden[],
  opciones: { firmarEvidencias: boolean }
): Promise<MantenimientoRecord[]> {
  const idEquipo = equipo.id || equipo.id_equipo;
  const records: MantenimientoRecord[] = [];
  const vistos = new Set<string>();
  const agregar = (r: MantenimientoRecord): boolean => {
    const claves = [claveContenido(r)];
    if (r.id_orden) claves.push(`orden:${r.id_orden}`);
    if (claves.some((k) => vistos.has(k))) return false;
    claves.forEach((k) => vistos.add(k));
    records.push(r);
    return true;
  };

  // 1. Registros de mantenimiento del servidor (los más completos: causa raíz, técnico)
  for (const fila of filasMantenimiento) agregar(mapearFilaMantenimiento(fila));

  // 2. Órdenes cerradas o con evidencias que aún no tengan su registro
  for (const ord of filasOrdenes) {
    const evs = Array.isArray(ord.evidencia_fotografica) ? ord.evidencia_fotografica : [];
    if (!(ord.cerrada || evs.length > 0)) continue;
    const registro = mapearOrden(ord, equipo, String(idEquipo));
    if (!agregar(registro)) {
      // Ya existía: se completan evidencias, técnico y orden desde la orden de servicio
      const existente = records.find(
        (r) => r.id_orden === ord.id_orden || claveContenido(r) === claveContenido(registro)
      );
      if (existente) {
        if ((!existente.evidencias || existente.evidencias.length === 0) && evs.length > 0) existente.evidencias = evs;
        if (!existente.id_tecnico) existente.id_tecnico = registro.id_tecnico;
        if (!existente.id_orden) existente.id_orden = registro.id_orden;
      }
    }
  }

  // 3. Registros guardados en el teléfono (p. ej. sin conexión)
  const locales = getLocalRecords().filter(
    (r) =>
      (idEquipo && r.id_equipo === idEquipo) ||
      (equipo.codigo_qr && r.codigo_qr === equipo.codigo_qr) ||
      (equipo.numero_serie && r.numero_serie === equipo.numero_serie)
  );
  for (const r of locales) {
    if (!records.some((rec) => rec.id === r.id)) agregar({ ...r });
  }

  // Si no hay registros, se devuelve un historial vacío: nunca se inventan mantenimientos.

  // 4. Vincular evidencias fotográficas locales por equipo y orden
  if (idEquipo) {
    const evsEquipo = obtenerEvidenciasPorEquipoLocal(idEquipo);
    if (evsEquipo.length > 0) {
      const mapPorOrden = new Map<string, EvidenciaItem[]>();
      for (const ev of evsEquipo) {
        const arr = mapPorOrden.get(ev.id_orden) || [];
        arr.push(ev);
        mapPorOrden.set(ev.id_orden, arr);
      }
      for (const [idOrd, evs] of mapPorOrden.entries()) {
        const reg = records.find((r) => r.id_orden === idOrd);
        if (reg) {
          reg.evidencias = evs;
        } else {
          records.push({
            id: `bitacora-${idOrd}`,
            id_orden: idOrd,
            id_equipo: idEquipo,
            codigo_qr: equipo.codigo_qr,
            numero_serie: equipo.numero_serie,
            fecha: fechaLocalISO(new Date(evs[0]?.fecha_carga || Date.now())),
            subsistema: 'Servicio Técnico con Bitácora Fotográfica',
            diagnostico: `Orden de servicio respaldada con ${evs.length} fotografía(s) de evidencia (${evs.map((e) => e.etapa).join(', ')}).`,
            tecnico: TECNICO_NO_REGISTRADO,
            tipo_intervencion: 'preventiva',
            estado: 'completado',
            evidencias: evs,
          });
        }
      }
    }
  }

  for (const r of records) {
    if (r.id_orden && (!r.evidencias || r.evidencias.length === 0)) {
      const ordEvs = obtenerBorradorEvidencias(r.id_orden);
      if (ordEvs.length > 0) {
        r.evidencias = ordEvs;
      }
    }
  }

  // 5. El bucket es privado: URL firmada fresca para cada foto, solo cuando se van a
  //    mostrar (ficha técnica). El catálogo no las necesita (R-07).
  if (opciones.firmarEvidencias) {
    await Promise.all(
      records.map(async (r) => {
        if (!r.evidencias || r.evidencias.length === 0) return;
        r.evidencias = await Promise.all(
          r.evidencias.map(async (ev) => {
            const ruta = ev.url_imagen || '';
            if (!ruta || ruta.startsWith('data:') || ruta.startsWith('http')) return ev;
            const firmada = await obtenerSignedUrlSegura(ruta);
            return firmada && firmada !== ruta ? { ...ev, signed_url: firmada } : ev;
          })
        );
      })
    );
  }

  // TC11: Orden cronológico inverso (el más reciente primero)
  return records.sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime());
}

/**
 * Obtiene el historial de mantenimientos de un equipo dado.
 * Cumple con TC11 (HU9) y HU6 (Evidencias fotográficas):
 * "Se listan los mantenimientos en orden cronológico inverso con fecha, subsistema, diagnóstico, causa raíz, técnico y evidencias"
 */
export async function getHistorialEquipo(equipo: EquipoRef): Promise<MantenimientoRecord[]> {
  const idEquipo = equipo.id || equipo.id_equipo;
  let filasMantenimiento: FilaMantenimiento[] = [];
  let filasOrdenes: FilaOrden[] = [];

  try {
    const sb = getSupabase();
    if (sb) {
      // Filtro con valores entrecomillados y escapados; solo se incluyen los que existen
      const condiciones = [
        idEquipo ? `id_equipo.eq.${valorFiltroPostgrest(String(idEquipo))}` : null,
        equipo.codigo_qr ? `codigo_qr.eq.${valorFiltroPostgrest(equipo.codigo_qr)}` : null,
      ].filter(Boolean);

      if (condiciones.length > 0) {
        const { data, error } = await sb
          .from('mantenimiento')
          .select('*')
          .or(condiciones.join(','))
          .order('fecha', { ascending: false });
        if (!error && Array.isArray(data)) filasMantenimiento = data;
      }

      if (idEquipo) {
        const { data: ordenesData } = await sb
          .from('orden_servicio')
          .select('*, evidencia_fotografica(*)')
          .eq('id_equipo', idEquipo)
          .order('fecha_inicio', { ascending: false });
        if (Array.isArray(ordenesData)) filasOrdenes = ordenesData;
      }
    }
  } catch (err) {
    // Sin conexión o tabla inexistente: se continúa con el almacenamiento local
    registrarFallo('historialService.getHistorialEquipo', err);
  }

  return construirHistorial(equipo, filasMantenimiento, filasOrdenes, { firmarEvidencias: true });
}

/**
 * Historial de varios equipos con DOS consultas en total (antes eran dos por equipo, en
 * secuencia, más una firma de URL por foto). Lo usa el catálogo para el semáforo (R-07).
 * Devuelve un mapa por la misma clave que usa el catálogo (id, número de serie o QR).
 */
export async function getHistorialesEquipos(
  equipos: EquipoRef[]
): Promise<Record<string, MantenimientoRecord[]>> {
  const ids = equipos.map((e) => e.id || e.id_equipo).filter((x): x is string => !!x);
  const mantPorEquipo = new Map<string, FilaMantenimiento[]>();
  const ordPorEquipo = new Map<string, FilaOrden[]>();
  const agrupar = <T extends { id_equipo?: string }>(mapa: Map<string, T[]>, filas: T[]) => {
    for (const f of filas) {
      const arr = mapa.get(String(f.id_equipo)) || [];
      arr.push(f);
      mapa.set(String(f.id_equipo), arr);
    }
  };

  try {
    const sb = getSupabase();
    if (sb && ids.length > 0) {
      // Bloques de 100 ids para no exceder el largo de la URL
      for (let i = 0; i < ids.length; i += 100) {
        const bloque = ids.slice(i, i + 100);
        const [mant, ords] = await Promise.all([
          sb.from('mantenimiento').select('*').in('id_equipo', bloque).order('fecha', { ascending: false }),
          sb
            .from('orden_servicio')
            .select('*, evidencia_fotografica(id_evidencia)')
            .in('id_equipo', bloque)
            .order('fecha_inicio', { ascending: false }),
        ]);
        if (!mant.error && Array.isArray(mant.data)) agrupar(mantPorEquipo, mant.data);
        if (!ords.error && Array.isArray(ords.data)) agrupar(ordPorEquipo, ords.data);
      }
    }
  } catch (err) {
    registrarFallo('historialService.getHistorialesEquipos', err);
  }

  const resultado: Record<string, MantenimientoRecord[]> = {};
  await Promise.all(
    equipos.map(async (eq) => {
      const clave = eq.id || eq.id_equipo || eq.numero_serie || eq.codigo_qr || '';
      const idServidor = String(eq.id || eq.id_equipo || '');
      resultado[clave] = await construirHistorial(
        eq,
        mantPorEquipo.get(idServidor) || [],
        ordPorEquipo.get(idServidor) || [],
        { firmarEvidencias: false }
      );
    })
  );
  return resultado;
}

/**
 * Registra un nuevo mantenimiento para un equipo (HU7, HU8 y HU9).
 */
export async function agregarMantenimiento(
  nuevo: Omit<MantenimientoRecord, 'id'>
): Promise<MantenimientoRecord> {
  const evidencias =
    nuevo.evidencias && nuevo.evidencias.length > 0
      ? nuevo.evidencias
      : nuevo.id_orden
      ? obtenerBorradorEvidencias(nuevo.id_orden)
      : [];

  const ciclo: CicloMeses = nuevo.ciclo_meses && [3, 6, 12].includes(nuevo.ciclo_meses) ? nuevo.ciclo_meses : 6;
  let proximaStr = nuevo.proxima_fecha_mtto;
  if (!proximaStr) {
    try {
      const fechaBase = new Date((nuevo.fecha || fechaLocalISO()) + 'T12:00:00Z');
      proximaStr = calcularProximaFecha(fechaBase, ciclo).toISOString().substring(0, 10);
    } catch {
      proximaStr = calcularProximaFecha(fechaCalendarioLocal(), ciclo).toISOString().substring(0, 10);
    }
  }

  const record: MantenimientoRecord = {
    ...nuevo,
    id: `mant-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    ciclo_meses: ciclo,
    proxima_fecha_mtto: proximaStr,
    evidencias,
  };

  // Guardar en Supabase. supabase-js no lanza excepciones: se revisa `error` para que un
  // rechazo (RLS, red) no pase desapercibido. El registro queda marcado como pendiente.
  const sb = getSupabase();
  if (sb) {
    let errorSync: string | null = null;
    try {
      const fila: Record<string, unknown> = {
        id_equipo: record.id_equipo,
        codigo_qr: record.codigo_qr,
        numero_serie: record.numero_serie,
        fecha: record.fecha,
        subsistema: record.subsistema,
        diagnostico: record.diagnostico,
        causa_raiz: record.causa_raiz || '',
        tecnico: record.tecnico,
        tipo_intervencion: record.tipo_intervencion || 'preventiva',
        ciclo_meses: record.ciclo_meses,
        proxima_fecha_mtto: record.proxima_fecha_mtto,
        estado: record.estado || 'completado',
      };
      // Se guarda la orden de origen para no contar el mismo servicio dos veces (R-01)
      if (record.id_orden && esIdOrdenServidor(record.id_orden)) {
        fila.id_orden = record.id_orden;
      }
      let { error } = await sb.from('mantenimiento').insert([fila]);
      // Base de datos sin la columna id_orden (migración 04 pendiente): se reintenta sin ella
      if (error && error.code === 'PGRST204' && 'id_orden' in fila) {
        delete fila.id_orden;
        ({ error } = await sb.from('mantenimiento').insert([fila]));
      }
      // La orden ya tenía su registro: es un duplicado evitado, no un fallo
      if (error && error.code === '23505') error = null;
      if (error) errorSync = mensajeDeError(error, 'error desconocido');
    } catch (err) {
      errorSync = mensajeDeError(err, 'sin conexión');
    }
    record.sincronizado = errorSync === null;
    if (errorSync) {
      console.warn('[TechCare] Mantenimiento guardado solo en este teléfono:', errorSync);
    }
  }

  // Guardar en almacenamiento local (sin duplicar el registro de una misma orden)
  const current = getLocalRecords().filter((r) => !(record.id_orden && r.id_orden === record.id_orden));
  saveLocalRecords([record, ...current]);

  return record;
}

/**
 * HU9 — Escenario: Detección y alerta de fallas recurrentes por subsistema.
 * Detecta cuando un equipo registra 2 o más intervenciones correctivas previas en el mismo subsistema.
 */
export function analizarFallasRecurrentes(historial: MantenimientoRecord[]): AlertaFallaRecurrente[] {
  if (!historial || historial.length === 0) return [];

  const mapaSubsistemas = new Map<
    string,
    {
      nombreOriginal: string;
      count: number;
      causas: string[];
      ultimaFecha: string;
      ultimoTecnico: string;
    }
  >();

  // Un mismo servicio cuenta una sola vez aunque llegue duplicado (R-01)
  const unicos = new Map<string, MantenimientoRecord>();
  for (const r of historial) {
    const k = claveServicio(r);
    if (!unicos.has(k)) unicos.set(k, r);
  }

  // Ordenar del más reciente al más antiguo para tomar la fecha/técnico más reciente primero
  const ordenados = [...unicos.values()].sort(
    (a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime()
  );

  for (const item of ordenados) {
    if (item.tipo_intervencion !== 'correctiva') continue;
    const subNorm = (item.subsistema || 'General').trim().toLowerCase();
    const existente = mapaSubsistemas.get(subNorm);
    const causaLimpia = (item.causa_raiz || '').trim();

    if (!existente) {
      mapaSubsistemas.set(subNorm, {
        nombreOriginal: item.subsistema || 'General',
        count: 1,
        causas: causaLimpia ? [causaLimpia] : [],
        ultimaFecha: item.fecha,
        ultimoTecnico: item.tecnico || 'Ingeniero de Soporte',
      });
    } else {
      existente.count += 1;
      if (causaLimpia && !existente.causas.includes(causaLimpia)) {
        existente.causas.push(causaLimpia);
      }
    }
  }

  const alertas: AlertaFallaRecurrente[] = [];
  for (const [, info] of mapaSubsistemas.entries()) {
    if (info.count >= 2) {
      alertas.push({
        subsistema: info.nombreOriginal,
        totalIncidencias: info.count,
        causasRaizPrevias:
          info.causas.length > 0
            ? info.causas
            : ['Reincidencia reportada en bitácora correctiva sin causa raíz detallada'],
        ultimaFecha: info.ultimaFecha,
        ultimoTecnico: info.ultimoTecnico,
        sugerenciaRevision: obtenerSugerenciaPorSubsistema(info.nombreOriginal),
      });
    }
  }

  return alertas.sort((a, b) => b.totalIncidencias - a.totalIncidencias);
}

/**
 * HU9 — Escenario: Registro de causa raíz y actualización de métricas de fiabilidad del equipo.
 */
export function calcularMetricasFiabilidad(historial: MantenimientoRecord[]): MetricasFiabilidadEquipo {
  if (!historial || historial.length === 0) {
    return {
      totalIntervenciones: 0,
      preventivas: 0,
      correctivas: 0,
      indiceFiabilidad: 100,
      ultimoIngeniero: TECNICO_NO_REGISTRADO,
      ultimaFechaServicio: null,
      subsistemaMasCritico: null,
      alertasRecurrentes: [],
    };
  }

  const ordenados = [...historial].sort(
    (a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime()
  );

  const preventivas = ordenados.filter((r) => r.tipo_intervencion !== 'correctiva').length;
  const correctivas = ordenados.filter((r) => r.tipo_intervencion === 'correctiva').length;
  const alertasRecurrentes = analizarFallasRecurrentes(ordenados);

  // Índice de fiabilidad: 100 base, penaliza fallas correctivas y reincidencias por subsistema, bonifica preventivos recientes
  const penalizacionCorrectivas = correctivas * 12;
  const penalizacionRecurrentes = alertasRecurrentes.length * 15;
  const bonificacionPreventivas = Math.min(10, preventivas * 2);
  const indiceFiabilidad = Math.max(
    15,
    Math.min(100, 100 - penalizacionCorrectivas - penalizacionRecurrentes + bonificacionPreventivas)
  );

  return {
    totalIntervenciones: ordenados.length,
    preventivas,
    correctivas,
    indiceFiabilidad,
    ultimoIngeniero: ordenados[0]?.tecnico || TECNICO_NO_REGISTRADO,
    ultimaFechaServicio: ordenados[0]?.fecha || null,
    subsistemaMasCritico: alertasRecurrentes[0]?.subsistema || null,
    alertasRecurrentes,
  };
}

/**
 * Obtiene o guarda el ciclo configurado de un equipo (3, 6 o 12 meses).
 */
export function obtenerCicloEquipo(claveEquipo: string): CicloMeses {
  try {
    if (typeof localStorage === 'undefined') {
      return memoryCiclos[claveEquipo] || 6;
    }
    const raw = localStorage.getItem(CICLO_EQUIPO_KEY);
    if (!raw) return 6;
    const map = JSON.parse(raw) as Record<string, CicloMeses>;
    const val = map[claveEquipo];
    return val && [3, 6, 12].includes(val) ? val : 6;
  } catch {
    return 6;
  }
}

export function guardarCicloEquipo(claveEquipo: string, ciclo: CicloMeses): void {
  memoryCiclos[claveEquipo] = ciclo;
  try {
    if (typeof localStorage === 'undefined') return;
    const raw = localStorage.getItem(CICLO_EQUIPO_KEY);
    const map = raw ? JSON.parse(raw) : {};
    map[claveEquipo] = ciclo;
    localStorage.setItem(CICLO_EQUIPO_KEY, JSON.stringify(map));
  } catch (err) {
    // Ignorar
    registrarFallo('historialService.guardarCicloEquipo', err);
  }
}

/**
 * Obtiene o establece el estado manual de demostración para el semáforo de un equipo,
 * conservando intacto el cálculo de la próxima fecha de mantenimiento.
 */
export function obtenerOverrideSemaforo(claveEquipo: string): EstadoSemaforo | null {
  try {
    if (typeof localStorage === 'undefined') {
      return memoryOverrides[claveEquipo] || null;
    }
    const raw = localStorage.getItem(SEMAFORO_OVERRIDE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, EstadoSemaforo>;
    return map[claveEquipo] || null;
  } catch {
    return null;
  }
}

/**
 * Elimina todos los ajustes manuales del semáforo guardados en este teléfono.
 */
export function limpiarOverridesSemaforo(): void {
  for (const k of Object.keys(memoryOverrides)) delete memoryOverrides[k];
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(SEMAFORO_OVERRIDE_KEY);
  } catch (err) {
    // Ignorar
    registrarFallo('historialService.limpiarOverridesSemaforo', err);
  }
}

export function establecerOverrideSemaforo(
  claveEquipo: string,
  estado: EstadoSemaforo | null
): void {
  if (estado === null) {
    delete memoryOverrides[claveEquipo];
  } else {
    memoryOverrides[claveEquipo] = estado;
  }

  try {
    if (typeof localStorage === 'undefined') return;
    const raw = localStorage.getItem(SEMAFORO_OVERRIDE_KEY);
    const map = raw ? JSON.parse(raw) : {};
    if (estado === null) {
      delete map[claveEquipo];
    } else {
      map[claveEquipo] = estado;
    }
    localStorage.setItem(SEMAFORO_OVERRIDE_KEY, JSON.stringify(map));
  } catch (err) {
    // Ignorar
    registrarFallo('historialService.establecerOverrideSemaforo', err);
  }
}

/**
 * Calcula el resumen completo de programación y semáforo para un equipo (HU7 y HU8).
 */
/** Ajustes del administrador guardados en la fila de `equipo` (migración 04). */
export interface AjustesEquipoServidor {
  ciclo_meses?: number | null;
  ciclo_actualizado_en?: string | null;
  semaforo_manual?: EstadoSemaforo | null;
}

export function calcularResumenSemaforoEquipo(
  equipo: { id?: string; id_equipo?: string; numero_serie?: string; codigo_qr?: string } & AjustesEquipoServidor,
  historial: MantenimientoRecord[],
  hoy: Date = fechaCalendarioLocal()
): ResumenSemaforoEquipo {
  const clave = equipo.id || equipo.id_equipo || equipo.numero_serie || equipo.codigo_qr || 'default';
  const ordenados = [...(historial || [])].sort(
    (a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime()
  );

  const ultimo = ordenados[0];
  // Sin historial, el ciclo se cuenta desde hoy en lugar de usar una fecha inventada.
  const ultimaFechaStr = ultimo?.fecha || hoy.toISOString().substring(0, 10);
  const ultimoIngeniero = ultimo?.tecnico || TECNICO_NO_REGISTRADO;

  // Ajustes del servidor (R-08): si la fila del equipo trae las columnas de la migración 04,
  // son la única fuente; si no, se usa el respaldo del teléfono (comportamiento anterior).
  const ajustesEnServidor = 'semaforo_manual' in equipo || 'ciclo_meses' in equipo;
  let cicloMeses: CicloMeses;
  if (ajustesEnServidor) {
    const cicloAdmin = [3, 6, 12].includes(Number(equipo.ciclo_meses)) ? (Number(equipo.ciclo_meses) as CicloMeses) : null;
    const fechaAjuste = equipo.ciclo_actualizado_en ? fechaLocalISO(new Date(equipo.ciclo_actualizado_en)) : '';
    // El cambio más reciente manda: el ciclo del administrador o el del último servicio
    cicloMeses = cicloAdmin && (!ultimo || fechaAjuste >= ultimo.fecha) ? cicloAdmin : ultimo?.ciclo_meses || cicloAdmin || 6;
  } else {
    cicloMeses = obtenerCicloEquipo(clave) || ultimo?.ciclo_meses || 6;
  }

  let proximaDate: Date;
  try {
    const fechaBase = new Date(ultimaFechaStr + 'T12:00:00Z');
    proximaDate = calcularProximaFecha(fechaBase, cicloMeses);
  } catch {
    proximaDate = calcularProximaFecha(hoy, cicloMeses);
  }

  const proximaFecha = proximaDate.toISOString().substring(0, 10);
  const estadoCalculado = calcularSemaforo(proximaDate, hoy);

  const objetivoUTC = Date.UTC(
    proximaDate.getUTCFullYear(),
    proximaDate.getUTCMonth(),
    proximaDate.getUTCDate()
  );
  const hoyUTC = Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth(), hoy.getUTCDate());
  const diasRestantes = Math.round((objetivoUTC - hoyUTC) / 86_400_000);

  const override = ajustesEnServidor ? equipo.semaforo_manual || null : obtenerOverrideSemaforo(clave);

  return {
    estadoSemaforo: override || estadoCalculado,
    esManual: override !== null,
    proximaFecha,
    diasRestantes,
    cicloMeses,
    ultimoIngeniero,
    ultimoIdTecnico: ultimo?.id_tecnico,
    ultimaFechaServicio: ultimaFechaStr,
  };
}

/**
 * Guarda en el servidor un ajuste del administrador (ciclo o semáforo manual) para que
 * todos los teléfonos vean lo mismo (R-08). También se guarda en el teléfono como respaldo.
 * Devuelve los valores aplicados en el servidor, o un mensaje de error.
 */
export async function guardarAjusteEquipo(
  equipo: { id?: string; id_equipo?: string; numero_serie?: string; codigo_qr?: string },
  cambios: { ciclo_meses?: CicloMeses; semaforo_manual?: EstadoSemaforo | null }
): Promise<{ aplicados: AjustesEquipoServidor | null; error: string | null }> {
  const clave = equipo.id || equipo.id_equipo || equipo.numero_serie || equipo.codigo_qr || 'default';
  if (cambios.ciclo_meses) guardarCicloEquipo(clave, cambios.ciclo_meses);
  if (cambios.semaforo_manual !== undefined) establecerOverrideSemaforo(clave, cambios.semaforo_manual);

  const sb = getSupabase();
  if (!sb) return { aplicados: null, error: null };

  const fila: AjustesEquipoServidor = {};
  if (cambios.ciclo_meses) {
    fila.ciclo_meses = cambios.ciclo_meses;
    fila.ciclo_actualizado_en = new Date().toISOString();
  }
  if (cambios.semaforo_manual !== undefined) fila.semaforo_manual = cambios.semaforo_manual;

  const { columna, valor } = llaveEquipo(equipo);
  try {
    const { data, error } = await sb.from('equipo').update(fila).eq(columna, valor).select();
    if (error) {
      // Columnas inexistentes: la migración 04 no se ha aplicado; queda el respaldo local
      if (error.code === 'PGRST204') return { aplicados: null, error: null };
      return { aplicados: null, error: mensajeErrorSupabase(error, 'ajustar el semáforo') };
    }
    if (!Array.isArray(data) || data.length === 0) {
      return { aplicados: null, error: 'No tienes permiso para ajustar el semáforo de este equipo.' };
    }
    return { aplicados: fila, error: null };
  } catch (err) {
    return { aplicados: null, error: mensajeErrorSupabase(err, 'ajustar el semáforo') };
  }
}
