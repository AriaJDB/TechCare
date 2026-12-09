import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Capacitor } from '@capacitor/core';
import { Camera } from '@capacitor/camera';
import { buscarEquipoPorCodigo } from '../../services/equiposService';
import { registrarFallo } from '../../utils/errores';
import { styles } from './QRScannerScreen.styles';

interface QRScannerScreenProps {
  onBack: () => void;
  onEquipoEncontrado: (equipo: any) => void;
  equiposDisponibles?: any[];
}

interface CameraDevice {
  id: string;
  label: string;
}

interface NativeBarcodeDetector {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
}

type WindowWithBarcodeDetector = Window & {
  BarcodeDetector?: new (opts?: { formats?: string[] }) => NativeBarcodeDetector;
};

const SCANNER_CONTAINER_ID = 'techcare-qr-reader';
const FILE_SCAN_CONTAINER_ID = 'techcare-file-scan-temp';

function extraerCodigoLimpio(codigoCrudo: string): string {
  let cleanCode = codigoCrudo.trim();
  if (!cleanCode) return '';

  if (cleanCode.startsWith('{') && cleanCode.endsWith('}')) {
    try {
      const parsed = JSON.parse(cleanCode) as {
        codigo_qr?: string;
        numero_serie?: string;
        serie?: string;
      };
      cleanCode = String(parsed.codigo_qr || parsed.numero_serie || parsed.serie || cleanCode).trim();
    } catch {
      return cleanCode;
    }
  } else if (/^https?:\/\//i.test(cleanCode)) {
    const parts = cleanCode.split('/').filter(Boolean);
    cleanCode = parts[parts.length - 1] || cleanCode;
  }

  return cleanCode;
}

async function decodificarConContenedorTemporal(file: File): Promise<string> {
  let tempDiv = document.getElementById(FILE_SCAN_CONTAINER_ID);
  if (!tempDiv) {
    tempDiv = document.createElement('div');
    tempDiv.id = FILE_SCAN_CONTAINER_ID;
    tempDiv.style.position = 'fixed';
    tempDiv.style.left = '-9999px';
    tempDiv.style.top = '-9999px';
    tempDiv.style.width = '800px';
    tempDiv.style.height = '800px';
    tempDiv.style.display = 'block';
    document.body.appendChild(tempDiv);
  } else {
    tempDiv.innerHTML = '';
  }

  const fileScanner = new Html5Qrcode(FILE_SCAN_CONTAINER_ID, { verbose: false });
  try {
    return await fileScanner.scanFile(file, false);
  } finally {
    try {
      fileScanner.clear();
    } catch (clearErr) {
      registrarFallo('QRScannerScreen: limpieza contenedor temporal', clearErr);
    }
  }
}

async function generarCanvasConFondoBlanco(
  img: HTMLImageElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  targetW: number,
  targetH: number,
  padding = 24
): Promise<File | null> {
  const canvas = document.createElement('canvas');
  canvas.width = targetW + padding * 2;
  canvas.height = targetH + padding * 2;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sw, sh, padding, padding, targetW, targetH);

  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
  if (!blob) return null;
  return new File([blob], 'qr_scan_candidate.png', { type: 'image/png' });
}

function cargarImagenDeArchivo(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('No se pudo cargar la imagen seleccionada.'));
      img.src = (e.target?.result as string) || '';
    };
    reader.onerror = () => reject(new Error('Error al leer el archivo de imagen.'));
    reader.readAsDataURL(file);
  });
}

async function intentarBarcodeDetectorNativo(file: File): Promise<string | null> {
  const win = window as WindowWithBarcodeDetector;
  if (!win.BarcodeDetector || typeof createImageBitmap !== 'function') return null;

  try {
    const detector = new win.BarcodeDetector({ formats: ['qr_code'] });
    const bitmap = await createImageBitmap(file);
    try {
      const results = await detector.detect(bitmap);
      const match = results.find((r) => Boolean(r.rawValue?.trim()));
      return match?.rawValue?.trim() || null;
    } finally {
      bitmap.close();
    }
  } catch (err) {
    registrarFallo('QRScannerScreen: BarcodeDetector nativo no disponible para archivo', err);
    return null;
  }
}

