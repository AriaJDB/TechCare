import { obtenerClienteSupabase as getSupabase } from './supabaseRef';
import { registrarFallo, mensajeDeError } from '../utils/errores';

export const BUCKET_EVIDENCIAS = 'evidencias-servicio';
export const COMPRESION_UMBRAL_BYTES = 512 * 1024; // 512 KB
export const MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB

export const MIME_PERMITIDOS = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
export const EXTENSIONES_PERMITIDAS = ['.jpg', '.jpeg', '.png', '.webp'];

export const ETAPAS_CATALOGO = ['antes', 'proceso', 'despues'] as const;
export type EtapaEvidencia = (typeof ETAPAS_CATALOGO)[number];

export interface EtapaConfig {
  titulo: string;
  subtitulo: string;
  icono: string;
  color: string;
  bgClay: string;
}

export const ETAPAS_INFO: Record<EtapaEvidencia, EtapaConfig> = {
  antes: {
    titulo: '1. Antes del Servicio',
    subtitulo: 'Estado inicial del equipo (polvo, pasta seca, diagnóstico)',
    icono: '📸',
    color: '#d97706',
    bgClay: 'linear-gradient(145deg, #fef3c7 0%, #fde68a 100%)',
  },
  proceso: {
    titulo: '2. Durante el Proceso',
    subtitulo: 'Intervención técnica (limpieza interna, cambio térmico)',
    icono: '🔧',
    color: '#2563eb',
    bgClay: 'linear-gradient(145deg, #dbeafe 0%, #bfdbfe 100%)',
  },
  despues: {
    titulo: '3. Después del Servicio',
    subtitulo: 'Equipo ensamblado, limpio y verificado',
    icono: '✨',
    color: '#059669',
    bgClay: 'linear-gradient(145deg, #d1fae5 0%, #a7f3d0 100%)',
  },
};

export interface EvidenciaItem {
  id_evidencia: string;
  id_orden: string;
  id_equipo?: string;
  url_imagen: string;
  signed_url?: string;
  etapa: EtapaEvidencia;
  fecha_carga?: string;
  comprimida?: boolean;
  peso_original_kb?: number;
  peso_final_kb?: number;
}

export interface ValidacionFotoResult {
  valido: boolean;
  error?: string;
  requiereCompresion: boolean;
}

const STORAGE_PREFIX_ORDEN = 'techcare_evidencias_orden_';
const STORAGE_PREFIX_EQUIPO = 'techcare_evidencias_equipo_';
const memoryStore = new Map<string, string>();

function safeGetItem(key: string): string | null {
  // La copia en memoria de esta sesión conserva las vistas previas completas.
  const enMemoria = memoryStore.get(key);
  if (enMemoria !== undefined) return enMemoria;
  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(key);
    }
  } catch (err) {
    // Modo privado o sin permisos
    registrarFallo('evidenciasService: Modo privado o sin permisos', err);
  }
  return memoryStore.get(key) ?? null;
}

/**
 * Las fotos en Base64 (data:) pesan cientos de KB y localStorage solo admite unos 5 MB:
 * con pocas fotos se llenaba y las escrituras fallaban en silencio. En el almacenamiento
 * persistente solo se guardan las rutas; la imagen se recupera con una URL firmada.
 */
function sinImagenesEmbebidas(items: EvidenciaItem[]): EvidenciaItem[] {
  return items.map((it) => ({
    ...it,
    signed_url: it.signed_url?.startsWith('data:') ? undefined : it.signed_url,
    url_imagen: it.url_imagen?.startsWith('data:') ? '' : it.url_imagen,
  }));
}

function guardarListaEvidencias(key: string, items: EvidenciaItem[]): void {
  memoryStore.set(key, JSON.stringify(items));
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, JSON.stringify(sinImagenesEmbebidas(items)));
    }
  } catch (err) {
    console.warn('[TechCare] No se pudo guardar el borrador de evidencias en el teléfono:', err);
  }
}

function syncGlobalCache(idOrden: string, items: EvidenciaItem[], idEquipo?: string): void {
  const g = globalThis as any;
  if (!g.__techcare_evidencias_por_orden) g.__techcare_evidencias_por_orden = {};
  if (!g.__techcare_evidencias_por_equipo) g.__techcare_evidencias_por_equipo = {};

  g.__techcare_evidencias_por_orden[idOrden] = items;
  if (idEquipo) {
    const prev = g.__techcare_evidencias_por_equipo[idEquipo] || [];
    g.__techcare_evidencias_por_equipo[idEquipo] = [...items, ...prev.filter((it: EvidenciaItem) => it.id_orden !== idOrden)];
  }
}

