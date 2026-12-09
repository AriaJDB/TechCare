# 3. Versionamiento y Liberación · TechCare

**Proyecto:** TechCare — Sistema Móvil de Gestión de Mantenimiento Preventivo y Trazabilidad Técnica  
**Versión actual de liberación:** `1.2` (`versionCode: 3`, `applicationId: com.techcare.app`)  
**Repositorio oficial en GitHub:** <https://github.com/AriaJDB/TechCare>  
**Institución:** Universidad Tecnológica de San Juan del Río · Ingeniería en Desarrollo y Gestión de Software (`DS03SV-25`)  
**Materia:** Desarrollo Móvil Integral · **Profesora:** Dolores Abril Sánchez Camacho  
**Equipo de Desarrollo:**
* **Juárez Argüello Ariadna Sarahi** — Product Owner
* **López Álvarez Cinthia Jimena** — Scrum Master
* **Flores Argüello Gabriel** — Developer Full Stack
* **Alegría Alcántara Edgar Maximiliano** — Development Team

---

## Tabla de Contenido

1. [3.1 Repositorio GitHub con el Código Fuente Actualizado](#31-repositorio-github-con-el-código-fuente-actualizado)
2. [3.2 Evidencia del Control de Versiones](#32-evidencia-del-control-de-versiones)
3. [3.3 Integración Continua, Calidad de Código y Pruebas Previas a Liberación](#33-integración-continua-calidad-de-código-y-pruebas-previas-a-liberación)
4. [3.4 Empaquetado y Versionado Android (Capacitor + Gradle)](#34-empaquetado-y-versionado-android-capacitor--gradle)
5. [3.5 Comprobación de Instalación y Funcionamiento en un Dispositivo Android](#35-comprobación-de-instalación-y-funcionamiento-en-un-dispositivo-android)

---

## 3.1 Repositorio GitHub con el Código Fuente Actualizado

El código fuente completo del proyecto se encuentra hospedado y sincronizado en GitHub:

* **URL del repositorio:** `https://github.com/AriaJDB/TechCare`
* **Remoto configurado (`git remote -v`):**
  * `origin` (fetch/push): `https://github.com/AriaJDB/TechCare`
* **Estado de sincronización verificado (`git status -sb`):**
  * Rama activa: `main`
  * Seguimiento remoto: `## main...origin/main` en el commit **`380385b`** (*"docs(sprint10): agregar presentación final de la aplicación"*), con **39 commits en `main`** coincidiendo exactamente con `origin/main` (y **45 commits totales** considerando todas las ramas del repositorio).

### 3.1.1 Higiene del Repositorio y Seguridad (`.gitignore`)

El archivo [`.gitignore`](../.gitignore) excluye deliberadamente del control de versiones credenciales, llaves criptográficas, artefactos compilados y dependencias:

* **Credenciales y secretos:** `.env`, `.env.local`, `.env.test` (en su lugar se versiona la plantilla [`/.env.test.example`](../.env.test.example)).
* **Firma Android y binarios:** `android/keystore.properties` (se versiona [`android/keystore.properties.example`](../android/keystore.properties.example)), `*.jks`, `*.keystore`, `*.apk`, `*.aab`.
* **Artefactos regenerables:** `node_modules/`, `dist/`, `build/`, `android/.gradle/`, `android/app/build/`, `coverage/`, `.scannerwork/`.

### 3.1.2 Estructura del Código Versionado

```text
TechCare/
├── .github/workflows/tests-quality-gate.yml   # Pipeline CI/CD (Unitarias, SonarQube, API REST, Discord)
├── android/                                   # Proyecto nativo Android (Capacitor + MainActivity.java)
├── docs/                                      # Documentación técnica, Sprints 6–10, auditorías, manual y presentación
├── public/                                    # Icono oficial y Service Worker (sw.js)
├── src/                                       # Aplicación React + TypeScript (components, hooks, services, utils, types)
├── supabase/migrations/                       # 11 migraciones SQL versionadas (tablas, RLS, triggers, pg_cron)
├── tests/                                     # 15 suites unitarias (tests/unit) + 4 suites REST (tests/api)
├── capacitor.config.ts                        # Configuración Capacitor (appId: com.techcare.app, webDir: dist)
├── eslint.config.js                           # Reglas de análisis estático
├── jest.config.cjs                            # Configuración Jest + ts-jest + cobertura
├── sonar-project.properties                   # Configuración de análisis SonarQube
└── package.json                               # Scripts y dependencias del proyecto
```

---

## 3.2 Evidencia del Control de Versiones

El proyecto sigue la estrategia definida en [`docs/TechCare_preliminar.pdf`](./TechCare_preliminar.pdf) (Sección 4: *Estrategia de Versionamiento*): flujo basado en ramas de integración (`main` y `develop`), ramas de funcionalidad/corrección (`feature/*`, `fix/*`), integración mediante **Pull Requests** y mensajes bajo **Conventional Commits** (`feat:`, `fix:`, `docs:`, `refactor:`, `style:`, `test:`, `ci:`, `chore(release):`).

### 3.2.1 Ramas Registradas en el Repositorio (`git branch -a`)

| Rama | Propósito / Estado |
| :--- | :--- |
| **`main` / `origin/main`** | Rama principal estable de entrega y liberación (commit actual `380385b`) |
| **`origin/develop`** | Rama de integración continua de módulos |
| **`origin/feature/ui-login`** | Desarrollo de interfaz inicial de inicio de sesión (PR `#1`) |
| **`origin/feature/checklist-parte1`** | Implementación de Checklist Parte 1 |
| **`origin/feature/checklist-parte2`** | Implementación de Checklist Parte 2 y autenticación biométrica (PR `#13`) |
| **`origin/feature/bitacora-evidencias`** | Bitácora fotográfica, Sprints 7, 8 y 9 y diseño Claymorphism (PR `#14`) |
| **`origin/fix/auditoria-fallos-criticos`** | Corrección de hallazgos de las auditorías de TI, API de feriados, capa de servicios y cierre Sprint 10 |
| **`origin/crashlytics`** | Rama de pruebas/diagnóstico en remoto |

### 3.2.2 Pull Requests e Integraciones Verificadas en el Historial

| Merge / PR | Fecha | Commit Merge | Descripción |
| :--- | :--- | :--- | :--- |
| **PR `#1`** (`AriaJDB/feature/ui-login`) | 2026-09-25 | `223cc03` | Actualización de vista de login y validación inicial de CI |
| **Merge `main`** | 2026-10-15 | `2e300be` | Integración de cambios de aplicación y configuración inicial |
| **PR `#13`** (`AriaJDB/feature/checklist-parte2`) | 2026-10-30 | `df28e8d` | Checklist completo (Partes 1 y 2), migraciones SQL, biometría nativa, pruebas unitarias y Quality Gate de SonarQube |
| **PR `#14`** (`AriaJDB/feature/bitacora-evidencias`) | 2026-11-16 | `b4b1ec9` | Bitácora fotográfica (HU6), Sprints 8 y 9 (semáforo, Observer, notificaciones, causa raíz, perfiles), Claymorphism y limpieza de etiquetas |
| **Integración Auditorías + Sprint 10** | 2026-11-30 / 2026-12-03 | `e74d639` → `380385b` | Corrección de hallazgos C1–C7, A1–A8, M1–M9, B1–B6, R-01–R-17, UI por rol, API de feriados, capa `equiposService`, documentación y versión `1.2` |

### 3.2.3 Cronología de Commits Relevantes (Evidencia del Evolucionado por Sprints)

| Hash | Fecha | Autor en Git | Mensaje de Commit |
| :--- | :--- | :--- | :--- |
| `c96b883` | 2026-09-17 | Sarah Juarez | `Primer commit` |
| `d566cb6` | 2026-09-24 | GbFlar | `ci: configura pipeline completo con lint, tests y artefactos` |
| `fe6351b` | 2026-10-08 | Sarahi Juarez | `feat: add SVG assets for React and Vite, create initial CSS styles, and set up TypeScript configuration` |
| `7298a1c` | 2026-10-08 | Sarah Juarez | `feat: update README with project setup instructions and Supabase integration details` |
| `37ab3cb` | 2026-10-20 | CinthiaJimena | `docs: documentar diccionario de datos DB_TechCare con las 6 tareas del checklist` |
| `e2358ea` | 2026-10-20 | CinthiaJimena | `feat: agregar migraciones SQL para tarea ventiladores, RLS y triggers de orden de servicio` |
| `c7c22af` | 2026-10-20 | CinthiaJimena | `feat: implementar servicio, hook useChecklist y componentes UI de checklist parte 1` |
| `5ecf83a` | 2026-10-20 | CinthiaJimena | `test: agregar pruebas unitarias AAA y casos de API REST para checklist y ordenes` |
| `c36a714` | 2026-10-30 | GbFlar | `feat: implementar sprint 6 (checklist parte 2) y autenticacion biometrica por huella` |
| `074af43` | 2026-10-30 | GbFlar | `feat: integrar autenticacion biometrica nativa y depurar archivos innecesarios` |
| `8bd2a44` | 2026-10-30 | GbFlar | `ci: corregir recoleccion de cobertura en Jest y exclusiones de SonarQube para pasar Quality Gate` |
| `eae8d80` | 2026-11-16 | GbFlar | `feat: implementar sprint 7 (bitacora fotografica de evidencias HU6) y soporte de camara` |
| `55f87ec` | 2026-11-16 | GbFlar | `feat: aplicar diseno Claymorphism completo, guardado de etiqueta en galeria y credenciales de supabase` |
| `373fc16` | 2026-11-16 | GbFlar | `feat: implementar sprints 8 y 9 (semaforo, notificaciones, patron observer, causa raiz HU9 y modulo de perfil de ingenieros)` |
| `9ff2536` | 2026-11-16 | GbFlar | `fix: optimizacion semaforo, escaneo qr robusto, eliminacion emojis, deduplicacion mtto y apertura directa desde notificacion` |
| `28c9056` | 2026-11-30 | ¨AriaJDB¨ | `fix(android): reparar gradle-wrapper.properties y quitar ruta local del JDK` |
| `e74d639` | 2026-11-30 | ¨AriaJDB¨ | `fix(seguridad): corregir hallazgos criticos de la auditoria de TI (C1-C7)` |
| `67e467e` | 2026-11-30 | ¨AriaJDB¨ | `fix(auditoria): corregir hallazgos de urgencia alta (A1-A8)` |
| `6706148` | 2026-11-30 | ¨AriaJDB¨ | `feat(ui): adaptar la interfaz al rol del usuario` |
| `c8c4834` | 2026-11-30 | ¨AriaJDB¨ | `fix(auditoria): corregir hallazgos de prioridad media (M1-M9)` |
| `702ca36` | 2026-11-30 | ¨AriaJDB¨ | `fix(auditoria): corregir hallazgos de urgencia baja (B1-B6)` |
| `7fecc5e` | 2026-11-30 | ¨AriaJDB¨ | `fix(auditoria): corregir hallazgos de la segunda auditoria (R-01 a R-17)` |
| `a1effdf` | 2026-12-03 | ¨AriaJDB¨ | `feat(sprint10): integrar API de feriados y capa de servicios de equipos` |
| `385782b` | 2026-12-03 | ¨AriaJDB¨ | `docs(sprint10): reportar pruebas, recuperar documentación y revisión final` |
| `c58e2b0` | 2026-12-03 | ¨AriaJDB¨ | `chore(release): subir versión a 1.2 (versionCode 3)` |
| `380385b` | 2026-12-03 | ¨AriaJDB¨ | `docs(sprint10): agregar presentación final de la aplicación` |

### 3.2.4 Contribución por Autor en Git (`git shortlog -sn --all`)

| Cuenta / Identidad en Git | Commits | Integrante |
| :--- | :---: | :--- |
| `¨AriaJDB¨` / `Sarah Juarez` / `Sarahi Juarez` | 18 (11 + 5 + 2) | Juárez Argüello Ariadna Sarahi |
| `GbFlar` / `Gabriel Flores` | 16 (14 + 2) | Flores Argüello Gabriel |
| `CinthiaJimena` | 11 | López Álvarez Cinthia Jimena |

> **Observación de trazabilidad:** Como ya documentó la revisión previa ([`docs/Revision_Final_Requisitos_TechCare.docx`](./Revision_Final_Requisitos_TechCare.docx)), el integrante **Alegría Alcántara Edgar Maximiliano** aparece acreditado en la planeación de Sprints y en los reportes de entrega, pero en el historial de Git no figuran commits bajo su propia cuenta local; para auditorías académicas estrictas sobre participación individual en Git, conviene documentar su participación en par/frontend o registrar commits desde su cuenta configurada.

---

## 3.3 Integración Continua, Calidad de Código y Pruebas Previas a Liberación

### 3.3.1 Pipeline de CI/CD (`.github/workflows/tests-quality-gate.yml`)

El repositorio cuenta con flujo automatizado ejecutado en cada `push` y `pull_request` sobre `develop` y `main`:

1. **`unitarias-sonarqube`:** Ejecuta `npm ci` en Node.js 20 y corre `npm run test:unit -- --coverage` generando el reporte `coverage/lcov.info`. De manera opcional, cuando la variable de repositorio `ENABLE_SONARQUBE` está configurada en `'1'`, en eventos `push` ejecuta además `SonarSource/sonarqube-scan-action@v8` y `SonarSource/sonarqube-quality-gate-action@v1` contra el servidor SonarQube definido en `SONAR_HOST_URL`.
2. **`integracion-api`:** En eventos `push` (tras aprobar las unitarias), ejecuta `npm run test:api` contra Supabase staging usando los secretos `SUPABASE_URL_STAGING`, `SUPABASE_ANON_KEY_STAGING`, `TEST_ADMIN_*`, `TEST_TECNICO_*` y la variable `TEST_SEGURIDAD_MIGRACIONES`.
3. **`notificar-falla`:** Si cualquier job falla (`failure()`), envía notificación automática al canal de Discord configurado mediante `DISCORD_WEBHOOK_URL`.

### 3.3.2 Resultados de Verificación Técnica Local (08/12/2026)

Durante la preparación de la ejecución en este entorno (con **Node.js `v22.23.5`** y **npm `10.9.9`**) se verificaron localmente los siguientes controles:

| Verificación | Comando ejecutado | Resultado observado |
| :--- | :--- | :--- |
| **Instalación limpia de dependencias** | `npm ci` | Exitosa: 464 paquetes instalados |
| **Pruebas unitarias (`tests/unit`)** | `npm run test:unit -- --coverage` | **15 suites aprobadas, 142 pruebas aprobadas, 0 fallidas** (verificado tanto en hora local como bajo `TZ=UTC` equivalente a GitHub Actions) |
| **Análisis estático (ESLint)** | `npm run lint` | **0 errores** (79 advertencias `@typescript-eslint/no-explicit-any` configuradas como `warn`) |
| **Compilación TypeScript + Vite** | `npm run build` | Exitosa (`tsc -b && vite build`): 142 módulos transformados en `dist/` |
| **Sincronización Capacitor Android** | `npx cap sync android` | Exitosa: copió `dist/` y actualizó 2 plugins nativos (`@capacitor/camera@8.2.5`, `@capgo/capacitor-native-biometric@8.9.1`) |
| **Pruebas de API REST (`tests/api`)** | `npm run test:api` | No ejecutadas localmente por ausencia del archivo `.env.test` con credenciales de staging |

---

## 3.4 Empaquetado y Versionado Android (Capacitor + Gradle)

La configuración de liberación móvil está definida en [`capacitor.config.ts`](../capacitor.config.ts) y [`android/app/build.gradle`](../android/app/build.gradle):

* **Identificador de aplicación (`applicationId` / `namespace`):** `com.techcare.app`
* **Nombre de aplicación (`appName`):** `TechCare`
* **Control de versión Android:**
  * `versionCode`: **`3`**
  * `versionName`: **`"1.2"`**
* **SDK Android ([`android/variables.gradle`](../android/variables.gradle)):**
  * `minSdkVersion`: **`24`** (Android 7.0 Nougat)
  * `compileSdkVersion`: **`36`** (Android 16)
  * `targetSdkVersion`: **`36`** (Android 16)
* **Build de producción (`buildTypes.release`):**
  * `minifyEnabled true` y `shrinkResources true` con R8/ProGuard.
  * Reglas de protección en [`android/app/proguard-rules.pro`](../android/app/proguard-rules.pro) para conservar los métodos `@JavascriptInterface` de `com.techcare.app.MainActivity$TechCareNativeBridge`.
  * Firma de release configurada dinámicamente desde `android/keystore.properties` (usando como base [`android/keystore.properties.example`](../android/keystore.properties.example)):
    ```bash
    keytool -genkeypair -v -keystore techcare-release.jks -alias techcare -keyalg RSA -keysize 2048 -validity 10000
    ```
* **Gradle Wrapper ([`android/gradle/wrapper/gradle-wrapper.properties`](../android/gradle/wrapper/gradle-wrapper.properties)):** Gradle `8.11.1` con Android Gradle Plugin `8.9.1`.

---

## 3.5 Comprobación de Instalación y Funcionamiento en un Dispositivo Android

### 3.5.1 Evidencia en Dispositivo Android Real (Samsung Galaxy S24 Ultra · 08/12/2026)

Se comprobó la instalación y operación real del APK compilado de **TechCare** en un teléfono físico **Samsung Galaxy S24 Ultra (`SM-S928B`)** con **Android 17 (API Level 37)**, validando conexión en vivo contra Supabase, renderizado móvil, control de acceso por rol y carga de datos reales:

* **Dispositivo comprobado:** Samsung Galaxy S24 Ultra (`SM-S928B`, Android 17 · SDK 37).
* **Fecha de validación:** 8 de diciembre de 2026.
* **Evidencias capturadas en el teléfono:**
  1. **Panel Principal y Catálogo en vivo (`docs/evidencias/s24_ultra_panel_catalogo.jpg`):**
     * Muestra la aplicación instalada con el ícono oficial de TechCare, sesión autenticada con rol **`Administrador`** (`Ing. Gabriel Flores`), pestañas funcionales (`Catálogo (9)`, `Escanear QR`, `Nuevo Equipo`), barra de semáforo (`Todos (9)`, `Al día (9)`, `Por vencer (0)`, `Vencidos (0)`) y tarjetas de equipos reales sincronizados desde Supabase (ej. `Servidor SN: TC-SRV-2026-009` y `Desktop SN: TC-DSK-2026-007` con fecha de próximo mantenimiento `2027-06-08 (6m)`).
  2. **Módulo de Perfil de Usuario y Plantilla de Ingenieros (`docs/evidencias/s24_ultra_perfil_ingenieros.jpg`):**
     * Muestra el modal abierto sobre el dispositivo con insignia `ADMINISTRADOR TI`, cuenta `gbfloresarguello@gmail.com`, edición de firma técnica (`Ing. Gabriel Flores`), selector de rol/especialidad y la **Plantilla de Ingenieros para Asignación** cargada (`Ing. Gabriel Flores`, `Ing. Cinthia López`, `Ing. Ariadna Juárez`).

![Panel Principal y Catálogo en Samsung Galaxy S24 Ultra](./evidencias/s24_ultra_panel_catalogo.jpg)

![Perfil de Usuario y Plantilla de Ingenieros en Samsung Galaxy S24 Ultra](./evidencias/s24_ultra_perfil_ingenieros.jpg)

### 3.5.2 Matriz de Comprobación en Dispositivo Android

| Caso / Prueba | Módulo | Flujo comprobado en Samsung Galaxy S24 Ultra | Estado | Evidencia |
| :--- | :--- | :--- | :---: | :--- |
| **Instalación y apertura** | Lanzador Android | APK instalado y ejecutándose sin cierres en Android reciente (S24 Ultra) | ✅ Comprobado | [Panel en S24 Ultra](./evidencias/s24_ultra_panel_catalogo.jpg) |
| **TC01 · Sesión y rol** | Autenticación (`HU1`) | Sesión activa como `Administrador` con interfaz adaptada (pestaña `Nuevo Equipo` y botones de semáforo visibles) | ✅ Comprobado | [Panel en S24 Ultra](./evidencias/s24_ultra_panel_catalogo.jpg) |
| **Catálogo y Semáforo** | Equipos y Semáforo (`HU2 / HU8`) | Consulta de 9 equipos reales en Supabase y clasificación `AL DÍA` en barra de semáforo | ✅ Comprobado | [Panel en S24 Ultra](./evidencias/s24_ultra_panel_catalogo.jpg) |
| **Perfil e Ingenieros** | Perfil (`HU1` / `HU9`) | Visualización y edición de perfil de ingeniero y carga de plantilla de asignación | ✅ Comprobado | [Perfil en S24 Ultra](./evidencias/s24_ultra_perfil_ingenieros.jpg) |
| **TC03 + Etiqueta QR** | Equipos (`HU2`) | Alta de equipo, validación de duplicidad y guardado de etiqueta PNG (600×360) en *Pictures/TechCare* | ⏳ Por adjuntar captura | Captura de etiqueta en galería del teléfono |
| **TC04 / TC05** | Escáner QR (`HU3`) | Permiso `CAMERA` y lectura en vivo de QR con cámara trasera | ⏳ Por adjuntar captura | Captura del visor escaneando y ficha abierta |
| **TC06 / TC07** | Checklist + Fotos (`HU4–HU6`) | Cierre bloqueado si incompleto, telemetría y 3 fotos (`antes`, `proceso`, `despues`) | ⏳ Por adjuntar captura | Captura de progreso 100% y fotos en historial |
| **TC09 / TC11** | Notificaciones y API Nager.Date | Notificación en pantalla de bloqueo (`POST_NOTIFICATIONS`) y aviso amarillo de feriado/fin de semana | ⏳ Por adjuntar captura | Captura de notificación y aviso en `CierreOrdenModal` |

### 3.5.3 Compilación e Instalación Verificada vía ADB (08/12/2026)

Además de las capturas previas en dispositivo, se recompiló e instaló directamente desde esta estación de trabajo sobre el teléfono conectado por USB:

1. **Entorno utilizado:** Node.js `v22.23.5`, Temurin JDK `21.0.13.1+2` (requerido por Gradle `8.11.1`, ya que JDK 25 falla con `Unsupported class file major version 69`) y archivo `.env` local (excluido de Git por `.gitignore`).
2. **Compilación y sincronización:** `npm.cmd run build` (368 ms) → `npx.cmd cap sync android` (0.132 s) → `.\android\gradlew.bat -p android assembleDebug` (`BUILD SUCCESSFUL` en 2m 55s, APK generado en `android\app\build\outputs\apk\debug\app-debug.apk`, `11,159,274 bytes`).
3. **Instalación y arranque en teléfono físico (`adb devices -l` → `R5CY846ZKSL`, `SM-S928B`, Android `17` · SDK `37`):**
   * Se desinstaló la firma de depuración previa (`adb uninstall com.techcare.app`) y se instaló el nuevo APK (`adb install ...app-debug.apk` → `Success`).
   * Se respaldó una copia instalable en el teléfono (`/sdcard/Download/TechCare_v1.2.apk`).
   * Se verificó versión instalada (`versionCode=3`, `versionName=1.2`, `minSdk=24`, `targetSdk=36`) y ejecución activa (`am start -n com.techcare.app/.MainActivity`, proceso activo sin errores en `logcat`).
