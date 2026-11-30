import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { supabase } from '../../supabaseClient';
import { escaparPatronLike } from '../../utils/filtrosSupabase';
import { styles } from './QRScannerScreen.styles';

interface QRScannerScreenProps {
  onBack: () => void;
  onEquipoEncontrado: (equipo: any) => void;
  equiposDisponibles?: any[];
}

export default function QRScannerScreen({
  onBack,
  onEquipoEncontrado,
  equiposDisponibles = [],
}: QRScannerScreenProps) {
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [notFoundCode, setNotFoundCode] = useState<string | null>(null);
  const [errorImagen, setErrorImagen] = useState<string | null>(null);

  const html5QrCodeRef = useRef<Html5Qrcode | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scannerContainerId = 'techcare-qr-reader';

  const stopCamera = async () => {
    try {
      if (html5QrCodeRef.current && html5QrCodeRef.current.isScanning) {
        await html5QrCodeRef.current.stop();
        html5QrCodeRef.current.clear();
      }
    } catch (err) {
      console.warn('Error al detener cámara:', err);
    }
  };

  const handleQRScanned = async (codigo: string) => {
    const cleanCode = codigo.trim();
    if (!cleanCode || searching) return;

    setSearching(true);
    setNotFoundCode(null);

    try {
      // 1. Buscar en lista precargada si existe
      if (equiposDisponibles.length > 0) {
        const localMatch = equiposDisponibles.find(
          (e) =>
            e.codigo_qr === cleanCode ||
            e.numero_serie?.toLowerCase() === cleanCode.toLowerCase()
        );
        if (localMatch) {
          await stopCamera();
          onEquipoEncontrado(localMatch);
          setSearching(false);
          return;
        }
      }

      // 2. Consultar en Supabase
      //    Dos consultas parametrizadas: el texto del QR nunca se concatena en el filtro,
      //    así comillas, comas o comodines (% _) no pueden alterar la búsqueda.
      let { data, error } = await supabase
        .from('equipo')
        .select('*')
        .eq('codigo_qr', cleanCode)
        .limit(1)
        .maybeSingle();

      if (!error && !data) {
        ({ data, error } = await supabase
          .from('equipo')
          .select('*')
          .ilike('numero_serie', escaparPatronLike(cleanCode))
          .limit(1)
          .maybeSingle());
      }

      if (error) {
        console.error('Error buscando equipo en Supabase:', error);
        setNotFoundCode(cleanCode);
      } else if (data) {
        await stopCamera();
        onEquipoEncontrado(data);
      } else {
        setNotFoundCode(cleanCode);
      }
    } catch (err) {
      console.error('Error inesperado buscando equipo:', err);
      setNotFoundCode(cleanCode);
    } finally {
      setSearching(false);
    }
  };

  // Iniciar la cámara al montar
  useEffect(() => {
    let isMounted = true;

    async function startCamera() {
      try {
        setCameraError(null);
        const scanner = new Html5Qrcode(scannerContainerId);
        html5QrCodeRef.current = scanner;

        // Configuración de escaneo
        const qrConfig = {
          fps: 10,
          qrbox: { width: 220, height: 220 },
          aspectRatio: 1.0,
        };

        // Solicitar cámara trasera (environment) para smartphones
        await scanner.start(
          { facingMode: 'environment' },
          qrConfig,
          (decodedText) => {
            if (isMounted) {
              handleQRScanned(decodedText);
            }
          },
          () => {
            // Frame scan loop
          }
        );

        if (isMounted) {
          setCameraActive(true);
        }
      } catch (err: any) {
        if (isMounted) {
          console.warn('No se pudo iniciar la cámara automáticamente:', err);
          setCameraActive(false);
          let mensaje = 'No se pudo acceder a la cámara.';
          if (err?.name === 'NotAllowedError') {
            mensaje = 'Permiso de cámara denegado. Concede permisos a la aplicación o al navegador.';
          } else if (err?.name === 'NotFoundError') {
            mensaje = 'No se detectó ninguna cámara disponible en este dispositivo.';
          } else if (window.location.protocol === 'http:' && window.location.hostname !== 'localhost') {
            mensaje = 'Los navegadores móviles requieren HTTPS o localhost para encender la cámara web.';
          }
          setCameraError(mensaje);
        }
      }
    }

    startCamera();

    return () => {
      isMounted = false;
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleFileScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setSearching(true);
    setNotFoundCode(null);
    setErrorImagen(null);

    try {
      let scanner = html5QrCodeRef.current;
      if (!scanner) {
        scanner = new Html5Qrcode(scannerContainerId);
        html5QrCodeRef.current = scanner;
      }
      const decodedText = await scanner.scanFile(file, true);
      handleQRScanned(decodedText);
    } catch (err) {
      console.warn('No se detectó QR en el archivo cargado:', err);
      setErrorImagen('No se pudo leer ningún código QR en la imagen. Intenta con una foto más nítida.');
    } finally {
      setSearching(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div style={styles.container}>
      {/* Botón superior Volver */}
      <div style={styles.topBar}>
        <button onClick={onBack} style={styles.backBtn}>
          ← Regresar al Catálogo
        </button>
      </div>

      <div style={styles.scannerCard}>
        <h2 style={styles.title}>Escanear equipo</h2>
        <p style={styles.subtitle}>Apunta la cámara al código QR del equipo</p>

        {/* Alerta de no encontrado */}
        {errorImagen && (
          <div role="alert" style={styles.notFoundAlert} onClick={() => setErrorImagen(null)}>
            <p style={{ margin: 0, fontSize: '12px' }}>{errorImagen}</p>
          </div>
        )}

        {notFoundCode && (
          <div style={styles.notFoundAlert}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
              <span style={{ fontSize: '16px' }}>⚠️</span>
              <strong style={{ fontSize: '13px' }}>Equipo no encontrado</strong>
            </div>
            <p style={{ margin: '0 0 8px 0', fontSize: '12px' }}>
              No se localizó ningún equipo con el código: <code>{notFoundCode}</code>
            </p>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button onClick={() => setNotFoundCode(null)} style={styles.alertActionBtn}>
                Escanear de nuevo
              </button>
              <button onClick={onBack} style={styles.alertActionSecondaryBtn}>
                Ver catálogo
              </button>
            </div>
          </div>
        )}

        {/* Visor de cámara / Escáner */}
        <div style={styles.viewfinderWrapper}>
          <div
            id={scannerContainerId}
            style={{
              width: '100%',
              height: '100%',
              overflow: 'hidden',
              display: cameraActive ? 'block' : 'none',
            }}
          />

          {!cameraActive && (
            <div style={styles.placeholderIcon}>
              <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#2563eb" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                <circle cx="12" cy="13" r="4" />
              </svg>
              <p style={{ fontSize: '12px', color: '#2563eb', fontWeight: 700, marginTop: '8px', textAlign: 'center' }}>
                {searching ? 'Analizando código...' : 'Iniciando cámara...'}
              </p>
            </div>
          )}

          {/* Guías visuales de esquinas */}
          <div style={styles.frameCorners}>
            <div style={{ ...styles.corner, ...styles.cornerTL }} />
            <div style={{ ...styles.corner, ...styles.cornerTR }} />
            <div style={{ ...styles.corner, ...styles.cornerBL }} />
            <div style={{ ...styles.corner, ...styles.cornerBR }} />
          </div>

          {/* Línea de escaneo animada */}
          {cameraActive && !searching && <div style={styles.scanLine} />}
        </div>

        {searching && (
          <p style={{ color: '#2563eb', fontSize: '12.5px', fontWeight: 700, textAlign: 'center', margin: '8px 0' }}>
            Buscando ficha técnica e historial...
          </p>
        )}

        {/* Mensaje si la cámara falló */}
        {cameraError && (
          <div style={styles.cameraErrorBox}>
            <p style={{ margin: '0 0 4px 0', fontSize: '12px', fontWeight: 700 }}>{cameraError}</p>
            <p style={{ margin: 0, fontSize: '11px', color: '#854d0e' }}>
              Puedes cargar una foto de la etiqueta QR o escribir el número de serie abajo.
            </p>
          </div>
        )}

        {/* Cargar imagen de archivo */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={handleFileScan}
        />
        <button onClick={() => fileInputRef.current?.click()} style={styles.fileBtn}>
          Cargar foto / imagen de QR
        </button>

        {/* Entrada manual de número de serie o código */}
        <div style={styles.manualWrap}>
          <input
            type="text"
            placeholder="O escribe serie / código QR..."
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            style={styles.manualInput}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleQRScanned(manualCode);
            }}
          />
          <button
            onClick={() => handleQRScanned(manualCode)}
            style={styles.manualBtn}
            disabled={!manualCode.trim() || searching}
          >
            Consultar
          </button>
        </div>
      </div>
    </div>
  );
}
