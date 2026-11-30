import React, { useState } from 'react';
import {
  obtenerPerfilUsuario,
  obtenerRolVerificado,
  actualizarPerfilUsuario,
  obtenerDirectorioIngenieros,
  sincronizarIngenieroEnDirectorio,
  type PerfilIngeniero,
  type RolUsuario,
} from '../../services/perfilService';
import { styles } from './PerfilUsuarioModal.styles';

interface PerfilUsuarioModalProps {
  session: any;
  onClose: () => void;
  onPerfilActualizado: (perfil: PerfilIngeniero) => void;
}

export default function PerfilUsuarioModal({
  session,
  onClose,
  onPerfilActualizado,
}: PerfilUsuarioModalProps) {
  const inicial = obtenerPerfilUsuario(session);
  // Solo un administrador verificado por el servidor puede cambiar roles y gestionar la plantilla.
  const esAdmin = obtenerRolVerificado(session) === 'administrador';
  const puedeCambiarRol = esAdmin;

  const [nombreMostrar, setNombreMostrar] = useState(inicial.nombreMostrar);
  const [nombre, setNombre] = useState(inicial.nombre);
  const [apellidos, setApellidos] = useState(inicial.apellidos);
  const [rol, setRol] = useState<RolUsuario>(inicial.rol);
  const [especialidad, setEspecialidad] = useState(inicial.especialidad);
  const [directorio, setDirectorio] = useState<PerfilIngeniero[]>(() => obtenerDirectorioIngenieros());
  const [nuevoIngNombre, setNuevoIngNombre] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [mensajeExito, setMensajeExito] = useState('');

  const handleGuardarPerfil = async (e: React.FormEvent) => {
    e.preventDefault();
    setGuardando(true);
    setMensajeExito('');

    try {
      const actualizado = await actualizarPerfilUsuario({
        id: session?.user?.id || inicial.id,
        email: session?.user?.email || inicial.email,
        nombreMostrar: nombreMostrar.trim() || `Ing. ${nombre.trim()}`,
        nombre: nombre.trim(),
        apellidos: apellidos.trim(),
        rol,
        especialidad: especialidad.trim(),
      });
      setDirectorio(obtenerDirectorioIngenieros());
      onPerfilActualizado(actualizado);
      setMensajeExito('✓ Perfil de ingeniero actualizado y sincronizado.');
      setTimeout(() => setMensajeExito(''), 3500);
    } finally {
      setGuardando(false);
    }
  };

  const handleAgregarIngenieroPlantilla = () => {
    const limpio = nuevoIngNombre.trim();
    if (!limpio) return;
    const formateado =
      limpio.toLowerCase().startsWith('ing.') || limpio.toLowerCase().startsWith('téc.')
        ? limpio
        : `Ing. ${limpio}`;

    const nuevo: PerfilIngeniero = {
      id: `ing-${Date.now()}`,
      email: `${limpio.toLowerCase().replace(/[^a-z0-9]/g, '.')}@techcare.mx`,
      nombre: limpio,
      apellidos: '',
      nombreMostrar: formateado,
      rol: 'tecnico',
      especialidad: especialidad || 'Soporte y Mantenimiento Preventivo',
      actualizadoEn: new Date().toISOString(),
    };
    const lista = sincronizarIngenieroEnDirectorio(nuevo);
    setDirectorio(lista);
    setNuevoIngNombre('');
    setMensajeExito(`✓ ${formateado} agregado a la plantilla de asignación.`);
    setTimeout(() => setMensajeExito(''), 3000);
  };

  return (
    <div style={styles.overlay} onClick={onClose}>
      <div style={styles.modalCard} onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div style={styles.header}>
          <div style={styles.headerTitleWrap}>
            <div style={styles.avatarBox}>
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#ffffff"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
            </div>
            <div>
              <h2 style={styles.title}>Perfil de Usuario e Ingenieros</h2>
              <p style={styles.subtitle}>{session?.user?.email || inicial.email}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} style={styles.closeBtn}>
            ✕
          </button>
        </div>

        <div style={styles.headerDivider} />

        {mensajeExito && <div style={styles.successBanner}>{mensajeExito}</div>}

        <div style={styles.scrollBody}>
          {/* Formulario de edición de perfil */}
          <form onSubmit={handleGuardarPerfil} style={styles.sectionCard}>
            <div style={styles.sectionHeaderRow}>
              <span style={styles.badgeRol}>
                {rol === 'administrador' ? '🛡️ ADMINISTRADOR TI' : '🔧 INGENIERO SOPORTE'}
              </span>
              <span style={{ fontSize: '11px', color: '#64748b', fontWeight: 700 }}>
                Firma activa en órdenes
              </span>
            </div>

            <div style={styles.field}>
              <label style={styles.label}>
                Nombre de Usuario / Firma de Ingeniero (para asignación):
              </label>
              <input
                type="text"
                value={nombreMostrar}
                onChange={(e) => setNombreMostrar(e.target.value)}
                placeholder="Ej. Ing. Nombre Apellido"
                required
                style={styles.input}
              />
            </div>

            <div style={styles.row2}>
              <div style={{ flex: 1 }}>
                <label style={styles.label}>Nombre(s):</label>
                <input
                  type="text"
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  placeholder="Nombre"
                  required
                  style={styles.input}
                />
              </div>
              <div style={{ flex: 1 }}>
                <label style={styles.label}>Apellidos:</label>
                <input
                  type="text"
                  value={apellidos}
                  onChange={(e) => setApellidos(e.target.value)}
                  placeholder="Apellidos"
                  style={styles.input}
                />
              </div>
            </div>

            <div style={styles.row2}>
              <div style={{ flex: 1 }}>
                <label style={styles.label}>Rol del Usuario:</label>
                <select
                  value={rol}
                  onChange={(e) => setRol(e.target.value as RolUsuario)}
                  disabled={!puedeCambiarRol}
                  title={puedeCambiarRol ? undefined : 'El rol lo asigna un administrador de TI'}
                  style={{ ...styles.input, ...(puedeCambiarRol ? {} : { opacity: 0.7, cursor: 'not-allowed' }) }}
                >
                  <option value="tecnico">Técnico / Ingeniero de Soporte</option>
                  <option value="administrador">Administrador de TI</option>
                </select>
              </div>
              <div style={{ flex: 1 }}>
                <label style={styles.label}>Especialidad Técnica:</label>
                <select
                  value={especialidad}
                  onChange={(e) => setEspecialidad(e.target.value)}
                  style={styles.input}
                >
                  <option value="Arquitectura, Almacenamiento y Diagnóstico S.M.A.R.T.">
                    Almacenamiento y S.M.A.R.T.
                  </option>
                  <option value="Refrigeración, Disipación Térmica y Mantenimiento Preventivo">
                    Refrigeración y Térmico
                  </option>
                  <option value="Electrónica de Placa Base, Puertos y Fuente de Poder">
                    Placa Base y Fuente de Poder
                  </option>
                  <option value="Gestión de Activos, Calidad y Auditoría de Servicio">
                    Auditoría y Gestión de Activos
                  </option>
                  <option value="Soporte Técnico y Mantenimiento Preventivo">
                    Soporte General Integral
                  </option>
                </select>
              </div>
            </div>

            <button type="submit" disabled={guardando} style={styles.primaryBtn}>
              {guardando ? 'Guardando cambios...' : 'Guardar mi Nombre y Perfil'}
            </button>
          </form>

          {/* Plantilla de Ingenieros para Asignación */}
          <div style={styles.sectionCard}>
            <h3 style={styles.cardHeading}>
              {esAdmin ? 'Plantilla de Ingenieros para Asignación' : 'Equipo de Ingenieros'}
            </h3>
            <p style={styles.cardSub}>
              {esAdmin
                ? 'Toca un ingeniero para usar su firma rápidamente o registra un nuevo integrante en la plantilla.'
                : 'Ingenieros registrados en TechCare. La plantilla la administra un administrador de TI.'}
            </p>

            <div style={styles.rosterList}>
              {directorio.map((ing) => {
                const esActivo = ing.nombreMostrar.toLowerCase() === nombreMostrar.trim().toLowerCase();
                return (
                  <div
                    key={ing.id}
                    onClick={() => {
                      // Un técnico no puede adoptar la firma de otro ingeniero
                      if (!esAdmin) return;
                      setNombreMostrar(ing.nombreMostrar);
                      setNombre(ing.nombre);
                      setApellidos(ing.apellidos);
                      if (puedeCambiarRol) setRol(ing.rol);
                      setEspecialidad(ing.especialidad);
                    }}
                    style={{
                      ...styles.rosterItem,
                      ...(esActivo ? styles.rosterItemActive : {}),
                      ...(esAdmin ? {} : { cursor: 'default' }),
                    }}
                  >
                    <div>
                      <strong style={{ fontSize: '13px', color: '#172554', display: 'block' }}>
                        {ing.nombreMostrar}
                      </strong>
                      <span style={{ fontSize: '11px', color: '#475569' }}>{ing.especialidad}</span>
                    </div>
                    {esActivo ? (
                      <span style={styles.activeTag}>{esAdmin ? 'Seleccionado' : 'Tú'}</span>
                    ) : (
                      esAdmin && <span style={styles.selectTag}>Usar</span>
                    )}
                  </div>
                );
              })}
            </div>

            {esAdmin && (
            <div style={{ display: 'flex', gap: '8px', marginTop: '10px' }}>
              <input
                type="text"
                value={nuevoIngNombre}
                onChange={(e) => setNuevoIngNombre(e.target.value)}
                placeholder="Nuevo ingeniero (ej. Ing. Nombre Apellido)"
                style={{ ...styles.input, flex: 1 }}
              />
              <button
                type="button"
                onClick={handleAgregarIngenieroPlantilla}
                style={styles.secondaryBtn}
              >
                + Agregar
              </button>
            </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
