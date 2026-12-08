/**
 * Pruebas de las correcciones de prioridad MEDIA de la auditoría de TI (M1, M2, M4, M5).
 */
const ordenAbierta: Record<string, unknown> = { id_orden: 'orden-existente', id_equipo: 'eq-1', cerrada: false };
const estado = { abiertasPrimeraConsulta: [] as any[], errorInsert: null as any };

jest.mock('../../src/supabaseClient', () => {
  let consultasAbiertas = 0;
  const cadenaSelect = () => ({
    eq: jest.fn(() => ({
      eq: jest.fn(() => ({
        order: jest.fn(() => ({
          limit: jest.fn(() => {
            consultasAbiertas += 1;
            // 1ª consulta: aún no hay orden abierta; 2ª (tras el choque): ya existe
            return Promise.resolve({
              data: consultasAbiertas === 1 ? estado.abiertasPrimeraConsulta : [ordenAbierta],
              error: null,
            });
          }),
        })),
      })),
      // asegurarItemsCompletos: select('tarea').eq('id_orden', ...)
      then: (resolve: any) =>
        resolve({
          data: ['limpieza', 'ventiladores', 'pasta_termica', 'puertos', 'temperatura', 'smart'].map((t) => ({
            tarea: t,
          })),
          error: null,
        }),
    })),
  });
  return {
    supabase: {
      auth: { getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'tecnico-2' } } }) },
      from: jest.fn(() => ({
        select: jest.fn(cadenaSelect),
        insert: jest.fn(() => ({
          select: jest.fn(() => ({
            single: jest.fn(() => Promise.resolve({ data: null, error: estado.errorInsert })),
          })),
        })),
      })),
    },
  };
});

import { iniciarOrden } from '../../src/services/checklistService';
import { fechaLocalISO, fechaCalendarioLocal, calcularProximaFecha } from '../../src/utils/mantenimiento';
import { guardarBorradorEvidencias, obtenerBorradorEvidencias } from '../../src/services/evidenciasService';
import { obtenerClienteSupabase, registrarClienteSupabase } from '../../src/services/supabaseRef';

describe('M1 · Una sola orden abierta por equipo', () => {
  it('si otro técnico abrió la orden al mismo tiempo, reutiliza la existente', async () => {
    estado.abiertasPrimeraConsulta = [];
    estado.errorInsert = { code: '23505', message: 'duplicate key value violates unique constraint' };

    const orden = await iniciarOrden('eq-1');
    expect(orden.id_orden).toBe('orden-existente');
  });

  it('R-05: no entrega la orden abierta de otro técnico; explica el motivo', async () => {
    // La orden abierta pertenece a otro técnico (el usuario simulado es tecnico-2)
    ordenAbierta.id_tecnico = 'tecnico-1';
    ordenAbierta.nombre_tecnico = 'Ing. Prueba Uno';
    estado.errorInsert = null;

    await expect(iniciarOrden('eq-1')).rejects.toThrow(
      'Este equipo ya tiene una orden de servicio abierta a nombre de Ing. Prueba Uno'
    );
  });
});

describe('M2 · Fechas en la zona horaria local', () => {
  const tzOriginal = process.env.TZ;
  afterEach(() => {
    if (tzOriginal === undefined) delete process.env.TZ;
    else process.env.TZ = tzOriginal;
  });

  it('un cierre a las 21:30 en México conserva la fecha de ese día', () => {
    process.env.TZ = 'America/Mexico_City';
    // 2026-11-30 03:30 UTC = 2026-11-29 21:30 en Ciudad de México
    const instante = new Date('2026-11-30T03:30:00Z');
    expect(instante.toISOString().substring(0, 10)).toBe('2026-11-30'); // lo que hacía la app antes
    expect(fechaLocalISO(instante)).toBe('2026-11-29');
  });

  it('la próxima fecha se calcula desde el día local', () => {
    process.env.TZ = 'America/Mexico_City';
    const proxima = calcularProximaFecha(fechaCalendarioLocal(new Date('2026-12-01T04:00:00Z')), 6);
    expect(proxima.toISOString().substring(0, 10)).toBe('2027-05-30');
  });

  it('si la zona horaria indicada no es válida, usa el reloj del dispositivo sin fallar', () => {
    const instante = new Date('2026-11-30T15:00:00Z');
    expect(fechaLocalISO(instante, 'Zona/Invalida')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('M4 · Sin fotos en Base64 dentro de localStorage', () => {
  it('guarda solo la ruta de la foto, no la imagen embebida', () => {
    const almacen: Record<string, string> = {};
    Object.defineProperty(global, 'localStorage', {
      value: {
        getItem: (k: string) => almacen[k] ?? null,
        setItem: (k: string, v: string) => {
          almacen[k] = v;
        },
        removeItem: (k: string) => {
          delete almacen[k];
        },
      },
      writable: true,
      configurable: true,
    });

    const dataUrl = 'data:image/jpeg;base64,' + 'A'.repeat(50_000);
    guardarBorradorEvidencias('orden-m4', [
      { id_evidencia: 'e1', id_orden: 'orden-m4', url_imagen: 'orden-m4/antes_1.jpg', signed_url: dataUrl, etapa: 'antes' },
    ]);

    const persistido = almacen['techcare_evidencias_orden_orden-m4'];
    expect(persistido).toBeDefined();
    expect(persistido).not.toContain('data:image');
    expect(persistido).toContain('orden-m4/antes_1.jpg');

    // En la sesión actual la vista previa sigue disponible
    expect(obtenerBorradorEvidencias('orden-m4')[0].signed_url).toBe(dataUrl);
  });
});

describe('M5 · Cliente de Supabase fuera de window', () => {
  it('el cliente se comparte por módulo y no queda expuesto en el objeto global', () => {
    const simulado = { from: jest.fn() };
    registrarClienteSupabase(simulado);
    expect(obtenerClienteSupabase()).toBe(simulado);
    expect((globalThis as any).__techcare_supabase).toBeUndefined();
  });
});
