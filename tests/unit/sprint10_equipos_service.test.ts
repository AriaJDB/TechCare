/**
 * Sprint 10 — Capa de servicios de Equipos (arquitectura en capas).
 * Verifica que las operaciones CRUD sobre `equipo` pasen por equiposService.
 */
import { registrarClienteSupabase } from '../../src/services/supabaseRef';
import {
  actualizarEquipo,
  buscarEquipoPorCodigo,
  eliminarEquipo,
  generarCodigoQr,
  listarEquipos,
  registrarEquipo,
  validarDatosEquipo,
} from '../../src/services/equiposService';

type Llamada = { metodo: string; args: unknown[] };

/** Cliente simulado encadenable que registra cada llamada y responde con `respuestas` en orden. */
function clienteSimulado(respuestas: Array<{ data?: unknown; error?: unknown }>) {
  const llamadas: Llamada[] = [];
  let i = 0;
  const siguiente = () => {
    const r = respuestas[Math.min(i, respuestas.length - 1)] || {};
    i++;
    return Promise.resolve({ data: r.data ?? null, error: r.error ?? null });
  };
  const builder: Record<string, unknown> = {};
  for (const m of ['select', 'insert', 'update', 'delete', 'eq', 'ilike', 'order', 'limit']) {
    builder[m] = (...args: unknown[]) => {
      llamadas.push({ metodo: m, args });
      return builder;
    };
  }
  builder.maybeSingle = () => siguiente();
  builder.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => siguiente().then(res, rej);
  const cliente = {
    from: (tabla: string) => {
      llamadas.push({ metodo: 'from', args: [tabla] });
      return builder;
    },
  };
  return { cliente, llamadas };
}

const DATOS = { tipo: 'Laptop', serie: ' SN-001 ', procesador: 'i7', ram: '16 GB', almacenamiento: '512 GB' };

describe('Sprint 10 — equiposService (capa de lógica de negocio)', () => {
  afterEach(() => registrarClienteSupabase(null));

  it('valida campos obligatorios y longitud del número de serie', () => {
    expect(validarDatosEquipo(DATOS)).toBeNull();
    expect(validarDatosEquipo({ ...DATOS, ram: '  ' })).toBe('Completa todos los campos obligatorios.');
    expect(validarDatosEquipo({ ...DATOS, serie: 'X'.repeat(101) })).toMatch(/100 caracteres/);
  });

  it('genera el código QR con el prefijo TECHCARE y la serie limpia', () => {
    expect(generarCodigoQr(' SN-001 ', 123)).toBe('TECHCARE-SN-001-123');
  });

  it('listarEquipos consulta la tabla equipo ordenada por fecha', async () => {
    const { cliente, llamadas } = clienteSimulado([{ data: [{ id: '1', numero_serie: 'A', codigo_qr: 'q' }] }]);
    registrarClienteSupabase(cliente);
    const { data, error } = await listarEquipos();
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
    expect(llamadas[0]).toEqual({ metodo: 'from', args: ['equipo'] });
    expect(llamadas.find((l) => l.metodo === 'order')?.args[0]).toBe('created_at');
  });

  it('registrarEquipo inserta la fila normalizada con el usuario que registra', async () => {
    const { cliente, llamadas } = clienteSimulado([{}]);
    registrarClienteSupabase(cliente);
    const { data } = await registrarEquipo(DATOS, 'user-1', 'TECHCARE-SN-001-1');
    const fila = (llamadas.find((l) => l.metodo === 'insert')?.args[0] as Array<Record<string, unknown>>)[0];
    expect(fila).toEqual({
      tipo_dispositivo: 'laptop',
      numero_serie: 'SN-001',
      procesador: 'i7',
      ram: '16 GB',
      almacenamiento: '512 GB',
      codigo_qr: 'TECHCARE-SN-001-1',
      id_usuario_registro: 'user-1',
    });
    expect(data).toEqual({ codigoQr: 'TECHCARE-SN-001-1' });
  });

  it('registrarEquipo devuelve el error de duplicado (TC03) sin lanzar excepción', async () => {
    const duplicado = { code: '23505', message: 'duplicate key' };
    registrarClienteSupabase(clienteSimulado([{ error: duplicado }]).cliente);
    const { data, error } = await registrarEquipo(DATOS, 'user-1');
    expect(data).toBeNull();
    expect(error).toBe(duplicado);
  });

  it('actualizarEquipo y eliminarEquipo filtran por la llave primaria del equipo', async () => {
    const sim = clienteSimulado([{}, {}]);
    registrarClienteSupabase(sim.cliente);
    await actualizarEquipo({ id: 'eq-9' }, DATOS);
    await eliminarEquipo({ id_equipo: 'eq-7' });
    const filtros = sim.llamadas.filter((l) => l.metodo === 'eq').map((l) => l.args);
    expect(filtros).toEqual([['id', 'eq-9'], ['id_equipo', 'eq-7']]);
    expect(sim.llamadas.some((l) => l.metodo === 'delete')).toBe(true);
  });

  it('buscarEquipoPorCodigo busca por QR y luego por número de serie escapando comodines', async () => {
    const sim = clienteSimulado([{ data: null }, { data: { id: '5', numero_serie: 'AB_1', codigo_qr: 'x' } }]);
    registrarClienteSupabase(sim.cliente);
    const { data } = await buscarEquipoPorCodigo('  AB_1 ');
    expect(data?.id).toBe('5');
    expect(sim.llamadas.find((l) => l.metodo === 'eq')?.args).toEqual(['codigo_qr', 'AB_1']);
    expect(sim.llamadas.find((l) => l.metodo === 'ilike')?.args[1]).not.toBe('AB_1');
  });

  it('sin cliente de datos devuelve un error legible en lugar de fallar', async () => {
    const { error } = await listarEquipos();
    expect((error as { message: string }).message).toMatch(/conexión/);
  });
});
