import { useEffect, useState } from 'react';
import { evaluarFecha, type EvaluacionFecha } from '../services/feriadosService';
import { registrarFallo } from '../utils/errores';

/**
 * Evalúa con la API de feriados (Nager.Date) si una fecha cae en día inhábil.
 * Devuelve `null` mientras consulta, si la fecha es hábil o si la API no está disponible:
 * el aviso es informativo y nunca interrumpe el flujo del técnico.
 */
export function useAvisoFeriado(fechaISO: string | undefined): EvaluacionFecha | null {
  const [evaluacion, setEvaluacion] = useState<EvaluacionFecha | null>(null);

  useEffect(() => {
    let vigente = true;
    setEvaluacion(null);
    if (!fechaISO || !/^\d{4}-\d{2}-\d{2}$/.test(fechaISO)) return;

    evaluarFecha(fechaISO)
      .then((res) => {
        if (vigente && res.esInhabil) setEvaluacion(res);
      })
      .catch((err) => registrarFallo('useAvisoFeriado: API de feriados no disponible', err));

    return () => {
      vigente = false;
    };
  }, [fechaISO]);

  return evaluacion;
}
