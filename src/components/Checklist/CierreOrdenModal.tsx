import React, { useState } from 'react';
import type { ChecklistItem, OrdenServicio } from '../../services/checklistService';
import { TAREAS_INFO } from '../../services/checklistService';
import { calcularProximaFecha, fechaCalendarioLocal, type CicloMeses } from '../../utils/mantenimiento';
import { obtenerDirectorioIngenieros, obtenerPerfilUsuario } from '../../services/perfilService';
import { ordenServicioBus } from '../../services/ordenServicioObserver';
import { mensajeDeError } from '../../utils/errores';
import { styles } from './CierreOrdenModal.styles';

interface CierreOrdenModalProps {
  items: ChecklistItem[];
  isCompleto: boolean;
  equipo?: any;
  idOrden?: string;
  onCerrarOrden: (params: {
    cicloMeses?: CicloMeses;
    diagnostico?: string;
    causaRaiz?: string;
    subsistemaAtendido?: string;
    tipoIntervencion?: 'preventiva' | 'correctiva';
    tecnicoResponsable?: string;
  }) => Promise<OrdenServicio>;
  onClose: () => void;
  onSuccess: () => void;
  /** Administrador verificado: puede cerrar la orden a nombre de otro ingeniero. */
  esAdmin?: boolean;
  /** Firma del usuario con sesión; un técnico siempre cierra a su propio nombre. */
  tecnicoActual?: string;
}

const CAUSAS_RAIZ_SUGERIDAS = [
  'Ventilador con rodamiento trabado / obstruido',
  'Thermal pad o pasta térmica degradada',
  'Fuente de poder inestable o variación de voltaje',
  'Sectores reasignados / desgaste NAND en SSD',
  'Soldadura fría o sulfatación en puerto físico',
];

