import React from 'react';
import { useAvisoFeriado } from '../../hooks/useAvisoFeriado';

const estilo: React.CSSProperties = {
  background: '#fef3c7',
  color: '#92400e',
  border: '1px solid #fcd34d',
  padding: '8px 10px',
  borderRadius: '12px',
  fontSize: '12px',
  fontWeight: 600,
  marginTop: '6px',
  lineHeight: 1.4,
};

/**
 * Aviso de día inhábil para una fecha de mantenimiento.
 * Fuente: API pública de feriados Nager.Date (México). No se muestra si la fecha es hábil
 * o si no hay conexión.
 */
export const AvisoFeriado: React.FC<{ fecha?: string; compacto?: boolean }> = ({ fecha, compacto }) => {
  const evaluacion = useAvisoFeriado(fecha);
  if (!evaluacion) return null;

  const motivo = evaluacion.esFeriado
    ? `día feriado (${evaluacion.nombreFeriado})`
    : 'fin de semana';

  return (
    <div style={estilo} role="status" data-testid="aviso-feriado">
      📅 {compacto ? 'Cae en ' : `La fecha ${evaluacion.fecha} cae en `}
      {motivo}. Día hábil sugerido: <strong>{evaluacion.siguienteDiaHabil}</strong>
    </div>
  );
};

export default AvisoFeriado;
