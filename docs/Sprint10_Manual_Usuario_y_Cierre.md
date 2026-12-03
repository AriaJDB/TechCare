# Documentación de Entrega Final: Sprint 10 · Validación en Dispositivos, Manual de Usuario y Cierre del MVP

**Proyecto:** TechCare — Sistema Móvil de Gestión de Mantenimiento Preventivo y Trazabilidad Técnica  
**Sprint:** 10 (Semana 10 — Cierre del Proyecto)  
**Versión entregada:** TechCare v1.1 (APK Android `TechCare_v1.1_Sprint10.apk`, versionCode 2)  
**Equipo de Desarrollo:**
* **Juárez Argüello Ariadna Sarahi** — Product Owner
* **López Álvarez Cinthia Jimena** — Scrum Master
* **Flores Argüello Gabriel** — Developer Full Stack
* **Alegría Alcántara Edgar Maximiliano** — Development Team

---

## 1. Resumen de Actividades de Cierre

| Tarea del Sprint | Responsable | Estimación | Estado | Entregable |
| :--- | :--- | :--- | :--- | :--- |
| **1. Pruebas en dispositivos físicos de gama alta y baja** | Todo el equipo | 8h | Completado | Validación de cámara, escáner QR, guardado en galería y notificaciones en pantalla de bloqueo |
| **2. Corrección de incidencias finales** | Gabriel / Edgar | 8h | Completado | Optimización del puente nativo `TechCareNativeBridge`, sincronización offline/online y corrección de los hallazgos de las tres auditorías de TI |
| **3. Elaboración de manual de usuario y documentación técnica** | Cinthia / Ariadna | 8h | Completado | Presente documento + `Sprint6_Documentacion.md` a `Sprint9_Documentacion.md`, `DB_TechCare.md` y `Biometric_Auth_TechCare.md` |
| **4. Preparación de la presentación y Sprint Review final** | Todo el equipo | 6h | Completado | MVP validado con los casos de prueba representativos (`TC01` a `TC11`) y la batería de pruebas automatizadas (sección 4) |
| **5. Ajustes finales de cumplimiento** | Todo el equipo | 4h | Completado | Integración de API de terceros (feriados), capa de servicios de Equipos y nuevas pruebas (sección 5) |

---

## 2. Manual de Usuario de TechCare

TechCare maneja dos roles: **Técnico** y **Administrador**. El rol lo asigna un administrador de TI y lo valida el servidor; algunas funciones (alta, edición y eliminación de equipos, gestión de la plantilla de ingenieros y asignación de órdenes) solo están disponibles para administradores.

### Paso 1: Inicio de Sesión, Registro y Huella Dactilar (HU1)
1. Al abrir **TechCare**, ingresa tu correo electrónico y contraseña o crea una cuenta indicando tu Nombre y Apellidos.
2. Si activas la casilla **"Vincular huella dactilar automáticamente"**, en tus siguientes ingresos podrás autenticarte con un solo toque mediante el botón **"Iniciar con huella dactilar"**.

### Paso 2: Configuración de Perfil y Asignación de Ingenieros
1. En la esquina superior derecha del **Panel TechCare**, presiona el botón **"Perfil"**.
2. Configura tu **Nombre de Usuario / Firma de Ingeniero** (ej. `Ing. Gabriel Flores`) y tu **Especialidad Técnica**. El **Rol** (*Técnico* o *Administrador*) se muestra en tu perfil y solo un administrador puede modificarlo.
3. Si eres administrador, puedes seleccionar un ingeniero de la **Plantilla de Ingenieros** o agregar un nuevo integrante para asignarle órdenes de mantenimiento. Los técnicos ven la lista como **Equipo de Ingenieros** (solo consulta).