export const CierreOrdenModal: React.FC<CierreOrdenModalProps> = ({
  items,
  isCompleto,
  equipo,
  idOrden,
  onCerrarOrden,
  onClose,
  onSuccess,
  esAdmin = false,
  tecnicoActual,
}) => {
  const perfilActual = obtenerPerfilUsuario();
  const directorioIngenieros = obtenerDirectorioIngenieros();

  const [ciclo, setCiclo] = useState<CicloMeses>(6);
  const [tipoIntervencion, setTipoIntervencion] = useState<'preventiva' | 'correctiva'>('preventiva');
  const [subsistema, setSubsistema] = useState('Refrigeración / Térmico');
  const [tecnico, setTecnico] = useState(tecnicoActual || perfilActual.nombreMostrar || '');
  const [diagnostico, setDiagnostico] = useState('Mantenimiento integral preventivo realizado con éxito.');
  const [causaRaiz, setCausaRaiz] = useState('Degradación natural de compuesto térmico por ciclo operativo');
  const [guardando, setGuardando] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const pendientes = items.filter((it) => it.obligatorio && !it.completado);
  const proximaCalculada = calcularProximaFecha(fechaCalendarioLocal(), ciclo).toISOString().substring(0, 10);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isCompleto) {
      setErrorMsg('No es posible cerrar la orden: faltan tareas obligatorias por completar.');
      return;
    }

    setGuardando(true);
    setErrorMsg(null);
    try {
      await onCerrarOrden({
        cicloMeses: ciclo,
        tipoIntervencion,
        subsistemaAtendido: subsistema,
        diagnostico,
        causaRaiz,
        tecnicoResponsable: tecnico,
      });

      // Emitir evento al bus Observer por si el cierre fue en modo offline/local
      if (equipo) {
        await ordenServicioBus.emitirOrdenCerrada({
          idOrden: idOrden || `ord-${Date.now()}`,
          idEquipo: equipo.id || equipo.id_equipo || 'eq-local',
          numeroSerie: equipo.numero_serie,
          tipoDispositivo: equipo.tipo_dispositivo,
          codigoQr: equipo.codigo_qr,
          fechaCierre: fechaCalendarioLocal(),
          cicloMeses: ciclo,
          tipoIntervencion,
          subsistemaAtendido: subsistema,
          diagnostico,
          causaRaiz,
          tecnicoResponsable: tecnico,
        });
      }

      onSuccess();
    } catch (err) {
      setErrorMsg(mensajeDeError(err, 'Error al cerrar la orden de servicio.'));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div style={styles.overlay}>
      <div style={styles.modalCard}>
        <div style={styles.header}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span style={{ fontSize: '22px' }}>🔒</span>
            <div>
              <h3 style={styles.title}>Cierre de Orden de Servicio</h3>
              <p style={styles.subtitle}>Programación, Semáforo y Dictamen Técnico</p>
            </div>
          </div>
          <button onClick={onClose} style={styles.closeBtn} type="button">
            ✕
          </button>
        </div>

        {/* Si el checklist está incompleto, bloquear el cierre */}
        {!isCompleto ? (
          <div style={styles.blockedBody}>
            <div style={styles.errorAlert}>
              <span style={{ fontSize: '20px' }}>⛔</span>
              <div>
                <strong style={{ fontSize: '13px', display: 'block' }}>
                  Cierre de orden bloqueado
                </strong>
                <p style={{ margin: '4px 0 0 0', fontSize: '12px' }}>
                  Para garantizar la calidad del servicio, el sistema no permite cerrar la
                  orden hasta que todas las verificaciones obligatorias estén completadas.
                </p>
              </div>
            </div>

            <div style={styles.pendingSection}>
              <h4 style={styles.pendingTitle}>
                Verificaciones pendientes ({pendientes.length}):
              </h4>
              <div style={styles.pendingList}>
                {pendientes.map((p) => {
                  const info = TAREAS_INFO[p.tarea];
                  return (
                    <div key={p.id_item} style={styles.pendingItem}>
                      <span>{info?.icon || '⚠️'}</span>
                      <span style={{ fontWeight: 700, flex: 1 }}>{info?.titulo || p.tarea}</span>
                      <span style={styles.tagPending}>Pendiente</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <button type="button" onClick={onClose} style={styles.backToChecklistBtn}>
              ➔ Volver al checklist y completar tareas
            </button>
          </div>
        ) : (
          /* FORMULARIO DE CIERRE CUANDO ESTÁ 100% COMPLETO */
          <form onSubmit={handleSubmit} style={styles.body}>
            <div style={styles.successAlert}>
              <span style={{ fontSize: '20px' }}>🎉</span>
              <div>
                <strong style={{ fontSize: '13px', display: 'block' }}>
                  ¡Checklist 100% Completo!
                </strong>
                <p style={{ margin: '2px 0 0 0', fontSize: '12px' }}>
                  Próxima fecha calculada ({ciclo} meses): <strong>{proximaCalculada}</strong>
                </p>
              </div>
            </div>

            {errorMsg && (
              <div style={styles.errorBanner}>
                <span>⚠️ {errorMsg}</span>
              </div>
            )}

            <div style={styles.fieldGroup}>
              <label style={styles.label}>
                Ciclo para próximo mantenimiento — Próxima fecha: {proximaCalculada}
              </label>
              <div style={styles.cycleGrid}>
                {([3, 6, 12] as CicloMeses[]).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCiclo(c)}
                    style={{
                      ...styles.cycleBtn,
                      ...(ciclo === c ? styles.cycleBtnActive : {}),
                    }}
                  >
                    {c} meses {c === 6 ? '(Estándar)' : ''}
                  </button>
                ))}
              </div>
            </div>

            <div style={styles.row}>
              <div style={{ flex: 1 }}>
                <label style={styles.label}>Ingeniero Responsable:</label>
                {esAdmin ? (
                  <select
                    value={tecnico}
                    onChange={(e) => setTecnico(e.target.value)}
                    style={styles.select}
                  >
                    {!directorioIngenieros.some((ing) => ing.nombreMostrar === tecnico) && tecnico && (
                      <option value={tecnico}>{tecnico}</option>
                    )}
                    {directorioIngenieros.map((ing) => (
                      <option key={ing.id} value={ing.nombreMostrar}>
                        {ing.nombreMostrar}
                      </option>
                    ))}
                  </select>
                ) : (
                  // Un técnico cierra la orden a su propio nombre
                  <input type="text" value={tecnico} readOnly style={{ ...styles.select, opacity: 0.85 }} />
                )}
              </div>

              <div style={{ flex: 1 }}>
                <label style={styles.label}>Tipo de Intervención:</label>
                <select
                  value={tipoIntervencion}
                  onChange={(e) => setTipoIntervencion(e.target.value as any)}
                  style={styles.select}
                >
                  <option value="preventiva">Preventiva (Programada)</option>
                  <option value="correctiva">Correctiva (Por falla)</option>
                </select>
              </div>
            </div>

            <div>
              <label style={styles.label}>Subsistema Atendido:</label>
              <select
                value={subsistema}
                onChange={(e) => setSubsistema(e.target.value)}
                style={styles.select}
              >
                <option value="Refrigeración / Térmico">Refrigeración / Térmico</option>
                <option value="Almacenamiento (SSD / Disco)">Almacenamiento (SSD / Disco)</option>
                <option value="Placa Base y Conectores">Placa Base y Conectores</option>
                <option value="Fuente de poder y Batería">Fuente de poder y Batería</option>
                <option value="Pantalla y Video">Pantalla y Video</option>
                <option value="Sistema Operativo y Firmware">Sistema Operativo y Firmware</option>
              </select>
            </div>

            <div>
              <label style={styles.label}>Diagnóstico y Dictamen Final:</label>
              <textarea
                value={diagnostico}
                onChange={(e) => setDiagnostico(e.target.value)}
                rows={2}
                required
                style={styles.textarea}
              />
            </div>

            <div>
              <label style={styles.label}>Causa Raíz Identificada:</label>
              <input
                type="text"
                value={causaRaiz}
                onChange={(e) => setCausaRaiz(e.target.value)}
                placeholder="Ej. Ventilador con rodamiento trabado o pasta térmica seca"
                style={styles.input}
              />
              <div style={styles.chipsRow}>
                {CAUSAS_RAIZ_SUGERIDAS.map((sug) => (
                  <button
                    key={sug}
                    type="button"
                    onClick={() => setCausaRaiz(sug)}
                    style={styles.chipBtn}
                  >
                    {sug}
                  </button>
                ))}
              </div>
            </div>

            <div style={styles.footer}>
              <button type="submit" disabled={guardando} style={styles.closeOrderBtn}>
                {guardando ? 'Cerrando orden...' : '🔒 Cerrar Orden y Actualizar Semáforo'}
              </button>
              <button type="button" onClick={onClose} style={styles.cancelBtn}>
                Cancelar
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
