import React, { useState, useEffect, useRef } from 'react';
import {
  ETAPAS_CATALOGO,
  ETAPAS_INFO,
  type EtapaEvidencia,
  type EvidenciaItem,
  obtenerEvidencias,
  adjuntarEvidencia,
  eliminarEvidencia,
  capturarFotoNativa,
} from '../../services/evidenciasService';
import { mensajeDeError } from '../../utils/errores';
import { styles } from './EvidenciaFotografica.styles';

interface EvidenciaFotograficaProps {
  idOrden: string;
  idEquipo?: string;
  onEvidenciasChange?: (evidencias: EvidenciaItem[]) => void;
}

export default function EvidenciaFotografica({
  idOrden,
  idEquipo,
  onEvidenciasChange,
}: EvidenciaFotograficaProps) {
  const [evidencias, setEvidencias] = useState<EvidenciaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [guardandoEtapa, setGuardandoEtapa] = useState<EtapaEvidencia | null>(null);
  const [etapaActiva, setEtapaActiva] = useState<EtapaEvidencia>('antes');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [lightboxItem, setLightboxItem] = useState<EvidenciaItem | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const cargar = async () => {
    setLoading(true);
    try {
      const items = await obtenerEvidencias(idOrden);
      setEvidencias(items);
      if (onEvidenciasChange) onEvidenciasChange(items);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idOrden]);

  const procesarArchivo = async (etapa: EtapaEvidencia, file: File | Blob) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setGuardandoEtapa(etapa);

    try {
      const nuevo = await adjuntarEvidencia({
        idOrden,
        idEquipo,
        etapa,
        file,
        evidenciasActuales: evidencias,
      });

      const actualizadas = [
        ...evidencias.filter((e) => e.etapa !== etapa),
        nuevo,
      ].sort(
        (a, b) => ETAPAS_CATALOGO.indexOf(a.etapa) - ETAPAS_CATALOGO.indexOf(b.etapa)
      );

      setEvidencias(actualizadas);
      if (onEvidenciasChange) onEvidenciasChange(actualizadas);

      if (nuevo.comprimida && nuevo.peso_original_kb && nuevo.peso_final_kb) {
        setSuccessMsg(
          `Foto "${ETAPAS_INFO[etapa].titulo}" optimizada (${nuevo.peso_original_kb} KB → ${nuevo.peso_final_kb} KB) y guardada.`
        );
      } else {
        setSuccessMsg(`Evidencia "${ETAPAS_INFO[etapa].titulo}" adjuntada a la orden.`);
      }
    } catch (err) {
      setErrorMsg(mensajeDeError(err, 'No se pudo adjuntar la fotografía.'));
    } finally {
      setGuardandoEtapa(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const abrirSelectorArchivo = (etapa: EtapaEvidencia) => {
    setEtapaActiva(etapa);
    fileInputRef.current?.click();
  };

  const handleTomarFoto = async (etapa: EtapaEvidencia) => {
    setErrorMsg(null);
    const foto = await capturarFotoNativa();
    if (foto) {
      await procesarArchivo(etapa, foto);
    } else {
      // Fallback a input de archivo web
      abrirSelectorArchivo(etapa);
    }
  };

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      await procesarArchivo(etapaActiva, file);
    }
  };

  const handleEliminar = async (item: EvidenciaItem) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await eliminarEvidencia(item.id_evidencia, idOrden, item.url_imagen, idEquipo);
    } catch (err) {
      setErrorMsg(mensajeDeError(err, 'No se pudo eliminar la fotografía.'));
      return;
    }
    const filtradas = evidencias.filter((e) => e.id_evidencia !== item.id_evidencia);
    setEvidencias(filtradas);
    if (onEvidenciasChange) onEvidenciasChange(filtradas);
    setSuccessMsg(`Fotografía de etapa "${item.etapa.toUpperCase()}" eliminada.`);
  };

  return (
    <div style={styles.container}>
      {/* Input de archivo oculto */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,*/*"
        onChange={handleFileInputChange}
        style={{ display: 'none' }}
      />

      {errorMsg && (
        <div style={styles.errorAlert} role="alert">
          <div style={{ flex: 1 }}>{errorMsg}</div>
        </div>
      )}

      {successMsg && (
        <div style={styles.successAlert} role="status">
          <div style={{ flex: 1 }}>{successMsg}</div>
        </div>
      )}

      {loading ? (
        <div style={styles.loadingBox}>Cargando evidencias fotográficas...</div>
      ) : (
        <div style={styles.stagesGrid}>
          {ETAPAS_CATALOGO.map((etapa) => {
            const config = ETAPAS_INFO[etapa];
            const item = evidencias.find((e) => e.etapa === etapa);
            const isGuardando = guardandoEtapa === etapa;

            return (
              <div key={etapa} style={styles.stageCard}>
                <div style={styles.stageHeader}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span
                      style={{
                        ...styles.stagePill,
                        background: config.bgClay,
                        color: config.color,
                      }}
                    >
                      {etapa.toUpperCase()}
                    </span>
                    <span style={styles.stageTitle}>{config.titulo}</span>
                  </div>
                  {item && <span style={styles.uploadedBadge}>✓ Adjuntada</span>}
                </div>

                <p style={styles.stageDesc}>{config.subtitulo}</p>

                {item ? (
                  <div style={styles.previewWrapper}>
                    <img
                      src={item.signed_url || item.url_imagen}
                      alt={`Evidencia ${etapa}`}
                      style={styles.previewImg}
                      onClick={() => setLightboxItem(item)}
                    />
                    <div style={styles.previewMetaRow}>
                      <div style={styles.metaTags}>
                        {item.comprimida && (
                          <span style={styles.compressedTag}>
                            Optimizada ({item.peso_original_kb} KB → {item.peso_final_kb} KB)
                          </span>
                        )}
                      </div>
                      <div style={styles.previewActions}>
                        <button
                          type="button"
                          onClick={() => abrirSelectorArchivo(etapa)}
                          style={styles.replaceBtn}
                        >
                          Cambiar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEliminar(item)}
                          style={styles.deleteBtn}
                        >
                          Eliminar
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div style={styles.uploadSlot}>
                    <div style={styles.uploadButtonsRow}>
                      <button
                        type="button"
                        disabled={isGuardando}
                        onClick={() => handleTomarFoto(etapa)}
                        style={styles.cameraBtn}
                      >
                        {isGuardando ? 'Procesando...' : 'Cámara'}
                      </button>
                      <button
                        type="button"
                        disabled={isGuardando}
                        onClick={() => abrirSelectorArchivo(etapa)}
                        style={styles.galleryBtn}
                      >
                        Galería / Archivo
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Lightbox / Visualizador a pantalla completa */}
      {lightboxItem && (
        <div style={styles.lightboxOverlay} onClick={() => setLightboxItem(null)}>
          <div style={styles.lightboxCard} onClick={(e) => e.stopPropagation()}>
            <div style={styles.lightboxHeader}>
              <strong>Evidencia: {ETAPAS_INFO[lightboxItem.etapa]?.titulo}</strong>
              <button
                type="button"
                onClick={() => setLightboxItem(null)}
                style={styles.closeBtn}
              >
                ✕
              </button>
            </div>
            <img
              src={lightboxItem.signed_url || lightboxItem.url_imagen}
              alt={lightboxItem.etapa}
              style={styles.lightboxImg}
            />
          </div>
        </div>
      )}
    </div>
  );
}