export function validarArchivoFoto(file?: File | Blob | null): ValidacionFotoResult {
  if (!file) {
    return {
      valido: false,
      error: 'No se seleccionó ningún archivo de imagen.',
      requiereCompresion: false,
    };
  }

  const tipo = (file.type || '').toLowerCase().trim();
  const nombre = ((file as Partial<File>).name || '').toLowerCase().trim();
  const tieneExtPermitida = EXTENSIONES_PERMITIDAS.some((ext) => nombre.endsWith(ext));

  if (!MIME_PERMITIDOS.includes(tipo) || (!tieneExtPermitida && nombre.includes('.'))) {
    return {
      valido: false,
      error: `Archivo rechazado: el formato "${tipo || nombre.split('.').pop() || 'desconocido'}" no está permitido. Solo se aceptan fotografías en formato JPG, PNG o WEBP.`,
      requiereCompresion: false,
    };
  }

  if (file.size <= 0) {
    return {
      valido: false,
      error: 'El archivo seleccionado está vacío o dañado.',
      requiereCompresion: false,
    };
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    return {
      valido: false,
      error: 'El archivo excede el límite máximo de 20 MB.',
      requiereCompresion: false,
    };
  }

  return {
    valido: true,
    requiereCompresion: file.size > COMPRESION_UMBRAL_BYTES,
  };
}

export async function comprimirImagen(
  file: File | Blob,
  maxDimension = 1280,
  calidad = 0.72
): Promise<{ blob: Blob; dataUrl: string; comprimida: boolean; pesoOriginalKb: number; pesoFinalKb: number }> {
  const pesoOriginalKb = Math.max(1, Math.round(file.size / 1024));
  const necesitaCompresion = file.size > COMPRESION_UMBRAL_BYTES;

  if (
    typeof window !== 'undefined' &&
    typeof document !== 'undefined' &&
    typeof Image !== 'undefined' &&
    file instanceof Blob &&
    typeof FileReader !== 'undefined'
  ) {
    try {
      const dataUrlLeida = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = () => reject(new Error('Error leyendo imagen'));
        reader.readAsDataURL(file);
      });

      if (!necesitaCompresion) {
        return {
          blob: file,
          dataUrl: dataUrlLeida,
          comprimida: false,
          pesoOriginalKb,
          pesoFinalKb: pesoOriginalKb,
        };
      }

      return await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          let ancho = img.width || 1280;
          let alto = img.height || 960;

          if (ancho > maxDimension) {
            alto = Math.round((alto * maxDimension) / ancho);
            ancho = maxDimension;
          }

          const canvas = document.createElement('canvas');
          canvas.width = ancho;
          canvas.height = alto;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Contexto 2D no disponible'));
            return;
          }

          ctx.drawImage(img, 0, 0, ancho, alto);
          const dataUrlComprimida = canvas.toDataURL('image/jpeg', calidad);

          const byteString = atob(dataUrlComprimida.split(',')[1] || '');
          const ab = new ArrayBuffer(byteString.length);
          const ia = new Uint8Array(ab);
          for (let i = 0; i < byteString.length; i++) {
            ia[i] = byteString.charCodeAt(i);
          }

          const blobComprimido = new Blob([ab], { type: 'image/jpeg' });

          // Si la "compresión" no reduce el peso, se conserva la foto original.
          if (blobComprimido.size >= file.size) {
            resolve({
              blob: file,
              dataUrl: dataUrlLeida,
              comprimida: false,
              pesoOriginalKb,
              pesoFinalKb: pesoOriginalKb,
            });
            return;
          }

          // Peso real medido del archivo resultante (sin ajustes cosméticos).
          const pesoFinalKb = Math.max(1, Math.round(blobComprimido.size / 1024));

          resolve({
            blob: blobComprimido,
            dataUrl: dataUrlComprimida,
            comprimida: true,
            pesoOriginalKb,
            pesoFinalKb,
          });
        };
        img.onerror = () => reject(new Error('No se pudo decodificar la imagen'));
        img.src = dataUrlLeida;
      });
    } catch (err) {
      // Si Canvas falla, se sube la foto original (ver abajo)
      registrarFallo('evidenciasService: Si Canvas falla, se sube la foto original (ver abajo)', err);
    }
  }

  // Sin Canvas disponible (o si falló), se conserva la fotografía ORIGINAL sin comprimir.
  // Nunca se sustituye por datos de relleno ni se reportan pesos estimados.
  let dataUrlOriginal: string = (file as Blob & { dataUrl?: string }).dataUrl || '';
  if (!dataUrlOriginal && typeof FileReader !== 'undefined') {
    try {
      dataUrlOriginal = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = () => reject(new Error('Error leyendo imagen'));
        reader.readAsDataURL(file);
      });
    } catch {
      dataUrlOriginal = '';
    }
  }
  return {
    blob: file,
    dataUrl: dataUrlOriginal,
    comprimida: false,
    pesoOriginalKb,
    pesoFinalKb: pesoOriginalKb,
  };
}

