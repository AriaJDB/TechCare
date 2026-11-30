/**
 * Pruebas de las correcciones de la SEGUNDA auditoría de TI (R-01, R-06, R-07, R-08).
 */
import { registrarClienteSupabase } from '../../src/services/supabaseRef';
import {
  analizarFallasRecurrentes,
  calcularResumenSemaforoEquipo,
  getHistorialEquipo,
  getHistorialesEquipos,
  type MantenimientoRecord,
} from '../../src/utils/historialService';
import { contarPendientesSinSincronizar, limpiarDatosLocales } from '../../src/services/sesionLocal';

const ID_ORDEN = '11111111-2222-4333-8444-555555555555';

/** Cliente simulado que responde a mantenimiento y orden_servicio con filas fijas. */
function clienteSimulado(filasMantenimiento: unknown[], filasOrdenes: unknown[]) {
  const consultas: string[] = [];
  const respuesta = (tabla: string) => {
    const resultado = { data: tabla === 'mantenimiento' ? filasMantenimiento : filasOrdenes, error: null };
    const cadena: any = {
      select: () => cadena,
      or: () => cadena,
      eq: () => cadena,
      in: () => cadena,
      order: () => Promise.resolve(resultado),
    };
    return cadena;
  };
  return {
    consultas,
    cliente: {
      from: (tabla: string) => {
        consultas.push(tabla);
        return respuesta(tabla);
      },
      storage: { from: () => ({ createSignedUrl: async () => ({ data: null, error: null }) }) },
    },
  };
}

const servicioCorrectivo = {
  id_equipo: 'eq-r01',
  fecha: '2026-11-20',
  subsistema: 'Refrigeración / Térmico',
  diagnostico: 'Ventilador trabado',
  tecnico: 'Ing. Prueba',
  tipo_intervencion: 'correctiva',
};

describe('R-01 · Un servicio cuenta una sola vez', () => {
  afterEach(() => registrarClienteSupabase(null));

  it('la orden y sus registros duplicados de mantenimiento aparecen una sola vez', async () => {
    const { cliente } = clienteSimulado(
      [
        { id: 'm1', ...servicioCorrectivo }, // duplicado antiguo sin id_orden
        { id: 'm2', ...servicioCorrectivo },
      ],
      [
        {
          id_orden: ID_ORDEN,
          id_equipo: 'eq-r01',
          cerrada: true,
          fecha_cierre: '2026-11-20T18:00:00Z',
          subsistema_atendido: servicioCorrectivo.subsistema,
          diagnostico: servicioCorrectivo.diagnostico,
          tipo_intervencion: 'correctiva',
          id_tecnico: 'uid-tecnico',
        },
      ]
    );
    registrarClienteSupabase(cliente);

    const historial = await getHistorialEquipo({ id: 'eq-r01' });
    expect(historial).toHaveLength(1);
    // Se completan los datos de la orden en el registro conservado
    expect(historial[0].id_orden).toBe(ID_ORDEN);
    expect(historial[0].id_tecnico).toBe('uid-tecnico');
  });

  it('un único servicio correctivo no dispara una alerta de falla recurrente', () => {
    const duplicado = { ...servicioCorrectivo, id: 'x' } as MantenimientoRecord;
    const alertas = analizarFallasRecurrentes([duplicado, { ...duplicado, id: 'y' }, { ...duplicado, id: 'z' }]);
    expect(alertas).toHaveLength(0);
  });

  it('dos servicios correctivos distintos sí generan la alerta', () => {
    const a = { ...servicioCorrectivo, id: 'a', id_orden: 'orden-a' } as MantenimientoRecord;
    const b = { ...servicioCorrectivo, id: 'b', id_orden: 'orden-b', fecha: '2026-11-25' } as MantenimientoRecord;
    expect(analizarFallasRecurrentes([a, b])).toHaveLength(1);
  });
});

