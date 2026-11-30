import React, { useState } from 'react';
import {
  type SmartDetalle,
  evaluarSmart,
} from '../../services/checklistService';
import { mensajeDeError } from '../../utils/errores';
import { styles } from './SmartModal.styles';

interface SmartModalProps {
  initialData?: SmartDetalle | null;
  onSave: (data: SmartDetalle) => Promise<void>;
  onClose: () => void;
}

export const SmartModal: React.FC<SmartModalProps> = ({
  initialData,
  onSave,
  onClose,
}) => {
  const [salud, setSalud] = useState<number>(initialData?.saludPorcentaje ?? 98);
  const [horas, setHoras] = useState<number>(initialData?.horasEncendido ?? 2100);
  const [sectores, setSectores] = useState<number>(initialData?.sectoresReasignados ?? 0);
  const [tempDisco, setTempDisco] = useState<number>(initialData?.temperaturaDisco ?? 36);
  const [guardando, setGuardando] = useState(false);
  const [errorGuardado, setErrorGuardado] = useState<string | null>(null);

  // Evaluación automática en vivo
  const evaluacion = evaluarSmart(
    Number(salud),
    Number(horas),
    Number(sectores),
    Number(tempDisco)
  );

  const aplicarPreset = (s: number, h: number, sec: number, t: number) => {
    setSalud(s);
    setHoras(h);
    setSectores(sec);
    setTempDisco(t);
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

  const estadoColor = {
    bueno: '#10b981',
    regular: '#38bdf8',
    riesgo: '#f59e0b',
    critico: '#ef4444',
  }[evaluacion.estado];

  return (
    <div style={styles.overlay}>
      <div style={styles.modalCard}>
        <div style={styles.header}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '24px' }}>💾</span>
            <div>
              <h3 style={styles.title}>Diagnóstico Rápido S.M.A.R.T.</h3>
              <p style={styles.subtitle}>Diagnóstico de salud del Disco / SSD</p>
            </div>
          </div>
          <button onClick={onClose} style={styles.closeBtn} type="button">✕</button>
        </div>

        <form onSubmit={handleSubmit} style={styles.body}>
          {/* Barra de Presets */}
          <div style={styles.presetsBar}>
            <span style={styles.presetsLabel}>Simular estado:</span>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => aplicarPreset(100, 1200, 0, 34)}
                style={styles.presetBtn}
              >
                SSD Óptimo (100%)
              </button>
              <button
                type="button"
                onClick={() => aplicarPreset(65, 14000, 8, 42)}
                style={styles.presetBtn}
              >
                En Riesgo (65%)
              </button>
              <button
                type="button"
                onClick={() => aplicarPreset(22, 38000, 140, 56)}
                style={styles.presetBtn}
              >
                Crítico (22%)
              </button>
            </div>
          </div>

          {/* Medidor visual de salud */}
          <div style={styles.healthCard}>
            <div style={styles.healthHeader}>
              <span style={styles.healthLabel}>Salud de la Unidad</span>
              <span style={{ ...styles.healthPercent, color: estadoColor }}>
                {salud}%
              </span>
            </div>

            <div style={styles.progressBarTrack}>
              <div
                style={{
                  ...styles.progressBarFill,
                  width: `${salud}%`,
                  backgroundColor: estadoColor,
                }}
              />
            </div>

            <input
              type="range"
              min="0"
              max="100"
              value={salud}
              onChange={(e) => setSalud(Number(e.target.value))}
              style={styles.slider}
            />
          </div>

          {/* Grid de parámetros SMART */}
          <div style={styles.paramsGrid}>
            <div style={styles.paramItem}>
              <label style={styles.label}>Horas de uso (POH)</label>
              <input
                type="number"
                min="0"
                value={horas}
                onChange={(e) => setHoras(Number(e.target.value))}
                style={styles.input}
              />
            </div>
            <div style={styles.paramItem}>
              <label style={styles.label}>Sectores Reasignados</label>
              <input
                type="number"
                min="0"
                value={sectores}
                onChange={(e) => setSectores(Number(e.target.value))}
                style={{
                  ...styles.input,
                  borderColor: sectores > 0 ? '#ef4444' : '#334155',
                }}
              />
            </div>
            <div style={styles.paramItem}>
              <label style={styles.label}>Temperatura (°C)</label>
              <input
                type="number"
                min="10"
                max="90"
                value={tempDisco}
                onChange={(e) => setTempDisco(Number(e.target.value))}
                style={styles.input}
              />
            </div>
          </div>

          {/* Dictamen / Recomendación Técnica Automática */}
          <div
            style={{
              ...styles.diagCard,
              borderColor: estadoColor,
              backgroundColor: `${estadoColor}1a`,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '18px' }}>
                {evaluacion.estado === 'bueno'
                  ? '✅'
                  : evaluacion.estado === 'regular'
                  ? 'ℹ️'
                  : evaluacion.estado === 'riesgo'
                  ? '⚠️'
                  : '🚨'}
              </span>
              <strong style={{ fontSize: '13px', color: estadoColor }}>
                Dictamen SMART: {evaluacion.estado.toUpperCase()}
              </strong>
            </div>
            <p style={styles.diagText}>{evaluacion.diagnostico}</p>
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
              {guardando ? 'Guardando...' : '💾 Guardar SMART y Validar'}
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

export default SmartModal;
