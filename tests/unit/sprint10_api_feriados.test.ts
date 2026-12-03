/**
 * Sprint 10 — Integración de API de terceros (Nager.Date, feriados oficiales de México).
 * Se simula `fetch` para no depender de la red en CI.
 */
import {
  NAGER_BASE_URL,
  evaluarFecha,
  evaluarFechaConFeriados,
  limpiarCacheFeriados,
  normalizarRespuesta,
  obtenerFeriados,
} from '../../src/services/feriadosService';

const RESPUESTA_2027 = [
  { date: '2027-01-01', localName: 'Año Nuevo', name: "New Year's Day", global: true },
  { date: '2027-09-16', localName: 'Día de la Independencia', name: 'Independence Day', global: true },
  { date: '2027-11-15', localName: 'Día de la Revolución', name: 'Revolution Day', global: true },
  { date: '2027-12-25', localName: 'Navidad', name: 'Christmas Day', global: true },
  { date: '2027-05-05', localName: 'Batalla de Puebla', name: 'Battle of Puebla', global: false },
];
const RESPUESTA_2028 = [{ date: '2028-01-01', localName: 'Año Nuevo', name: "New Year's Day", global: true }];

function respuestaOk(cuerpo: unknown) {
  return { ok: true, status: 200, json: async () => cuerpo };
}

describe('Sprint 10 — API de terceros: feriados (Nager.Date)', () => {
  const fetchOriginal = global.fetch;
  let fetchMock: jest.Mock;

  beforeEach(() => {
    limpiarCacheFeriados();
    try { localStorage.clear(); } catch { /* entorno sin localStorage */ }
    fetchMock = jest.fn(async (url: string) =>
      respuestaOk(url.includes('/2028/') ? RESPUESTA_2028 : RESPUESTA_2027)
    );
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  afterAll(() => {
    global.fetch = fetchOriginal;
  });

  it('consume el endpoint correcto con el año y el país (sin datos personales)', async () => {
    await obtenerFeriados(2027);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(`${NAGER_BASE_URL}/2027/MX`);
  });

  it('normaliza la respuesta y descarta feriados no nacionales', async () => {
    const feriados = await obtenerFeriados(2027);
    expect(feriados).toContainEqual({ fecha: '2027-11-15', nombre: 'Día de la Revolución' });
    expect(feriados.find((f) => f.fecha === '2027-05-05')).toBeUndefined();
  });

  it('usa caché: una segunda consulta del mismo año no vuelve a llamar a la API', async () => {
    await obtenerFeriados(2027);
    await obtenerFeriados(2027);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('marca una fecha feriada y sugiere el siguiente día hábil', async () => {
    const res = await evaluarFecha('2027-11-15'); // lunes, Día de la Revolución
    expect(res.esFeriado).toBe(true);
    expect(res.nombreFeriado).toBe('Día de la Revolución');
    expect(res.esInhabil).toBe(true);
    expect(res.siguienteDiaHabil).toBe('2027-11-16');
  });

  it('marca el fin de semana como inhábil y sugiere el lunes', () => {
    const res = evaluarFechaConFeriados('2027-03-06', []); // sábado
    expect(res.esFinDeSemana).toBe(true);
    expect(res.esFeriado).toBe(false);
    expect(res.siguienteDiaHabil).toBe('2027-03-08');
  });

  it('una fecha hábil no genera aviso', () => {
    const res = evaluarFechaConFeriados('2027-03-03', []); // miércoles
    expect(res.esInhabil).toBe(false);
    expect(res.siguienteDiaHabil).toBe('2027-03-03');
  });

  it('en diciembre consulta también el año siguiente para cruzar de año', async () => {
    const res = await evaluarFecha('2027-12-31'); // viernes; 01/01/2028 es feriado
    expect(res.esInhabil).toBe(false);
    const sabado = evaluarFechaConFeriados('2027-12-25', [{ fecha: '2027-12-25', nombre: 'Navidad' }]);
    expect(sabado.siguienteDiaHabil).toBe('2027-12-27');
    expect(fetchMock.mock.calls.map((c) => c[0])).toContain(`${NAGER_BASE_URL}/2028/MX`);
  });

  it('lanza un error controlado si la API responde con error HTTP', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({}) });
    await expect(obtenerFeriados(2030)).rejects.toThrow('estado 503');
  });

  it('lanza un error controlado si la red no está disponible', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(obtenerFeriados(2031)).rejects.toThrow('Failed to fetch');
  });

  it('valida el formato de la respuesta y de las entradas', () => {
    expect(() => normalizarRespuesta({ error: 'x' })).toThrow('formato inesperado');
    expect(normalizarRespuesta([{ date: 'malo' }, { date: '2027-01-01' }])).toEqual([
      { fecha: '2027-01-01', nombre: 'Día feriado' },
    ]);
    expect(() => evaluarFechaConFeriados('15/11/2027', [])).toThrow('Fecha inválida');
    return expect(obtenerFeriados(1800)).rejects.toThrow(RangeError);
  });
});
