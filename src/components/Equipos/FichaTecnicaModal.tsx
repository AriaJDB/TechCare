import { useState, useEffect, useRef } from 'react';
import QRCode from 'react-qr-code';
import {
  getHistorialEquipo,
  agregarMantenimiento,
  calcularResumenSemaforoEquipo,
  calcularMetricasFiabilidad,
  establecerOverrideSemaforo,
  guardarCicloEquipo,
  guardarAjusteEquipo,
  type AjustesEquipoServidor,
  type MantenimientoRecord,
} from '../../utils/historialService';
import { descargarEtiquetaQR } from '../../utils/qrExporter';
import { calcularProximaFecha, fechaLocalISO, type CicloMeses, type EstadoSemaforo } from '../../utils/mantenimiento';
import { iniciarOrden } from '../../services/checklistService';
import { ETAPAS_INFO, type EvidenciaItem } from '../../services/evidenciasService';
import { obtenerDirectorioIngenieros, obtenerPerfilUsuario } from '../../services/perfilService';
import ChecklistScreen from '../Checklist/ChecklistScreen';
import { styles } from './FichaTecnicaModal.styles';
import { mensajeDeError } from '../../utils/errores';
import AvisoFeriado from '../Comun/AvisoFeriado';

interface FichaTecnicaProps {
  equipo: any;
  onClose: () => void;
  onEdit?: (equipo: any) => void;
  onDelete?: (id: string) => void;
  onSemaforoChange?: () => void;
  currentUserEmail?: string;
  /** Administrador verificado: ajusta semáforo/ciclo y registra trabajo a nombre de otros. */
  esAdmin?: boolean;
}

type SeccionModal = 'ficha' | 'servicio' | 'historial';

const CAUSAS_RAIZ_COMUNES = [
  'Ventilador con rodamiento trabado',
  'Thermal pad / pasta térmica degradada',
  'Fuente de poder inestable',
  'Sectores defectuosos en unidad SSD/HDD',
  'Soldadura fría en puerto de placa base',
];

