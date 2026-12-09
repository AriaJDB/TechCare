import React from 'react';
import { type ChecklistItem, TAREAS_INFO } from '../../services/checklistService';

export type EstadoTarea = 'pendiente' | 'completada' | 'guardando' | 'error';

interface ChecklistItemRowProps {
  item: ChecklistItem;
  isGuardando: boolean;
  hasError: boolean;
  onToggle: (idItem: string) => void;
  onOpenDetails?: () => void;
  detailsSummary?: string;
}

export const ChecklistItemRow: React.FC<ChecklistItemRowProps> = ({
  item,
  isGuardando,
  hasError,
  onToggle,
  onOpenDetails,
  detailsSummary,
}) => {
  const info = TAREAS_INFO[item.tarea] || {
    titulo: item.tarea,
    descripcion: 'Verificación técnica del servicio',
    icon: '🔧',
    parte: 1,
  };

  let estado: EstadoTarea = 'pendiente';
  if (isGuardando) {
    estado = 'guardando';
  } else if (hasError) {
    estado = 'error';
  } else if (item.completado) {
    estado = 'completada';
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      onToggle(item.id_item);
    }
  };

  const fechaTexto = item.fecha_marcado
    ? new Date(item.fecha_marcado).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  return (
    <div
      style={{
        ...styles.container,
        ...(item.completado ? styles.containerCompleted : {}),
        ...(hasError ? styles.containerError : {}),
      }}
    >
      {/* Indicador táctil / Checkbox */}
      <div
        role="checkbox"
        aria-checked={item.completado}
        aria-label={`${info.titulo}. Estado: ${estado}`}
        tabIndex={0}
        onClick={() => onToggle(item.id_item)}
        onKeyDown={handleKeyDown}
        style={styles.touchTarget}
      >
        <div
          style={{
            ...styles.checkboxBase,
            ...(item.completado ? styles.checkboxChecked : {}),
            ...(hasError ? styles.checkboxError : {}),
          }}
        >
          {isGuardando ? (
            <span style={styles.spinner} title="Guardando..." />
          ) : item.completado ? (
            <span style={styles.checkIcon}>✓</span>
          ) : hasError ? (
            <span style={styles.errorIcon}>!</span>
          ) : null}
        </div>
      </div>

      {/* Contenido descriptivo de la tarea */}
      <div style={styles.content}>
        <div style={styles.titleRow}>
          <span style={styles.taskIcon}>{info.icon}</span>
          <span
            onClick={() => onToggle(item.id_item)}
            style={{
              ...styles.title,
              ...(item.completado ? styles.titleCompleted : {}),
            }}
          >
            {info.titulo}
          </span>
          {item.obligatorio && <span style={styles.obligatorioBadge}>Obligatorio</span>}
        </div>

        <p
          style={{
            ...styles.description,
            ...(item.completado ? styles.descriptionCompleted : {}),
          }}
        >
          {info.descripcion}
        </p>

        {/* Resumen de telemetría si existe */}
        {detailsSummary && (
          <div style={styles.telemetryTag}>
            <span>📊 {detailsSummary}</span>
          </div>
        )}

        {/* Metadatos y badges de estado */}
        <div style={styles.footerRow}>
          {estado === 'guardando' && (
            <span style={styles.statusGuardando}>⏳ Sincronizando con base de datos...</span>
          )}
          {estado === 'error' && (
            <span style={styles.statusError}>⚠️ Error de red. Toca para reintentar.</span>
          )}
          {estado === 'completada' && (
            <span style={styles.statusCompletada}>
              ✓ Verificado {fechaTexto ? `a las ${fechaTexto}` : ''}
            </span>
          )}
          {estado === 'pendiente' && (
            <span style={styles.statusPendiente}>○ Pendiente de verificación</span>
          )}

          {/* Botón de inspección detallada para tareas técnicas de Sprint 6 */}
          {onOpenDetails && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenDetails();
              }}
              style={styles.detailsBtn}
            >
              ⚙️ {item.tarea === 'puertos' ? 'Inspeccionar' : item.tarea === 'temperatura' ? 'Medir' : 'Diagnosticar'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

const styles: Record<string, React.CSSProperties> = {
  container: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '12px',
    padding: '14px 15px',
    minHeight: '64px',
    background: 'linear-gradient(145deg, #ffffff 0%, #f1f5ff 100%)',
    border: '1.5px solid rgba(255, 255, 255, 0.95)',
    borderRadius: '20px',
    marginBottom: '4px',
    transition: 'all 0.22s ease',
    userSelect: 'none',
    boxShadow:
      '6px 6px 16px rgba(148, 166, 212, 0.32), -4px -4px 12px rgba(255, 255, 255, 0.9), inset 0 2px 3px rgba(255, 255, 255, 0.95)',
  },
  containerCompleted: {
    background: 'linear-gradient(145deg, #f0fdf4 0%, #dcfce7 100%)',
    border: '1.5px solid #86efac',
    boxShadow:
      '6px 6px 16px rgba(16, 185, 129, 0.16), -4px -4px 12px rgba(255, 255, 255, 0.92), inset 0 2px 3px rgba(255, 255, 255, 0.95)',
  },
  containerError: {
    background: 'linear-gradient(145deg, #fff1f2 0%, #ffe4e6 100%)',
    border: '1.5px solid #fda4af',
  },
  touchTarget: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: '40px',
    minHeight: '40px',
    cursor: 'pointer',
    marginTop: '2px',
  },
  checkboxBase: {
    width: '26px',
    height: '26px',
    borderRadius: '9px',
    border: '2px solid #93b4f8',
    background: '#e7eefc',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    transition: 'all 0.2s ease',
    boxShadow:
      'inset 2px 2px 5px rgba(148, 166, 212, 0.45), inset -2px -2px 4px rgba(255, 255, 255, 0.9)',
  },
  checkboxChecked: {
    background: 'linear-gradient(145deg, #34d399 0%, #059669 100%)',
    borderColor: '#059669',
    boxShadow: '0 4px 10px rgba(16, 185, 129, 0.35), inset 0 1px 2px rgba(255, 255, 255, 0.45)',
  },
  checkboxError: {
    borderColor: '#e11d48',
    background: '#ffe4e6',
    boxShadow: 'none',
  },
  checkIcon: {
    color: '#ffffff',
    fontSize: '15px',
    fontWeight: 'bold',
  },
  errorIcon: {
    color: '#be123c',
    fontSize: '14px',
    fontWeight: 'bold',
  },
  spinner: {
    width: '12px',
    height: '12px',
    border: '2px solid #2563eb',
    borderTopColor: 'transparent',
    borderRadius: '50%',
    animation: 'spin 0.6s linear infinite',
  },
  content: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    gap: '5px',
  },
  titleRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    flexWrap: 'wrap',
  },
  taskIcon: {
    fontSize: '16px',
  },
  title: {
    fontSize: '14px',
    fontWeight: 700,
    color: '#172554',
    cursor: 'pointer',
  },
  titleCompleted: {
    color: '#065f46',
    fontWeight: 800,
  },
  obligatorioBadge: {
    fontSize: '10px',
    fontWeight: 800,
    color: '#b45309',
    backgroundColor: '#fef3c7',
    border: '1px solid #fde68a',
    padding: '2px 8px',
    borderRadius: '8px',
    textTransform: 'uppercase',
  },
  description: {
    margin: 0,
    fontSize: '12px',
    color: '#475569',
    lineHeight: '1.45',
  },
  descriptionCompleted: {
    color: '#1e3a2f',
  },
  telemetryTag: {
    margin: '4px 0',
    padding: '6px 10px',
    backgroundColor: '#eff6ff',
    borderRadius: '10px',
    border: '1px solid #bfdbfe',
    color: '#1e40af',
    fontSize: '11.5px',
    fontWeight: 700,
  },
  footerRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: '6px',
    flexWrap: 'wrap',
    gap: '8px',
  },
  statusGuardando: {
    fontSize: '11px',
    color: '#b45309',
    fontWeight: 600,
    fontStyle: 'italic',
  },
  statusError: {
    fontSize: '11px',
    color: '#be123c',
    fontWeight: 700,
  },
  statusCompletada: {
    fontSize: '11px',
    color: '#047857',
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    padding: '3px 9px',
    borderRadius: '999px',
    fontWeight: 700,
  },
  statusPendiente: {
    fontSize: '11px',
    color: '#64748b',
    fontWeight: 600,
  },
  detailsBtn: {
    background: 'linear-gradient(145deg, #ffffff 0%, #e0ecff 100%)',
    color: '#1d4ed8',
    border: '1px solid #bfdbfe',
    borderRadius: '10px',
    padding: '6px 12px',
    fontSize: '11.5px',
    fontWeight: 800,
    cursor: 'pointer',
    boxShadow: '3px 3px 8px rgba(148, 166, 212, 0.3), inset 0 1px 2px #ffffff',
  },
};

export default ChecklistItemRow;
