import React, { useState } from 'react';
import type { PuertosDetalle, EstadoPuerto } from '../../services/checklistService';
import { mensajeDeError } from '../../utils/errores';
import { estilosEstadoPuerto, styles } from './PuertosModal.styles';

interface PuertosModalProps {
  initialData?: PuertosDetalle;
  onSave: (data: PuertosDetalle) => Promise<void>;
  onClose: () => void;
}

const PUERTOS_LIST = [
  { id: 'usb_a', label: 'Puertos USB-A (3.0 / 2.0)', icon: '🔌' },
  { id: 'usb_c', label: 'Puerto USB-C / Thunderbolt', icon: '⚡' },
  { id: 'hdmi', label: 'Salida HDMI / DisplayPort', icon: '🖥️' },
  { id: 'audio', label: 'Jack de Audio 3.5mm', icon: '🎧' },
  { id: 'rj45', label: 'Puerto Ethernet RJ45', icon: '🌐' },
] as const;

export const PuertosModal: React.FC<PuertosModalProps> = ({
  initialData,
  onSave,
  onClose,
}) => {
  const [usbA, setUsbA] = useState<EstadoPuerto>(initialData?.usb_a || 'ok');
  const [usbC, setUsbC] = useState<EstadoPuerto>(initialData?.usb_c || 'ok');
  const [hdmi, setHdmi] = useState<EstadoPuerto>(initialData?.hdmi || 'ok');
  const [audio, setAudio] = useState<EstadoPuerto>(initialData?.audio || 'ok');
  const [rj45, setRj45] = useState<EstadoPuerto>(initialData?.rj45 || 'ok');
  const [observaciones, setObservaciones] = useState(initialData?.observaciones || '');
  const [guardando, setGuardando] = useState(false);
  const [errorGuardado, setErrorGuardado] = useState<string | null>(null);

  const getValorPuerto = (id: string): EstadoPuerto => {
    switch (id) {
      case 'usb_a': return usbA;
      case 'usb_c': return usbC;
      case 'hdmi': return hdmi;
      case 'audio': return audio;
      case 'rj45': return rj45;
      default: return 'ok';
    }
  };

  const setValorPuerto = (id: string, val: EstadoPuerto) => {
    switch (id) {
      case 'usb_a': setUsbA(val); break;
      case 'usb_c': setUsbC(val); break;
      case 'hdmi': setHdmi(val); break;
      case 'audio': setAudio(val); break;
      case 'rj45': setRj45(val); break;
    }
  };

  const handleMarcarTodosOk = () => {
    setUsbA('ok');
    setUsbC('ok');
    setHdmi('ok');
    setAudio('ok');
    setRj45('ok');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGuardando(true);
    setErrorGuardado(null);
    try {
      await onSave({
        usb_a: usbA,
        usb_c: usbC,
        hdmi,
        audio,
        rj45,
        observaciones,
      });
      onClose();
    } catch (err) {
      // Los datos quedan respaldados en el teléfono; el modal sigue abierto para reintentar.
      setErrorGuardado(mensajeDeError(err, 'No se pudo guardar en el servidor. Intenta de nuevo.'));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div style={styles.overlay}>
      <div style={styles.modalCard}>
        <div style={styles.header}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '24px' }}>🔌</span>
            <div>
              <h3 style={styles.title}>Inspección de Puertos Físicos</h3>
              <p style={styles.subtitle}>Verificación de conectividad física</p>
            </div>
          </div>
          <button onClick={onClose} style={styles.closeBtn} type="button">✕</button>
        </div>

        <form onSubmit={handleSubmit} style={styles.body}>
          <div style={styles.quickBar}>
            <span style={styles.quickBarText}>Acción rápida:</span>
            <button
              type="button"
              onClick={handleMarcarTodosOk}
              style={styles.quickActionBtn}
            >
              ✓ Marcar todos Operativos (OK)
            </button>
          </div>

          <div style={styles.portList}>
            {PUERTOS_LIST.map((p) => {
              const currentVal = getValorPuerto(p.id);
              return (
                <div key={p.id} style={styles.portRow}>
                  <div style={styles.portLabelWrap}>
                    <span style={{ fontSize: '18px' }}>{p.icon}</span>
                    <span style={styles.portLabel}>{p.label}</span>
                  </div>

                  <div style={styles.selectorGroup}>
                    {(['ok', 'falla', 'danado', 'no_aplica'] as EstadoPuerto[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setValorPuerto(p.id, st)}
                        style={{
                          ...styles.statusBtn,
                          ...(currentVal === st ? estilosEstadoPuerto[st] : {}),
                        }}
                      >
                        {st === 'ok' && '✓ OK'}
                        {st === 'falla' && '⚠️ Falla'}
                        {st === 'danado' && '❌ Dañado'}
                        {st === 'no_aplica' && 'N/A'}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          <div style={{ marginTop: '14px' }}>
            <label style={styles.label}>Observaciones o detalles de puertos:</label>
            <textarea
              value={observaciones}
              onChange={(e) => setObservaciones(e.target.value)}
              placeholder="Ej. Puerto USB lateral derecho presenta falso contacto..."
              rows={2}
              style={styles.textarea}
            />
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
              {guardando ? 'Guardando...' : '💾 Guardar y Validar Tarea'}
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

export default PuertosModal;