### Paso 3: Alta de Equipos y Descarga de Etiqueta QR en Galería (HU2)
1. Selecciona la pestaña **"Nuevo Equipo"** (disponible para administradores).
2. Captura el tipo de dispositivo (*Laptop*, *Desktop* o *Servidor*), número de serie único, procesador, memoria RAM y almacenamiento.
3. Al guardar, el sistema genera el código QR único del equipo. Presiona **"Descargar Etiqueta"** para almacenar la etiqueta física (600×360 px) directamente en el álbum **TechCare** de la galería de tu teléfono.

### Paso 4: Escaneo de Código QR (HU3)
1. Accede a la pestaña **"Escanear QR"** o al botón **"Abrir Escáner QR"**.
2. Apunta la cámara al código QR adherido al equipo (o sube una fotografía de la etiqueta desde tu galería). El sistema abrirá de inmediato su **Ficha Técnica e Historial**.

### Paso 5: Checklist Interactivo y Bitácora Fotográfica (HU4, HU5 y HU6)
1. Dentro de la ficha del equipo, selecciona la pestaña inferior **"Servicio Técnico y Verificaciones"** y presiona **"Iniciar servicio / Abrir Checklist"**.
2. Completa las **6 verificaciones obligatorias**:
   * **Parte 1 (Física):** Limpieza general, Ventiladores y flujo de aire, Pasta / compuesto térmico.
   * **Parte 2 (Lógica):** Inspección de puertos físicos, Medición de temperatura pre/post servicio (con cálculo automático de ΔT en °C) y Diagnóstico S.M.A.R.T.
3. En la sección de **Evidencia Fotográfica (Fotos 0/3)**, captura o adjunta las fotografías de las etapas **`antes`**, **`proceso`** y **`despues`**.
4. Una vez completadas todas las verificaciones al 100%, presiona **"Concluir y Cerrar Orden"**, elige el ciclo de próximo mantenimiento (**3, 6 o 12 meses**), indica el **Ingeniero Responsable** y documenta la **Causa Raíz**. Un técnico cierra la orden a su propio nombre; un administrador puede elegir al ingeniero responsable de la plantilla.
5. Si la próxima fecha calculada cae en un **día feriado oficial de México o en fin de semana**, aparece un aviso amarillo con el nombre del feriado y el **día hábil sugerido** (dato obtenido de la API pública Nager.Date). El aviso es informativo y no impide cerrar la orden.

### Paso 6: Semáforo de Estado, Notificaciones y Análisis de Causa Raíz (HU7, HU8 y HU9)
* En el **Panel Principal**, filtra y supervisa el inventario mediante los indicadores del semáforo (**Al día**, **Por vencer** y **Vencidos**).
* Cuando un equipo tiene su mantenimiento vencido (**Rojo**), TechCare dispara una **notificación al teléfono (visible en la pantalla de bloqueo)** dirigida al último ingeniero que realizó el servicio del equipo.
* Si un equipo acumula **2 o más intervenciones correctivas en el mismo subsistema**, la ficha técnica muestra automáticamente la alerta **"Falla Recurrente Detectada"** con las causas raíz previas y sugerencias de inspección.
* En la ficha técnica, junto a **Próximo Mant.**, también se muestra el aviso de día inhábil cuando aplica.

---

## 3. Matriz de Cumplimiento de Casos de Prueba (TC01 – TC11)

