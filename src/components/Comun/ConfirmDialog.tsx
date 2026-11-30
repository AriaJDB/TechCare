import type { CSSProperties } from 'react';

interface ConfirmDialogProps {
  titulo: string;
  mensaje: string;
  textoConfirmar?: string;
  textoCancelar?: string;
  /** Acción destructiva: el botón de confirmar se muestra en rojo. */
  peligroso?: boolean;
  procesando?: boolean;
  onConfirmar: () => void;
  onCancelar: () => void;
}

/**
 * Diálogo de confirmación propio de la app. Sustituye a window.confirm(), que en el
 * WebView de Android muestra un cuadro del sistema con el dominio de la página y no
 * respeta el diseño de TechCare.
 */
export default function ConfirmDialog({
  titulo,
  mensaje,
  textoConfirmar = 'Confirmar',
  textoCancelar = 'Cancelar',
  peligroso = false,
  procesando = false,
  onConfirmar,
  onCancelar,
}: ConfirmDialogProps) {
  return (
    <div style={estilos.overlay} onClick={procesando ? undefined : onCancelar}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="techcare-confirm-titulo"
        style={estilos.card}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id="techcare-confirm-titulo" style={estilos.titulo}>
          {titulo}
        </h3>
        <p style={estilos.mensaje}>{mensaje}</p>
        <div style={estilos.acciones}>
          <button type="button" onClick={onCancelar} disabled={procesando} style={estilos.cancelar}>
            {textoCancelar}
          </button>
          <button
            type="button"
            onClick={onConfirmar}
            disabled={procesando}
            style={{ ...estilos.confirmar, ...(peligroso ? estilos.peligroso : {}) }}
          >
            {procesando ? 'Procesando...' : textoConfirmar}
          </button>
        </div>
      </div>
    </div>
  );
}

const estilos: Record<string, CSSProperties> = {
  overlay: {
    position: 'fixed',
    inset: 0,
    background: 'rgba(15, 23, 42, 0.55)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '16px',
    zIndex: 20000,
  },
  card: {
    width: '100%',
    maxWidth: '360px',
    background: '#ffffff',
    borderRadius: '22px',
    padding: '20px',
    boxShadow: '0 20px 45px rgba(15, 23, 42, 0.35)',
    fontFamily: "'Plus Jakarta Sans', 'Segoe UI', sans-serif",
  },
  titulo: {
    margin: '0 0 8px',
    fontSize: '17px',
    fontWeight: 800,
    color: '#172554',
  },
  mensaje: {
    margin: '0 0 18px',
    fontSize: '13.5px',
    lineHeight: 1.45,
    color: '#475569',
  },
  acciones: {
    display: 'flex',
    gap: '10px',
    justifyContent: 'flex-end',
  },
  cancelar: {
    padding: '10px 16px',
    borderRadius: '14px',
    border: '1px solid #cbd5e1',
    background: '#ffffff',
    color: '#334155',
    fontWeight: 700,
    cursor: 'pointer',
  },
  confirmar: {
    padding: '10px 16px',
    borderRadius: '14px',
    border: 'none',
    background: '#2563eb',
    color: '#ffffff',
    fontWeight: 800,
    cursor: 'pointer',
  },
  peligroso: {
    background: '#e11d48',
  },
};
