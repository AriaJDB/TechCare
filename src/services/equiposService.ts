/**
 * Servicio de Equipos (HU2 / HU3) — capa de lógica de negocio y acceso a datos.
 *
 * Antes, `EquiposCatalog`, `RegisterEquipmentScreen` y `QRScannerScreen` consultaban Supabase
 * directamente desde la interfaz, saltándose la arquitectura en capas definida en el documento
 * preliminar (presentación → lógica de negocio → datos). Ahora toda operación sobre la tabla
 * `equipo` pasa por este módulo y los componentes solo muestran resultados.
 *
 * Las funciones devuelven `{ data, error }` (mismo contrato que Supabase) para que la interfaz
 * siga traduciendo los errores con `mensajeErrorSupabase` sin cambios de comportamiento.
 */
import type { Equipo } from '../types/domain';
import { obtenerClienteSupabase } from './supabaseRef';
import { llaveEquipo } from '../utils/equipo';
import { escaparPatronLike } from '../utils/filtrosSupabase';

export interface DatosEquipo {
  tipo: string;
  serie: string;
  procesador: string;
  ram: string;
  almacenamiento: string;
}

export interface ResultadoEquipos<T> {
  data: T | null;
  error: unknown;
}

const TABLA = 'equipo';
const SIN_CLIENTE = { message: 'No hay conexión con el servidor de datos.' };

function cliente() {
  return obtenerClienteSupabase();
}

/** Limpia los campos y devuelve el primer error de validación, o `null` si son válidos. */
export function validarDatosEquipo(datos: DatosEquipo): string | null {
  const campos = [datos.tipo, datos.serie, datos.procesador, datos.ram, datos.almacenamiento];
  if (campos.some((c) => !c || !c.trim())) return 'Completa todos los campos obligatorios.';
  if (datos.serie.trim().length > 100) return 'El número de serie no puede exceder 100 caracteres.';
  return null;
}

/** Código único que se imprime en la etiqueta QR del equipo. */
export function generarCodigoQr(serie: string, ahora: number = Date.now()): string {
  return `TECHCARE-${serie.trim()}-${ahora}`;
}

function aFila(datos: DatosEquipo) {
  return {
    tipo_dispositivo: datos.tipo.trim().toLowerCase(),
    numero_serie: datos.serie.trim(),
    procesador: datos.procesador.trim(),
    ram: datos.ram.trim(),
    almacenamiento: datos.almacenamiento.trim(),
  };
}

/** Consulta (SELECT): catálogo completo, del más reciente al más antiguo. */
export async function listarEquipos(): Promise<ResultadoEquipos<Equipo[]>> {
  const sb = cliente();
  if (!sb) return { data: null, error: SIN_CLIENTE };
  const { data, error } = await sb.from(TABLA).select('*').order('created_at', { ascending: false });
  return { data: (data as Equipo[] | null) ?? null, error };
}

/** Registro (INSERT): alta de un equipo con su código QR. Solo administradores (RLS). */
export async function registrarEquipo(
  datos: DatosEquipo,
  idUsuario: string,
  codigoQr: string = generarCodigoQr(datos.serie)
): Promise<ResultadoEquipos<{ codigoQr: string }>> {
  const sb = cliente();
  if (!sb) return { data: null, error: SIN_CLIENTE };
  const { error } = await sb
    .from(TABLA)
    .insert([{ ...aFila(datos), codigo_qr: codigoQr, id_usuario_registro: idUsuario }]);
  return { data: error ? null : { codigoQr }, error };
}

/** Actualización (UPDATE) de los datos técnicos de un equipo existente. */
export async function actualizarEquipo(
  equipo: { id?: string; id_equipo?: string },
  datos: DatosEquipo
): Promise<ResultadoEquipos<true>> {
  const sb = cliente();
  if (!sb) return { data: null, error: SIN_CLIENTE };
  const { columna, valor } = llaveEquipo(equipo);
  const { error } = await sb.from(TABLA).update(aFila(datos)).eq(columna, valor);
  return { data: error ? null : true, error };
}

/** Eliminación (DELETE) de un equipo. Solo administradores (RLS). */
export async function eliminarEquipo(
  equipo: { id?: string; id_equipo?: string }
): Promise<ResultadoEquipos<true>> {
  const sb = cliente();
  if (!sb) return { data: null, error: SIN_CLIENTE };
  const { columna, valor } = llaveEquipo(equipo);
  const { error } = await sb.from(TABLA).delete().eq(columna, valor);
  return { data: error ? null : true, error };
}

/**
 * Busca un equipo por el texto leído del QR: primero por `codigo_qr` exacto y, si no existe,
 * por número de serie. Ambas consultas son parametrizadas: el texto escaneado nunca se
 * concatena en el filtro, así comillas, comas o comodines (% _) no alteran la búsqueda.
 */
export async function buscarEquipoPorCodigo(codigo: string): Promise<ResultadoEquipos<Equipo>> {
  const sb = cliente();
  if (!sb) return { data: null, error: SIN_CLIENTE };
  const limpio = codigo.trim();
  if (!limpio) return { data: null, error: null };

  let { data, error } = await sb.from(TABLA).select('*').eq('codigo_qr', limpio).limit(1).maybeSingle();
  if (!error && !data) {
    ({ data, error } = await sb
      .from(TABLA)
      .select('*')
      .ilike('numero_serie', escaparPatronLike(limpio))
      .limit(1)
      .maybeSingle());
  }
  return { data: (data as Equipo | null) ?? null, error };
}
