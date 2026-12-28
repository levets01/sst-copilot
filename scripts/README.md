# Scripts de QA · Copiloto SG-SST

Todas las utilidades usan únicamente Node.js (>= 20) y módulos nativos; no requieren instalar dependencias adicionales.

## 1. Verificación estática de contrato API ↔ Frontend

Compara cada llamada de `apps/web/src/lib/api.ts` (método HTTP + path con `:params`) contra los decoradores `@Get/@Post/@Patch/@Put/@Delete` de `apps/api/src/**/*.controller.ts`.

```bash
cd "/home/Coder/Escritorio/Stevel iglesias/personales "
node scripts/check-api-contract.mjs
```

- Sale con código `1` si alguna ruta de `api.ts` no existe en el backend.
- Lista como informativo las rutas del backend que el cliente web no consume (por ejemplo, webhooks de WhatsApp).
- No requiere que el servidor esté levantado.

## 2. Smoke E2E

`scripts/smoke-api.mjs` ejecuta el flujo real contra la API levantada:

1. `POST /auth/login` con credenciales demo.
2. `GET /auth/me`, `GET /organizations`, `GET /organizations/:id` (y cambio de empresa si el usuario tiene >1).
3. Crear operario (`POST /organizations/:orgId/workers`), consultarlo (`GET .../workers/:workerId`) y listarlo (`GET .../workers?search=...`). Opcionalmente omitir con `--skip-worker`.
4. Simular reporte de texto (`POST /organizations/:orgId/reports/simulate`, multipart `workerId` + `text`).
5. Poll a `GET .../reports/:reportId` hasta `COMPLETED`, y firmar con `POST .../reports/:reportId/verify-otp` usando el `otpCode` demo.
6. Descargar `GET .../reports/:reportId/pdf?download=1` y validar `200`, `Content-Type: application/pdf`, `Content-Disposition` y cabecera `%PDF-`.
7. Exportar `GET .../reports/export-zip?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD` y validar `200`, `Content-Type` ZIP, `Content-Disposition` y firma `PK`.
8. Opcional con `--register`: probar `POST /auth/register` con una cuenta temporal única y luego login.

### Requisitos previos

- PostgreSQL y Redis disponibles según `.env` de la raíz (`5433` y `6380` con el `docker-compose.yml` del proyecto).
- Schema aplicado y seed ejecutado.
- API NestJS corriendo (por defecto `http://localhost:3001/api`) con el worker de BullMQ activo. Sin `OPENAI_API_KEY` el backend usa su fallback heurístico en desarrollo, pero Redis sí es necesario para procesar la cola.

Preparación local de referencia (desde la raíz del proyecto):

```bash
cd "/home/Coder/Escritorio/Stevel iglesias/personales "
pnpm docker:up
export DATABASE_URL='postgresql://sgsst:sgsst_secret@localhost:5433/sgsst_mvp?schema=public'
pnpm db:generate
pnpm db:push
pnpm db:seed
# En otra terminal, con DATABASE_URL exportado:
pnpm dev:api
```

Al terminar las pruebas, detén la API si la levantaste temporalmente y, si levantaste los contenedores solo para el smoke, déjalos como estaban (`docker stop sgsst_postgres sgsst_redis`).

### Comando mínimo

```bash
cd "/home/Coder/Escritorio/Stevel iglesias/personales "
API_URL=http://localhost:3001/api \
DEMO_EMAIL=consultor@sgsst.co \
DEMO_PASSWORD='SstAdmin2026*' \
node scripts/smoke-api.mjs
```

### Variables de entorno

| Variable | Default | Descripción |
| --- | --- | --- |
| `API_URL` | `http://localhost:3001/api` | URL base de la API (incluye `/api`). |
| `DEMO_EMAIL` | `consultor@sgsst.co` | Correo de la cuenta demo. |
| `DEMO_PASSWORD` | `SstAdmin2026*` | Contraseña de la cuenta demo. |
| `ORGANIZATION_ID` | — | Empresa específica a usar; si se omite se toma la primera. |
| `ORGANIZATION_NIT` | — | Empresa específica por NIT. |
| `WORKER_ID` | — | Trabajador a reutilizar cuando se usa `--skip-worker`. |
| `SMOKE_OUTPUT_DIR` | `<tmp>/sgsst-smoke` | Carpeta donde se guardan el PDF y el ZIP descargados. |
| `SMOKE_POLL_TIMEOUT_MS` | `90000` | Timeout máximo esperando procesamiento IA/BullMQ. |
| `SMOKE_POLL_INTERVAL_MS` | `1500` | Intervalo de polling del reporte. |

### Flags

```bash
# Reutilizar un trabajador existente en vez de crear uno nuevo
node scripts/smoke-api.mjs --skip-worker

# Incluir prueba de registro temporal (crea usuario + empresa QA en la BD)
node scripts/smoke-api.mjs --register

# Ayuda
node scripts/smoke-api.mjs --help
```

### Validación de sintaxis (sin API levantada)

```bash
cd "/home/Coder/Escritorio/Stevel iglesias/personales "
node --check scripts/smoke-api.mjs
node --check scripts/check-api-contract.mjs
```

## Notas

- El smoke crea un trabajador y un reporte reales en la empresa seleccionada (y si se pasa `--register`, un usuario/empresa temporales). No borra datos porque el reporte queda asociado al trabajador.
- Si el procesamiento IA queda en `PENDING`/`PROCESSING` hasta el timeout, el script indica revisar Redis y el worker BullMQ de la API.
- El script no deja procesos ni timers abiertos: solo usa `fetch` y `setTimeout` para el polling.
