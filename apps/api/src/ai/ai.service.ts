import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  HazardCategory,
  SafetyReportType,
  SafetyRiskLevel,
} from '@prisma/client';
import OpenAI, { toFile } from 'openai';
import {
  AiExtractionInput,
  ExtractedSafetyReport,
  ExtractedSafetyReportSchema,
} from './ai.types';

const MAX_TRANSCRIPTION_BYTES = 25 * 1024 * 1024; // Límite OpenAI Whisper: 25 MB
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const SUPPORTED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private readonly openai: OpenAI | null;
  private readonly textModel: string;
  private readonly transcriptionModel: string;
  private readonly isProduction: boolean;

  constructor(private readonly configService: ConfigService) {
    const apiKey = this.configService.get<string>('OPENAI_API_KEY', '').trim();
    this.textModel = this.configService.get<string>(
      'OPENAI_TEXT_MODEL',
      'gpt-4o-mini',
    );
    this.transcriptionModel = this.configService.get<string>(
      'OPENAI_TRANSCRIPTION_MODEL',
      'whisper-1',
    );
    this.isProduction =
      this.configService.get<string>('NODE_ENV', 'development') ===
      'production';

    this.openai = apiKey ? new OpenAI({ apiKey }) : null;
  }

  async transcribeAudio(buffer: Buffer, mimeType: string): Promise<string> {
    if (!this.openai) {
      if (this.isProduction) {
        throw new Error('OPENAI_API_KEY no configurada para transcribir audio');
      }
      this.logger.warn(
        'OPENAI_API_KEY ausente: usando transcripción simulada en desarrollo',
      );
      return 'Transcripción simulada (modo desarrollo sin OPENAI_API_KEY): Se reporta condición insegura en el área de trabajo que requiere inspección SST.';
    }

    if (!buffer || buffer.length === 0) {
      throw new Error('Archivo de audio vacío para transcripción');
    }
    if (buffer.length > MAX_TRANSCRIPTION_BYTES) {
      throw new Error('Archivo de audio excede el límite de 25 MB de Whisper');
    }

    const cleanMime = this.normalizeMimeType(mimeType) || 'audio/ogg';
    const ext = this.extensionFromMime(cleanMime, 'ogg');
    const file = await toFile(buffer, `nota_voz.${ext}`, {
      type: cleanMime,
    });

    const result = await this.openai.audio.transcriptions.create({
      file,
      model: this.transcriptionModel,
      language: 'es',
      prompt:
        'Reporte de Seguridad y Salud en el Trabajo (SG-SST) en Colombia: EPP, casco, guantes, arnés, eslinga, andamio, pulidora, tablero eléctrico, piso resbaloso, derrame, acto inseguro, condición insegura.',
    });

    return result.text?.trim() ?? '';
  }

  async analyzeSafetyImage(
    buffer: Buffer,
    mimeType: string,
    caption?: string,
  ): Promise<string> {
    if (!this.openai) {
      if (this.isProduction) {
        throw new Error('OPENAI_API_KEY no configurada para analizar imagen');
      }
      this.logger.warn(
        'OPENAI_API_KEY ausente: omitiendo análisis visual en desarrollo',
      );
      return caption
        ? `Evidencia fotográfica adjunta con descripción del trabajador: ${caption}`
        : 'Evidencia fotográfica adjunta pendiente de inspección visual detallada.';
    }

    if (!buffer || buffer.length === 0) {
      throw new Error('Archivo de imagen vacío para análisis visual');
    }
    if (buffer.length > MAX_IMAGE_BYTES) {
      throw new Error('Archivo de imagen excede el límite de 10 MB');
    }

    const cleanMime = this.normalizeMimeType(mimeType);
    if (!SUPPORTED_IMAGE_MIME_TYPES.has(cleanMime)) {
      throw new Error(`Tipo de imagen no soportado para visión: ${cleanMime}`);
    }
    const safeMime = cleanMime === 'image/jpg' ? 'image/jpeg' : cleanMime;
    const dataUrl = `data:${safeMime};base64,${buffer.toString('base64')}`;

    const completion = await this.openai.chat.completions.create({
      model: this.textModel,
      temperature: 0.2,
      max_tokens: 350,
      messages: [
        {
          role: 'system',
          content:
            'Eres un inspector experto en SG-SST en Colombia (Decreto 1072 / Resolución 0312 / GTC 45). Describe objetivamente en español (máximo 4 líneas) los peligros, condiciones inseguras o actos inseguros visibles en la fotografía, sin inventar elementos que no aparezcan.',
        },
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: caption
                ? `Mensaje del trabajador que acompaña la foto: "${caption}". Analiza la evidencia fotográfica:`
                : 'Analiza esta evidencia fotográfica enviada por un trabajador en campo:',
            },
            {
              type: 'image_url',
              image_url: { url: dataUrl, detail: 'auto' },
            },
          ],
        },
      ],
    });

    return completion.choices[0]?.message?.content?.trim() ?? '';
  }

  async extractStructuredReport(
    input: AiExtractionInput,
  ): Promise<ExtractedSafetyReport> {
    if (!this.openai) {
      if (this.isProduction) {
        throw new Error('OPENAI_API_KEY no configurada para extracción SST');
      }
      this.logger.warn(
        'OPENAI_API_KEY ausente: generando estructuración heurística local en desarrollo',
      );
      return this.heuristicFallback(input);
    }

    const systemPrompt = `Eres un especialista senior en Seguridad y Salud en el Trabajo (SG-SST) en Colombia, experto en Decreto 1072 de 2015, Resolución 0312 de 2019 y matriz GTC 45.
Tu tarea es convertir un reporte informal enviado por WhatsApp por un operario en un registro técnico formal listo para auditoría del Ministerio de Trabajo o la ARL.

Devuelve EXCLUSIVAMENTE un objeto JSON válido con exactamente estas claves:
- "reportType": uno de "UNSAFE_CONDITION" (condición física/locativa/equipo inseguro o hallazgo de inspección preoperacional), "UNSAFE_ACT" (comportamiento/omisión de EPP/procedimiento inseguro), "NEAR_MISS" (casi accidente / incidente sin lesión), "EPP_DELIVERY" (entrega de Equipos de Protección Personal al trabajador). Si el mensaje habla de "preoperacional" sin una categoría específica, usa "UNSAFE_CONDITION".
- "title": título técnico breve en español (máximo 100 caracteres)
- "formalDescription": resumen ejecutivo y descripción técnica formal en español (Colombia) que consolide los hechos reportados y la evidencia, sin inventar datos inexistentes
- "location": área o lugar específico mencionado; si no se menciona, usa el área del trabajador o "No especificada"
- "riskLevel": uno de "LOW", "MEDIUM", "HIGH", "CRITICAL" según gravedad potencial del peligro
- "hazardCategory": uno de "LOCATIVE", "MECHANICAL", "ELECTRICAL", "HEIGHTS", "CHEMICAL", "ERGONOMIC", "BIOLOGICAL", "PUBLIC", "OTHER"
- "recommendedAction": medida de intervención concreta en español aplicando jerarquía de controles (eliminación, sustitución, control de ingeniería, administrativo, EPP)
- "aiConfidence": número decimal entre 0 y 1 indicando confianza de la clasificación`;

    const userContent = [
      `Empresa: ${input.organizationName}`,
      input.economicActivity
        ? `Actividad económica: ${input.economicActivity}`
        : null,
      `Trabajador reportante: ${input.workerName} (${input.workerJobTitle}${input.workerArea ? `, Área: ${input.workerArea}` : ''})`,
      input.rawText ? `Texto original del mensaje: ${input.rawText}` : null,
      input.audioTranscript
        ? `Transcripción de nota de voz: ${input.audioTranscript}`
        : null,
      input.imageAnalysis
        ? `Análisis de evidencia fotográfica: ${input.imageAnalysis}`
        : null,
    ]
      .filter(Boolean)
      .join('\n');

    const completion = await this.openai.chat.completions.create({
      model: this.textModel,
      temperature: 0.1,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userContent },
      ],
    });

    const rawJson = completion.choices[0]?.message?.content?.trim();
    if (!rawJson) {
      throw new Error('OpenAI no devolvió contenido JSON estructurado');
    }

    const jsonCandidate = this.extractJsonObject(rawJson);
    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonCandidate) as unknown;
    } catch {
      throw new Error(
        'OpenAI devolvió un JSON estructurado inválido para el reporte SG-SST',
      );
    }

    const validation = ExtractedSafetyReportSchema.safeParse(parsed);
    if (!validation.success) {
      const issueSummary = validation.error.issues
        .map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`)
        .join('; ')
        .slice(0, 400);
      this.logger.warn(
        `Respuesta IA rechazada por validación Zod: ${issueSummary}`,
      );
      throw new Error(
        `Respuesta IA inválida para el reporte SG-SST: ${issueSummary}`,
      );
    }

    return validation.data;
  }

  private extractJsonObject(raw: string): string {
    const withoutFences = raw
      .replace(/^\s*```(?:json)?\s*/i, '')
      .replace(/\s*```\s*$/i, '')
      .trim();

    if (withoutFences.startsWith('{') && withoutFences.endsWith('}')) {
      return withoutFences;
    }

    const firstBrace = withoutFences.indexOf('{');
    const lastBrace = withoutFences.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return withoutFences.slice(firstBrace, lastBrace + 1);
    }

    return withoutFences;
  }

  private normalizeMimeType(mimeType: string): string {
    return (mimeType ?? '').split(';')[0].trim().toLowerCase();
  }

  private extensionFromMime(mimeType: string, fallback: string): string {
    const clean = this.normalizeMimeType(mimeType);
    const map: Record<string, string> = {
      'audio/ogg': 'ogg',
      'audio/opus': 'ogg',
      'audio/mpeg': 'mp3',
      'audio/mp3': 'mp3',
      'audio/mp4': 'm4a',
      'audio/m4a': 'm4a',
      'audio/x-m4a': 'm4a',
      'audio/wav': 'wav',
      'audio/x-wav': 'wav',
      'audio/webm': 'webm',
      'audio/aac': 'aac',
      'audio/amr': 'amr',
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
    };
    return map[clean] ?? fallback;
  }

  private heuristicFallback(input: AiExtractionInput): ExtractedSafetyReport {
    const combined = [
      input.rawText,
      input.audioTranscript,
      input.imageAnalysis,
    ]
      .filter(Boolean)
      .join(' ')
      .trim();

    const lower = combined
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

    let reportType: SafetyReportType = SafetyReportType.UNSAFE_CONDITION;
    const mentionsEppDelivery =
      (lower.includes('entrega') && lower.includes('epp')) ||
      lower.includes('entrega de dotacion') ||
      lower.includes('entrego dotacion') ||
      lower.includes('dotacion entregada') ||
      lower.includes('se le entrego') ||
      lower.includes('se entregaron');
    const eppDeliveryEnum = (
      SafetyReportType as unknown as Record<string, string | undefined>
    ).EPP_DELIVERY as SafetyReportType | undefined;

    if (mentionsEppDelivery && eppDeliveryEnum) {
      reportType = eppDeliveryEnum;
    } else if (
      lower.includes('casi') ||
      lower.includes('near miss') ||
      lower.includes('incidente')
    ) {
      reportType = SafetyReportType.NEAR_MISS;
    } else if (
      lower.includes('sin casco') ||
      lower.includes('sin guantes') ||
      lower.includes('sin arnes') ||
      lower.includes('sin epp') ||
      lower.includes('sin botas') ||
      lower.includes('sin lentes') ||
      lower.includes('no usa') ||
      lower.includes('no utiliza') ||
      lower.includes('acto inseguro') ||
      lower.includes('omision')
    ) {
      reportType = SafetyReportType.UNSAFE_ACT;
    }

    let hazardCategory: HazardCategory = HazardCategory.LOCATIVE;
    let riskLevel: SafetyRiskLevel = SafetyRiskLevel.MEDIUM;
    let matchedCategory = false;

    if (
      lower.includes('electric') ||
      lower.includes('cable') ||
      lower.includes('tablero') ||
      lower.includes('energia')
    ) {
      hazardCategory = HazardCategory.ELECTRICAL;
      riskLevel = SafetyRiskLevel.HIGH;
      matchedCategory = true;
    } else if (
      lower.includes('altura') ||
      lower.includes('andamio') ||
      lower.includes('arnes') ||
      lower.includes('escalera') ||
      lower.includes('eslinga') ||
      lower.includes('techo')
    ) {
      hazardCategory = HazardCategory.HEIGHTS;
      riskLevel = SafetyRiskLevel.CRITICAL;
      matchedCategory = true;
    } else if (
      lower.includes('pulidora') ||
      lower.includes('maquina') ||
      lower.includes('guarda') ||
      lower.includes('soldadura') ||
      lower.includes('molino') ||
      lower.includes('herramienta')
    ) {
      hazardCategory = HazardCategory.MECHANICAL;
      riskLevel = SafetyRiskLevel.HIGH;
      matchedCategory = true;
    } else if (
      lower.includes('quimic') ||
      lower.includes('derrame') ||
      lower.includes('humo') ||
      lower.includes('gas') ||
      lower.includes('solvente') ||
      lower.includes('polvo')
    ) {
      hazardCategory = HazardCategory.CHEMICAL;
      riskLevel = SafetyRiskLevel.HIGH;
      matchedCategory = true;
    } else if (
      lower.includes('ergonomic') ||
      lower.includes('levantar') ||
      lower.includes('peso') ||
      lower.includes('postura') ||
      lower.includes('repetitiv') ||
      lower.includes('carga')
    ) {
      hazardCategory = HazardCategory.ERGONOMIC;
      riskLevel = SafetyRiskLevel.MEDIUM;
      matchedCategory = true;
    } else if (
      lower.includes('biologic') ||
      lower.includes('sangre') ||
      lower.includes('virus') ||
      lower.includes('bacteria') ||
      lower.includes('residuo')
    ) {
      hazardCategory = HazardCategory.BIOLOGICAL;
      riskLevel = SafetyRiskLevel.HIGH;
      matchedCategory = true;
    } else if (
      lower.includes('transito') ||
      lower.includes('vehiculo') ||
      lower.includes('moto') ||
      lower.includes('calle') ||
      lower.includes('publico')
    ) {
      hazardCategory = HazardCategory.PUBLIC;
      riskLevel = SafetyRiskLevel.HIGH;
      matchedCategory = true;
    } else if (
      lower.includes('resbal') ||
      lower.includes('obstru') ||
      lower.includes('desorden') ||
      lower.includes('piso') ||
      lower.includes('caida')
    ) {
      hazardCategory = HazardCategory.LOCATIVE;
      riskLevel = SafetyRiskLevel.MEDIUM;
      matchedCategory = true;
    }

    if (mentionsEppDelivery && eppDeliveryEnum) {
      hazardCategory = HazardCategory.OTHER;
      riskLevel = SafetyRiskLevel.LOW;
    }

    const summarySnippet =
      combined.length > 85 ? `${combined.slice(0, 82)}...` : combined;
    const safeTitle =
      summarySnippet.length >= 5
        ? summarySnippet.slice(0, 140)
        : 'Reporte de peligro / condición insegura en sitio';

    const safeLocation = (input.workerArea || 'No especificada').slice(0, 150);

    return {
      reportType,
      title: safeTitle,
      formalDescription: `El trabajador ${input.workerName} (${input.workerJobTitle}) reportó el siguiente hallazgo en ${input.organizationName}: ${combined || 'Sin texto adicional'}. Se registra trazabilidad para gestión preventiva conforme al SG-SST.`.slice(
        0,
        1500,
      ),
      location: safeLocation,
      riskLevel,
      hazardCategory,
      recommendedAction:
        'Realizar inspección inmediata en el punto reportado, aislar o señalizar el peligro si aplica y ejecutar medida correctiva con verificación del responsable SST.'.slice(
          0,
          800,
        ),
      aiConfidence: combined ? (matchedCategory ? 0.78 : 0.72) : 0.35,
    };
  }
}