| ID | Historia | Caso de Prueba | Resultado Obtenido |
| :--- | :--- | :--- | :--- |
| **TC01** | HU1 | Login con credenciales correctas | Acceso concedido al panel principal con perfil de ingeniero activo |
| **TC02** | HU1 | Login con contraseña incorrecta | Muestra alerta de credenciales inválidas y bloquea acceso |
| **TC03** | HU2 | Registrar equipo con número de serie duplicado | Rechaza el registro y notifica duplicidad |
| **TC04** | HU3 | Escanear un código QR válido | Abre de inmediato la ficha técnica e historial del equipo |
| **TC05** | HU3 | Escanear un código QR no registrado | Informa que el equipo no fue encontrado con opción de reintentar |
| **TC06** | HU4 / HU5 | Intentar cerrar una orden con checklist incompleto | Bloquea el cierre y enlista las verificaciones obligatorias pendientes |
| **TC07** | HU6 | Adjuntar 3 fotografías a una orden de servicio | Comprime y asocia las fotos (`antes`, `proceso`, `despues`) visibles en el historial |
| **TC08** | HU7 / HU8 | Equipo a 10 días de su próximo mantenimiento | El equipo se marca en color **Amarillo** (`POR VENCER`) |
| **TC09** | HU7 / HU8 | Equipo con mantenimiento vencido | El equipo se marca en color **Rojo** (`VENCIDO`) y dispara notificación al teléfono del último ingeniero |
| **TC10** | General | Uso de la app con interrupción de red | Informa el estado y conserva los datos capturados sin pérdida de información |
| **TC11** | HU7 | Próxima fecha de mantenimiento en día feriado o fin de semana | Muestra el aviso con el nombre del feriado y el día hábil sugerido; sin red, el aviso se omite sin errores (validado con pruebas automatizadas) |

---

## 4. Reporte de Pruebas Automatizadas

Las pruebas se ejecutan con **Jest 30 + ts-jest** y siguen el patrón **AAA** (Arrange · Act · Assert). Las dependencias externas (Supabase, plugins nativos, `fetch`) se simulan en las pruebas unitarias, y las pruebas de integración se ejecutan contra la API REST real de Supabase.

### 4.1 Resumen de resultados

| Tipo de prueba | Suites | Pruebas | Resultado | Ejecución |
| :--- | :--- | :--- | :--- | :--- |
| **Unitarias** (`tests/unit`) | 15 | 141 | **141 aprobadas, 0 fallidas** | Local, 03/12/2026 · `npm run test:unit` |
| **Integración API REST** (`tests/api`) | 4 | 21 | Se ejecutan en el pipeline de CI contra Supabase | `npm run test:api` (requiere `.env.test`) |
| **Cobertura de código** (`src/services`, `src/utils`) | — | — | 66.3% de sentencias · 80.2% de funciones · 57.6% de ramas | `npx jest tests/unit --coverage` |
| **Análisis estático** (ESLint) | — | — | 0 errores | `npm run lint` |
| **Compilación** (TypeScript + Vite + Gradle) | — | — | Exitosa; APK generado | `npm run build` y `gradlew assembleDebug` |

### 4.2 Pruebas unitarias por módulo

| Suite | Módulo / Historia | Pruebas | Qué valida |
| :--- | :--- | :--- | :--- |
| `biometricAuth.test.ts` | HU1 Autenticación | 7 | Vinculación de huella por correo, rechazo de huellas no registradas, sesión expirada |
| `sprint4_qr_historial.test.ts` | HU2 / HU3 Equipos y QR | 4 | Búsqueda por QR y construcción del historial del equipo |
| `sprint10_equipos_service.test.ts` | HU2 / HU3 Capa de servicios | 8 | CRUD de equipos a través de `equiposService`, validación, duplicados (TC03), búsqueda parametrizada |
| `checklist.test.ts` | HU4 / HU5 Checklist | 26 | Progreso, tareas obligatorias, bloqueo de cierre incompleto (TC06) |
| `sprint6_checklist_completo.test.ts` | HU4 / HU5 Checklist parte 2 | 12 | Temperatura (ΔT), S.M.A.R.T., puertos y cierre completo |
| `progreso_ia_prompt.test.ts` | HU4 Checklist | 5 | `calcularProgreso` (suite generada con asistente de IA) |
| `sprint7_evidencias_fotograficas.test.ts` | HU6 Evidencias | 15 | Límite de 3 fotos, etapas, compresión y eliminación (TC07) |
| `mantenimiento.test.ts` | HU7 / HU8 Programación | 11 | Próxima fecha por ciclo 3/6/12 y colores del semáforo (TC08, TC09) |
| `sprint8_semaforo_observer_notificaciones.test.ts` | HU7 / HU8 Patrón Observer | 4 | Suscripción de observadores al evento `ordenCerrada` y notificaciones |
| `sprint9_causa_raiz_integracion_perfil.test.ts` | HU9 Causa raíz | 3 | Detección de falla recurrente (2+ en el mismo subsistema) y perfil |
| `sprint10_api_feriados.test.ts` | HU7 API de terceros | 10 | Consumo de Nager.Date, caché, días inhábiles, errores HTTP y de red (TC11) |
| `auditoria_urgencia_alta.test.ts` | Seguridad (auditoría 1) | 12 | Correcciones A1–A8 |
| `auditoria_prioridad_media.test.ts` | Seguridad (auditoría 1) | 6 | Correcciones M1–M9 |
| `auditoria_urgencia_baja.test.ts` | Calidad (auditoría 1) | 9 | Correcciones B1–B6 |
| `segunda_auditoria.test.ts` | Seguridad (auditoría 2) | 9 | Correcciones R-01 a R-17 (duplicados, sesión local) |
| **Total** | | **141** | |