export function obtenerBorradorEvidencias(idOrden: string): EvidenciaItem[] {
  const json = safeGetItem(`${STORAGE_PREFIX_ORDEN}${idOrden}`);
  if (json) {
    try {
      return JSON.parse(json);
    } catch {
      return [];
    }
  }
  return [];
}

export function guardarBorradorEvidencias(
  idOrden: string,
  evidencias: EvidenciaItem[],
  idEquipo?: string
): void {
  guardarListaEvidencias(`${STORAGE_PREFIX_ORDEN}${idOrden}`, evidencias);
  if (idEquipo) {
    const previas = obtenerEvidenciasPorEquipoLocal(idEquipo).filter((e) => e.id_orden !== idOrden);
    guardarListaEvidencias(`${STORAGE_PREFIX_EQUIPO}${idEquipo}`, [...evidencias, ...previas]);
  }
  syncGlobalCache(idOrden, evidencias, idEquipo);
}

export function obtenerEvidenciasPorEquipoLocal(idEquipo?: string): EvidenciaItem[] {
  if (!idEquipo) return [];
  const json = safeGetItem(`${STORAGE_PREFIX_EQUIPO}${idEquipo}`);
  if (json) {
    try {
      return JSON.parse(json);
    } catch {
      return [];
    }
  }
  return [];
}

export async function obtenerSignedUrlSegura(path: string): Promise<string> {
  if (!path) return '';
  if (path.startsWith('data:') || path.startsWith('http')) return path;

  try {
    const sb = getSupabase();
    const st = sb?.storage;
    if (st && typeof st.from === 'function') {
      const { data, error } = await st.from(BUCKET_EVIDENCIAS).createSignedUrl(path, 3600);
      if (!error && data?.signedUrl) {
        return data.signedUrl;
      }
    }
  } catch (err) {
    // Usar path como fallback
    registrarFallo('evidenciasService: Usar path como fallback', err);
  }
  return path;
}

export async function obtenerEvidencias(idOrden: string): Promise<EvidenciaItem[]> {
  if (!idOrden) return [];
  const locales = obtenerBorradorEvidencias(idOrden);

  try {
    const sb = getSupabase();
    if (sb) {
      const { data, error } = await sb
        .from('evidencia_fotografica')
        .select('*')
        .eq('id_orden', idOrden)
        .order('fecha_carga', { ascending: true });

      if (!error && data && data.length > 0) {
        const mapeadas: EvidenciaItem[] = await Promise.all(
          data.map(async (row: any) => {
            const matchLocal = locales.find(
              (l) => l.id_evidencia === row.id_evidencia || l.etapa === row.etapa
            );
            const signed = await obtenerSignedUrlSegura(row.url_imagen);
            return {
              ...row,
              signed_url: signed && !signed.startsWith(`${idOrden}/`) ? signed : matchLocal?.signed_url || signed,
              comprimida: matchLocal?.comprimida,
              peso_original_kb: matchLocal?.peso_original_kb,
              peso_final_kb: matchLocal?.peso_final_kb,
            };
          })
        );
        guardarBorradorEvidencias(idOrden, mapeadas);
        return mapeadas;
      }
    }
  } catch (err) {
    // Si falla Supabase, devolver caché local
    registrarFallo('evidenciasService: Si falla Supabase, devolver caché local', err);
  }
  return locales;
}

