# 2. Características Obligatorias de la Aplicación Móvil · TechCare

**Proyecto:** TechCare — Sistema Móvil de Gestión de Mantenimiento Preventivo y Trazabilidad Técnica  
**Versión de la aplicación:** `1.2` (`applicationId`: `com.techcare.app`, `versionCode`: `3`)  
**Plataforma objetivo:** Android (APK nativo vía Capacitor 8) y Web Progresiva (PWA)  
**Institución:** Universidad Tecnológica de San Juan del Río · Ingeniería en Desarrollo y Gestión de Software (`DS03SV-25`)  
**Materia:** Desarrollo Móvil Integral · **Profesora:** Dolores Abril Sánchez Camacho  
**Equipo de Desarrollo:**
* **Juárez Argüello Ariadna Sarahi** — Product Owner
* **López Álvarez Cinthia Jimena** — Scrum Master
* **Flores Argüello Gabriel** — Developer Full Stack
* **Alegría Alcántara Edgar Maximiliano** — Development Team

---

## Tabla de Contenido

1. [2.1 Servicios en la Nube (CRUD, Envío de Archivos y Autenticación)](#21-servicios-en-la-nube-base-de-datos-registro-consulta-envío-actualización-eliminación-y-autenticación)
2. [2.2 Protección de Datos Personales (Encriptación, Validación, Autenticación y Autorización)](#22-protección-de-datos-personales-encriptación-validación-autenticación-y-autorización)
3. [2.3 Implementación y Consumo de una API de Terceros](#23-implementación-y-consumo-de-una-api-de-terceros)
4. [2.4 Configuración y Utilización de los Permisos de la Aplicación](#24-configuración-y-utilización-de-los-permisos-necesarios-de-la-aplicación)
5. [2.5 Interfaces Funcionales y Navegación Completa](#25-interfaces-funcionales-y-navegación-completa)
6. [2.6 Implementación de la Arquitectura y Patrones de Diseño Seleccionados](#26-implementación-de-la-arquitectura-y-patrones-de-diseño-seleccionados)
7. [2.7 Manejo de Errores y Validación de Información](#27-manejo-de-errores-y-validación-de-información)

---

## 2.1 Servicios en la Nube (Base de Datos: Registro, Consulta, Envío, Actualización, Eliminación y Autenticación)

TechCare utiliza **Supabase** como plataforma *Backend as a Service (BaaS)* mediante el cliente oficial `@supabase/supabase-js` (`^2.117.3`). La conexión se inicializa en [`src/supabaseClient.ts`](../src/supabaseClient.ts) a partir de las variables de entorno `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`, y se comparte con la capa de servicios mediante el registro controlado [`src/services/supabaseRef.ts`](../src/services/supabaseRef.ts).

### 2.1.1 Infraestructura en la Nube Utilizada

| Servicio Supabase | Uso en TechCare | Artefactos de soporte |
| :--- | :--- | :--- |
| **PostgreSQL + PostgREST** | Almacenamiento relacional de inventario, órdenes, checklist, historial, usuarios y notificaciones | 11 migraciones SQL en [`supabase/migrations/`](../supabase/migrations) y diccionario en [`docs/DB_TechCare.md`](./DB_TechCare.md) |
| **Supabase Auth (GoTrue)** | Registro, inicio de sesión con JWT, gestión de sesión activa, metadatos de perfil y rol en `app_metadata` | [`src/App.tsx`](../src/App.tsx), [`src/services/perfilService.ts`](../src/services/perfilService.ts), [`src/services/biometricAuthService.ts`](../src/services/biometricAuthService.ts) |
| **Supabase Storage** | Almacenamiento binario de fotografías de evidencia técnica en el bucket privado `evidencias-servicio` | [`src/services/evidenciasService.ts`](../src/services/evidenciasService.ts), [`20261103_01_evidencia_fotografica.sql`](../supabase/migrations/20261103_01_evidencia_fotografica.sql), [`20261130_01_seguridad_roles_rls_evidencias.sql`](../supabase/migrations/20261130_01_seguridad_roles_rls_evidencias.sql) |
| **PostgreSQL Triggers, RPC y `pg_cron`** | Generación automática del checklist de 6 tareas, cálculo de fechas en `America/Mexico_City`, validación de cierre seguro (`P0001`), detección de fallas recurrentes y recálculo diario del semáforo | [`20261021_04_checklist_sprint6_parte2.sql`](../supabase/migrations/20261021_04_checklist_sprint6_parte2.sql), [`20261117_01_sprint9_causa_raiz_perfiles.sql`](../supabase/migrations/20261117_01_sprint9_causa_raiz_perfiles.sql), [`20261130_02_hallazgos_urgencia_alta.sql`](../supabase/migrations/20261130_02_hallazgos_urgencia_alta.sql), [`20261130_03_hallazgos_prioridad_media.sql`](../supabase/migrations/20261130_03_hallazgos_prioridad_media.sql) |

### 2.1.2 Modelo de Datos en la Nube (7 Tablas + Bucket Privado)

1. **`equipo`**: Catálogo de activos (`id`/`id_equipo`, `numero_serie` único, `tipo_dispositivo`, `procesador`, `ram`, `almacenamiento`, `codigo_qr`, `id_usuario_registro`, `ciclo_meses`, `ciclo_actualizado_en`, `semaforo_manual`, `created_at`).
2. **`orden_servicio`**: Órdenes de intervención técnica (`id_orden`, `id_equipo`, `id_tecnico`, `fecha_inicio`, `fecha_cierre`, `ciclo_meses`, `proxima_fecha_mtto`, `estado_semaforo`, `tipo_intervencion`, `subsistema_atendido`, `diagnostico`, `causa_raiz`, `cerrada`, `puertos_detalle` JSONB, `temperatura_detalle` JSONB, `smart_detalle` JSONB, `nombre_tecnico`).
3. **`checklist_item`**: Tareas del checklist asociadas a cada orden (`id_item`, `id_orden`, `tarea`, `obligatorio`, `completado`, `fecha_marcado`).
4. **`evidencia_fotografica`**: Registro referencial de fotografías por orden y etapa (`id_evidencia`, `id_orden`, `url_imagen`, `etapa` ∈ `{'antes','proceso','despues'}`, `fecha_carga`, restricción única `uq_orden_etapa`).
5. **`mantenimiento`**: Bitácora histórica de intervenciones y causas raíz (`id`, `id_orden` único parcial, `id_equipo`, `codigo_qr`, `numero_serie`, `fecha`, `subsistema`, `diagnostico`, `causa_raiz`, `tecnico`, `tipo_intervencion`, `ciclo_meses`, `proxima_fecha_mtto`, `estado`, `creado_por`, `created_at`).
6. **`usuario`**: Perfiles de ingenieros sincronizados (`id_usuario`, `nombre`, `correo` único, `rol`, `especialidad`, `fecha_creacion`).
7. **`notificacion_vencimiento`**: Bitácora de alertas de vencimiento (`id_notificacion`, `id_equipo`, `id_orden`, `ingeniero_destinatario`, `estado_semaforo`, `proxima_fecha_mtto`, `mensaje`, `leida`, `fecha_envio`, índice único `uq_notificacion_vencimiento_equipo_fecha`).
8. **Bucket `evidencias-servicio` (Supabase Storage)**: Almacén privado (`public = false`) organizado por carpeta `{id_orden}/{etapa}_{timestamp}.jpg`.

### 2.1.3 Matriz de Operaciones en la Nube

| Operación | Módulo / Recurso | Función e Implementación en Código | Comportamiento y Reglas |
| :--- | :--- | :--- | :--- |
| **Registro (`INSERT`)** | Equipos | `registrarEquipo()` en [`src/services/equiposService.ts`](../src/services/equiposService.ts#L69-L80) | Inserta equipo con `codigo_qr` único y `id_usuario_registro`. Solo permitido a administradores por RLS. |
| **Registro (`INSERT`)** | Órdenes y Checklist | `iniciarOrden()` y `asegurarItemsCompletos()` en [`src/services/checklistService.ts`](../src/services/checklistService.ts#L378-L477) | Crea orden en `orden_servicio` (máximo 1 abierta por equipo) y el trigger `trg_generar_checklist_orden` inserta automáticamente los 6 `checklist_item`. |
| **Registro (`INSERT`)** | Evidencias y Mantenimientos | `adjuntarEvidencia()` en [`src/services/evidenciasService.ts`](../src/services/evidenciasService.ts#L455-L465) · `agregarMantenimiento()` en [`src/utils/historialService.ts`](../src/utils/historialService.ts#L543) | Inserta metadatos de fotografía y el registro histórico en `mantenimiento` (con `id_orden` para evitar duplicados). |
| **Consulta (`SELECT` / `RPC`)** | Catálogo y QR | `listarEquipos()` y `buscarEquipoPorCodigo()` en [`src/services/equiposService.ts`](../src/services/equiposService.ts#L61-L126) | Consulta catálogo ordenado por `created_at` y busca por `codigo_qr` exacto o `numero_serie` con filtros escapados. |
| **Consulta (`SELECT` / `RPC`)** | Checklist, Historial, Evidencias y Directorio | `obtenerChecklist()` ([`checklistService.ts`](../src/services/checklistService.ts#L482)), `getHistorialEquipo()` / `getHistorialesEquipos()` ([`historialService.ts`](../src/utils/historialService.ts#L390-L485)), `obtenerEvidencias()` ([`evidenciasService.ts`](../src/services/evidenciasService.ts#L342)), `cargarDirectorioDesdeServidor()` (`rpc('directorio_ingenieros')` en [`perfilService.ts`](../src/services/perfilService.ts#L97)) | La consulta agrupada del catálogo resuelve todos los historiales en solo 2 peticiones SQL por bloque (`in('id_equipo', ...)`). |
| **Envío de archivos (`Storage Upload`)** | Fotografías de evidencia | `adjuntarEvidencia()` en [`src/services/evidenciasService.ts`](../src/services/evidenciasService.ts#L424-L450) | Comprime imágenes mayores a 512 KB (Canvas máx. 1280 px, JPEG 0.72), sube el binario al bucket privado `evidencias-servicio` y genera `createSignedUrl` (vigencia 3600 s). Si falla el `INSERT` en BD, revierte la subida (`bucket.remove`). |
| **Actualización (`UPDATE` / `UPSERT`)** | Equipos, Checklist, Órdenes, Perfil, Notificaciones | `actualizarEquipo()` ([`equiposService.ts`](../src/services/equiposService.ts#L83)), `marcarTarea()`, `sincronizarDetalleOrden()` y `cerrarOrdenServicio()` ([`checklistService.ts`](../src/services/checklistService.ts#L510-L666)), `guardarAjusteEquipo()` ([`historialService.ts`](../src/utils/historialService.ts#L851)), `actualizarPerfilUsuario()` ([`perfilService.ts`](../src/services/perfilService.ts#L310-L333)), `revisarVencimientosYNotificar()` ([`notificationService.ts`](../src/services/notificationService.ts#L485)) | Incluye marcado optimista de checklist, guardado JSONB de puertos/temperatura/SMART, cierre de orden con trigger de cálculo de fecha, upsert de perfil y registro de notificación sin duplicados (`onConflict`). |
| **Eliminación (`DELETE`)** | Equipos y Evidencias | `eliminarEquipo()` ([`equiposService.ts`](../src/services/equiposService.ts#L95)), `eliminarEvidencia()` ([`evidenciasService.ts`](../src/services/evidenciasService.ts#L528-L570)) | Eliminar un equipo es exclusivo de administradores (previa confirmación en `ConfirmDialog`). Eliminar evidencia borra primero el registro en BD (validando orden abierta/permisos) y luego el archivo en Storage. |
| **Autenticación (`Auth`)** | Sesión, Registro y Biometría | `signInWithPassword`, `signUp`, `getSession`, `onAuthStateChange`, `signOut` en [`src/App.tsx`](../src/App.tsx#L127-L236) y [`src/services/biometricAuthService.ts`](../src/services/biometricAuthService.ts#L257) | Emisión de JWT por Supabase Auth, persistencia de sesión, verificación biométrica en Android vinculada al Keystore y cierre seguro con limpieza local. |

### 2.1.4 Validación Automatizada de los Servicios en la Nube

* **Pruebas de integración REST reales (`tests/api/`):** 4 suites con 21 casos (`auth.api.test.ts`, `equipos.api.test.ts`, `ordenes.api.test.ts`, `seguridad.api.test.ts`) diseñadas para ejecutarse contra un proyecto Supabase de staging mediante `npm run test:api` (configurado en el pipeline de CI).
* **Pruebas unitarias con cliente simulado (`tests/unit/`):** Las 15 suites unitarias (142 pruebas) validan la lógica completa de los servicios, incluyendo `sprint10_equipos_service.test.ts` (8 pruebas de CRUD y búsqueda sobre `equipo`).

---

## 2.2 Protección de Datos Personales (Encriptación, Validación, Autenticación y Autorización)

TechCare incorpora controles de seguridad en tres capas (cliente móvil, transporte y servidor PostgreSQL/Storage), fortalecidos tras tres auditorías de TI internas ([`docs/Auditoria_TI_TechCare.pdf`](./Auditoria_TI_TechCare.pdf), [`_2.pdf`](./Auditoria_TI_TechCare_2.pdf), [`_3.pdf`](./Auditoria_TI_TechCare_3.pdf)) y las migraciones [`20261130_01`](../supabase/migrations/20261130_01_seguridad_roles_rls_evidencias.sql) a [`20261130_04`](../supabase/migrations/20261130_04_segunda_auditoria.sql).

### 2.2.1 Encriptación y Resguardo de Información Sensible

1. **Encriptación en tránsito (HTTPS / TLS):** Todas las peticiones hacia Supabase (`https://*.supabase.co`) y hacia la API Nager.Date (`https://date.nager.at`) utilizan TLS. En [`android/app/src/main/AndroidManifest.xml`](../android/app/src/main/AndroidManifest.xml) **no** se declara `usesCleartextTraffic`, manteniendo bloqueado el tráfico HTTP en claro en Android.
2. **Encriptación local de credenciales biométricas (Android Keystore / TEE):**
   * En compilaciones nativas Android, [`src/services/biometricAuthService.ts`](../src/services/biometricAuthService.ts#L155-L159) utiliza `NativeBiometric.setCredentials()` (`@capgo/capacitor-native-biometric`) para almacenar la contraseña cifrada dentro del **Android Keystore** respaldado por hardware, aislada por cuenta bajo el identificador `techcare_${normalizedEmail}`.
   * En navegador web nunca se guardan contraseñas en `localStorage`; la función `purgarContrasenasLegadas()` elimina claves antiguas (`techcare_session_*`) al iniciar la app y al autenticar.
3. **Protección en reposo y prevención de fugas en el teléfono:**
   * **Cifrado en reposo en la nube:** Gestionado por la infraestructura PostgreSQL y Storage de Supabase para tablas (`usuario`, `equipo`, `orden_servicio`, etc.) y objetos multimedia.
   * **Bloqueo de respaldos Android (`android:allowBackup="false"`):** Configurado en [`AndroidManifest.xml`](../android/app/src/main/AndroidManifest.xml#L5) para impedir la extracción de base local o tokens mediante copias de seguridad ADB/nube.
   * **Higiene de sesión en teléfonos compartidos (`src/services/sesionLocal.ts`):** Al cerrar sesión, `limpiarDatosLocales()` elimina todas las claves `techcare_*` de `localStorage` (borradores de checklist, perfil, directorio, historial local y avisos), conservando únicamente la vinculación biométrica del teléfono. Si existen mantenimientos sin sincronizar, `App.tsx` advierte con `ConfirmDialog` antes de borrar.
   * **Privacidad de archivos fotográficos:** Las imágenes mayores a 512 KB se re-codifican en Canvas JPEG (`comprimirImagen()`), eliminando metadatos EXIF (incluida ubicación GPS). *Nota transparente de auditoría T-11:* las fotos menores o iguales a 512 KB se conservan en su formato original sin re-codificar.

### 2.2.2 Autenticación

* **Autenticación basada en JWT (Supabase Auth):** Inicio de sesión con correo y contraseña (`signInWithPassword`). Cada consulta REST o de Storage incluye el token Bearer JWT; un token inválido o expirado recibe rechazo `HTTP 401` (`CP-07`).
* **Autenticación biométrica nativa (`BiometricPrompt`):** Antes de recuperar credenciales del Keystore, `NativeBiometric.verifyIdentity()` exige validación física de huella dactilar en el sensor del dispositivo. La huella nunca abandona el enclave de seguridad del dispositivo.
* **Control de registro abierto (R-03):** En [`src/App.tsx`](../src/App.tsx#L198-L200), cuando Supabase tiene deshabilitado el auto-registro en producción, la app informa que solo un administrador de TI puede dar de alta cuentas nuevas.

### 2.2.3 Autorización (Control de Acceso Basado en Roles y RLS)

* **Rol verificado en el servidor (`app_metadata`):**
  * [`obtenerRolVerificado()`](../src/services/perfilService.ts#L162-L164) lee exclusivamente `session.user.app_metadata.rol`. En PostgreSQL, [`public.es_admin()`](../supabase/migrations/20261130_01_seguridad_roles_rls_evidencias.sql#L47-L54) evalúa `auth.jwt() -> 'app_metadata' ->> 'rol' = 'administrador'`.
  * A diferencia de `user_metadata` (editable vía `auth.updateUser`), `app_metadata` solo puede modificarse en el servidor (`service_role` / consola SQL), evitando escalada de privilegios desde el cliente (probado en `seguridad.api.test.ts` caso `C1`).
  * Además, el trigger `trg_proteger_rol_usuario` impide que cualquier usuario que no sea administrador modifique la columna `rol` en `public.usuario`.
* **Políticas Row Level Security (RLS) activas en las 7 tablas y en Storage:**

| Recurso | Lectura (`SELECT`) | Creación (`INSERT`) | Actualización (`UPDATE`) | Eliminación (`DELETE`) |
| :--- | :--- | :--- | :--- | :--- |
| **`equipo`** | Todos los autenticados | Solo `es_admin()` | Solo `es_admin()` | Solo `es_admin()` |
| **`orden_servicio`** | Todos los autenticados | `id_tecnico = auth.uid()` o `es_admin()` | Dueño mientras `cerrada = false` o `es_admin()` | Solo `es_admin()` |
| **`checklist_item`** | Dueño de la orden o `es_admin()` | Dueño de orden abierta o `es_admin()` (bloqueado si cerrada) | Dueño de orden abierta o `es_admin()` (bloqueado si cerrada) | Solo si orden abierta (trigger corrige `RETURN OLD`) |
| **`evidencia_fotografica`** | Todos los autenticados | `puede_editar_orden(id_orden)` | `puede_editar_orden(id_orden)` | `puede_editar_orden(id_orden)` |
| **`storage.objects` (`evidencias-servicio`)** | Todos los autenticados (bucket privado vía Signed URL 3600 s) | `puede_editar_orden_por_ruta(carpeta)` | `puede_editar_orden_por_ruta(carpeta)` | `puede_editar_orden_por_ruta(carpeta)` |
| **`usuario`** | Solo su propio perfil (`id_usuario = auth.uid()`) o `es_admin()` | Propio perfil o `es_admin()` | Propio perfil o `es_admin()` (rol protegido por trigger) | Solo `es_admin()` |
| **`notificacion_vencimiento`** | Todos los autenticados | Todos los autenticados | Solo columna `leida` (`GRANT UPDATE (leida)`) | Solo `es_admin()` |
| **`mantenimiento`** | Todos los autenticados | `creado_por = auth.uid()` o `es_admin()` | Solo `es_admin()` | Solo `es_admin()` |

* **Minimización de datos en directorio (`A7` / `R-16`):** La función RPC `public.directorio_ingenieros()` (`SECURITY DEFINER`, `SET search_path = public`) exige `auth.uid() IS NOT NULL` y retorna únicamente `id_usuario`, `nombre` y `especialidad`, sin exponer correos electrónicos ni roles.
* **Protección del puente nativo Android (`R-17`):** En [`MainActivity.java`](../android/app/src/main/java/com/techcare/app/MainActivity.java#L68-L75), `origenPermitido()` verifica que el WebView esté cargando la URL local de Capacitor antes de permitir la ejecución de métodos `@JavascriptInterface`.
* **Protección del cliente Supabase en memoria:** [`src/services/supabaseRef.ts`](../src/services/supabaseRef.ts) encapsula la instancia de Supabase en ámbito de módulo en lugar de exponerla en `window`.

### 2.2.4 Validación de Datos

* **Validación de entrada y sanitización de consultas:** [`src/utils/filtrosSupabase.ts`](../src/utils/filtrosSupabase.ts) implementa `escaparPatronLike()` y `valorFiltroPostgrest()` para impedir inyección de operadores PostgREST/ILIKE al escanear códigos QR arbitrarios.
* **Validación de archivos multimedia:** `validarArchivoFoto()` acepta únicamente `image/jpeg`, `image/jpg`, `image/png`, `image/webp` con tamaño entre `1 byte` y `20 MB`.
* **Validación de integridad en BD:** Restricciones `UNIQUE` y `CHECK`, y llave foránea/índice único parcial `uq_orden_servicio_abierta_por_equipo` que evita condiciones de carrera entre técnicos.

---

## 2.3 Implementación y Consumo de una API de Terceros

Para cumplir el requisito de consumo de API externa con una función de valor real para la operación de mantenimiento preventivo, TechCare integra la API pública **Nager.Date** (`https://date.nager.at`).

### 2.3.1 Especificación Técnica de la API Consumida

* **Proveedor:** Nager.Date Public Holidays API v3 (pública, sin clave de API ni registro).
* **Endpoint consumido:** `GET https://date.nager.at/api/v3/PublicHolidays/{anio}/MX`
* **Propósito en el negocio:** Al proyectar la próxima fecha de mantenimiento (sumando 3, 6 o 12 meses a la fecha de servicio), TechCare evalúa si dicha fecha cae en un **día feriado oficial de México** (con alcance nacional `global !== false`) o en **fin de semana** (sábado o domingo). En ese caso, muestra un aviso preventivo sugiriendo el **siguiente día hábil** disponible.
* **Privacidad:** Únicamente se transmiten el año numérico (rango validado `2000–2100`) y el código de país `MX`; no sale ningún dato personal, de equipo ni de orden.

### 2.3.2 Componentes de Implementación

1. **Cliente y lógica de negocio ([`src/services/feriadosService.ts`](../src/services/feriadosService.ts)):**
   * **`obtenerFeriados(anio)`:** Verifica rango válido (`RangeError`), consulta caché en dos niveles (memoria `Map` y `localStorage` con prefijo `techcare_feriados_`), ejecuta `fetch` con cabecera `Accept: application/json` y `AbortController` con **timeout de 8,000 ms**, verifica `respuesta.ok` y normaliza el JSON con `normalizarRespuesta()`.
   * **`evaluarFechaConFeriados(fechaISO, feriados)`:** Función pura que valida formato `AAAA-MM-DD`, determina `esFeriado`, `esFinDeSemana` y `esInhabil`, y calcula `siguienteDiaHabil` avanzando hasta 14 días calendario hasta hallar un día laboral.
   * **`evaluarFecha(fechaISO)`:** Si la fecha cae en diciembre (`mes === '12'`), consulta también `anio + 1` para resolver correctamente el salto de año (ej. Navidad o 31 de diciembre hacia enero).
2. **Hook reactivo ([`src/hooks/useAvisoFeriado.ts`](../src/hooks/useAvisoFeriado.ts)):**
   * Ejecuta `evaluarFecha(fechaISO)` con bandera de cancelación para evitar actualizaciones sobre componentes desmontados; si no hay conexión o la API falla, registra el evento con `registrarFallo()` y devuelve `null` para no interrumpir la operación.
3. **Componente visual ([`src/components/Comun/AvisoFeriado.tsx`](../src/components/Comun/AvisoFeriado.tsx)):**
   * Muestra un indicador amarillo (`role="status"`, `data-testid="aviso-feriado"`) integrado en:
     * [`CierreOrdenModal.tsx`](../src/components/Checklist/CierreOrdenModal.tsx#L187): se actualiza dinámicamente al alternar los botones de ciclo (`3`, `6` o `12 meses`).
     * [`FichaTecnicaModal.tsx`](../src/components/Equipos/FichaTecnicaModal.tsx#L419): junto al campo **Próximo Mant.** en modo compacto.

### 2.3.3 Decisión de Diseño y Resiliencia

El aviso es **informativo** y **no modifica la fecha guardada** en `orden_servicio.proxima_fecha_mtto`, ya que el trigger del servidor ([`20261130_03_hallazgos_prioridad_media.sql`](../supabase/migrations/20261130_03_hallazgos_prioridad_media.sql#L72)) recalcula la próxima fecha en PostgreSQL (`America/Mexico_City`) como `fecha_cierre + ciclo_meses`. Si no hay red y el año no está en caché, el aviso se omite limpiamente sin bloquear el cierre de la orden. La suite [`tests/unit/sprint10_api_feriados.test.ts`](../tests/unit/sprint10_api_feriados.test.ts) valida los 10 escenarios clave (incluyendo caché, cruce de año, errores HTTP 503, fallos de red y validación de formatos).

---

## 2.4 Configuración y Utilización de los Permisos Necesarios de la Aplicación

### 2.4.1 Permisos Declarados en `AndroidManifest.xml`

En [`android/app/src/main/AndroidManifest.xml`](../android/app/src/main/AndroidManifest.xml#L40-L46) se declaran los permisos mínimos requeridos:

```xml
<uses-permission android:name="android.permission.INTERNET" />
<uses-permission android:name="android.permission.CAMERA" />
<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
<uses-permission android:name="android.permission.VIBRATE" />
<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="28" />
<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />
<uses-feature android:name="android.hardware.camera" android:required="false" />
```

Adicionalmente, el plugin `@capgo/capacitor-native-biometric` aporta en la fusión del manifiesto los permisos de biometría (`USE_BIOMETRIC` / `USE_FINGERPRINT`), y el `FileProvider` (`${applicationId}.fileprovider`) permite el intercambio seguro de archivos capturados con la cámara sin exponer rutas `file://`.

### 2.4.2 Matriz de Uso, Solicitud en Tiempo de Ejecución y Degradación Segura

| Permiso / Capacidad | Módulo(s) que lo utilizan | Solicitud en Tiempo de Ejecución | Comportamiento si se deniega o no aplica |
| :--- | :--- | :--- | :--- |
| **Cámara (`CAMERA`)** | [`QRScannerScreen.tsx`](../src/components/Equipos/QRScannerScreen.tsx#L100) (`html5-qrcode`, cámara trasera `environment`) y [`evidenciasService.ts`](../src/services/evidenciasService.ts#L574) (`@capacitor/camera`, `Camera.getPhoto`) | El navegador/WebView o `@capacitor/camera` solicita acceso a la cámara al abrir el escáner QR o pulsar "Tomar / Adjuntar Fotografía". | `QRScannerScreen` captura `NotAllowedError` / `NotFoundError`, informa al usuario y permite escanear una foto desde archivo o ingresar el serial manualmente. `EvidenciaFotografica` recurre al selector `<input type="file">`. |
| **Notificaciones (`POST_NOTIFICATIONS`)** | [`MainActivity.java`](../android/app/src/main/java/com/techcare/app/MainActivity.java#L150-L203) y [`notificationService.ts`](../src/services/notificationService.ts#L35-L69) | `inicializarPermisosNotificacion()` llama a `TechCareNative.requestNotificationPermission()` (en Android 13+ / API 33+ pide `POST_NOTIFICATIONS` con código `1001`) y a `Notification.requestPermission()` en web, registrando también [`public/sw.js`](../public/sw.js). | Se crea el canal `techcare_alertas_vencimiento` (`IMPORTANCE_HIGH`, `VISIBILITY_PUBLIC` en pantalla de bloqueo). Si se deniega a nivel sistema, la app conserva el banner visual interno y la bitácora en `notificacion_vencimiento`. |
| **Biometría (`USE_BIOMETRIC`)** | [`biometricAuthService.ts`](../src/services/biometricAuthService.ts#L48-L298) y [`App.tsx`](../src/App.tsx#L92) | `isBiometricAvailable()` verifica soporte de hardware; `NativeBiometric.verifyIdentity()` despliega el diálogo nativo `BiometricPrompt` del teléfono al vincular huella o iniciar sesión. | Si el teléfono no posee sensor o el usuario cancela, `App.tsx` permite continuar normalmente con correo y contraseña. |
| **Almacenamiento / Galería (`MediaStore`)** | [`MainActivity.java`](../android/app/src/main/java/com/techcare/app/MainActivity.java#L95-L148) y [`qrExporter.ts`](../src/utils/qrExporter.ts#L135) | En **Android 10+ (API 29+)** no solicita permiso de almacenamiento gracias a *Scoped Storage* (`MediaStore.Images.Media` hacia `Pictures/TechCare`). En Android ≤ 9/12 aplica el alcance declarado con `maxSdkVersion`. | En entorno web de escritorio, si `TechCareNative` no existe, utiliza `navigator.share` (Web Share API) o descarga directa del PNG (`600×360 px`). |
| **Vibración (`VIBRATE`)** | [`MainActivity.java`](../android/app/src/main/java/com/techcare/app/MainActivity.java#L84) y [`notificationService.ts`](../src/services/notificationService.ts#L75-L83) | Canal Android con `channel.enableVibration(true)` y patrón web `navigator.vibrate([250, 120, 250, 120, 400])`. | Si el dispositivo/navegador no soporta vibración, se tolera mediante `registrarFallo()` sin afectar el flujo. |
| **Internet (`INTERNET`)** | Toda comunicación con Supabase y Nager.Date | Concedido en instalación (permiso normal de Android). | Cuando no hay red, `useChecklist`, `evidenciasService`, `historialService` y `feriadosService` operan con respaldos locales e informan al usuario. |

---

## 2.5 Interfaces Funcionales y Navegación Completa

TechCare implementa una interfaz móvil responsiva bajo estilo visual **Claymorphism** ([`src/index.css`](../src/index.css) y archivos `*.styles.ts` por componente), utilizando diálogos propios ([`ConfirmDialog.tsx`](../src/components/Comun/ConfirmDialog.tsx)) en lugar de `window.alert` / `window.confirm` nativos del navegador.

### 2.5.1 Mapa de Navegación Completa

```mermaid
flowchart TD
    A["App.tsx: Login / Registro / Huella Dactilar"] -->|Autenticación exitosa| B["EquiposCatalog.tsx: Panel Principal"]
    B -->|Pestaña 'Catálogo'| B1["Inventario + Filtro Semáforo + QR Rápido"]
    B -->|Pestaña 'Escanear QR' o Botón Rápido| C["QRScannerScreen.tsx: Cámara / Imagen / Manual"]
    B -->|Pestaña 'Nuevo Equipo' solo Admin| D["RegisterEquipmentScreen.tsx: Alta/Edición + Etiqueta QR"]
    B -->|Botón 'Perfil'| E["PerfilUsuarioModal.tsx: Firma, Especialidad y Plantilla"]
    B -->|Botón 'Salir'| B2{"¿Pendientes sin sincronizar?"}
    B2 -->|Sí| B3["ConfirmDialog: Advertencia de pérdida"]
    B2 -->|No o Confirmado| A

    B1 -->|Clic en 'Ficha e Historial'| F["FichaTecnicaModal.tsx"]
    C -->|QR o Serie encontrado| F
    F -->|Tab 1| F1["Ficha Técnica: Specs, Semáforo, Aviso Feriado, QR"]
    F -->|Tab 2| F2["Servicio Técnico: Iniciar / Reanudar Orden"]
    F -->|Tab 3| F3["Historial Cronológico, Causas Raíz, Fallas Recurrentes y Lightbox"]

    F2 -->|iniciarOrden| G["ChecklistScreen.tsx"]
    G -->|Tab 'Todas' / 'Física' / 'Lógica'| G1["6 ChecklistItemRow + ProgressBar"]
    G1 -->|Puertos| M1["PuertosModal.tsx"]
    G1 -->|Temperatura| M2["TemperaturaModal.tsx"]
    G1 -->|S.M.A.R.T.| M3["SmartModal.tsx"]
    G -->|Tab 'Fotos' o dentro de 'Todas'| G2["EvidenciaFotografica.tsx: antes / proceso / despues"]
    G -->|Botón 'Concluir y Cerrar Orden'| M4["CierreOrdenModal.tsx: Ciclo + AvisoFeriado + Causa Raíz"]
    M4 -->|Cierre exitoso| F3
```

### 2.5.2 Catálogo de Pantallas y Modales Implementados

1. **Inicio de Sesión, Registro y Acceso Biométrico ([`src/App.tsx`](../src/App.tsx)):** Alternancia Login / Crear Cuenta, campos con iconos SVG, botón de visibilidad de contraseña, casilla *"Vincular huella dactilar automáticamente"* y botón *"Iniciar con huella dactilar"*.
2. **Panel Principal / Catálogo de Equipos ([`src/components/Equipos/EquiposCatalog.tsx`](../src/components/Equipos/EquiposCatalog.tsx)):** Encabezado con insignia de rol (`Administrador` / `Técnico`), firma del ingeniero, botones **Perfil** y **Salir**, pestañas de navegación principales, barra de resumen y filtrado por semáforo (*Todos*, *Al día*, *Por vencer*, *Vencidos*), tarjetas con especificaciones, próxima fecha, último ingeniero, expansión de QR con descarga/impresión y controles de semáforo exclusivos de administrador.
3. **Alta y Edición de Equipos ([`src/components/Equipos/RegisterEquipmentScreen.tsx`](../src/components/Equipos/RegisterEquipmentScreen.tsx)):** Disponible únicamente para administradores; valida campos y al guardar muestra el código QR generado con acciones *Descargar Etiqueta QR* e *Imprimir Etiqueta*.
4. **Escáner QR ([`src/components/Equipos/QRScannerScreen.tsx`](../src/components/Equipos/QRScannerScreen.tsx)):** Visor en vivo con marco guía y línea animada, respaldo para cargar foto de galería y caja de búsqueda manual por código QR o número de serie, más alerta de código no encontrado.
5. **Ficha Técnica, Servicio e Historial ([`src/components/Equipos/FichaTecnicaModal.tsx`](../src/components/Equipos/FichaTecnicaModal.tsx)):** Tres pestañas inferiores (*Ficha Técnica del Equipo*, *Servicio Técnico y Verificaciones*, *Historial de Mantenimientos*), banner de *Falla Recurrente Detectada*, selector manual de semáforo y ciclo (solo admin), aviso compacto de día inhábil (`AvisoFeriado`), línea de tiempo cronológica inversa con miniaturas y modal *Lightbox* para ampliar evidencias fotográficas.
6. **Checklist de Servicio ([`src/components/Checklist/ChecklistScreen.tsx`](../src/components/Checklist/ChecklistScreen.tsx)):** Tarjeta del equipo, indicador de modo local/offline, barra de progreso (`ProgressBar.tsx`), 4 pestañas (*Todas*, *Física*, *Lógica*, *Fotos X/3*), filas accesibles (`ChecklistItemRow.tsx`) y 4 sub-modales:
   * [`PuertosModal.tsx`](../src/components/Checklist/PuertosModal.tsx): evaluación de USB-A, USB-C, HDMI/DP, Audio 3.5 mm y RJ45 (`ok`, `falla`, `danado`, `no_aplica`) + botón rápido *"Marcar todos Operativos"*.
   * [`TemperaturaModal.tsx`](../src/components/Checklist/TemperaturaModal.tsx): captura Pre/Post de CPU y GPU con cálculo automático de $\Delta^\circ\text{C}$ y semáforo térmico (`normal`, `advertencia` ≥ 76 °C, `critica` ≥ 88 °C).
   * [`SmartModal.tsx`](../src/components/Checklist/SmartModal.tsx): porcentaje de salud, horas de encendido, sectores reasignados, temperatura de disco y dictamen automático (`bueno`, `regular`, `riesgo`, `critico`).
   * [`CierreOrdenModal.tsx`](../src/components/Checklist/CierreOrdenModal.tsx): bloqueo visual enlistando tareas pendientes si el checklist está incompleto (`TC06`), o formulario con selección de ciclo (`3`, `6`, `12` meses), `AvisoFeriado`, ingeniero responsable (fijo para técnicos, seleccionable para administradores), tipo de intervención, subsistema, diagnóstico y sugerencias rápidas de causa raíz.
7. **Evidencia Fotográfica ([`src/components/Checklist/EvidenciaFotografica.tsx`](../src/components/Checklist/EvidenciaFotografica.tsx)):** Tarjetas guiadas para las etapas `antes`, `proceso` y `despues`, captura/galería con compresión, reemplazo, eliminación y vista previa en lightbox.
8. **Perfil de Usuario e Ingenieros ([`src/components/Perfil/PerfilUsuarioModal.tsx`](../src/components/Perfil/PerfilUsuarioModal.tsx)):** Edición de firma técnica, nombre, apellidos y especialidad; visualización de rol asignado por servidor y directorio de ingenieros (gestionable solo por administradores).

> **Nota técnica de navegación en Android:** La navegación entre vistas y modales se controla mediante estado de React (`vista`, `activeTab`, estados booleanos de modales) sin enrutador URL ni manejador del botón físico "Atrás" del dispositivo (`App.addListener('backButton')`), como quedó documentado en la revisión de Sprint 10.

---

## 2.6 Implementación de la Arquitectura y Patrones de Diseño Seleccionados

### 2.6.1 Arquitectura Híbrida: En Capas (Monolito Modular) + Cliente-Servidor con BaaS

Conforme a lo definido en la Parte 3 del documento preliminar ([`docs/TechCare_preliminar.pdf`](./TechCare_preliminar.pdf)), TechCare implementa una arquitectura híbrida en **tres capas lógicas** desplegada como cliente móvil delgado (React 19 + TypeScript 6 + Vite 8 + Capacitor 8) conectado a servicios gestionados (Supabase + Nager.Date):

```mermaid
flowchart LR
    subgraph CapaPresentacion["Capa de Presentación (src/components/, src/App.tsx)"]
        UI1["Login / App.tsx"]
        UI2["EquiposCatalog / QRScanner / Register"]
        UI3["FichaTecnicaModal / PerfilUsuarioModal"]
        UI4["ChecklistScreen / Modales / Evidencias"]
    end

    subgraph CapaNegocio["Capa de Lógica de Negocio (src/services/, src/hooks/, src/utils/)"]
        S1["equiposService · perfilService · biometricAuthService"]
        S2["checklistService · useChecklist · evidenciasService"]
        S3["ordenServicioObserver · notificationService · feriadosService"]
        S4["mantenimiento · historialService · errores · sesionLocal"]
    end

    subgraph CapaDatos["Capa de Datos y Plataforma Nativa"]
        D1[("Supabase PostgreSQL + RLS + Auth + Storage")]
        D2["API Pública Nager.Date (HTTPS)"]
        D3["MainActivity.java (TechCareNativeBridge) + Keystore + MediaStore + localStorage"]
    end

    CapaPresentacion --> CapaNegocio
    CapaNegocio --> CapaDatos
```

**Regla de separación estricta entre capas:** Ningún componente dentro de `src/components/` importa [`src/supabaseClient.ts`](../src/supabaseClient.ts). Toda operación sobre equipos, órdenes, evidencias, perfiles, notificaciones y feriados atraviesa la capa de servicios (`src/services/*`). Únicamente `App.tsx` invoca `supabase.auth` para gestionar el ciclo de sesión raíz, y los servicios acceden a Supabase mediante `obtenerClienteSupabase()` (`supabaseRef.ts`).

> **Nota de alineación tecnológica:** En el documento preliminar se describió inicialmente React Native/Expo como recomendación conceptual y posteriormente React + Vite + Capacitor en la tabla de herramientas; la implementación productiva consolidó **React 19 + TypeScript 6 + Vite 8 + Capacitor 8** con puente nativo propio en Java (`TechCareNativeBridge`).

### 2.6.2 Patrón de Diseño Seleccionado: Patrón Observer (`OrdenServicioEventEmitter`)

De acuerdo con la Actividad 4 de [`docs/TechCare_preliminar.pdf`](./TechCare_preliminar.pdf), el cierre de una orden de servicio debía desacoplar las reacciones posteriores de los módulos de Programación/Semáforo, Historial/Causa Raíz y Notificaciones. Esto se implementó exactamente en [`src/services/ordenServicioObserver.ts`](../src/services/ordenServicioObserver.ts):

* **Sujeto / Publicador (*Subject/Publisher*):** Clase `OrdenServicioEventEmitter` con métodos `suscribir()`, `desuscribir()`, `obtenerSuscriptores()` y `emitirOrdenCerrada(evento)`, instanciada como singleton `ordenServicioBus`.
* **Emisión desacoplada:** Al concluir una orden en [`cerrarOrdenServicio()`](../src/services/checklistService.ts#L673), el servicio de checklist únicamente publica `ordenServicioBus.emitirOrdenCerrada(...)` sin importar ni conocer la lógica interna de los receptores.
* **Observadores concretos suscritos (`OrdenCerradaObserver`):**
  1. **`ProgramacionSemaforoObserver`:** Calcula `proximaFecha` (3, 6 o 12 meses), determina `estadoSemaforo`, guarda el ciclo del equipo y limpia cualquier override manual del semáforo.
  2. **`HistorialCausaRaizObserver`:** Registra el mantenimiento y la causa raíz en la bitácora (`agregarMantenimiento`), consulta el historial consolidado y ejecuta `analizarFallasRecurrentes()` y `calcularMetricasFiabilidad()`.
  3. **`NotificacionesVencimientoObserver`:** Evalúa `contexto.estadoSemaforo`; si resulta `'rojo'`, dispara `dispararNotificacionVencimiento()` al último ingeniero responsable.
* **Verificación:** Validado por las 4 pruebas unitarias de [`tests/unit/sprint8_semaforo_observer_notificaciones.test.ts`](../tests/unit/sprint8_semaforo_observer_notificaciones.test.ts).

---

## 2.7 Manejo de Errores y Validación de Información

### 2.7.1 Utilidad Centralizada de Errores (`src/utils/errores.ts`)

Para evitar bloques `catch {}` vacíos que ocultaran fallos en producción (reforzado con la regla ESLint `'no-empty': ['error', { allowEmptyCatch: false }]`), [`src/utils/errores.ts`](../src/utils/errores.ts) concentra tres mecanismos:

1. **Extracción segura de mensaje y código (`mensajeDeError`, `codigoDeError`):** Procesan valores `unknown` (`Error`, objetos con `.message` o `.code`, o cadenas) sin recurrir al tipo `any`.
2. **Bitácora de fallos tolerados (`registrarFallo(contexto, err)`):** Registra advertencias estructuradas `[TechCare] <contexto>: <detalle>` visibles en DevTools y `adb logcat` cuando un fallo no crítico ocurre (sin conexión al consultar feriados, `localStorage` lleno, audio bloqueado o plugin nativo ausente), silenciándose automáticamente durante pruebas Jest (`JEST_WORKER_ID`).
3. **Traducción semántica de errores de base de datos (`mensajeErrorSupabase(error, accion)`):** Convierte códigos técnicos de PostgreSQL/PostgREST en mensajes accionables en español:
   * `42501` (*insufficient_privilege / RLS*) → *"No tienes permiso para {accion}. Esta acción es exclusiva de un administrador de TI."*
   * `23505` (*unique_violation*) → *"Ya existe un registro con esos datos (por ejemplo, el mismo número de serie)."*
   * `23503` (*foreign_key_violation*) → *"No se puede {accion} porque hay registros que dependen de él."*
   * `P0001` (*raise_exception* de trigger de negocio) → Muestra el mensaje emitido por el trigger.
   * Errores de red (`fetch` / `network`) → *"Sin conexión con el servidor. Revisa tu internet e intenta de nuevo."*

### 2.7.2 Validaciones de Negocio, Formularios y Resiliencia Offline

| Capa / Módulo | Reglas de Validación y Manejo de Errores Implementadas |
| :--- | :--- |
| **Autenticación ([`App.tsx`](../src/App.tsx))** | Verifica coincidencia de contraseñas al registrar, traduce `Invalid login credentials`, detecta pérdida de red (`status === 0` / `fetch`), informa cierre de registro público (`R-03`) y advierte antes de cerrar sesión si existen registros pendientes sin sincronizar (`contarPendientesSinSincronizar()`). |
| **Equipos ([`equiposService.ts`](../src/services/equiposService.ts))** | `validarDatosEquipo()` exige todos los campos no vacíos y `numero_serie` ≤ 100 caracteres. Captura duplicidad de serie (`23505`, `TC03`) y permisos insuficientes (`42501`). |
| **Checklist y Órdenes ([`checklistService.ts`](../src/services/checklistService.ts), [`useChecklist.ts`](../src/hooks/useChecklist.ts))** | `validarOrdenPropia()` bloquea que un técnico trabaje sobre la orden abierta de otro; ante colisión concurrente (`23505`), reutiliza la orden abierta existente; `toggleTarea()` aplica actualización optimista con *rollback* si falla Supabase; `cerrarOrdenServicio()` y el trigger `tg_fn_bloquear_cierre_orden_incompleta()` bloquean el cierre (`P0001`, `TC06`) mientras existan tareas obligatorias pendientes; el estado local se conserva ante caídas de red (`isOffline`, `TC10`). |
| **Evidencias ([`evidenciasService.ts`](../src/services/evidenciasService.ts))** | `validarArchivoFoto()` rechaza archivos nulos, vacíos, mayores a 20 MB o fuera de JPG/PNG/WEBP; bloquea superar 3 fotografías por orden; revierte la subida al bucket si falla la inserción en PostgreSQL; impide eliminar evidencias de órdenes cerradas o sin permiso (`sincronizarDetalleOrden` / `eliminarEvidencia` detectan respuestas vacías filtradas por RLS). |
| **Feriados ([`feriadosService.ts`](../src/services/feriadosService.ts))** | Valida años (`2000–2100`), formato de fecha (`AAAA-MM-DD`), timeout de 8 s (`AbortController`), estructura de arreglo en JSON y registra fallos HTTP o de red sin interrumpir el flujo (`TC11`). |
| **Biometría ([`biometricAuthService.ts`](../src/services/biometricAuthService.ts))** | Distingue cancelación voluntaria del usuario (código `16`), huella no reconocida (código `10`), falta de vinculación previa para el correo digitado y cambio de contraseña en la cuenta. |