describe('R-07 · Catálogo con consultas agrupadas', () => {
  afterEach(() => registrarClienteSupabase(null));

  it('obtiene el historial de varios equipos con dos consultas en total', async () => {
    const { cliente, consultas } = clienteSimulado(
      [
        { id: 'm1', ...servicioCorrectivo, id_equipo: 'eq-1' },
        { id: 'm2', ...servicioCorrectivo, id_equipo: 'eq-2', diagnostico: 'Otro' },
      ],
      []
    );
    registrarClienteSupabase(cliente);

    const mapa = await getHistorialesEquipos([{ id: 'eq-1' }, { id: 'eq-2' }, { id: 'eq-3' }]);
    expect(consultas).toHaveLength(2);
    expect(mapa['eq-1']).toHaveLength(1);
    expect(mapa['eq-2']).toHaveLength(1);
    expect(mapa['eq-3']).toHaveLength(0);
  });
});

describe('R-08 · Ajustes del semáforo desde el servidor', () => {
  const hoy = new Date(Date.UTC(2026, 10, 30));
  const ultimoServicio = {
    id: 's1',
    fecha: '2026-06-01',
    subsistema: 'General',
    diagnostico: 'Servicio',
    tecnico: 'Ing. Prueba',
    ciclo_meses: 6,
  } as MantenimientoRecord;

  it('usa el semáforo marcado por el administrador en la fila del equipo', () => {
    const r = calcularResumenSemaforoEquipo({ id: 'eq-s', semaforo_manual: 'rojo' }, [ultimoServicio], hoy);
    expect(r.estadoSemaforo).toBe('rojo');
    expect(r.esManual).toBe(true);
  });

  it('el ciclo del administrador manda si es posterior al último servicio', () => {
    const r = calcularResumenSemaforoEquipo(
      { id: 'eq-s', semaforo_manual: null, ciclo_meses: 3, ciclo_actualizado_en: '2026-07-01T12:00:00Z' },
      [ultimoServicio],
      hoy
    );
    expect(r.cicloMeses).toBe(3);
  });

  it('un servicio posterior al ajuste vuelve a mandar con su propio ciclo', () => {
    const r = calcularResumenSemaforoEquipo(
      { id: 'eq-s', semaforo_manual: null, ciclo_meses: 3, ciclo_actualizado_en: '2026-05-01T12:00:00Z' },
      [ultimoServicio],
      hoy
    );
    expect(r.cicloMeses).toBe(6);
  });
});

describe('R-06 · Datos locales al cerrar sesión', () => {
  beforeEach(() => {
    const almacen: Record<string, string> = {};
    Object.defineProperty(global, 'localStorage', {
      value: {
        getItem: (k: string) => (k in almacen ? almacen[k] : null),
        setItem: (k: string, v: string) => {
          almacen[k] = String(v);
        },
        removeItem: (k: string) => {
          delete almacen[k];
        },
        key: (i: number) => Object.keys(almacen)[i] ?? null,
        get length() {
          return Object.keys(almacen).length;
        },
      },
      writable: true,
      configurable: true,
    });
  });

  it('borra los datos de TechCare pero conserva la huella vinculada y datos ajenos', () => {
    localStorage.setItem('techcare_perfil_activo', '{}');
    localStorage.setItem('techcare_historial_mantenimientos', '[]');
    localStorage.setItem('techcare_bio_user_ana@techcare.test', '{}');
    localStorage.setItem('techcare_last_biometric_email', 'ana@techcare.test');
    localStorage.setItem('otra_app', 'x');

    expect(limpiarDatosLocales()).toBe(2);
    expect(localStorage.getItem('techcare_perfil_activo')).toBeNull();
    expect(localStorage.getItem('techcare_bio_user_ana@techcare.test')).toBe('{}');
    expect(localStorage.getItem('techcare_last_biometric_email')).toBe('ana@techcare.test');
    expect(localStorage.getItem('otra_app')).toBe('x');
  });

  it('cuenta los mantenimientos que no llegaron al servidor', () => {
    localStorage.setItem(
      'techcare_historial_mantenimientos',
      JSON.stringify([{ sincronizado: false }, { sincronizado: true }, {}])
    );
    expect(contarPendientesSinSincronizar()).toBe(1);
  });
});
