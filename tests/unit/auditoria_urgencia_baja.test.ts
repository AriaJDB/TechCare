/**
 * Pruebas de las correcciones de urgencia BAJA de la auditoría de TI (B1, B3, B6).
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { runInNewContext } from 'vm';
import { codigoDeError, mensajeDeError, mensajeErrorSupabase } from '../../src/utils/errores';

describe('B1 · Manejo de errores sin any', () => {
  it('extrae el mensaje de Error, de objetos con message y de cadenas', () => {
    expect(mensajeDeError(new Error('falló'), 'x')).toBe('falló');
    expect(mensajeDeError({ message: 'de Supabase' }, 'x')).toBe('de Supabase');
    expect(mensajeDeError('texto', 'x')).toBe('texto');
    expect(mensajeDeError(null, 'por defecto')).toBe('por defecto');
    expect(mensajeDeError({ message: 42 }, 'por defecto')).toBe('por defecto');
  });

  it('lee el código de error de plugins nativos y de PostgreSQL', () => {
    expect(codigoDeError({ code: '42501' })).toBe('42501');
    expect(codigoDeError({ code: 16 })).toBe(16);
    expect(codigoDeError(new Error('sin código'))).toBeUndefined();
  });
});

describe('B3 · Mensajes de error claros', () => {
  it('traduce el rechazo por permisos sin hablar de "HTTP 403"', () => {
    const msg = mensajeErrorSupabase({ code: '42501', message: 'new row violates row-level security' }, 'eliminar equipos');
    expect(msg).toBe('No tienes permiso para eliminar equipos. Esta acción es exclusiva de un administrador de TI.');
    expect(msg).not.toContain('HTTP');
  });

  it('explica duplicados, dependencias y falta de conexión', () => {
    expect(mensajeErrorSupabase({ code: '23505' }, 'registrar equipos')).toContain('Ya existe un registro');
    expect(mensajeErrorSupabase({ code: '23503' }, 'eliminar equipos')).toContain('dependen');
    expect(mensajeErrorSupabase(new TypeError('Failed to fetch'), 'registrar equipos')).toContain('Sin conexión');
  });

  it('respeta el mensaje de los triggers de negocio', () => {
    const msg = mensajeErrorSupabase(
      { code: 'P0001', message: 'No se puede cerrar la orden de servicio: existen tareas obligatorias pendientes.' },
      'cerrar la orden'
    );
    expect(msg).toContain('tareas obligatorias pendientes');
  });
});

describe('B6 · Service worker con caché sin conexión', () => {
  type Handler = (event: any) => void;

  function cargarServiceWorker(opciones: { redDisponible: boolean }) {
    const handlers: Record<string, Handler> = {};
    const almacen = new Map<string, any>();
    const cache = {
      addAll: jest.fn(async (rutas: string[]) => rutas.forEach((r) => almacen.set(r, { origen: 'cache', ruta: r }))),
      put: jest.fn(async (req: any, res: any) => almacen.set(typeof req === 'string' ? req : new URL(req.url).pathname, res)),
    };
    const caches = {
      open: jest.fn(async () => cache),
      keys: jest.fn(async () => ['techcare-v1-app', 'techcare-v2-app', 'otra-cache']),
      delete: jest.fn(async () => true),
      match: jest.fn(async (req: any) => almacen.get(typeof req === 'string' ? req : new URL(req.url).pathname)),
    };
    const fetchSimulado = jest.fn(async (req: any) => {
      if (!opciones.redDisponible) throw new TypeError('Failed to fetch');
      return { ok: true, type: 'basic', origen: 'red', clone: () => ({ copia: true }), url: req.url };
    });
    const self = {
      location: { origin: 'https://app.techcare.test' },
      addEventListener: (tipo: string, fn: Handler) => {
        handlers[tipo] = fn;
      },
      skipWaiting: jest.fn(),
      clients: { claim: jest.fn(), matchAll: jest.fn(async () => []), openWindow: jest.fn() },
    };
    const codigo = readFileSync(join(__dirname, '../../public/sw.js'), 'utf-8');
    runInNewContext(codigo, { self, caches, fetch: fetchSimulado, URL, console, Promise });

    const disparar = async (tipo: string, request?: any) => {
      let respuesta: Promise<any> | undefined;
      const esperas: Promise<any>[] = [];
      handlers[tipo]({
        request,
        respondWith: (p: Promise<any>) => {
          respuesta = p;
        },
        waitUntil: (p: Promise<any>) => esperas.push(p),
      });
      await Promise.all(esperas);
      return respuesta ? await respuesta : undefined;
    };
    return { disparar, caches, fetchSimulado, almacen };
  }

  const peticion = (ruta: string, extra: Record<string, unknown> = {}) => ({
    method: 'GET',
    mode: 'cors',
    url: ruta.startsWith('http') ? ruta : `https://app.techcare.test${ruta}`,
    ...extra,
  });

  it('precarga la app y borra las cachés de versiones anteriores', async () => {
    const sw = cargarServiceWorker({ redDisponible: true });
    await sw.disparar('install');
    expect(sw.almacen.has('/index.html')).toBe(true);
    await sw.disparar('activate');
    expect(sw.caches.delete).toHaveBeenCalledWith('techcare-v1-app');
    expect(sw.caches.delete).not.toHaveBeenCalledWith('otra-cache');
  });

  it('sin conexión, abre la app desde la caché', async () => {
    const sw = cargarServiceWorker({ redDisponible: false });
    await sw.disparar('install');
    const res = await sw.disparar('fetch', peticion('/', { mode: 'navigate' }));
    expect(res).toEqual({ origen: 'cache', ruta: '/index.html' });
  });

  it('con conexión, la navegación usa la versión más reciente de la red', async () => {
    const sw = cargarServiceWorker({ redDisponible: true });
    const res = await sw.disparar('fetch', peticion('/', { mode: 'navigate' }));
    expect(res.origen).toBe('red');
  });

  it('nunca intercepta las peticiones a Supabase', async () => {
    const sw = cargarServiceWorker({ redDisponible: true });
    const res = await sw.disparar('fetch', peticion('https://proyecto.supabase.co/rest/v1/equipo'));
    expect(res).toBeUndefined();
    expect(sw.fetchSimulado).not.toHaveBeenCalled();
  });
});