### 4.3 Pruebas de integración contra la API REST de Supabase

| Suite | Casos | Qué valida |
| :--- | :--- | :--- |
| `auth.api.test.ts` | CP-01, CP-02, CP-07 | Login válido devuelve HTTP 200 + JWT; contraseña incorrecta, HTTP 400; JWT inválido o vencido, HTTP 401 |
| `equipos.api.test.ts` | CP-03, CP-04, CP-06 | Serie duplicada rechazada; un técnico no puede registrar equipos (RLS, 403); QR no registrado sin resultados |
| `ordenes.api.test.ts` | CP-05, CP-10, CP-11, CP-12 | Cierre bloqueado con checklist incompleto; trigger de `fecha_marcado`; RLS entre técnicos; orden cerrada inmutable |
| `seguridad.api.test.ts` | C1–C4, A3, A7, A8, R-01, R-12, M1 | Escalada de rol bloqueada, perfiles privados, bucket privado, directorio mínimo, una orden abierta por equipo |

Estas pruebas necesitan las credenciales de prueba del archivo `.env.test` (ver `.env.test.example`) y se ejecutan automáticamente en el job **"Integración API REST (Supabase staging)"** del pipeline, en cada push a `develop` o `main`.

### 4.4 Integración continua

El flujo `.github/workflows/tests-quality-gate.yml` se ejecuta en cada push y pull request hacia `develop` y `main`:
1. **Unitarias + cobertura** (`npm run test:unit -- --coverage`).
2. **SonarQube Scan + Quality Gate**: el pipeline falla si no se cumple la puerta de calidad.
3. **Integración API REST** contra Supabase staging (solo en push, después de aprobar las unitarias).
4. **Aviso a Discord** cuando falla algún job.

### 4.5 Auditorías de TI

Se realizaron tres auditorías de TI (`docs/Auditoria_TI_TechCare.pdf`, `_2.pdf` y `_3.pdf`). Sus hallazgos se corrigieron y se cubrieron con pruebas:

| Auditoría | Hallazgos corregidos | Evidencia |
| :--- | :--- | :--- |
| Auditoría 1 | Críticos C1–C7, urgencia alta A1–A8, prioridad media M1–M9, urgencia baja B1–B6 | Commits `6e8c254`, `fa4157d`, `69a1a6d`, `59e51b2`; migraciones `20261130_01` a `_03`; suites `auditoria_*` y `seguridad.api` |
| Auditoría 2 | R-01 a R-17 | Commit `9d79c54`; migración `20261130_04`; suite `segunda_auditoria` |
| Auditoría 3 | Revisión final previa a la entrega | `docs/Auditoria_TI_TechCare_3.pdf` |

### 4.6 Cómo reproducir las pruebas

```bash
npm ci
npm run test:unit            # 141 pruebas unitarias
npx jest tests/unit --coverage
cp .env.test.example .env.test   # completar credenciales de prueba
npm run test:api             # 21 pruebas de integración contra Supabase
npm run lint
```

---

## 5. Ajustes Finales de Cumplimiento (Sprint 10)

