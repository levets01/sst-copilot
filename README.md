# Copiloto SG-SST vía WhatsApp (MVP - Fase 1)

Plataforma micro-SaaS B2B/B2B2B para Colombia enfocada en el cumplimiento ágil del **SG-SST (Decreto 1072 de 2015 / Resolución 0312 de 2019)**.  
Los trabajadores en campo reportan **condiciones inseguras, actos inseguros o casi accidentes** enviando texto, notas de voz o fotos por WhatsApp; el sistema procesa la evidencia con IA, la guarda con trazabilidad legal y genera automáticamente el **Acta oficial en PDF** administrable desde un panel web multi-tenant.

## Flujo punta a punta (MVP)

1. **Recepción WhatsApp Cloud API (`POST /api/webhooks/whatsapp`)**:
   - Valida la firma HMAC-SHA256 (`X-Hub-Signature-256`) contra `WHATSAPP_APP_SECRET`.
   - Identifica al trabajador activo y su empresa (`organizationId`) mediante su número celular normalizado (`57...`) en la tabla `workers`.
   - Garantiza idempotencia por `whatsappMessageId` y encola el trabajo en **BullMQ + Redis** con reintentos exponenciales.
2. **Pipeline de IA (`OpenAI`)**:
   - Nota de voz -> transcripción en español con **Whisper** (`whisper-1`).
   - Fotografía -> almacenamiento seguro (Local o S3) y análisis técnico visual con **GPT-4o-mini**.
   - Extracción JSON estructurada validada con **Zod** (tipo de evento, título, descripción técnica formal SST, nivel de riesgo, peligro GTC-45 y medida de intervención).
3. **Generación de Evidencia Legal y PDF (`PDFKit`)**:
   - Calcula hash SHA-256 de trazabilidad y genera el acta formal en PDF con logo de la empresa, datos del trabajador, marca de tiempo en zona horaria `America/Bogota` y fotografía adjunta.
   - Envía confirmación automática al trabajador por WhatsApp con el código radicado (ej. `RCI-2026-0001`).
4. **Dashboard Web Multi-tenant (`Next.js + Tailwind`)**:
   - Selector de empresas cliente para consultores SST.
   - KPIs de riesgo, listado filtrable, vista previa y descarga de PDFs, seguimiento/cierre SST, simulador web de mensajes WhatsApp y CRUD de trabajadores y empresas.

## Estructura del Proyecto

- `apps/api`: Backend NestJS + TypeScript estricto + Prisma + BullMQ + OpenAI + PDFKit.
- `apps/web`: Dashboard administrativo Next.js (App Router) + Tailwind CSS.
- `docker-compose.yml`: PostgreSQL 16 y Redis 7 para desarrollo local.

## Puesta en marcha rápida

1. **Configurar variables de entorno**:
   ```bash
   cp .env.example .env
   ```
   Completa `OPENAI_API_KEY` y tus credenciales de `WHATSAPP_*` (para pruebas locales sin Meta ni OpenAI, el simulador web y el entorno de desarrollo funcionan con respuestas simuladas).

2. **Levantar PostgreSQL y Redis**:
   ```bash
   pnpm docker:up
   ```

3. **Instalar dependencias y preparar base de datos**:
   ```bash
   pnpm install
   pnpm db:generate
   pnpm db:push
   pnpm db:seed
   ```

4. **Ejecutar Backend y Frontend**:
   ```bash
   # Terminal 1 (API NestJS en http://localhost:3001/api)
   pnpm dev:api

   # Terminal 2 (Dashboard Next.js en http://localhost:3000)
   pnpm dev:web
   ```

5. **Credenciales iniciales del seed**:
   - Correo: `consultor@sgsst.co`
   - Contraseña: `SstAdmin2026*`

## Pruebas

```bash
pnpm test
pnpm build
```
# sst-copilot
# sst-copilot
