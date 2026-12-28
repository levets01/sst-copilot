import {
  HazardCategory,
  SafetyReportType,
  SafetyRiskLevel,
} from '@prisma/client';
import { z } from 'zod';

const SUPPORTED_REPORT_TYPES = Object.values(SafetyReportType) as string[];

const REPORT_TYPE_ALIASES: Record<string, string> = {
  CONDICION_INSEGURA: 'UNSAFE_CONDITION',
  CONDICIONES_INSEGURAS: 'UNSAFE_CONDITION',
  ACTO_INSEGURO: 'UNSAFE_ACT',
  ACTOS_INSEGUROS: 'UNSAFE_ACT',
  CASI_ACCIDENTE: 'NEAR_MISS',
  INCIDENTE: 'NEAR_MISS',
  ENTREGA_EPP: 'EPP_DELIVERY',
  ENTREGA_DE_EPP: 'EPP_DELIVERY',
  EPP: 'EPP_DELIVERY',
};

const reportTypeSchema = z.preprocess((value) => {
  if (typeof value !== 'string') {
    return value;
  }
  const normalized = value.trim().toUpperCase().replace(/\s+/g, '_');
  if (
    normalized === 'PREOPERACIONAL' ||
    normalized === 'PRE_OPERACIONAL' ||
    normalized === 'INSPECCION_PREOPERACIONAL'
  ) {
    // El enum Prisma vigente no tiene un tipo "preoperacional":
    // se registra como condición insegura para no alterar el schema.
    return SafetyReportType.UNSAFE_CONDITION;
  }
  const mapped = REPORT_TYPE_ALIASES[normalized] ?? normalized;
  if (mapped === 'EPP_DELIVERY' && !SUPPORTED_REPORT_TYPES.includes(mapped)) {
    // Si el cliente Prisma generado aún no expone EPP_DELIVERY, se degrada
    // al enum existente seguro en lugar de romper el pipeline.
    return SafetyReportType.UNSAFE_CONDITION;
  }
  return mapped;
}, z.nativeEnum(SafetyReportType));

export const ExtractedSafetyReportSchema = z.object({
  reportType: reportTypeSchema,
  title: z.string().trim().min(5).max(140),
  formalDescription: z.string().trim().min(15).max(1500),
  location: z.string().trim().min(2).max(150),
  riskLevel: z.nativeEnum(SafetyRiskLevel),
  hazardCategory: z.nativeEnum(HazardCategory),
  recommendedAction: z.string().trim().min(10).max(800),
  aiConfidence: z.number().finite().min(0).max(1),
});

export type ExtractedSafetyReport = z.infer<typeof ExtractedSafetyReportSchema>;

export interface AiExtractionInput {
  rawText?: string;
  audioTranscript?: string;
  imageAnalysis?: string;
  organizationName: string;
  economicActivity?: string | null;
  workerName: string;
  workerJobTitle: string;
  workerArea?: string | null;
}