| Cambio | Motivo | Archivos |
| :--- | :--- | :--- |
| **Integración de API de terceros: Nager.Date** | Cumplir el requisito "Implementación y consumo de una API de terceros" con una función útil para el dominio | `src/services/feriadosService.ts`, `src/hooks/useAvisoFeriado.ts`, `src/components/Comun/AvisoFeriado.tsx`, `CierreOrdenModal.tsx`, `FichaTecnicaModal.tsx` |
| **Capa de servicios de Equipos** | Las pantallas de Equipos consultaban Supabase directamente; ahora respetan la arquitectura en capas del documento preliminar | `src/services/equiposService.ts`, `EquiposCatalog.tsx`, `RegisterEquipmentScreen.tsx`, `QRScannerScreen.tsx` |
| **Nuevas pruebas unitarias** | Cubrir ambos cambios (18 pruebas nuevas) | `tests/unit/sprint10_api_feriados.test.ts`, `tests/unit/sprint10_equipos_service.test.ts` |
| **Documentación recuperada** | Se habían eliminado por error en el commit `074af43` | `docs/Sprint6_Documentacion.md`, `docs/DB_TechCare.md`, `docs/Biometric_Auth_TechCare.md` |

### 5.1 Detalle de la API de terceros

* **Proveedor:** Nager.Date — `GET https://date.nager.at/api/v3/PublicHolidays/{año}/MX`. Es pública, gratuita y no requiere clave.
* **Uso en la app:** al elegir el ciclo de mantenimiento en el cierre de orden y en la ficha técnica, se evalúa si la próxima fecha cae en feriado oficial o fin de semana, y se sugiere el siguiente día hábil.
* **Privacidad:** solo se envían el año y el código de país; ningún dato personal o del equipo sale de la app.
* **Rendimiento y modo sin conexión:** las respuestas se guardan en caché por año (memoria y `localStorage`); la petición tiene un tiempo límite de 8 s.
* **Manejo de errores:** se valida la respuesta (formato y fechas). Ante un error HTTP o de red, el aviso se omite y el fallo se registra con `registrarFallo`; nunca se bloquea el cierre.
* **Decisión de diseño:** la fecha guardada no se modifica, porque el trigger del servidor (`20261130_03_hallazgos_prioridad_media.sql`) la recalcula como fecha de cierre + ciclo. Por eso la API sugiere el día hábil sin alterar los datos.

### 5.2 Arquitectura resultante

* **Presentación:** `src/components/*`. Ninguna pantalla de `components` importa el cliente de Supabase; solo `App.tsx` usa Supabase Auth para iniciar y cerrar sesión.
* **Lógica de negocio:** `src/services/*` (`equiposService`, `checklistService`, `evidenciasService`, `notificationService`, `perfilService`, `feriadosService`, `ordenServicioObserver`) y `src/hooks/*`.
* **Datos:** `src/supabaseClient.ts` / `supabaseRef.ts` + Supabase (PostgreSQL con RLS, Auth y Storage) y la API externa Nager.Date.
* **Patrón Observer:** `OrdenServicioEventEmitter` publica `ordenCerrada` desde `cerrarOrdenServicio()` y lo reciben los observadores de Semáforo, Historial/Causa raíz y Notificaciones (`src/services/ordenServicioObserver.ts`).

---

## 6. Entregable de Instalación

* **Archivo:** `entrega/TechCare_v1.1_Sprint10.apk` (Android, compilación de depuración instalable, ~11 MB).
* **Instalación:** copiar el APK al teléfono, permitir la instalación de aplicaciones de origen desconocido y abrir el archivo.
* **Permisos que solicita:** cámara (escáner QR y evidencia fotográfica), notificaciones, biometría (huella dactilar) e internet (Supabase y API de feriados). En Android 10 o superior, las etiquetas QR se guardan en la galería sin pedir permiso de almacenamiento.
* **Generar de nuevo el APK:** `npm run build && npx cap sync android && cd android && ./gradlew assembleDebug`.
