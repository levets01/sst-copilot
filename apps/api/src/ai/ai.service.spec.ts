import { ConfigService } from '@nestjs/config';
import { HazardCategory, SafetyRiskLevel } from '@prisma/client';
import { AiService } from './ai.service';
import { ExtractedSafetyReportSchema } from './ai.types';

describe('AiService', () => {
  function createService(nodeEnv = 'development'): AiService {
    const values: Record<string, string> = {
      OPENAI_API_KEY: '',
      NODE_ENV: nodeEnv,
      OPENAI_TEXT_MODEL: 'gpt-4o-mini',
      OPENAI_TRANSCRIPTION_MODEL: 'whisper-1',
    };
    const config = {
      get: (key: string, fallback = '') => values[key] ?? fallback,
    } as unknown as ConfigService;
    return new AiService(config);
  }

  function mockOpenAiResponse(content: string): AiService {
    const values: Record<string, string> = {
      OPENAI_API_KEY: 'test-key',
      NODE_ENV: 'development',
      OPENAI_TEXT_MODEL: 'gpt-4o-mini',
      OPENAI_TRANSCRIPTION_MODEL: 'whisper-1',
    };
    const config = {
      get: (key: string, fallback = '') => values[key] ?? fallback,
    } as unknown as ConfigService;
    const service = new AiService(config);
    const openaiMock = {
      chat: {
        completions: {
          create: jest.fn().mockResolvedValue({
            choices: [{ message: { content } }],
          }),
        },
      },
    };
    (service as unknown as { openai: unknown }).openai = openaiMock;
    return service;
  }

  const baseInput = {
    rawText: 'Cable eléctrico pelado en tablero principal',
    organizationName: 'Constructora Caribe SAS',
    workerName: 'Juan Pérez',
    workerJobTitle: 'Operario',
    workerArea: 'Planta',
  };

  it('throws in production when OPENAI_API_KEY is missing', async () => {
    const service = createService('production');
    await expect(service.transcribeAudio(Buffer.from('a'), 'audio/ogg')).rejects.toThrow(
      /OPENAI_API_KEY/,
    );
    await expect(
      service.analyzeSafetyImage(Buffer.from('img'), 'image/jpeg'),
    ).rejects.toThrow(/OPENAI_API_KEY/);
    await expect(service.extractStructuredReport(baseInput)).rejects.toThrow(
      /OPENAI_API_KEY/,
    );
  });

  it('provides safe development fallbacks without OpenAI key', async () => {
    const service = createService('development');

    const transcript = await service.transcribeAudio(
      Buffer.from('audio'),
      'audio/ogg',
    );
    expect(transcript.length).toBeGreaterThan(0);

    const imageAnalysis = await service.analyzeSafetyImage(
      Buffer.from('img'),
      'image/jpeg',
      'Andamio sin baranda',
    );
    expect(imageAnalysis).toContain('Andamio sin baranda');

    const extracted = await service.extractStructuredReport(baseInput);
    expect(() => ExtractedSafetyReportSchema.parse(extracted)).not.toThrow();
    expect(extracted.hazardCategory).toBe(HazardCategory.ELECTRICAL);
    expect(extracted.riskLevel).toBe(SafetyRiskLevel.HIGH);
  });

  it('uses "No especificada" when worker area is missing in heuristic fallback', async () => {
    const service = createService('development');
    const extracted = await service.extractStructuredReport({
      ...baseInput,
      rawText: undefined,
      workerArea: null,
    });
    expect(extracted.location).toBe('No especificada');
    expect(extracted.aiConfidence).toBeLessThan(0.5);
  });

  it('maps preoperacional findings to existing Prisma UNSAFE_CONDITION enum', async () => {
    const service = createService('development');
    const extracted = await service.extractStructuredReport({
      ...baseInput,
      rawText: 'Inspección preoperacional: piso resbaloso cerca de la máquina',
    });
    expect(extracted.reportType).toBe('UNSAFE_CONDITION');
  });

  it('normalizes Spanish aliases in Zod schema without breaking enums', () => {
    expect(
      ExtractedSafetyReportSchema.parse({
        reportType: 'preoperacional',
        title: 'Hallazgo preoperacional en piso',
        formalDescription:
          'Se encontró piso resbaloso durante inspección preoperacional.',
        location: 'Planta',
        riskLevel: 'MEDIUM',
        hazardCategory: 'LOCATIVE',
        recommendedAction: 'Señalizar y limpiar el área de inmediato.',
        aiConfidence: 0.8,
      }).reportType,
    ).toBe('UNSAFE_CONDITION');
  });

  it('classifies EPP omission as UNSAFE_ACT in heuristic fallback', async () => {
    const service = createService('development');
    const extracted = await service.extractStructuredReport({
      ...baseInput,
      rawText: 'Operario trabaja en altura sin arnés',
    });
    expect(extracted.reportType).toBe('UNSAFE_ACT');
    expect(extracted.hazardCategory).toBe(HazardCategory.HEIGHTS);
    expect(extracted.riskLevel).toBe(SafetyRiskLevel.CRITICAL);
  });

  it('accepts fenced JSON returned by OpenAI after Zod validation', async () => {
    const service = mockOpenAiResponse(
      '```json\n' +
        JSON.stringify({
          reportType: 'UNSAFE_CONDITION',
          title: 'Tablero eléctrico sin tapa',
          formalDescription:
            'Se evidenció tablero eléctrico principal sin tapa de protección en planta.',
          location: 'Planta',
          riskLevel: 'HIGH',
          hazardCategory: 'ELECTRICAL',
          recommendedAction:
            'Aislar el área, instalar tapa y señalizar riesgo eléctrico.',
          aiConfidence: 0.91,
        }) +
        '\n```',
    );

    const result = await service.extractStructuredReport(baseInput);
    expect(result.hazardCategory).toBe(HazardCategory.ELECTRICAL);
    expect(result.riskLevel).toBe(SafetyRiskLevel.HIGH);
    expect(result.aiConfidence).toBe(0.91);
  });

  it('rejects OpenAI JSON that fails Zod validation', async () => {
    const service = mockOpenAiResponse(
      JSON.stringify({
        reportType: 'UNSAFE_CONDITION',
        title: 'Corto',
        formalDescription: 'Descripción demasiado corta',
        location: 'Planta',
        riskLevel: 'EXTREME',
        hazardCategory: 'ELECTRICAL',
        recommendedAction: 'Revisar',
        aiConfidence: 1.5,
      }),
    );

    await expect(
      service.extractStructuredReport(baseInput),
    ).rejects.toThrow(/Respuesta IA inválida/);
  });

  it('rejects malformed JSON returned by OpenAI', async () => {
    const service = mockOpenAiResponse('no es json');
    await expect(
      service.extractStructuredReport(baseInput),
    ).rejects.toThrow(/JSON estructurado inválido/);
  });
});
