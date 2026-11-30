/**
 * Pruebas de seguridad contra Supabase real (staging): verifican las políticas de las
 * migraciones de la auditoría de TI, que las pruebas unitarias no pueden comprobar
 * porque simulan el backend (hallazgo B5).
 *
 * Requieren las variables de .env.test (ver .env.test.example) y haber aplicado las
 * migraciones 20261130_01, _02 y _03 en ese proyecto. Sin variables, se omiten.
 */
import { apiAnonKey, apiUrl, hasApiEnv, login, nuevoEquipo, rest, sesion, credenciales } from '../helpers/api';

const describeApi = hasApiEnv ? describe : describe.skip;

type Sesion = Awaited<ReturnType<typeof sesion>>;

const idDe = (fila: Record<string, string>) => fila.id ?? fila.id_equipo;

async function actualizarMetadatos(token: string, data: Record<string, unknown>) {
  const res = await fetch(`${apiUrl}/auth/v1/user`, {
    method: 'PUT',
    headers: { apikey: apiAnonKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ data }),
  });
  return res.status;
}

describeApi('API REST · Seguridad de la auditoría (C1-C4, A3, A7, A8, M1)', () => {
  let admin: Sesion;
  let tecnico: Sesion;
  let idEquipo = '';
  const ordenesCreadas: string[] = [];

  beforeAll(async () => {
    admin = await sesion('admin');
    tecnico = await sesion('tecnico');
    const equipo = await rest('equipo', admin.token, {
      method: 'POST',
      body: JSON.stringify(nuevoEquipo(admin.userId)),
    });
    expect(equipo.status).toBe(201);
    idEquipo = idDe(equipo.body[0]);
  });

  afterAll(async () => {
    for (const id of ordenesCreadas) {
      await rest(`orden_servicio?id_orden=eq.${id}`, admin.token, { method: 'DELETE' });
    }
    if (idEquipo) {
      await rest(`equipo?id=eq.${idEquipo}`, admin.token, { method: 'DELETE' });
    }
    // Deja los metadatos del técnico como estaban
    await actualizarMetadatos(tecnico.token, { rol: null });
  });

  it('C1: un técnico no se vuelve administrador editando su user_metadata', async () => {
    expect(await actualizarMetadatos(tecnico.token, { rol: 'administrador' })).toBe(200);
    const { email, password } = credenciales.tecnico;
    const nuevaSesion = await login(email, password); // token con los metadatos nuevos

    const respuesta = await rest('equipo', nuevaSesion.body.access_token, {
      method: 'POST',
      body: JSON.stringify(nuevoEquipo(tecnico.userId)),
    });

    expect(respuesta.status).toBe(403);
    expect(respuesta.body.code).toBe('42501');
  });

  it('C2: un técnico no puede cambiar su rol en la tabla usuario', async () => {
    const respuesta = await rest('usuario?on_conflict=id_usuario', tecnico.token, {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify({
        id_usuario: tecnico.userId,
        nombre: 'Prueba de rol',
        correo: credenciales.tecnico.email,
        rol: 'administrador',
      }),
    });

    expect([200, 201]).toContain(respuesta.status);
    expect(respuesta.body[0].rol).toBe('tecnico');
  });

  it('C3: un técnico no puede leer el perfil de otro usuario', async () => {
    const respuesta = await rest(`usuario?id_usuario=eq.${admin.userId}`, tecnico.token);
    expect(respuesta.status).toBe(200);
    expect(respuesta.body).toEqual([]);
  });

  it('A7: el directorio de ingenieros expone solo nombre y especialidad', async () => {
    const respuesta = await rest('directorio_ingenieros?select=*&limit=5', tecnico.token);
    expect(respuesta.status).toBe(200);
    for (const fila of respuesta.body) {
      expect(Object.keys(fila).sort()).toEqual(['especialidad', 'id_usuario', 'nombre']);
    }
  });

  it('A8: un técnico no puede eliminar equipos', async () => {
    const borrado = await rest(`equipo?id=eq.${idEquipo}`, tecnico.token, { method: 'DELETE' });
    // RLS filtra la fila: PostgREST responde sin error pero no borra nada
    expect(borrado.body).toEqual([]);

    const sigue = await rest(`equipo?id=eq.${idEquipo}`, admin.token);
    expect(sigue.body).toHaveLength(1);
  });

  it('A3: un técnico no puede ejecutar recalcular_semaforo_ordenes()', async () => {
    const respuesta = await rest('rpc/recalcular_semaforo_ordenes', tecnico.token, {
      method: 'POST',
      body: '{}',
    });
    expect(respuesta.status).toBeGreaterThanOrEqual(400);
  });

  it('C4: el bucket de evidencias no es público', async () => {
    const res = await fetch(`${apiUrl}/storage/v1/object/public/evidencias-servicio/prueba.jpg`);
    expect(res.status).not.toBe(200);

    const sinSesion = await fetch(`${apiUrl}/storage/v1/object/list/evidencias-servicio`, {
      method: 'POST',
      headers: { apikey: apiAnonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefix: '', limit: 1 }),
    });
    const contenido = sinSesion.status === 200 ? await sinSesion.json() : [];
    expect(contenido).toEqual([]);
  });

  it('C3: un técnico no puede registrar evidencias en la orden de otro', async () => {
    const ordenAdmin = await rest('orden_servicio', admin.token, {
      method: 'POST',
      body: JSON.stringify({ id_equipo: idEquipo, id_tecnico: admin.userId, ciclo_meses: 6 }),
    });
    expect(ordenAdmin.status).toBe(201);
    ordenesCreadas.push(ordenAdmin.body[0].id_orden);

    const respuesta = await rest('evidencia_fotografica', tecnico.token, {
      method: 'POST',
      body: JSON.stringify({ id_orden: ordenAdmin.body[0].id_orden, url_imagen: 'x/antes.jpg', etapa: 'antes' }),
    });
    expect(respuesta.status).toBe(403);
  });

  it('M1: no se pueden abrir dos órdenes para el mismo equipo', async () => {
    // La prueba anterior dejó una orden abierta para este equipo
    const segunda = await rest('orden_servicio', tecnico.token, {
      method: 'POST',
      body: JSON.stringify({ id_equipo: idEquipo, id_tecnico: tecnico.userId, ciclo_meses: 6 }),
    });
    if (segunda.status === 201) ordenesCreadas.push(segunda.body[0].id_orden);

    expect(segunda.status).toBe(409);
    expect(segunda.body.code).toBe('23505');
  });
});