export async function adjuntarEvidencia(params: {
  idOrden: string;
  idEquipo?: string;
  etapa: EtapaEvidencia;
  file: File | Blob;
  evidenciasActuales?: EvidenciaItem[];
}): Promise<EvidenciaItem> {
  const { idOrden, idEquipo, etapa, file, evidenciasActuales } = params;

  if (!idOrden) {
    throw new Error('Se requiere una orden de servicio activa para adjuntar fotografías.');
  }

  if (!ETAPAS_CATALOGO.includes(etapa)) {
    throw new Error(`La etapa "${etapa}" no es válida. Use: antes, proceso o despues.`);
  }

  const validacion = validarArchivoFoto(file);
  if (!validacion.valido) {
    throw new Error(validacion.error || 'Archivo de imagen no válido.');
  }

  const actuales = evidenciasActuales === undefined ? await obtenerEvidencias(idOrden) : evidenciasActuales;
  const yaExisteEtapa = actuales.some((e) => e.etapa === etapa);

  if (actuales.length >= 3 && !yaExisteEtapa) {
    throw new Error(
      'Límite alcanzado: solo se permiten hasta 3 fotografías por orden de servicio (antes, proceso y después).'
    );
  }

  const comp = await comprimirImagen(file);
  const timestamp = Date.now();
  const filePath = `${idOrden}/${etapa}_${timestamp}.jpg`;
  let publicOrSignedUrl = comp.dataUrl;
  let nuevoRegistro: EvidenciaItem | null = null;
  const sb = getSupabase();

  // Sin cliente de Supabase (modo sin conexión / pruebas) la foto solo se guarda localmente.
  // Con cliente, cualquier fallo se informa al usuario en lugar de simular éxito:
  // supabase-js no lanza excepciones, devuelve `{ error }`, así que se revisa cada respuesta.
  if (sb) {
    const bucket = sb.storage?.from?.(BUCKET_EVIDENCIAS);
    if (!bucket || typeof bucket.upload !== 'function') {
      throw new Error('El almacenamiento de evidencias no está disponible. Intenta de nuevo.');
    }

    let uploadError: any;
    try {
      ({ error: uploadError } = await bucket.upload(filePath, comp.blob, {
        contentType: 'image/jpeg',
        upsert: true,
      }));
    } catch (err) {
      uploadError = err;
    }
    if (uploadError) {
      throw new Error(
        `No se pudo subir la fotografía al servidor (${uploadError.message || 'sin conexión'}). Intenta de nuevo.`
      );
    }

    if (typeof bucket.createSignedUrl === 'function') {
      const { data: signData } = await bucket.createSignedUrl(filePath, 3600);
      if (signData?.signedUrl) {
        publicOrSignedUrl = signData.signedUrl;
      }
    }

    // Si ya había foto en esta etapa se ACTUALIZA el registro (operación atómica) en lugar
    // de borrar e insertar: así nunca se pierde la foto anterior si algo falla a la mitad.
    const existente = yaExisteEtapa ? actuales.find((e) => e.etapa === etapa) : undefined;
    const esRegistroServidor = existente && !existente.id_evidencia.startsWith('ev-');
    const consulta = esRegistroServidor
      ? sb
          .from('evidencia_fotografica')
          .update({ url_imagen: filePath, fecha_carga: new Date().toISOString() })
          .eq('id_evidencia', existente!.id_evidencia)
      : sb.from('evidencia_fotografica').insert([{ id_orden: idOrden, url_imagen: filePath, etapa }]);

    let dbData: any;
    let dbError: any;
    try {
      ({ data: dbData, error: dbError } = await consulta.select().single());
    } catch (err) {
      dbError = err;
    }

    if (dbError || !dbData) {
      // Revertir la subida para no dejar archivos huérfanos en Storage.
      try {
        await bucket.remove?.([filePath]);
      } catch (err) {
        // Si tampoco se puede borrar, el archivo queda sin registro pero no se pierde nada.
        registrarFallo('evidenciasService.adjuntarEvidencia', err);
      }
      throw new Error(
        `La fotografía se subió pero no se pudo registrar en la orden (${dbError?.message || 'sin permiso'}). Intenta de nuevo.`
      );
    }

    // La foto anterior de la etapa ya no está referenciada: se elimina de Storage.
    if (existente?.url_imagen && existente.url_imagen !== filePath && !existente.url_imagen.startsWith('data:')) {
      try {
        await bucket.remove?.([existente.url_imagen]);
      } catch (err) {
        // No crítico: el registro ya apunta a la foto nueva.
        registrarFallo('evidenciasService: No crítico: el registro ya apunta a la foto nueva.', err);
      }
    }

    nuevoRegistro = {
      id_evidencia: dbData.id_evidencia || `ev-${timestamp}`,
      id_orden: idOrden,
      id_equipo: idEquipo,
      url_imagen: dbData.url_imagen || filePath,
      signed_url: publicOrSignedUrl,
      etapa: dbData.etapa || etapa,
      fecha_carga: dbData.fecha_carga || new Date().toISOString(),
      comprimida: comp.comprimida,
      peso_original_kb: comp.pesoOriginalKb,
      peso_final_kb: comp.pesoFinalKb,
    };
  }

  const itemFinal: EvidenciaItem = nuevoRegistro || {
    id_evidencia: `ev-${timestamp}-${Math.floor(Math.random() * 1000)}`,
    id_orden: idOrden,
    id_equipo: idEquipo,
    url_imagen: filePath,
    signed_url: publicOrSignedUrl,
    etapa,
    fecha_carga: new Date().toISOString(),
    comprimida: comp.comprimida,
    peso_original_kb: comp.pesoOriginalKb,
    peso_final_kb: comp.pesoFinalKb,
  };

  const actualizadas = [...actuales.filter((e) => e.etapa !== etapa), itemFinal].sort(
    (a, b) => ETAPAS_CATALOGO.indexOf(a.etapa) - ETAPAS_CATALOGO.indexOf(b.etapa)
  );

  guardarBorradorEvidencias(idOrden, actualizadas, idEquipo);
  return itemFinal;
}

