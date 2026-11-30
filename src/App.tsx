import { useState, useEffect } from 'react';
import { supabase } from './supabaseClient';
import EquiposCatalog from './components/Equipos/EquiposCatalog';
import ConfirmDialog from './components/Comun/ConfirmDialog';
import { contarPendientesSinSincronizar, limpiarDatosLocales } from './services/sesionLocal';
import {
  isBiometricEnrolled,
  getEnrolledUser,
  enrollBiometric,
  loginWithBiometric,
  purgarContrasenasLegadas,
} from './services/biometricAuthService';
import { mensajeDeError } from './utils/errores';
import { styles } from './App.styles';

const EyeIcon = ({ visible, size = 18, color = '#475569' }: { visible: boolean; size?: number; color?: string }) => {
  if (visible) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        style={{ display: 'block' }}
      >
        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
        <circle cx="12" cy="12" r="3" />
      </svg>
    );
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ display: 'block' }}
    >
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  );
};

const UserIcon = ({ size = 17, color = '#475569' }: { size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
    <circle cx="12" cy="7" r="4" />
  </svg>
);

const MailIcon = ({ size = 18, color = '#475569' }: { size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
    <polyline points="22,6 12,13 2,6" />
  </svg>
);

const LockIcon = ({ size = 18, color = '#475569' }: { size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
  </svg>
);

export default function App() {
  const initialEnrolled = getEnrolledUser();
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState(() => initialEnrolled?.email || '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [nombre, setNombre] = useState('');
  const [apellidos, setApellidos] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [session, setSession] = useState<any>(null);
  const [biometricUser, setBiometricUser] = useState<any>(() => initialEnrolled);
  const [autoEnrollBiometric, setAutoEnrollBiometric] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [pendientesAlSalir, setPendientesAlSalir] = useState<number | null>(null);

  const handleNativeBiometricLogin = async (targetEmailParam?: string) => {
    setErrorMessage('');
    setSuccessMessage('');
    const targetEmail = (targetEmailParam || email.trim() || biometricUser?.email || '').toLowerCase().trim();
    if (!targetEmail) {
      setErrorMessage('Por favor ingresa tu correo para iniciar sesión con huella.');
      return;
    }

    if (!isBiometricEnrolled(targetEmail)) {
      setErrorMessage(`El correo "${targetEmail}" no tiene huella vinculada en este teléfono. Ingresa con contraseña primero.`);
      return;
    }

    setLoading(true);
    try {
      const res = await loginWithBiometric(targetEmail);
      if (res.success) {
        setSuccessMessage('✓ Identidad verificada con éxito');
      } else {
        if (res.error && !res.error.toLowerCase().includes('cancelad')) {
          setErrorMessage(res.error);
        }
      }
    } catch (err) {
      setErrorMessage(mensajeDeError(err, 'Error en el sensor biométrico.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // Borra contraseñas que versiones anteriores guardaron en localStorage.
    purgarContrasenasLegadas();

    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
    });

    return () => subscription.unsubscribe();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMessage('');
    setSuccessMessage('');

    if (!isLogin && password !== confirmPassword) {
      setErrorMessage('Las contraseñas no coinciden.');
      setLoading(false);
      return;
    }

    try {
      if (isLogin) {
        const cleanEmail = email.trim().toLowerCase();
        const prevEnrolled = getEnrolledUser();
        const emailChanged = !prevEnrolled || prevEnrolled.email.toLowerCase().trim() !== cleanEmail;

        const { data, error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });

        if (error) {
          if (error.message?.toLowerCase().includes('fetch') || (error as any).status === 0) {
            setErrorMessage('Error de conexión con el servidor. Revisa tu conexión a internet.');
          } else if (error.message === 'Invalid login credentials') {
            setErrorMessage('Credenciales inválidas. Verifica tu correo y contraseña.');
          } else {
            setErrorMessage(mensajeDeError(error, 'Error al iniciar sesión.'));
          }
        } else if (data?.user) {
          if (autoEnrollBiometric || emailChanged) {
            await enrollBiometric(
              {
                id: data.user.id,
                email: data.user.email || cleanEmail,
                nombre: data.user.user_metadata?.nombre || '',
              },
              password
            );
            setBiometricUser(getEnrolledUser());
          }
        }
      } else {
        const { data: registro, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              nombre,
              apellidos,
            },
          },
        });

        if (error) {
          // Registro cerrado en Supabase (R-03): las cuentas las crea un administrador
          if (/signups? not allowed|signup is disabled/i.test(error.message)) {
            setErrorMessage('El registro está cerrado. Pide a un administrador de TI que cree tu cuenta.');
          } else {
            setErrorMessage(error.message);
          }
        } else if (!registro?.session) {
          // Con confirmación de correo activada, la cuenta no se puede usar hasta confirmarla
          setSuccessMessage('Te enviamos un correo para confirmar tu cuenta. Ábrelo y después inicia sesión.');
          setIsLogin(true);
        } else {
          setSuccessMessage('¡Registro exitoso! Ya puedes iniciar sesión.');
          setIsLogin(true);
        }
      }
    } catch (err) {
      setErrorMessage(mensajeDeError(err, 'Error en la solicitud.'));
    } finally {
      setLoading(false);
    }
  };

  // Cierre de sesión: se borran los datos de TechCare del teléfono (R-06). Si hay registros
  // que no llegaron al servidor, se pide confirmación porque se perderían.
  const cerrarSesionDefinitivo = async () => {
    setPendientesAlSalir(null);
    await supabase.auth.signOut();
    limpiarDatosLocales();
    // Recarga para vaciar también las copias en memoria de esta sesión
    if (typeof window !== 'undefined') window.location.reload();
  };

  const handleLogout = async () => {
    const pendientes = contarPendientesSinSincronizar();
    if (pendientes > 0) {
      setPendientesAlSalir(pendientes);
      return;
    }
    await cerrarSesionDefinitivo();
  };

  if (session) {
    return (
      <div style={styles.phoneContainer}>
        <div style={styles.blobTopLeft} />
        <div style={styles.blobTopRight} />
        <div style={styles.blobBottomRight} />
        <div style={styles.innerScreenCatalog}>
          <EquiposCatalog session={session} onLogout={handleLogout} />
          {pendientesAlSalir !== null && (
            <ConfirmDialog
              titulo="Hay registros sin sincronizar"
              mensaje={`${pendientesAlSalir} ${pendientesAlSalir === 1 ? 'mantenimiento no se ha enviado' : 'mantenimientos no se han enviado'} al servidor y solo están en este teléfono. Si cierras sesión se perderán. Conéctate a internet y vuelve a registrarlos antes de salir.`}
              textoConfirmar="Cerrar sesión de todos modos"
              textoCancelar="Volver"
              peligroso
              onConfirmar={cerrarSesionDefinitivo}
              onCancelar={() => setPendientesAlSalir(null)}
            />
          )}
        </div>
      </div>
    );
  }

  return (
    <div style={styles.phoneContainer}>
      <div style={styles.blobTopLeft} />
      <div style={styles.blobTopRight} />
      <div style={styles.blobBottomLeft} />
      <div style={styles.blobBottomRight} />

      <div style={styles.innerScreen}>
        <div style={styles.card}>
          <div style={styles.iconContainer}>
            <img
              src="/icono_techcar.jpg"
              alt="TechCare Logo"
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                borderRadius: '20px',
                display: 'block',
              }}
            />
          </div>

          <h2 style={styles.title}>{isLogin ? 'Bienvenido' : 'Crear Cuenta'}</h2>
          <p style={styles.subtitle}>
            {isLogin
              ? 'Ingresa a TechCare para gestionar tus equipos'
              : 'Regístrate como técnico de mantenimiento'}
          </p>

          {errorMessage && (
            <div style={styles.errorAlert}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
              <span>{errorMessage}</span>
            </div>
          )}

          {successMessage && (
            <div style={styles.successAlert}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <polyline points="20 6 9 17 4 12" />
              </svg>
              <span>{successMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} style={{ width: '100%' }}>
            {!isLogin && (
              <div style={{ display: 'flex', gap: '10px', marginBottom: '14px' }}>
                <div style={{ flex: 1 }}>
                  <label style={styles.label}>Nombre</label>
                  <div style={styles.inputWrapper}>
                    <span style={styles.inputIcon}>
                      <UserIcon size={17} />
                    </span>
                    <input
                      type="text"
                      placeholder="Nombre"
                      value={nombre}
                      onChange={(e) => setNombre(e.target.value)}
                      required={!isLogin}
                      style={styles.input}
                    />
                  </div>
                </div>
                <div style={{ flex: 1 }}>
                  <label style={styles.label}>Apellidos</label>
                  <div style={styles.inputWrapper}>
                    <span style={styles.inputIcon}>
                      <UserIcon size={17} />
                    </span>
                    <input
                      type="text"
                      placeholder="Apellidos"
                      value={apellidos}
                      onChange={(e) => setApellidos(e.target.value)}
                      required={!isLogin}
                      style={styles.input}
                    />
                  </div>
                </div>
              </div>
            )}

            <div style={{ marginBottom: '16px' }}>
              <label style={styles.label}>Correo</label>
              <div style={styles.inputWrapper}>
                <span style={styles.inputIcon}>
                  <MailIcon size={18} />
                </span>
                <input
                  type="email"
                  placeholder="correo@empresa.com"
                  value={email}
                  onChange={(e) => {
                    const val = e.target.value;
                    setEmail(val);
                    setErrorMessage('');
                    setSuccessMessage('');
                    if (biometricUser?.email && val.trim().toLowerCase() !== biometricUser.email.toLowerCase().trim()) {
                      setAutoEnrollBiometric(true);
                    }
                  }}
                  required
                  style={styles.input}
                />
              </div>
            </div>

            <div style={{ marginBottom: '16px' }}>
              <label style={styles.label}>Contraseña</label>
              <div style={styles.inputWrapper}>
                <span style={styles.inputIcon}>
                  <LockIcon size={18} />
                </span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  style={{ ...styles.input, paddingRight: '52px' }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  style={styles.eyeButton}
                  title={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                >
                  <EyeIcon visible={showPassword} />
                </button>
              </div>
            </div>

            {!isLogin && (
              <div style={{ marginBottom: '16px' }}>
                <label style={styles.label}>Confirmar contraseña</label>
                <div style={styles.inputWrapper}>
                  <span style={styles.inputIcon}>
                    <LockIcon size={18} />
                  </span>
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    placeholder="••••••••"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required={!isLogin}
                    style={{ ...styles.input, paddingRight: '52px' }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    style={styles.eyeButton}
                    title={showConfirmPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                    aria-label={showConfirmPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                  >
                    <EyeIcon visible={showConfirmPassword} />
                  </button>
                </div>
              </div>
            )}

            {isLogin && (
              <div onClick={() => setAutoEnrollBiometric(!autoEnrollBiometric)} style={styles.checkboxRow}>
                <input
                  type="checkbox"
                  id="autoEnroll"
                  checked={autoEnrollBiometric}
                  onChange={(e) => setAutoEnrollBiometric(e.target.checked)}
                  style={{ display: 'none' }}
                />
                <div style={{ ...styles.clayCheckbox, ...(autoEnrollBiometric ? styles.clayCheckboxChecked : {}) }}>
                  {autoEnrollBiometric && (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  )}
                </div>
                <label htmlFor="autoEnroll" onClick={(e) => e.stopPropagation()} style={styles.checkboxLabel}>
                  Vincular huella dactilar
                  <br />
                  automáticamente
                </label>
              </div>
            )}

            <button type="submit" disabled={loading} style={styles.buttonPrimary}>
              {loading ? 'Procesando...' : isLogin ? 'Iniciar Sesión' : 'Crear cuenta'}
            </button>

            {isLogin && (
              <div style={{ marginTop: '14px', display: 'flex', justifyContent: 'center', width: '100%' }}>
                <button
                  type="button"
                  onClick={() => handleNativeBiometricLogin()}
                  disabled={loading}
                  style={styles.buttonBiometricClay}
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="#2563eb"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4" />
                    <path d="M14 13.12c0 2.38 0 6.38-1 8.88" />
                    <path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2" />
                    <path d="M9 6.8a6 6 0 0 1 9 5.2v2" />
                    <path d="M12 2a10 10 0 0 0-9.95 9" />
                  </svg>
                  <span>Iniciar con huella dactilar</span>
                </button>
              </div>
            )}
          </form>

          <div style={styles.footerText}>
            {isLogin ? '¿No tienes cuenta?' : '¿Ya tienes cuenta?'}{' '}
            <span
              onClick={() => {
                setIsLogin(!isLogin);
                setErrorMessage('');
                setSuccessMessage('');
              }}
              style={styles.link}
            >
              {isLogin ? 'Regístrate' : 'Inicia sesión'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
