import React, { useState } from 'react';
import {
  type TemperaturaDetalle,
  evaluarTemperatura,
} from '../../services/checklistService';
import { mensajeDeError } from '../../utils/errores';
import { styles } from './TemperaturaModal.styles';

interface TemperaturaModalProps {
  initialData?: TemperaturaDetalle | null;
  onSave: (data: TemperaturaDetalle) => Promise<void>;
  onClose: () => void;
}

export const TemperaturaModal: React.FC<TemperaturaModalProps> = ({
  initialData,
  onSave,
  onClose,
}) => {
  const [tempCpuPre, setTempCpuPre] = useState<number>(initialData?.tempCpuPre || 82);
  const [tempGpuPre, setTempGpuPre] = useState<number>(initialData?.tempGpuPre || 78);
  const [tempCpuPost, setTempCpuPost] = useState<number>(initialData?.tempCpuPost || 61);
  const [tempGpuPost, setTempGpuPost] = useState<number>(initialData?.tempGpuPost || 58);
  const [guardando, setGuardando] = useState(false);
  const [errorGuardado, setErrorGuardado] = useState<string | null>(null);

  // Evaluación en tiempo real
  const evaluacion = evaluarTemperatura(
    Number(tempCpuPre),
    Number(tempCpuPost),
    Number(tempGpuPre),
    Number(tempGpuPost)
  );

  const aplicarPreset = (cpuPre: number, gpuPre: number, cpuPost: number, gpuPost: number) => {
    setTempCpuPre(cpuPre);
    setTempGpuPre(gpuPre);
    setTempCpuPost(cpuPost);
    setTempGpuPost(gpuPost);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGuardando(true);
    setErrorGuardado(null);
    try {
      await onSave(evaluacion);
      onClose();
    } catch (err) {
      // Los datos quedan respaldados en el teléfono; el modal sigue abierto para reintentar.
      setErrorGuardado(mensajeDeError(err, 'No se pudo guardar en el servidor. Intenta de nuevo.'));
    } finally {
      setGuardando(false);
    }
  };

  const alertaColor = {
    normal: '#10b981',
    advertencia: '#f59e0b',
    critica: '#ef4444',
  }[evaluacion.alerta];

  const alertaTexto = {
    normal: '✓ Temperaturas óptimas dentro de los límites de diseño.',
    advertencia: '⚠️ Temperaturas algo elevadas (> 76°C). Verificar flujo de aire.',
    critica: '🚨 TEMPERATURA CRÍTICA (> 88°C). Riesgo de thermal throttling.',
  }[evaluacion.alerta];

  return (
    <div style={styles.overlay}>
      <div style={styles.modalCard}>
        <div style={styles.header}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '24px' }}>🌡️</span>
            <div>
              <h3 style={styles.title}>Medición de Temperaturas</h3>
              <p style={styles.subtitle}>Comparativa térmica Pre vs Post Servicio</p>
            </div>
          </div>
          <button onClick={onClose} style={styles.closeBtn} type="button">✕</button>
        </div>

        <form onSubmit={handleSubmit} style={styles.body}>
          {/* Presets rápidos de prueba */}
          <div style={styles.presetsBar}>
            <span style={styles.presetsLabel}>Valores rápidos:</span>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => aplicarPreset(84, 80, 62, 59)}
                style={styles.presetBtn}
              >
                Carga Alta (84°→62°)
              </button>
              <button
                type="button"
                onClick={() => aplicarPreset(60, 56, 44, 42)}
                style={styles.presetBtn}
              >
                Reposo (60°→44°)
              </button>
              <button
                type="button"
                onClick={() => aplicarPreset(95, 91, 68, 65)}
                style={styles.presetBtn}
              >
                Sobrecalentado (95°→68°)
              </button>
            </div>
          </div>

          {/* Comparador Térmico Visual */}
          <div style={styles.comparisonCard}>
            <div style={styles.tempColumn}>
              <span style={styles.columnBadgePre}>PRE-SERVICIO (Inicial)</span>
              <div style={styles.inputGroup}>
                <label style={styles.label}>CPU (°C)</label>
                <input
                  type="number"
                  min="20"
                  max="120"
                  value={tempCpuPre}
                  onChange={(e) => setTempCpuPre(Number(e.target.value))}
                  required
                  style={styles.tempInput}
                />
              </div>
              <div style={styles.inputGroup}>
                <label style={styles.label}>GPU (°C)</label>
                <input
                  type="number"
                  min="20"
                  max="120"
                  value={tempGpuPre}
                  onChange={(e) => setTempGpuPre(Number(e.target.value))}
                  style={styles.tempInput}
                />
              </div>
            </div>

            <div style={styles.arrowWrap}>
              <span style={{ fontSize: '20px' }}>➔</span>
              <span style={styles.deltaLabel}>Delta:</span>
              <span
                style={{
                  ...styles.deltaBadge,
                  backgroundColor: evaluacion.deltaCpu <= 0 ? 'rgba(16, 185, 129, 0.2)' : 'rgba(239, 68, 68, 0.2)',
                  color: evaluacion.deltaCpu <= 0 ? '#10b981' : '#ef4444',
                }}
              >
                {evaluacion.deltaCpu > 0 ? `+${evaluacion.deltaCpu}` : evaluacion.deltaCpu}°C
              </span>
            </div>

            <div style={styles.tempColumn}>
              <span style={styles.columnBadgePost}>POST-SERVICIO (Final)</span>
              <div style={styles.inputGroup}>
                <label style={styles.label}>CPU (°C)</label>
                <input
                  type="number"
                  min="20"
                  max="120"
                  value={tempCpuPost}
                  onChange={(e) => setTempCpuPost(Number(e.target.value))}
                  required
                  style={{ ...styles.tempInput, borderColor: alertaColor }}
                />
              </div>
              <div style={styles.inputGroup}>
                <label style={styles.label}>GPU (°C)</label>
                <input
                  type="number"
                  min="20"
                  max="120"
                  value={tempGpuPost}
                  onChange={(e) => setTempGpuPost(Number(e.target.value))}
                  style={{ ...styles.tempInput, borderColor: alertaColor }}
                />
              </div>
            </div>
          </div>

          {/* Banner de Estado Térmico */}
          <div
            style={{
              ...styles.statusBanner,
              borderColor: alertaColor,
              backgroundColor: `${alertaColor}1a`,
              color: alertaColor,
            }}
          >
            <span style={{ fontSize: '18px' }}>
              {evaluacion.alerta === 'normal' ? '❄️' : evaluacion.alerta === 'advertencia' ? '⚠️' : '🔥'}
            </span>
            <div style={{ flex: 1, fontSize: '12px' }}>
              <strong>Estado Térmico: {evaluacion.alerta.toUpperCase()}</strong>
              <p style={{ margin: '2px 0 0 0' }}>{alertaTexto}</p>
            </div>
          </div>

          {errorGuardado && (
            <p role="alert" style={{ color: '#b91c1c', fontSize: '12px', fontWeight: 600, margin: '0 0 8px' }}>
              {errorGuardado}
            </p>
          )}
          <div style={styles.footer}>
            <button
              type="submit"
              disabled={guardando}
              style={styles.saveBtn}
            >
              {guardando ? 'Guardando...' : '💾 Guardar Medición y Validar'}
            </button>
            <button
              type="button"
              onClick={onClose}
              style={styles.cancelBtn}
            >
              Cancelar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default TemperaturaModal;