export default function FichaTecnicaModal({
  equipo,
  onClose,
  onEdit,
  onDelete,
  onSemaforoChange,
  currentUserEmail,
  esAdmin = false,
}: FichaTecnicaProps) {
  const perfilActual = obtenerPerfilUsuario(
    currentUserEmail ? { user: { email: currentUserEmail } } : undefined
  );
  const directorioIngenieros = obtenerDirectorioIngenieros();
  const claveEquipo = equipo.id || equipo.id_equipo || equipo.numero_serie || equipo.codigo_qr || 'default';

  const [seccionActiva, setSeccionActiva] = useState<SeccionModal>('ficha');
  const [historial, setHistorial] = useState<MantenimientoRecord[]>([]);
  const [loadingHistorial, setLoadingHistorial] = useState(true);
  const [showAddForm, setShowAddForm] = useState(false);

  // Formulario nuevo mantenimiento (HU7 / HU8 / HU9)
  const [fecha, setFecha] = useState(fechaLocalISO());
  const [subsistema, setSubsistema] = useState('Refrigeración / Térmico');
  const [diagnostico, setDiagnostico] = useState('');
  const [causaRaiz, setCausaRaiz] = useState('');
  const [tecnico, setTecnico] = useState(perfilActual.nombreMostrar || '');
  const [tipoIntervencion, setTipoIntervencion] = useState<'preventiva' | 'correctiva'>('preventiva');
  const [cicloForm, setCicloForm] = useState<CicloMeses>(6);
  const [guardando, setGuardando] = useState(false);
  const [mensajeExito, setMensajeExito] = useState('');
  const [errorFormulario, setErrorFormulario] = useState('');
  const [errorServicio, setErrorServicio] = useState('');

  // Estado reactivo para semáforo y ciclo
  const [tickSemaforo, setTickSemaforo] = useState(0);
  const [ajustesServidor, setAjustesServidor] = useState<AjustesEquipoServidor>({});

  // Checklist de servicio
  const [idOrdenActiva, setIdOrdenActiva] = useState<string | null>(null);
  const [showChecklist, setShowChecklist] = useState(false);
  const [iniciandoServicio, setIniciandoServicio] = useState(false);
  const [lightboxEvidencia, setLightboxEvidencia] = useState<EvidenciaItem | null>(null);

  const qrContainerRef = useRef<HTMLDivElement>(null);

  const cargarHistorial = async () => {
    setLoadingHistorial(true);
    const data = await getHistorialEquipo(equipo);
    setHistorial(data);
    setLoadingHistorial(false);
  };

  useEffect(() => {
    cargarHistorial();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [equipo]);

  const handleDescargarEtiqueta = () => {
    const svg = qrContainerRef.current?.querySelector('svg') || null;
    descargarEtiquetaQR(
      {
        tipo_dispositivo: equipo.tipo_dispositivo || 'Dispositivo',
        numero_serie: equipo.numero_serie || 'SN-UNKNOWN',
        procesador: equipo.procesador,
        ram: equipo.ram,
        almacenamiento: equipo.almacenamiento,
        codigo_qr: equipo.codigo_qr,
      },
      svg
    );
  };

  // Cálculo de Semáforo, Próxima Fecha (HU7/HU8) y Fiabilidad/Fallas Recurrentes (HU9)
  const resumenSemaforo = calcularResumenSemaforoEquipo({ ...equipo, ...ajustesServidor }, historial);
  const metricas = calcularMetricasFiabilidad(historial);
  const estadoSemaforo = resumenSemaforo.estadoSemaforo;
  const fechaProximoMantenimiento = resumenSemaforo.proximaFecha;
  const ultimoIngeniero = resumenSemaforo.ultimoIngeniero;

  // Ajustes del administrador: se guardan en el servidor para que todos los teléfonos
  // vean lo mismo (R-08). El aviso al ingeniero lo genera su teléfono al revisar vencimientos.
  const aplicarAjuste = async (cambios: { ciclo_meses?: CicloMeses; semaforo_manual?: EstadoSemaforo | null }) => {
    if (!esAdmin) return;
    const { aplicados, error } = await guardarAjusteEquipo(equipo, cambios);
    if (error) {
      setMensajeExito(`⚠️ ${error}`);
      setTimeout(() => setMensajeExito(''), 5000);
      return;
    }
    if (aplicados) setAjustesServidor((prev) => ({ ...prev, ...aplicados }));
    setTickSemaforo((t) => t + 1);
    if (onSemaforoChange) onSemaforoChange();
  };

  const handleCambiarCicloEquipo = async (nuevoCiclo: CicloMeses) => {
    setCicloForm(nuevoCiclo);
    await aplicarAjuste({ ciclo_meses: nuevoCiclo });
  };

  const handleCambiarSemaforo = async (nuevoEstado: EstadoSemaforo) => {
    await aplicarAjuste({ semaforo_manual: nuevoEstado });
    if (nuevoEstado === 'rojo') {
      setMensajeExito(`Semáforo en ROJO. ${ultimoIngeniero} recibirá el aviso al abrir la app.`);
      setTimeout(() => setMensajeExito(''), 4500);
    }
  };

  const handleGuardarMantenimiento = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorFormulario('');
    if (!diagnostico.trim() || !tecnico.trim() || !subsistema.trim()) {
      setErrorFormulario('Completa el diagnóstico, el subsistema y el ingeniero responsable.');
      return;
    }

    setGuardando(true);
    guardarCicloEquipo(claveEquipo, cicloForm);
    // Al registrar un nuevo mantenimiento, restablecer semáforo automático
    establecerOverrideSemaforo(claveEquipo, null);

    const fechaBase = new Date(fecha + 'T12:00:00Z');
    const proximaCalc = calcularProximaFecha(fechaBase, cicloForm).toISOString().substring(0, 10);

    const registro = await agregarMantenimiento({
      id_equipo: equipo.id || equipo.id_equipo,
      codigo_qr: equipo.codigo_qr,
      numero_serie: equipo.numero_serie,
      fecha,
      subsistema,
      diagnostico,
      causa_raiz: causaRaiz.trim() || 'Inspección y mantenimiento estándar completado',
      tecnico,
      tipo_intervencion: tipoIntervencion,
      ciclo_meses: cicloForm,
      proxima_fecha_mtto: proximaCalc,
      estado: 'completado',
    });

    setGuardando(false);
    setMensajeExito(
      registro.sincronizado === false
        ? '⚠️ Mantenimiento guardado solo en este teléfono: no se pudo sincronizar con el servidor.'
        : 'Mantenimiento y causa raíz registrados en el historial.'
    );
    setDiagnostico('');
    setCausaRaiz('');
    setShowAddForm(false);
    await cargarHistorial();
    if (onSemaforoChange) onSemaforoChange();

    setTimeout(() => setMensajeExito(''), registro.sincronizado === false ? 6000 : 3500);
  };

  const semaforoConfig = {
    verde: {
      bg: 'linear-gradient(145deg, #dcfce7 0%, #bbf7d0 100%)',
      text: '#065f46',
      dot: 'radial-gradient(circle at 35% 35%, #4ade80, #16a34a)',
    },
    amarillo: {
      bg: 'linear-gradient(145deg, #fef9c3 0%, #fde047 100%)',
      text: '#854d0e',
      dot: 'radial-gradient(circle at 35% 35%, #facc15, #ca8a04)',
    },
    rojo: {
      bg: 'linear-gradient(145deg, #ffe4e6 0%, #fecdd3 100%)',
      text: '#9f1239',
      dot: 'radial-gradient(circle at 35% 35%, #fb7185, #e11d48)',
    },
  }[estadoSemaforo];

  const semaforoTexto = {
    verde: 'Al corriente (> 15 días restantes)',
    amarillo: 'Próximo a vencer (≤ 15 días)',
    rojo: `Mantenimiento Vencido · Notificado a ${ultimoIngeniero}`,
  }[estadoSemaforo];

  const handleIniciarServicio = async () => {
    try {
      setIniciandoServicio(true);
      setErrorServicio('');
      const idEq = equipo.id || equipo.id_equipo;
      const orden = await iniciarOrden(idEq);
      setIdOrdenActiva(orden.id_orden);
      setShowChecklist(true);
    } catch (err) {
      // Antes se abría una "orden local" que nunca se guardaba en el servidor (R-05).
      // Ahora se muestra el motivo real y el técnico puede reintentar.
      setErrorServicio(mensajeDeError(err, 'No se pudo iniciar la orden de servicio. Revisa tu conexión e intenta de nuevo.'));
    } finally {
      setIniciandoServicio(false);
    }
  };

  if (showChecklist && idOrdenActiva) {
    return (
      <div style={styles.overlay}>
        <div style={{ ...styles.modalCard, overflowY: 'auto', maxHeight: '95vh', WebkitOverflowScrolling: 'touch' }}>
          <ChecklistScreen
            idOrden={idOrdenActiva}
            equipo={equipo}
            esAdmin={esAdmin}
            tecnicoActual={perfilActual.nombreMostrar}
            onBack={() => {
              setShowChecklist(false);
              cargarHistorial();
              if (onSemaforoChange) onSemaforoChange();
            }}
            onOrdenCerrada={() => {
              setShowChecklist(false);
              setSeccionActiva('historial');
              cargarHistorial();
              if (onSemaforoChange) onSemaforoChange();
            }}
          />
        </div>
      </div>
    );
  }

  return (
    <div style={styles.overlay} data-semaforo-tick={tickSemaforo}>
      <div style={styles.modalCard}>
        {/* Cabecera del modal */}
        <div style={styles.header}>
          <div style={styles.headerTitleWrap}>
            <div style={styles.headerIconBox}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
                <line x1="8" y1="21" x2="16" y2="21" />
                <line x1="12" y1="17" x2="12" y2="21" />
              </svg>
            </div>
            <div>
              <h2 style={styles.title}>
                {seccionActiva === 'ficha'
                  ? 'Ficha Técnica del Equipo'
                  : seccionActiva === 'servicio'
                  ? 'Servicio Técnico y Verificaciones'
                  : 'Historial de Servicio y Fallas'}
              </h2>
              <p style={styles.subtitle}>Detalles de hardware y trazabilidad</p>
            </div>
          </div>
          <button onClick={onClose} style={styles.closeBtn} title="Cerrar">
            ✕
          </button>
        </div>

        <div style={styles.headerDivider} />

        {mensajeExito && <div style={styles.successBanner}>{mensajeExito}</div>}

        <div style={styles.scrollBody}>
          {/* ALERTA DE FALLA RECURRENTE DETECTADA (HU9) */}
          {metricas.alertasRecurrentes.length > 0 && (
            <div style={styles.recurrentAlertCard}>
              <div style={styles.recurrentAlertHeader}>
                <span style={{ fontSize: '18px' }}>⚠️</span>
                <div>
                  <strong style={styles.recurrentAlertTitle}>
                    Falla Recurrente Detectada ({metricas.alertasRecurrentes[0].subsistema})
                  </strong>
                  <span style={styles.recurrentAlertSub}>
                    {metricas.alertasRecurrentes[0].totalIncidencias} intervenciones correctivas registradas en este subsistema
                  </span>
                </div>
              </div>
              <p style={styles.recurrentAlertBody}>
                <strong>Causas raíz previas:</strong>{' '}
                {metricas.alertasRecurrentes[0].causasRaizPrevias.join(' · ')}
              </p>
              <p style={styles.recurrentAlertHint}>
                💡 <strong>Recomendación antes de cerrar orden:</strong>{' '}
                {metricas.alertasRecurrentes[0].sugerenciaRevision}
              </p>
            </div>
          )}

          {/* SECCIÓN 1: FICHA TÉCNICA */}
          {seccionActiva === 'ficha' && (
            <div style={styles.specsCard}>
              <div style={styles.badgesTopRow}>
                <span style={styles.tipoBadge}>
                  {equipo.tipo_dispositivo ? equipo.tipo_dispositivo.toUpperCase() : 'DESKTOP'}
                </span>
                <span style={{ ...styles.semaforoBadge, background: semaforoConfig.bg, color: semaforoConfig.text }}>
                  <span style={{ ...styles.semaforoDot, background: semaforoConfig.dot }} />
                  {estadoSemaforo.toUpperCase()}
                </span>
              </div>

              <h3 style={styles.serialTitle}>SN: {equipo.numero_serie}</h3>
              <p style={styles.semaforoDesc}>{semaforoTexto}</p>

              {/* Ajuste manual de semáforo y ciclo: solo administradores */}
              {esAdmin && (
                <div style={styles.semaforoControlBox}>
                  <div style={styles.semaforoControlRow}>
                    <span style={styles.controlLabel}>Estado del Semáforo:</span>
                    <div style={styles.semaforoSwitchGroup}>
                      {(['verde', 'amarillo', 'rojo'] as EstadoSemaforo[]).map((est) => {
                        const active = estadoSemaforo === est;
                        const colors = {
                          verde: { bg: '#dcfce7', color: '#065f46', dot: '#16a34a', label: 'Verde' },
                          amarillo: { bg: '#fef9c3', color: '#854d0e', dot: '#ca8a04', label: 'Amarillo' },
                          rojo: { bg: '#ffe4e6', color: '#9f1239', dot: '#e11d48', label: 'Rojo' },
                        }[est];
                        return (
                          <button
                            key={est}
                            type="button"
                            onClick={() => handleCambiarSemaforo(est)}
                            style={{
                              ...styles.semaforoSwitchBtn,
                              background: active ? colors.bg : '#ffffff',
                              color: active ? colors.color : '#475569',
                              border: active ? `1.5px solid ${colors.dot}` : '1px solid rgba(255,255,255,0.9)',
                              fontWeight: active ? 800 : 600,
                            }}
                          >
                            <span
                              style={{
                                width: '8px',
                                height: '8px',
                                borderRadius: '50%',
                                backgroundColor: colors.dot,
                                display: 'inline-block',
                              }}
                            />
                            {colors.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div style={{ ...styles.semaforoControlRow, marginTop: '8px' }}>
                    <span style={styles.controlLabel}>Ciclo programado:</span>
                    <div style={styles.semaforoSwitchGroup}>
                      {([3, 6, 12] as CicloMeses[]).map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => handleCambiarCicloEquipo(c)}
                          style={{
                            ...styles.cicloPillBtn,
                            ...(resumenSemaforo.cicloMeses === c ? styles.cicloPillBtnActive : {}),
                          }}
                        >
                          {c}m
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              <div style={styles.specsGrid}>
                <div style={styles.specItem}>
                  <span style={styles.specLabel}>Procesador</span>
                  <span style={styles.specValue}>{equipo.procesador || 'No especificado'}</span>
                </div>
                <div style={styles.specItem}>
                  <span style={styles.specLabel}>Memoria RAM</span>
                  <span style={styles.specValue}>{equipo.ram || 'No especificado'}</span>
                </div>
                <div style={styles.specItem}>
                  <span style={styles.specLabel}>Almacenamiento</span>
                  <span style={styles.specValue}>{equipo.almacenamiento || 'No especificado'}</span>
                </div>
                <div style={styles.specItem}>
                  <span style={styles.specLabel}>Próximo Mant. ({resumenSemaforo.cicloMeses}m)</span>
                  <span style={styles.specValue}>{fechaProximoMantenimiento}</span>
                  <AvisoFeriado fecha={fechaProximoMantenimiento} compacto />
                </div>
                <div style={styles.specItem}>
                  <span style={styles.specLabel}>Último Ingeniero</span>
                  <span style={styles.specValue}>{ultimoIngeniero}</span>
                </div>
                <div style={styles.specItem}>
                  <span style={styles.specLabel}>Fiabilidad del Activo</span>
                  <span style={styles.specValue}>
                    {metricas.indiceFiabilidad}% ({metricas.preventivas}P / {metricas.correctivas}C)
                  </span>
                </div>
              </div>

              {/* Tarjeta de Código QR de la Ficha */}
              <div style={styles.qrSectionCard}>
                <div style={styles.qrTopRow}>
                  <div ref={qrContainerRef} style={styles.qrBox} data-qr-value={equipo.codigo_qr}>
                    <QRCode value={equipo.codigo_qr} size={112} />
                  </div>
                  <div style={styles.qrInfoCol}>
                    <strong style={styles.qrTitleLabel}>Código QR</strong>
                    <p style={styles.qrCodeText}>{equipo.codigo_qr}</p>
                  </div>
                </div>

                <div style={styles.qrButtonsRow}>
                  <button onClick={handleDescargarEtiqueta} style={styles.downloadBtn}>
                    <span>↓</span>
                    <span>Descargar Etiqueta</span>
                  </button>
                </div>

                <p style={styles.printHint}>
                  Descarga la etiqueta en tu dispositivo para adherirla en la carcasa física del equipo.
                </p>
              </div>

              {/* Botones de Editar y Eliminar */}
              {(onEdit || onDelete) && (
                <div style={styles.editDeleteRow}>
                  {onEdit && (
                    <button type="button" onClick={() => onEdit(equipo)} style={styles.editEquipoBtn}>
                      Editar Equipo
                    </button>
                  )}
                  {onDelete && (
                    <button
                      type="button"
                      onClick={() => onDelete(equipo.id || equipo.id_equipo)}
                      style={styles.deleteEquipoBtn}
                    >
                      Eliminar Equipo
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* SECCIÓN 2: CHECKLIST DE SERVICIO */}
          {seccionActiva === 'servicio' && (
            <div style={styles.serviceSection}>
              <div style={styles.serviceHeaderLine}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#1e40af" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
                </svg>
                <h4 style={styles.serviceSectionTitle}>Servicio Técnico y Verificaciones</h4>
              </div>
              <p style={styles.serviceSectionSub}>
                Inicia la orden de servicio o reanuda el checklist de inspección técnica (limpieza, ventiladores, pasta térmica, puertos, temperatura, diagnóstico S.M.A.R.T. y fotografías de evidencia). Al cerrar la orden, el patrón Observer actualizará automáticamente la próxima fecha de mantenimiento, el semáforo y el análisis de causas raíz.
              </p>
              {errorServicio && (
                <p role="alert" style={{ color: '#b91c1c', fontSize: '12.5px', fontWeight: 700, margin: '0 0 10px' }}>
                  {errorServicio}
                </p>
              )}
              <button onClick={handleIniciarServicio} disabled={iniciandoServicio} style={styles.iniciarServicioBtn}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
                </svg>
                <span>{iniciandoServicio ? 'Iniciando orden...' : 'Iniciar servicio / Abrir Checklist'}</span>
              </button>
            </div>
          )}

          {/* SECCIÓN 3: HISTORIAL DE SERVICIO Y FALLAS (HU9) */}
          {seccionActiva === 'historial' && (
            <div style={styles.historialSection}>
              <div style={styles.historialHeader}>
                <div>
                  <h3 style={styles.sectionHeading}>Historial de Servicio y Fallas</h3>
                  <p style={styles.sectionSub}>
                    Trazabilidad cronológica inversa, causas raíz y evidencias (Fiabilidad: {metricas.indiceFiabilidad}%)
                  </p>
                </div>
                <button onClick={() => setShowAddForm(!showAddForm)} style={styles.addMaintenanceBtn}>
                  {showAddForm ? 'Cancelar' : '+ Registrar Mantenimiento'}
                </button>
              </div>

              {/* Formulario nuevo mantenimiento con Causa Raíz e Ingeniero Asignado */}
              {showAddForm && (
                <form onSubmit={handleGuardarMantenimiento} style={styles.newForm}>
                  <h4 style={styles.newFormTitle}>Nuevo Registro de Mantenimiento y Causa Raíz</h4>
                  <div style={styles.formGrid}>
                    <div>
                      <label style={styles.label}>Fecha de Intervención</label>
                      <input
                        type="date"
                        value={fecha}
                        onChange={(e) => setFecha(e.target.value)}
                        required
                        style={styles.input}
                      />
                    </div>
                    <div>
                      <label style={styles.label}>Subsistema Intervenido</label>
                      <select value={subsistema} onChange={(e) => setSubsistema(e.target.value)} style={styles.input}>
                        <option value="Refrigeración / Térmico">Refrigeración / Térmico</option>
                        <option value="Almacenamiento (SSD / Disco)">Almacenamiento (SSD / Disco)</option>
                        <option value="Memoria RAM">Memoria RAM</option>
                        <option value="Fuente de poder y Batería">Fuente de poder y Batería</option>
                        <option value="Placa Base y Conectores">Placa Base y Conectores</option>
                        <option value="Pantalla y Video">Pantalla y Video</option>
                        <option value="Sistema Operativo y Firmware">Sistema Operativo y Firmware</option>
                      </select>
                    </div>
                  </div>

                  <div style={styles.formGrid}>
                    <div>
                      <label style={styles.label}>Tipo de Intervención</label>
                      <select
                        value={tipoIntervencion}
                        onChange={(e) => setTipoIntervencion(e.target.value as any)}
                        style={styles.input}
                      >
                        <option value="preventiva">Preventiva</option>
                        <option value="correctiva">Correctiva (Falla)</option>
                      </select>
                    </div>
                    <div>
                      <label style={styles.label}>Ciclo Próximo Mant.</label>
                      <select
                        value={cicloForm}
                        onChange={(e) => setCicloForm(Number(e.target.value) as CicloMeses)}
                        style={styles.input}
                      >
                        <option value={3}>Cada 3 meses</option>
                        <option value={6}>Cada 6 meses (Estándar)</option>
                        <option value={12}>Cada 12 meses</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label style={styles.label}>Ingeniero Responsable Asignado</label>
                    {!esAdmin ? (
                      // Un técnico registra el trabajo a su propio nombre
                      <input type="text" value={tecnico} readOnly style={{ ...styles.input, opacity: 0.85 }} />
                    ) : (
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <select
                        value={tecnico}
                        onChange={(e) => setTecnico(e.target.value)}
                        style={{ ...styles.input, flex: 1 }}
                      >
                        {directorioIngenieros.map((ing) => (
                          <option key={ing.id} value={ing.nombreMostrar}>
                            {ing.nombreMostrar} ({ing.especialidad.split(',')[0]})
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={tecnico}
                        onChange={(e) => setTecnico(e.target.value)}
                        required
                        placeholder="O escribe nombre"
                        style={{ ...styles.input, flex: 1 }}
                      />
                    </div>
                    )}
                  </div>

                  <div>
                    <label style={styles.label}>Diagnóstico y Acciones Realizadas</label>
                    <textarea
                      value={diagnostico}
                      onChange={(e) => setDiagnostico(e.target.value)}
                      required
                      placeholder="Describe los hallazgos técnicos, pruebas ejecutadas y reparaciones aplicadas..."
                      rows={2}
                      style={{ ...styles.input, resize: 'vertical' }}
                    />
                  </div>

                  <div>
                    <label style={styles.label}>Causa Raíz Identificada</label>
                    <input
                      type="text"
                      value={causaRaiz}
                      onChange={(e) => setCausaRaiz(e.target.value)}
                      placeholder="Ej. Ventilador con rodamiento trabado o thermal pad degradado"
                      style={styles.input}
                    />
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', marginTop: '6px' }}>
                      {CAUSAS_RAIZ_COMUNES.map((sug) => (
                        <button
                          key={sug}
                          type="button"
                          onClick={() => setCausaRaiz(sug)}
                          style={styles.causaChip}
                        >
                          {sug}
                        </button>
                      ))}
                    </div>
                  </div>

                  {errorFormulario && (
                    <p role="alert" style={{ color: '#b91c1c', fontSize: '12px', fontWeight: 600, margin: 0 }}>
                      {errorFormulario}
                    </p>
                  )}
                  <button type="submit" disabled={guardando} style={styles.saveBtn}>
                    {guardando ? 'Guardando...' : 'Guardar e Integrar al Historial'}
                  </button>
                </form>
              )}

              {loadingHistorial ? (
                <p style={{ color: '#64748b', textAlign: 'center', padding: '20px', fontWeight: 600 }}>
                  Cargando historial técnico...
                </p>
              ) : historial.length === 0 ? (
                <div style={styles.emptyHistorial}>
                  <p>No hay mantenimientos previos registrados para este equipo.</p>
                </div>
              ) : (
                <div style={styles.timeline}>
                  {historial.map((item, idx) => (
                    <div key={item.id || idx} style={styles.timelineCard}>
                      <div style={styles.timelineHeader}>
                        <div style={styles.timelineSubsistema}>
                          <span style={styles.tagSubsistema}>{item.subsistema}</span>
                          <span
                            style={{
                              ...styles.tagTipo,
                              color: item.tipo_intervencion === 'correctiva' ? '#be123c' : '#065f46',
                              background: item.tipo_intervencion === 'correctiva' ? '#ffe4e6' : '#dcfce7',
                              padding: '3px 8px',
                              borderRadius: '8px',
                            }}
                          >
                            {item.tipo_intervencion === 'correctiva' ? 'Correctivo' : 'Preventivo'}
                          </span>
                        </div>
                        <span style={styles.timelineFecha}>{item.fecha}</span>
                      </div>

                      <div style={styles.timelineBody}>
                        <p style={styles.diagnosticoLabel}>Diagnóstico técnico:</p>
                        <p style={styles.diagnosticoText}>{item.diagnostico}</p>
                        {item.causa_raiz && (
                          <div style={styles.causaRaizBox}>
                            <span style={styles.causaRaizLabel}>🔍 Causa raíz subyacente:</span>{' '}
                            <span style={styles.causaRaizValue}>{item.causa_raiz}</span>
                          </div>
                        )}
                      </div>

                      {/* Bloque de evidencias fotográficas (HU6 / Sprint 7) */}
                      {item.evidencias && item.evidencias.length > 0 && (
                        <div style={styles.evidenciasBlock}>
                          <div style={styles.evidenciasHeaderRow}>
                            <span style={styles.evidenciasTitle}>
                              Evidencia Fotográfica ({item.evidencias.length}/3)
                            </span>
                          </div>
                          <div style={styles.evidenciasRow}>
                            {item.evidencias.map((ev: EvidenciaItem) => {
                              const info = ETAPAS_INFO[ev.etapa] || ETAPAS_INFO.antes;
                              return (
                                <div
                                  key={ev.id_evidencia}
                                  style={styles.evidenciaThumbCard}
                                  onClick={() => setLightboxEvidencia(ev)}
                                >
                                  <img
                                    src={ev.signed_url || ev.url_imagen}
                                    alt={`Evidencia ${ev.etapa}`}
                                    style={styles.evidenciaThumbImg}
                                  />
                                  <span
                                    style={{
                                      ...styles.evidenciaStageTag,
                                      background: info.bgClay,
                                      color: info.color,
                                    }}
                                  >
                                    {ev.etapa.toUpperCase()}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <div style={styles.timelineFooter}>
                        <span style={styles.tecnicoLabel}>
                          Ingeniero responsable: <strong>{item.tecnico}</strong>
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Barra Inferior de Pestañas Claymorphism */}
        <div style={styles.footerActions}>
          <button
            type="button"
            onClick={() => setSeccionActiva('ficha')}
            style={seccionActiva === 'ficha' ? styles.sectionBtnActive : styles.sectionBtnInactive}
          >
            Ficha Técnica
            <br />
            del Equipo
          </button>
          <button
            type="button"
            onClick={() => setSeccionActiva('servicio')}
            style={seccionActiva === 'servicio' ? styles.sectionBtnActive : styles.sectionBtnInactive}
          >
            Servicio Técnico
            <br />
            y Verificaciones
          </button>
          <button
            type="button"
            onClick={() => setSeccionActiva('historial')}
            style={seccionActiva === 'historial' ? styles.sectionBtnActive : styles.sectionBtnInactive}
          >
            Historial de
            <br />
            Mantenimientos
          </button>
        </div>

        {/* Modal Lightbox de Evidencia Fotográfica */}
        {lightboxEvidencia && (
          <div style={styles.lightboxOverlay} onClick={() => setLightboxEvidencia(null)}>
            <div style={styles.lightboxCard} onClick={(e) => e.stopPropagation()}>
              <div style={styles.lightboxHeader}>
                <strong>
                  Evidencia: {ETAPAS_INFO[lightboxEvidencia.etapa]?.titulo || lightboxEvidencia.etapa}
                </strong>
                <button onClick={() => setLightboxEvidencia(null)} style={styles.closeBtn}>
                  ✕
                </button>
              </div>
              <img
                src={lightboxEvidencia.signed_url || lightboxEvidencia.url_imagen}
                alt={lightboxEvidencia.etapa}
                style={{ width: '100%', borderRadius: '18px', display: 'block' }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
