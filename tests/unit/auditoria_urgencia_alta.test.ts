/**
 * Pruebas de las correcciones de urgencia ALTA de la auditoría de TI (A1, A5, A6, A7).
 */
import { escaparPatronLike, valorFiltroPostgrest } from '../../src/utils/filtrosSupabase';

const updateResult: { data: unknown; error: unknown } = { data: [{ id_orden: 'o1' }], error: null };

jest.mock('../../src/supabaseClient', () => ({
  supabase: {
    from: jest.fn(() => ({
      update: jest.fn(() => ({
        eq: jest.fn(() => ({
          select: jest.fn(() => Promise.resolve(updateResult)),
        })),
      })),
    })),
  },
}));

import { guardarPuertosDetalle } from '../../src/services/checklistService';
import {
  revisarVencimientosYNotificar,
  limpiarNotificacionesDisparadas,
} from '../../src/services/notificationService';
import { obtenerDirectorioIngenieros } from '../../src/services/perfilService';

const crearLocalStorage = () => {
  let store: Record<string, string> = {};
  return {
    getItem: (k: string) => (k in store ? store[k] : null),
    setItem: (k: string, v: string) => {
      store[k] = String(v);
    },
    removeItem: (k: string) => {
      delete store[k];
    },
    clear: () => {
      store = {};
    },
    key: (i: number) => Object.keys(store)[i] ?? null,
    get length() {
      return Object.keys(store).length;
    },
  };
};

beforeEach(() => {
  Object.defineProperty(global, 'localStorage', { value: crearLocalStorage(), writable: true });
  limpiarNotificacionesDisparadas();
});

describe('A6 · Filtros de Supabase seguros', () => {
  it('escapa los comodines de ILIKE para comparar el texto literal', () => {
    expect(escaparPatronLike('SN_50%')).toBe('SN\\_50\\%');
    expect(escaparPatronLike('a\\b')).toBe('a\\\\b');
  });

  it('entrecomilla y escapa valores usados dentro de .or()', () => {
    expect(valorFiltroPostgrest('abc')).toBe('"abc"');
    expect(valorFiltroPostgrest('x",id_equipo.neq.0')).toBe('"x\\",id_equipo.neq.0"');
  });
});

describe('A1 · Errores de Supabase visibles al guardar telemetría', () => {
  const puertos = { usb_a: 'ok', usb_c: 'ok', hdmi: 'ok', audio: 'ok', rj45: 'ok', observaciones: '' } as any;

  it('no lanza error cuando el servidor confirma el cambio', async () => {
    updateResult.data = [{ id_orden: 'o1' }];
    updateResult.error = null;
    await expect(guardarPuertosDetalle('o1', puertos)).resolves.toBeUndefined();
  });

  it('informa el error cuando Supabase devuelve { error } (antes se ignoraba)', async () => {
    updateResult.data = null;
    updateResult.error = { message: 'network error' };
    await expect(guardarPuertosDetalle('o1', puertos)).rejects.toThrow('no se pudo sincronizar');
  });

  it('informa cuando RLS filtra la fila (orden ajena o cerrada)', async () => {
    updateResult.data = [];
    updateResult.error = null;
    await expect(guardarPuertosDetalle('o1', puertos)).rejects.toThrow('no tienes permiso');
  });
});

describe('A5 · Avisos automáticos de mantenimiento vencido', () => {
  const vencido = {
    idEquipo: 'eq-1',
    numeroSerie: 'SN-1',
    tipoDispositivo: 'laptop',
    estadoSemaforo: 'rojo' as const,
    ultimoIngeniero: 'Ing. Ana Pérez',
    proximaFecha: '2026-10-01',
  };

  it('avisa al último ingeniero responsable una sola vez por vencimiento', async () => {
    const primera = await revisarVencimientosYNotificar([vencido], {
      nombreMostrar: 'Ing. Ana Perez',
      esAdmin: false,
    });
    expect(primera).toHaveLength(1);
    expect(primera[0].mensaje).toContain('Ing. Ana Pérez');

    const segunda = await revisarVencimientosYNotificar([vencido], {
      nombreMostrar: 'Ing. Ana Perez',
      esAdmin: false,
    });
    expect(segunda).toHaveLength(0);
  });

  it('no muestra el aviso en el teléfono de otro técnico', async () => {
    const res = await revisarVencimientosYNotificar([vencido], {
      nombreMostrar: 'Ing. Otro Técnico',
      esAdmin: false,
    });
    expect(res).toHaveLength(0);
  });

  it('ignora equipos en verde o amarillo', async () => {
    const res = await revisarVencimientosYNotificar(
      [
        { ...vencido, idEquipo: 'eq-2', estadoSemaforo: 'verde' as const },
        { ...vencido, idEquipo: 'eq-3', estadoSemaforo: 'amarillo' as const },
      ],
      { nombreMostrar: 'Admin', esAdmin: true }
    );
    expect(res).toHaveLength(0);
  });

  it('avisa del rojo marcado por un administrador (R-08: vive en el servidor)', async () => {
    const res = await revisarVencimientosYNotificar([{ ...vencido, idEquipo: 'eq-4', esManual: true }], {
      nombreMostrar: 'Ing. Ana Perez',
      esAdmin: false,
    });
    expect(res).toHaveLength(1);
  });

  it('R-09: dirige el aviso por id de usuario, no por el nombre de la firma', async () => {
    const conId = { ...vencido, idEquipo: 'eq-5', ultimoIdTecnico: 'uid-ana' };
    // Otro técnico que escribió la misma firma no recibe el aviso
    const impostor = await revisarVencimientosYNotificar([conId], {
      idUsuario: 'uid-otro',
      nombreMostrar: 'Ing. Ana Pérez',
      esAdmin: false,
    });
    expect(impostor).toHaveLength(0);
    // La responsable real sí, aunque haya cambiado su firma
    const real = await revisarVencimientosYNotificar([conId], {
      idUsuario: 'uid-ana',
      nombreMostrar: 'Ana P.',
      esAdmin: false,
    });
    expect(real).toHaveLength(1);
  });
});

describe('A7 · Sin datos personales fijos en el directorio', () => {
  it('purga la plantilla fija que guardaban versiones anteriores', () => {
    localStorage.setItem(
      'techcare_directorio_ingenieros',
      JSON.stringify([
        { id: 'ing-gabriel', nombreMostrar: 'Legado' },
        { id: 'usr-real', nombreMostrar: 'Ing. Registrado' },
      ])
    );
    const directorio = obtenerDirectorioIngenieros();
    expect(directorio.map((i) => i.id)).toEqual(['usr-real']);
  });

  it('empieza vacío si no hay ingenieros registrados', () => {
    expect(obtenerDirectorioIngenieros()).toEqual([]);
  });
});
