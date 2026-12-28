# Contexto del Proyecto: Copiloto SG-SST por WhatsApp (SaaS B2B)

## 1. Visión y Propuesta de Valor
Plataforma SaaS B2B diseñada para consultores independientes de Seguridad y Salud en el Trabajo (SST) y PyMEs industriales/construcción en Colombia (enfocado inicialmente en Barranquilla y la región Caribe).

- **Problema:** Las PyMEs deben cumplir con la Resolución 0312, pero los operarios en campo no usan plataformas web complejas. Los auxiliares SST pierden horas transcribiendo fotos, audios y entregas de EPP enviados por WhatsApp hacia formatos Excel/Word para evitar multas del Ministerio de Trabajo o la ARL.
- **Solución:** Un sistema **Zero-Friction** en campo. El operario envía una foto, texto o nota de voz a un número de WhatsApp; la IA estructura los datos, valida la firma digital simple vía código OTP al celular del trabajador, y genera automáticamente el Acta PDF legal lista para auditoría en un Dashboard web multi-empresa.

## 2. Stack Tecnológico Definido
- **Backend:** Node.js, NestJS, TypeScript, Prisma ORM, BullMQ + Redis.
- **Base de Datos y Storage:** PostgreSQL + almacenamiento local / S3 / Cloudflare R2 (fotos originales y PDFs firmados).
- **Mensajería:** WhatsApp Cloud API (Meta).
- **Inteligencia Artificial:** OpenAI Whisper (transcripción de notas de voz) + GPT-4o-mini (visión y extracción JSON estructurada).
- **Generación PDF:** PDFKit en backend para actas oficiales de entrega de EPP y condiciones inseguras.
- **Frontend:** Next.js 15 (App Router), TypeScript, Tailwind CSS, componentes estilo shadcn/ui, Lucide Icons, TanStack Query y TanStack Table.

## 3. Reglas de Negocio y Alcance del MVP
1. **Multi-Tenancy Estricto:** Un consultor administra múltiples empresas (`organizations`). Toda consulta en backend y frontend filtra obligatoriamente por `organizationId`.
2. **Foco Único del MVP:** Actas de Entrega de EPP y Reporte de Condiciones/Actos Inseguros desde WhatsApp hasta PDF firmado por OTP.
3. **Flujo de Firma OTP:** Cuando un trabajador recibe un EPP o reporta un hallazgo, el bot envía un código OTP de 6 dígitos por WhatsApp; al responderlo, el reporte pasa de `PENDING_OTP` a `SIGNED_OTP` y estampa el sello legal en el PDF.

## 4. Modelo de Monetización
- **Plan Consultor (B2B2B):** $150.000 COP/mes (hasta 5 empresas clientes administradas).
- **Plan PyME Directa:** $95.000 COP/mes (hasta 30 operarios activos).
- **Setup Inicial:** $250.000 COP (carga inicial de trabajadores, logos y configuración de número WhatsApp).
