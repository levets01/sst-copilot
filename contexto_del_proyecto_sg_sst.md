# Contexto del Proyecto: Copiloto SG-SST vía WhatsApp (MVP)

## 1. Visión General y Problema
En Colombia, todas las empresas deben cumplir con el Sistema de Gestión de Seguridad y Salud en el Trabajo (SG-SST, Resolución 0312). Las PyMEs, talleres y contratistas locales (ej. sector construcción, metalmecánico, comercial) no usan software corporativo complejo; sus operarios y auxiliares SST gestionan evidencias (entrega de EPP, actos inseguros, inspecciones) mediante mensajes desordenados de WhatsApp, invirtiendo horas transcribiendo datos a Excel/Word para evitar multas del Ministerio de Trabajo o la ARL.

**Solución:** Un micro-SaaS B2B/B2B2B donde el trabajador en campo nunca descarga una app ni inicia sesión. Todo ocurre enviando texto, notas de voz o fotos a un bot de WhatsApp. El sistema estructura la información con IA, guarda la trazabilidad legal (fecha, hora, evidencia) y genera automáticamente actas en PDF listas para auditoría, administrables desde un panel web.

## 2. Perfil del Desarrollador y Preferencias Técnicas
- **Rol:** Desarrollador Full-Stack / Backend.
- **Stack Principal Preferido:**
  - **Backend:** NestJS, TypeScript, Node.js.
  - **Base de Datos:** PostgreSQL + Prisma ORM (o TypeORM).
  - **Mensajería:** WhatsApp Cloud API (Meta) o Evolution API (Webhooks).
  - **IA / Automatización:** OpenAI API (Whisper para audio, GPT-4o-mini para extracción JSON estructurada y visión) / integración opcional con n8n.
  - **Frontend (Dashboard Admin):** Next.js (App Router), Tailwind CSS, shadcn/ui.
  - **Generación de Documentos:** Puppeteer o PDFKit / React-PDF en backend para actas oficiales.
- **Idioma del código y arquitectura:** Nombres de variables, tablas y código en inglés (`snake_case` o `camelCase` estándar); textos de interfaz, prompts de usuario y documentación en español (Colombia).

## 3. Modelo de Negocio (B2B2B)
- **Cliente Ideal:** Consultores independientes de SST (que gestionan 5-15 empresas) y PyMEs locales (10-50 trabajadores).
- **Monetización:** Suscripción mensual SaaS por empresa o paquete de empresas para consultores.

## 4. Alcance estricto del MVP (Fase 1)
Para validar rápido sin sobre-ingeniería, el MVP se enfocará en **un solo flujo crítico** (ej. *Reporte de Condiciones/Actos Inseguros* o *Acta de Entrega de EPP*):
1. **Multi-tenant básico:** Soporte para múltiples empresas (`organizations`) gestionadas por un usuario administrador/consultor (`users`).
2. **Webhook de WhatsApp:** Recepción de mensaje (texto, audio o imagen) identificando al remitente por su número de teléfono registrado en la tabla `workers`.
3. **Pipeline de IA:**
   - Si es audio -> transcribir a texto.
   - Si es imagen -> almacenar en S3 / Cloudinary / Supabase Storage y analizar contexto si aplica.
   - Extraer JSON estructurado (tipo de evento, descripción formal técnica para SST, nivel de riesgo, EPP entregado, etc.).
4. **Generación de Evidencia:** Creación automática de un registro en BD y un archivo PDF formal con logo de la empresa, foto adjunta, datos del trabajador y marca de tiempo.
5. **Dashboard Web:** Login para el encargado SST, listado de reportes/actas generadas, vista previa y descarga de PDFs, y CRUD básico de trabajadores y empresas.

## 5. Reglas de Desarrollo para el Agente (Antigravity)
- **Prioridad:** Código limpio, modular, tipado estricto en TypeScript y listo para producción.
- **Seguridad:** Validar firmas de webhooks, aislar datos por `organizationId` (multi-tenancy estricto) y manejar errores de APIs externas (WhatsApp/OpenAI) con colas o reintentos seguros.
- **Enfoque Iterativo:** No construir módulos fuera del MVP (ej. nómina, historias clínicas complejas) hasta terminar el flujo punta a punta de WhatsApp -> IA -> BD -> PDF -> Dashboard.