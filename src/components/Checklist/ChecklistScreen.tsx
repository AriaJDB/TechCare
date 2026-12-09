import React, { useEffect, useRef, useState } from 'react';
import { useChecklist } from '../../hooks/useChecklist';
import { ProgressBar } from './ProgressBar';
import { ChecklistItemRow } from './ChecklistItemRow';
import { PuertosModal } from './PuertosModal';
import { TemperaturaModal } from './TemperaturaModal';
import { SmartModal } from './SmartModal';
import { CierreOrdenModal } from './CierreOrdenModal';
import EvidenciaFotografica from './EvidenciaFotografica';
import type { EvidenciaItem } from '../../services/evidenciasService';
import { styles } from './ChecklistScreen.styles';

interface ChecklistScreenProps {
  idOrden: string;
  equipo: {
    id?: string;
    numero_serie?: string;
    tipo_dispositivo?: string;
    procesador?: string;
    ram?: string;
    almacenamiento?: string;
  };
  onBack: () => void;
  onOrdenCerrada?: () => void;
  esAdmin?: boolean;
  tecnicoActual?: string;
}

export const ChecklistScreen: React.FC<ChecklistScreenProps> = ({
  idOrden,
  equipo,
  onBack,
  onOrdenCerrada,
  esAdmin = false,
  tecnicoActual,
}) => {
  const {
    items,
    itemsParte1,
    itemsParte2,
    loading,
    error,
    isOffline,
    progreso,
    progresoParte1,
    progresoParte2,
    parte1Completa,
    isChecklistCompleto,
    puertosData,
    temperaturaData,
    smartData,
    guardandoMap,
    errorMap,
    toggleTarea,
    guardarAvance,
    guardarPuertos,
    guardarTemperatura,
    guardarSmart,
    cerrarOrden,
    recargar,
  } = useChecklist(idOrden);

  const [activeTab, setActiveTab] = useState<'todas' | 'parte1' | 'parte2' | 'fotos'>('todas');
  const [activeModal, setActiveModal] = useState<
    'puertos' | 'temperatura' | 'smart' | 'cierre' | null
  >(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [evidencias, setEvidencias] = useState<EvidenciaItem[]>([]);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevCompletoRef = useRef<boolean | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMessage(null), 3200);
  };

  useEffect(() => {
    if (loading || items.length === 0) return;
    if (prevCompletoRef.current === null) {
      prevCompletoRef.current = isChecklistCompleto;
      return;
    }
    if (!prevCompletoRef.current && isChecklistCompleto) {
      showToast('¡Felicidades! Checklist completado al 100%.');
    }
    prevCompletoRef.current = isChecklistCompleto;
  }, [isChecklistCompleto, loading, items.length]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const handleGuardarAvance = async () => {
    await guardarAvance();
    showToast('Avance del checklist asegurado correctamente');
  };

  const handleCierreExitoso = () => {
    showToast('¡Orden de servicio cerrada y semáforo actualizado a VERDE!');
    setTimeout(() => {
      if (onOrdenCerrada) {
        onOrdenCerrada();
      } else {
        onBack();
      }
    }, 1500);
  };

  const itemsAMostrar =
    activeTab === 'parte1'
      ? itemsParte1
      : activeTab === 'parte2'
      ? itemsParte2
      : items;

  return (
    <div style={styles.screenContainer}>
      {/* Cabecera */}
      <div style={styles.header}>
        <button onClick={onBack} style={styles.backBtn} aria-label="Volver">
          ← Volver
        </button>
        <div style={styles.headerInfo}>
          <h2 style={styles.headerTitle}>Checklist de Servicio</h2>
          <span
            style={{
              ...styles.orderBadge,
              ...(isChecklistCompleto ? styles.orderBadgeComplete : {}),
            }}
          >
            {isChecklistCompleto ? '100% Completo' : `${progreso.porcentaje}%`}
          </span>
        </div>
      </div>

      {/* Tarjeta de Equipo */}
      <div style={styles.equipmentCard}>
        <div style={styles.equipmentIcon}>
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#ffffff"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
            <line x1="8" y1="21" x2="16" y2="21" />
            <line x1="12" y1="17" x2="12" y2="21" />
          </svg>
        </div>
        <div style={styles.equipmentDetails}>
          <span style={styles.equipmentSerial}>SN: {equipo.numero_serie || 'N/A'}</span>
          <span style={styles.equipmentSpecs}>
            {[equipo.procesador, equipo.ram, equipo.almacenamiento]
              .filter(Boolean)
              .join(' · ') || 'Especificaciones estándar'}
          </span>
        </div>
      </div>

      {/* Banner de Modo Desconectado */}
      {isOffline && (
        <div style={styles.offlineBanner}>
          <span style={styles.bannerIcon}>📡</span>
          <div>
            <strong style={styles.bannerTitle}>Modo Local / Sin conexión</strong>
            <p style={styles.bannerText}>
              Los cambios y fotografías se guardan localmente y se sincronizarán al recuperar la red.
            </p>
          </div>
        </div>
      )}

      {/* Alerta de Error */}
      {error && (
        <div style={styles.errorAlert}>
          <span>⚠️ {error}</span>
          <button onClick={recargar} style={styles.retryBtn}>
            Reintentar
          </button>
        </div>
      )}

      {/* Toast Flotante */}
      {toastMessage && (
        <div style={styles.toast}>
          <span>✓ {toastMessage}</span>
        </div>
      )}

      {/* Barra de Progreso Global */}
      <ProgressBar
        completadas={progreso.completadas}
        total={progreso.total}
        porcentaje={progreso.porcentaje}
      />

      {/* Pestañas de Navegación */}
      <div style={styles.tabsNav}>
        <button
          type="button"
          onClick={() => setActiveTab('todas')}
          style={{
            ...styles.tabBtn,
            ...(activeTab === 'todas' ? styles.tabBtnActive : {}),
          }}
        >
          Todas ({items.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('parte1')}
          style={{
            ...styles.tabBtn,
            ...(activeTab === 'parte1' ? styles.tabBtnActive : {}),
          }}
        >
          Física ({progresoParte1.porcentaje}%)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('parte2')}
          style={{
            ...styles.tabBtn,
            ...(activeTab === 'parte2' ? styles.tabBtnActive : {}),
          }}
        >
          Lógica ({progresoParte2.porcentaje}%)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('fotos')}
          style={{
            ...styles.tabBtn,
            ...(activeTab === 'fotos' ? styles.tabBtnActive : {}),
          }}
        >
          Fotos ({evidencias.length}/3)
        </button>
      </div>

      {/* Lista de Tareas (oculta si se selecciona la pestaña exclusiva de fotos) */}
      {activeTab !== 'fotos' && (
        <div style={styles.tasksList}>
          {loading && items.length === 0 ? (
            <div style={styles.loadingState}>
              <div style={styles.spinnerLarge} />
              <p style={styles.loadingText}>Cargando verificaciones técnicas...</p>
            </div>
          ) : itemsAMostrar.length === 0 ? (
            <div style={styles.emptyState}>
              <p style={styles.emptyText}>
                No se encontraron verificaciones asignadas para este filtro.
              </p>
              <button onClick={recargar} style={styles.secondaryBtn}>
                Actualizar
              </button>
            </div>
          ) : (
            itemsAMostrar.map((item) => {
              let detailsSummary: string | undefined;
              let onOpenDetails: (() => void) | undefined;

              if (item.tarea === 'puertos') {
                onOpenDetails = () => setActiveModal('puertos');
                detailsSummary = `USB: ${puertosData.usb_a.toUpperCase()}, HDMI: ${puertosData.hdmi.toUpperCase()}, Audio: ${puertosData.audio.toUpperCase()}`;
              } else if (item.tarea === 'temperatura') {
                onOpenDetails = () => setActiveModal('temperatura');
                if (temperaturaData) {
                  detailsSummary = `Pre: ${temperaturaData.tempCpuPre}°C ➔ Post: ${temperaturaData.tempCpuPost}°C (Δ ${temperaturaData.deltaCpu}°C)`;
                }
              } else if (item.tarea === 'smart') {
                onOpenDetails = () => setActiveModal('smart');
                if (smartData) {
                  detailsSummary = `Salud: ${smartData.saludPorcentaje}% · ${smartData.horasEncendido}h · ${smartData.estado.toUpperCase()}`;
                }
              }

              return (
                <ChecklistItemRow
                  key={item.id_item}
                  item={item}
                  isGuardando={!!guardandoMap[item.id_item]}
                  hasError={!!errorMap[item.id_item]}
                  onToggle={toggleTarea}
                  onOpenDetails={onOpenDetails}
                  detailsSummary={detailsSummary}
                />
              );
            })
          )}
        </div>
      )}

      {/* Banners de finalización inmediatamente después de las tareas (visibles sin bajar hasta el final) */}
      {parte1Completa && !isChecklistCompleto && (
        <div style={styles.completionBanner}>
          <span style={{ fontSize: '20px' }}>⚡</span>
          <div>
            <strong style={styles.completionTitle}>Parte 1 completada</strong>
            <p style={styles.completionText}>
              Continúa con la Parte 2: puertos, temperaturas y diagnóstico SMART.
            </p>
          </div>
        </div>
      )}

      {isChecklistCompleto && (
        <div role="status" style={styles.completionBannerSuccess}>
          <div style={styles.completionIconBadge}>🏆</div>
          <div>
            <strong style={styles.completionTitleSuccess}>
              ¡Felicidades! Checklist 100% Completado
            </strong>
            <p style={styles.completionTextSuccess}>
              Todas las {progreso.total} tareas obligatorias están verificadas. Ya puedes concluir y cerrar la orden de servicio.
            </p>
          </div>
        </div>
      )}

      {/* Bitácora de Evidencias Fotográficas (visible en tab 'todas' o 'fotos') */}
      {(activeTab === 'todas' || activeTab === 'fotos') && (
        <EvidenciaFotografica
          idOrden={idOrden}
          idEquipo={equipo.id}
          onEvidenciasChange={(evs) => setEvidencias(evs)}
        />
      )}

      {/* Botonera de Acción */}
      <div style={styles.actionBar}>
        <button
          onClick={() => setActiveModal('cierre')}
          style={{
            ...styles.closeOrderBtn,
            background: isChecklistCompleto
              ? 'linear-gradient(145deg, #34d399 0%, #10b981 100%)'
              : 'linear-gradient(145deg, #ffffff 0%, #e2e8f0 100%)',
            color: isChecklistCompleto ? '#ffffff' : '#475569',
          }}
        >
          {isChecklistCompleto ? 'Concluir y Cerrar Orden' : 'Cerrar Orden de Servicio'}
        </button>

        <button
          onClick={handleGuardarAvance}
          style={styles.primaryBtn}
          disabled={loading}
        >
          Guardar avance
        </button>

        <button onClick={onBack} style={styles.secondaryBtn}>
          Cerrar y continuar luego
        </button>
      </div>

      {/* Modales de Sprint 6 */}
      {activeModal === 'puertos' && (
        <PuertosModal
          initialData={puertosData}
          onSave={guardarPuertos}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'temperatura' && (
        <TemperaturaModal
          initialData={temperaturaData}
          onSave={guardarTemperatura}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'smart' && (
        <SmartModal
          initialData={smartData}
          onSave={guardarSmart}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'cierre' && (
        <CierreOrdenModal
          items={items}
          isCompleto={isChecklistCompleto}
          equipo={equipo}
          idOrden={idOrden}
          onCerrarOrden={cerrarOrden}
          onClose={() => setActiveModal(null)}
          onSuccess={handleCierreExitoso}
          esAdmin={esAdmin}
          tecnicoActual={tecnicoActual}
        />
      )}
    </div>
  );
};

export default ChecklistScreen;
