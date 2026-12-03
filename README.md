# TechCare — Sistema Móvil de Gestión de Mantenimiento Preventivo y Trazabilidad Técnica

Aplicación móvil y web progresiva desarrollada con **React + TypeScript + Vite**, empaquetada con **Capacitor** para Android y respaldada por **Supabase** (PostgreSQL, Auth y Storage).

> **Estado del proyecto:** MVP funcional (Sprints 1 al 10, historias de usuario HU1 a HU9) con correcciones de la auditoría de TI de noviembre de 2026. Las migraciones de seguridad deben aplicarse en Supabase antes de usarlo con datos reales (ver *Configuración de Supabase*). Los avisos de vencimiento se revisan al abrir la app; no hay notificaciones push con la app cerrada.

---

## Módulos Implementados del MVP

1. **Módulo 1 · Autenticación, Biometría y Perfiles de Ingeniero (HU1):**
   * Inicio de sesión y registro con Supabase Auth, inicio rápido con huella dactilar (`@capgo/capacitor-native-biometric`; en Android la contraseña se guarda cifrada en el Keystore) y perfil de ingeniero. El directorio de ingenieros se forma con las cuentas registradas.
2. **Módulo 2 · Catálogo de Equipos y Generación de Etiquetas QR (HU2):**
   * Registro y administración de activos (*Laptop*, *Desktop*, *Servidor*) con validación de número de serie único, generación automática de código QR y guardado de etiqueta física (600×360 px) en la galería del teléfono (álbum *TechCare*).
3. **Módulo 3 · Escáner de Código QR Instantáneo (HU3):**
   * Lectura mediante cámara trasera en tiempo real, análisis desde imagen de galería y consulta manual por código o serie.
4. **Módulo 4 · Checklist Interactivo de Mantenimiento — Partes 1 y 2 (HU4 / HU5):**
   * Verificaciones físicas (*limpieza*, *ventiladores*, *pasta térmica*) y lógicas (*inspección de puertos físicos*, *temperaturas pre/post con $\Delta^\circ\text{C}$*, *diagnóstico S.M.A.R.T.*), bloqueando el cierre si existen tareas obligatorias pendientes (TC06).
5. **Módulo 5 · Bitácora Fotográfica de Evidencias (HU6):**
   * Captura y compresión automática de hasta 3 fotografías por orden de servicio (`antes`, `proceso`, `despues`) vinculadas al historial del activo.
6. **Módulo 6 · Programación, Semáforo de Estado, Notificaciones y Causa Raíz (HU7 / HU8 / HU9):**
   * Cálculo automático de próxima fecha de mantenimiento (3, 6 o 12 meses), semáforo visual (*Verde*, *Amarillo*, *Rojo*), aplicación del **Patrón de Diseño Observer** al cierre de órdenes, avisos automáticos de mantenimiento vencido al abrir la app (se muestran en el teléfono del último ingeniero responsable y quedan registrados en el servidor) y detección automática de **Fallas Recurrentes por Subsistema** (`>= 2` intervenciones correctivas).
   * **API de terceros (Nager.Date):** aviso cuando la próxima fecha cae en día feriado oficial de México o fin de semana, con el día hábil sugerido (`src/services/feriadosService.ts`).

---

## Arquitectura

Arquitectura híbrida **en capas + cliente-servidor con BaaS**, según el documento preliminar (`docs/TechCare_preliminar.pdf`):

* **Presentación:** `src/components/` (pantallas y modales). No acceden a la base de datos directamente.
* **Lógica de negocio:** `src/services/` (`equiposService`, `checklistService`, `evidenciasService`, `notificationService`, `perfilService`, `feriadosService`, `ordenServicioObserver`), `src/hooks/` y `src/utils/`.
* **Datos:** Supabase (PostgreSQL con RLS, Auth y Storage) mediante `src/supabaseClient.ts` / `src/services/supabaseRef.ts`, y la API pública Nager.Date.
* **Patrón Observer:** `OrdenServicioEventEmitter` publica el evento `ordenCerrada` y lo reciben los observadores de Semáforo, Historial/Causa raíz y Notificaciones.

---

## Roles

El rol se asigna en el servidor (`app_metadata.rol` de Supabase Auth); el usuario no puede cambiarlo desde la app.