/** Decodifica códigos QR desde imágenes completas, PNG transparentes o etiquetas TechCare. */
async function decodificarQRDeArchivo(file: File): Promise<string> {
  // 1. Detector nativo de Android SystemWebView / Chromium si está disponible
  const nativeHit = await intentarBarcodeDetectorNativo(file);
  if (nativeHit) return nativeHit;

  // 2. Decodificación directa mediante contenedor aislado de html5-qrcode
  try {
    const directHit = await decodificarConContenedorTemporal(file);
    if (directHit) return directHit;
  } catch (directErr) {
    registrarFallo('QRScannerScreen: intento directo scanFile falló', directErr);
  }

  // 3. Reescalado PNG con fondo blanco (soluciona transparencias, quiet zone y fotos >4K)
  const img = await cargarImagenDeArchivo(file);
  const targetSizes = [900, 1400, 560];
  for (const maxDim of targetSizes) {
    let w = img.width;
    let h = img.height;
    if (w > maxDim || h > maxDim) {
      if (w > h) {
        h = Math.max(1, Math.round((h * maxDim) / w));
        w = maxDim;
      } else {
        w = Math.max(1, Math.round((w * maxDim) / h));
        h = maxDim;
      }
    }
    const candidate = await generarCanvasConFondoBlanco(img, 0, 0, img.width, img.height, w, h, 28);
    if (!candidate) continue;

    try {
      const scaledHit = await decodificarConContenedorTemporal(candidate);
      if (scaledHit) return scaledHit;
    } catch {
      // Continuar con siguiente escala
    }
  }

  // 4. Recortes por región (incluye mitad derecha usada por las etiquetas 600x360 de TechCare)
  const crops = [
    { x: 0.48, y: 0.08, w: 0.52, h: 0.84 },
    { x: 0.0, y: 0.0, w: 1.0, h: 0.55 },
    { x: 0.0, y: 0.45, w: 1.0, h: 0.55 },
    { x: 0.0, y: 0.0, w: 0.55, h: 1.0 },
    { x: 0.18, y: 0.18, w: 0.64, h: 0.64 },
  ];

  for (const crop of crops) {
    const sx = Math.floor(img.width * crop.x);
    const sy = Math.floor(img.height * crop.y);
    const sw = Math.max(1, Math.floor(img.width * crop.w));
    const sh = Math.max(1, Math.floor(img.height * crop.h));
    const cropCandidate = await generarCanvasConFondoBlanco(img, sx, sy, sw, sh, 640, 640, 28);
    if (!cropCandidate) continue;

    try {
      const cropHit = await decodificarConContenedorTemporal(cropCandidate);
      if (cropHit) return cropHit;
    } catch {
      // Continuar con siguiente cuadrante
    }
  }

  throw new Error('No se detectó ningún código QR en la imagen proporcionada.');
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
  const [availableCameras, setAvailableCameras] = useState<CameraDevice[]>([]);
  const [currentCameraIndex, setCurrentCameraIndex] = useState(0);

  const html5QrCodeRef = useRef<Html5Qrcode | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mountedRef = useRef(true);
  const searchingRef = useRef(false);
  const startingRef = useRef(false);
  const pickingFileRef = useRef(false);

  const stopCamera = async () => {
    try {
      const scanner = html5QrCodeRef.current;
      if (scanner && scanner.isScanning) {
        await scanner.stop();
        scanner.clear();
      }
    } catch (err) {
      registrarFallo('QRScannerScreen: al detener cámara', err);
    }
  };

  const ensureVideoStyle = () => {
    try {
      const container = document.getElementById(SCANNER_CONTAINER_ID);
      if (!container) return;
      const video = container.querySelector('video');
      if (!video) return;

      video.setAttribute('playsinline', 'true');
      video.setAttribute('webkit-playsinline', 'true');
      video.setAttribute('autoplay', 'true');
      video.setAttribute('muted', 'true');
      video.muted = true;
      video.style.width = '100%';
      video.style.height = '100%';
      video.style.minWidth = '100%';
      video.style.minHeight = '100%';
      video.style.maxWidth = '100%';
      video.style.maxHeight = '100%';
      video.style.objectFit = 'cover';
      video.style.borderRadius = '28px';
      video.style.display = 'block';
      video.style.visibility = 'visible';
      video.style.opacity = '1';

      if (video.paused) {
        video.play().catch((err) => {
          registrarFallo('QRScannerScreen: reproducción video WebView', err);
        });
      }
    } catch (err) {
      registrarFallo('QRScannerScreen: al ajustar estilos de video', err);
    }
  };

  const handleQRScanned = async (codigo: string): Promise<boolean> => {
    const cleanCode = extraerCodigoLimpio(codigo);
    if (!cleanCode || searchingRef.current) return false;

    searchingRef.current = true;
    setSearching(true);
    setNotFoundCode(null);
    setErrorImagen(null);

    try {
      if (equiposDisponibles.length > 0) {
        const cleanLower = cleanCode.toLowerCase();
        const localMatch = equiposDisponibles.find(
          (e) =>
            (e.codigo_qr && String(e.codigo_qr).toLowerCase() === cleanLower) ||
            (e.numero_serie && String(e.numero_serie).toLowerCase() === cleanLower) ||
            String(e.id || '').toLowerCase() === cleanLower ||
            (e.numero_serie && cleanLower.includes(String(e.numero_serie).toLowerCase()))
        );
        if (localMatch) {
          await stopCamera();
          if (mountedRef.current) {
            onEquipoEncontrado(localMatch);
          }
          return true;
        }
      }

      const { data, error } = await buscarEquipoPorCodigo(cleanCode);
      if (error) {
        registrarFallo('QRScannerScreen: búsqueda en Supabase', error);
        if (mountedRef.current) setNotFoundCode(cleanCode);
        return false;
      }

      if (data) {
        await stopCamera();
        if (mountedRef.current) {
          onEquipoEncontrado(data);
        }
        return true;
      }

      if (mountedRef.current) setNotFoundCode(cleanCode);
      return false;
    } catch (err) {
      registrarFallo('QRScannerScreen: error inesperado buscando equipo', err);
      if (mountedRef.current) setNotFoundCode(cleanCode);
      return false;
    } finally {
      searchingRef.current = false;
      if (mountedRef.current) setSearching(false);
    }
  };

  const startCameraWithDevice = async (cameraSource?: string | { facingMode: string }) => {
    if (startingRef.current || !mountedRef.current) return;
    startingRef.current = true;

    let targetSource = cameraSource;
    try {
      setCameraError(null);
      setCameraActive(false);

      await stopCamera();

      if (Capacitor.isNativePlatform()) {
        const perm = await Camera.checkPermissions();
        if (perm.camera !== 'granted') {
          const requested = await Camera.requestPermissions({ permissions: ['camera'] });
          if (requested.camera !== 'granted') {
            throw new Error('Permiso de cámara no concedido en el dispositivo.');
          }
        }
      }

      try {
        const devices = await Html5Qrcode.getCameras();
        if (devices && devices.length > 0 && mountedRef.current) {
          setAvailableCameras(devices);
          if (!targetSource) {
            const rearIndex = devices.findIndex((d) => {
              const label = (d.label || '').toLowerCase();
              return (
                label.includes('back') ||
                label.includes('rear') ||
                label.includes('trasera') ||
                label.includes('posterior') ||
                label.includes('environment')
              );
            });
            if (rearIndex !== -1) {
              setCurrentCameraIndex(rearIndex);
              targetSource = devices[rearIndex].id;
            } else {
              setCurrentCameraIndex(0);
              targetSource = devices[0].id;
            }
          }
        }
      } catch (listErr) {
        registrarFallo('QRScannerScreen: no se pudieron listar cámaras con getCameras', listErr);
      }

      if (!targetSource) {
        targetSource = { facingMode: 'environment' };
      }

      if (!mountedRef.current) return;

      const scanner = new Html5Qrcode(SCANNER_CONTAINER_ID, { verbose: false });
      html5QrCodeRef.current = scanner;

      const qrConfig = {
        fps: 12,
        qrbox: (viewfinderWidth: number, viewfinderHeight: number) => {
          const edge = Math.min(viewfinderWidth || 260, viewfinderHeight || 260);
          const size = Math.max(160, Math.floor(edge * 0.75));
          return { width: size, height: size };
        },
        aspectRatio: 1.0,
      };

      await scanner.start(
        targetSource,
        qrConfig,
        (decodedText) => {
          if (mountedRef.current) {
            void handleQRScanned(decodedText);
          }
        },
        () => {
          // Loop de análisis continuo de fotogramas
        }
      );

      if (!mountedRef.current) {
        await stopCamera();
        return;
      }

      ensureVideoStyle();
      setCameraActive(true);
    } catch (err: any) {
      registrarFallo('QRScannerScreen: fallo al iniciar cámara', err);
      if (typeof targetSource === 'string' && mountedRef.current) {
        try {
          const scannerFallback = new Html5Qrcode(SCANNER_CONTAINER_ID, { verbose: false });
          html5QrCodeRef.current = scannerFallback;
          await scannerFallback.start(
            { facingMode: 'environment' },
            {
              fps: 12,
              qrbox: { width: 200, height: 200 },
              aspectRatio: 1.0,
            },
            (decodedText) => {
              if (mountedRef.current) {
                void handleQRScanned(decodedText);
              }
            },
            () => {
              // Loop de análisis continuo
            }
          );
          if (mountedRef.current) {
            ensureVideoStyle();
            setCameraActive(true);
          }
          return;
        } catch (fallbackErr) {
          registrarFallo('QRScannerScreen: fallo también fallback facingMode', fallbackErr);
        }
      }

      if (!mountedRef.current) return;
      setCameraActive(false);
      let mensaje = 'No se pudo iniciar la cámara en este dispositivo.';
      if (err?.name === 'NotAllowedError' || String(err?.message || err).includes('Permiso')) {
        mensaje = 'Permiso de cámara denegado. Habilita el permiso de cámara en los Ajustes de tu teléfono.';
      } else if (err?.name === 'NotFoundError') {
        mensaje = 'No se detectó cámara trasera disponible en este dispositivo.';
      } else if (window.location.protocol === 'http:' && window.location.hostname !== 'localhost') {
        mensaje = 'Se requiere HTTPS o localhost para activar la cámara.';
      }
      setCameraError(mensaje);
    } finally {
      startingRef.current = false;
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    void startCameraWithDevice();

    const styleInterval = setInterval(() => {
      if (mountedRef.current) ensureVideoStyle();
    }, 800);

    const handleVisibilityChange = () => {
      if (!document.hidden && mountedRef.current) {
        setTimeout(() => {
          if (!mountedRef.current || searchingRef.current) return;
          // Si el selector de archivos se canceló sin disparar onChange, liberar bandera
          pickingFileRef.current = false;
          const video = document
            .getElementById(SCANNER_CONTAINER_ID)
            ?.querySelector('video');
          const trackEnded =
            !html5QrCodeRef.current?.isScanning ||
            !video ||
            video.readyState === 0;
          if (trackEnded) {
            void startCameraWithDevice();
          } else {
            ensureVideoStyle();
          }
        }, 700);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      mountedRef.current = false;
      clearInterval(styleInterval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      void stopCamera();
      const tempNode = document.getElementById(FILE_SCAN_CONTAINER_ID);
      if (tempNode?.parentNode) {
        tempNode.parentNode.removeChild(tempNode);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSwitchCamera = async () => {
    if (availableCameras.length <= 1) {
      await startCameraWithDevice({ facingMode: 'environment' });
      return;
    }
    const nextIndex = (currentCameraIndex + 1) % availableCameras.length;
    setCurrentCameraIndex(nextIndex);
    await startCameraWithDevice(availableCameras[nextIndex].id);
  };

  const handleFileScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    pickingFileRef.current = false;
    const file = e.target.files?.[0];
    if (!file) {
      if (mountedRef.current && !html5QrCodeRef.current?.isScanning) {
        void startCameraWithDevice();
      }
      return;
    }

    searchingRef.current = true;
    setSearching(true);
    setNotFoundCode(null);
    setErrorImagen(null);

    let equipoNavegado = false;
    try {
      // Detener cámara activa antes de decodificar archivo para evitar conflicto de estado en html5-qrcode
      await stopCamera();
      if (mountedRef.current) setCameraActive(false);

      const decodedText = await decodificarQRDeArchivo(file);
      searchingRef.current = false;
      equipoNavegado = await handleQRScanned(decodedText);
    } catch (err) {
      registrarFallo('QRScannerScreen: no se detectó QR en imagen cargada', err);
      if (mountedRef.current) {
        setErrorImagen(
          'No se pudo leer ningún código QR en la imagen. Intenta con una foto más nítida o escribe el número de serie abajo.'
        );
      }
    } finally {
      searchingRef.current = false;
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (mountedRef.current) {
        setSearching(false);
        if (!equipoNavegado) {
          void startCameraWithDevice();
        }
      }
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

        {/* Error al decodificar imagen */}
        {errorImagen && (
          <div role="alert" style={styles.notFoundAlert} onClick={() => setErrorImagen(null)}>
            <p style={{ margin: 0, fontSize: '12px' }}>{errorImagen}</p>
          </div>
        )}

        {/* Alerta de equipo no encontrado */}
        {notFoundCode && (
          <div style={styles.notFoundAlert}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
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
          <div id={SCANNER_CONTAINER_ID} style={styles.scannerHost} />

          {!cameraActive && (
            <div style={styles.loadingOverlay}>
              <div style={styles.spinnerIcon}>
                <svg
                  width="40"
                  height="40"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#2563eb"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M21 12a9 9 0 1 1-6.219-8.56" />
                </svg>
              </div>
              <p
                style={{
                  fontSize: '12px',
                  color: '#2563eb',
                  fontWeight: 700,
                  marginTop: '8px',
                  textAlign: 'center',
                }}
              >
                {searching ? 'Analizando imagen QR...' : 'Iniciando cámara...'}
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

        {/* Botón para alternar lentes en teléfonos multicámara */}
        {availableCameras.length > 1 && (
          <button onClick={handleSwitchCamera} style={styles.switchCamBtn}>
            Cambiar lente ({currentCameraIndex + 1}/{availableCameras.length})
          </button>
        )}

        {searching && (
          <p style={{ color: '#2563eb', fontSize: '12.5px', fontWeight: 700, textAlign: 'center', margin: '8px 0' }}>
            Buscando ficha técnica e historial...
          </p>
        )}

        {/* Mensaje si la cámara falló con botón de reintento */}
        {cameraError && (
          <div style={styles.cameraErrorBox}>
            <p style={{ margin: '0 0 6px 0', fontSize: '12px', fontWeight: 700 }}>{cameraError}</p>
            <button onClick={() => void startCameraWithDevice()} style={styles.retryBtn}>
              Reintentar encender cámara
            </button>
          </div>
        )}

        {/* Cargar imagen de archivo / ficha */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={handleFileScan}
        />
        <button
          onClick={() => {
            pickingFileRef.current = true;
            fileInputRef.current?.click();
          }}
          style={styles.fileBtn}
          disabled={searching}
        >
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
              if (e.key === 'Enter') void handleQRScanned(manualCode);
            }}
          />
          <button
            onClick={() => void handleQRScanned(manualCode)}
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