export async function eliminarEvidencia(
  idEvidencia: string,
  idOrden: string,
  urlImagen?: string,
  idEquipo?: string
): Promise<void> {
  const sb = getSupabase();
  if (sb) {
    // Primero se borra el registro: si el servidor lo rechaza (orden cerrada, sin permiso),
    // la foto se conserva y se informa el motivo.
    let mensaje: string | null = null;
    if (!idEvidencia.startsWith('ev-')) {
      try {
        const { data, error } = await sb
          .from('evidencia_fotografica')
          .delete()
          .eq('id_evidencia', idEvidencia)
          .select('id_evidencia');
        if (error) mensaje = error.message;
        else if (Array.isArray(data) && data.length === 0) {
          mensaje = 'no tienes permiso o la orden ya está cerrada';
        }
      } catch (err) {
        mensaje = mensajeDeError(err, 'sin conexión');
      }
    }
    if (mensaje) {
      throw new Error(`No se pudo eliminar la fotografía (${mensaje}).`);
    }

    if (urlImagen && !urlImagen.startsWith('data:')) {
      try {
        await sb.storage?.from?.(BUCKET_EVIDENCIAS)?.remove?.([urlImagen]);
      } catch (err) {
        // El registro ya no existe; un archivo huérfano no afecta la trazabilidad.
        registrarFallo('evidenciasService.eliminarEvidencia', err);
      }
    }
  }

  const restantes = obtenerBorradorEvidencias(idOrden).filter((e) => e.id_evidencia !== idEvidencia);
  guardarBorradorEvidencias(idOrden, restantes, idEquipo);
}

export async function capturarFotoNativa(): Promise<File | null> {
  try {
    const { Camera, CameraResultType, CameraSource } = await import('@capacitor/camera');
    const photo = await Camera.getPhoto({
      quality: 80,
      allowEditing: false,
      resultType: CameraResultType.DataUrl,
      source: CameraSource.Prompt,
      width: 1280,
      promptLabelHeader: 'Evidencia Fotográfica TechCare',
      promptLabelPhoto: 'Elegir de la galería',
      promptLabelPicture: 'Tomar fotografía',
    });

    if (photo.dataUrl) {
      const res = await fetch(photo.dataUrl);
      const blob = await res.blob();
      return new File([blob], `evidencia_${Date.now()}.jpg`, { type: 'image/jpeg' });
    }
  } catch (err) {
    // Si no está disponible Capacitor o el usuario cancela, retornar null
    registrarFallo('evidenciasService.capturarFotoNativa', err);
  }
  return null;
}