| Acción | Técnico | Administrador |
| :--- | :---: | :---: |
| Consultar catálogo, ficha técnica e historial | Sí | Sí |
| Escanear QR, iniciar servicio, checklist y evidencias de **sus** órdenes | Sí | Sí |
| Registrar mantenimientos y cerrar órdenes **a su nombre** | Sí | Sí |
| Registrar mantenimientos a nombre de otro ingeniero | No | Sí |
| Dar de alta, editar o eliminar equipos | No | Sí |
| Ajustar a mano el semáforo o el ciclo | No | Sí |

---

## Documentación por Sprint

* [Sprint 6 · Checklist Interactivo, Parte 2 (HU5)](./docs/Sprint6_Documentacion.md)
* [Sprint 7 · Bitácora Fotográfica de Evidencias (HU6)](./docs/Sprint7_Documentacion.md)
* [Sprint 8 · Programación, Semáforo de Estado, Patrón Observer y Notificaciones (HU7 / HU8)](./docs/Sprint8_Documentacion.md)
* [Sprint 9 · Historial de Fallas, Causa Raíz, Perfil de Ingenieros e Integración General (HU9)](./docs/Sprint9_Documentacion.md)
* [Sprint 10 · Validación en Dispositivos, Manual de Usuario, Reporte de Pruebas y Cierre del MVP](./docs/Sprint10_Manual_Usuario_y_Cierre.md)
* [Modelo de base de datos](./docs/DB_TechCare.md) · [Autenticación biométrica](./docs/Biometric_Auth_TechCare.md)
* [Revisión final de requisitos de entrega](./docs/Revision_Final_Requisitos_TechCare.docx)

---

## Requisitos e Instalación

* **Node.js** 20 LTS o superior y **npm**.
* Proyecto en **Supabase** configurado en el archivo `.env`:
  ```env
  VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
  VITE_SUPABASE_ANON_KEY=tu_clave_publica_anon
  ```

### Configuración de Supabase

1. Asigna el rol de administrador a las cuentas que lo necesiten (Paso 0 de la migración 01):
   ```sql
   UPDATE auth.users
      SET raw_app_meta_data = COALESCE(raw_app_meta_data, '{}'::jsonb) || '{"rol": "administrador"}'::jsonb
    WHERE email IN ('admin@tu-dominio.com');
   ```
2. Ejecuta en orden las migraciones de `supabase/migrations/` (primero en un proyecto de pruebas). Las de auditoría son `20261130_01` a `20261130_04`; cada una explica en su encabezado qué respaldar antes.
3. Activa la extensión `pg_cron` para que el semáforo se recalcule cada día.
4. Los administradores deben cerrar sesión y volver a entrar para que su sesión incluya el rol.
5. Desactiva el registro público (Authentication > Sign In / Providers > *Allow new users to sign up*) y crea las cuentas desde Authentication > Users > *Add user*.
6. Cuando staging tenga las migraciones, activa la suite de seguridad con la variable `TEST_SEGURIDAD_MIGRACIONES=1` (en `.env.test` y en *Settings > Variables* de GitHub).

### Comandos Disponibles

| Comando | Descripción |
| :--- | :--- |
| `npm install` | Instala las dependencias del proyecto. |
| `npm run dev` | Inicia el servidor de desarrollo en `http://localhost:5173`. |
| `npm run test:unit` | Ejecuta las 13 suites de pruebas unitarias con Jest (123 pruebas). |
| `npm run build` | Compila TypeScript y genera el bundle de producción en `dist/`. |
| `npx cap sync android` | Sincroniza el build web y plugins nativos con el proyecto Android. |
| `npx cap open android` | Abre el proyecto nativo en Android Studio para generar el APK. |
| `npm run test:api` | Pruebas contra un proyecto de Supabase de staging (requiere `.env.test`, ver `.env.test.example`). |

### Compilar el APK

* Identificador de la app: `com.techcare.app`. Si tienes instalada una versión anterior (`com.example.app`), desinstálala primero.
* Desde la terminal, Gradle 8.11 necesita un **JDK 17 o 21** (no funciona con JDK 25): `cd android && ./gradlew assembleRelease`.
* El APK de release se minifica con R8. Para firmarlo, copia `android/keystore.properties.example` como `android/keystore.properties` y genera la clave con el comando que indica. Ni la clave (`*.jks`) ni ese archivo deben subirse a git.
