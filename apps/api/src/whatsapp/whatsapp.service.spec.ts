import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { StorageService } from '../common/storage/storage.service';
import { PdfService } from '../pdf/pdf.service';
import { WhatsappService } from './whatsapp.service';
import { WhatsAppWebhookPayload } from './whatsapp.types';

describe('WhatsappService security checks', () => {
  const appSecret = 'test-meta-app-secret';
  const verifyToken = 'test-verify-token';
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  function createService(options?: {
    nodeEnv?: string;
    prisma?: unknown;
    queue?: unknown;
    storage?: unknown;
    pdfService?: unknown;
    accessToken?: string;
  }): WhatsappService {
    const values: Record<string, string> = {
      WHATSAPP_APP_SECRET: appSecret,
      WHATSAPP_VERIFY_TOKEN: verifyToken,
      NODE_ENV: options?.nodeEnv ?? 'production',
      WHATSAPP_API_VERSION: 'v21.0',
      WHATSAPP_ACCESS_TOKEN: options?.accessToken ?? '',
      WHATSAPP_PHONE_NUMBER_ID: '123456789',
    };
    const config = {
      get: (key: string, fallback = '') => values[key] ?? fallback,
    } as unknown as ConfigService;

    const prisma = (options?.prisma ?? {}) as never;
    const queue = (options?.queue ?? {}) as never;
    const storage = (options?.storage ?? {
      saveBuffer: jest.fn(async (key: string) => key),
    }) as StorageService;
    const pdfService = (options?.pdfService ?? {
      generateSafetyReportPdf: jest.fn(async () => Buffer.from('%PDF-mock')),
    }) as PdfService;

    return new WhatsappService(config, prisma, queue, storage, pdfService);
  }

  it('accepts valid Meta challenge verification', () => {
    const service = createService();
    expect(
      service.verifyChallenge('subscribe', verifyToken, '123456789'),
    ).toBe('123456789');
  });

  it('rejects invalid Meta challenge token', () => {
    const service = createService();
    expect(() =>
      service.verifyChallenge('subscribe', 'wrong-token', '123456789'),
    ).toThrow(UnauthorizedException);
  });

  it('accepts valid X-Hub-Signature-256 HMAC signature', () => {
    const service = createService();
    const rawBody = Buffer.from(
      JSON.stringify({ object: 'whatsapp_business_account' }),
    );
    const sig =
      'sha256=' +
      crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');

    expect(() => service.verifyWebhookSignature(rawBody, sig)).not.toThrow();
  });

  it('rejects tampered body or invalid HMAC signature', () => {
    const service = createService();
    const rawBody = Buffer.from('{"object":"whatsapp_business_account"}');
    expect(() =>
      service.verifyWebhookSignature(rawBody, 'sha256=deadbeef'),
    ).toThrow(UnauthorizedException);
  });

  it('rejects requests in production when app secret is missing', () => {
    const values: Record<string, string> = {
      WHATSAPP_APP_SECRET: '',
      WHATSAPP_VERIFY_TOKEN: verifyToken,
      NODE_ENV: 'production',
      WHATSAPP_API_VERSION: 'v21.0',
    };
    const config = {
      get: (key: string, fallback = '') => values[key] ?? fallback,
    } as unknown as ConfigService;
    const service = new WhatsappService(
      config,
      {} as never,
      {} as never,
      { saveBuffer: jest.fn() } as unknown as StorageService,
      { generateSafetyReportPdf: jest.fn() } as unknown as PdfService,
    );
    expect(() =>
      service.verifyWebhookSignature(Buffer.from('{}'), 'sha256=' + '0'.repeat(64)),
    ).toThrow(UnauthorizedException);
  });

  describe('media download', () => {
    it('downloads audio with Bearer token and returns buffer + mime type', async () => {
      const binary = Buffer.from('audio-bytes');
      const fetchMock = jest
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            url: 'https://lookaside.fbsbx.com/media/123',
            mime_type: 'audio/ogg',
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          headers: new Headers({
            'content-type': 'audio/ogg; codecs=opus',
            'content-length': String(binary.length),
          }),
          arrayBuffer: async () =>
            binary.buffer.slice(
              binary.byteOffset,
              binary.byteOffset + binary.byteLength,
            ),
        });
      global.fetch = fetchMock as unknown as typeof fetch;

      const service = createService({ accessToken: 'token-abc' });
      const result = await service.downloadMedia('media-123');

      expect(result.mimeType).toBe('audio/ogg');
      expect(result.buffer.equals(binary)).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      const firstCallInit = fetchMock.mock.calls[0][1] as RequestInit;
      expect(firstCallInit.headers).toEqual({
        Authorization: 'Bearer token-abc',
      });
    });

    it('rejects unsupported media mime types', async () => {
      const fetchMock = jest
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            url: 'https://lookaside.fbsbx.com/media/doc',
            mime_type: 'application/pdf',
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          headers: new Headers({
            'content-type': 'application/pdf',
            'content-length': '10',
          }),
          arrayBuffer: async () => new ArrayBuffer(10),
        });
      global.fetch = fetchMock as unknown as typeof fetch;

      const service = createService({ accessToken: 'token-abc' });
      await expect(service.downloadMedia('media-doc')).rejects.toThrow(
        /no soportado/i,
      );
    });

    it('rejects media exceeding max size using content-length', async () => {
      const fetchMock = jest
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            url: 'https://lookaside.fbsbx.com/media/big',
            mime_type: 'image/jpeg',
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          headers: new Headers({
            'content-type': 'image/jpeg',
            'content-length': String(6 * 1024 * 1024),
          }),
          arrayBuffer: async () => new ArrayBuffer(0),
        });
      global.fetch = fetchMock as unknown as typeof fetch;

      const service = createService({ accessToken: 'token-abc' });
      await expect(service.downloadMedia('media-big')).rejects.toThrow(
        /tamaño máximo/i,
      );
    });

    it('handles Meta metadata errors without crashing', async () => {
      const fetchMock = jest.fn().mockResolvedValueOnce({
        ok: false,
        status: 404,
        text: async () => 'not found',
      });
      global.fetch = fetchMock as unknown as typeof fetch;

      const service = createService({ accessToken: 'token-abc' });
      await expect(service.downloadMedia('missing')).rejects.toThrow(
        /metadata de media Meta \(404\)/,
      );
    });

    it('downloads and stores evidence through StorageService', async () => {
      const binary = Buffer.from('jpeg-bytes');
      const fetchMock = jest
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            url: 'https://lookaside.fbsbx.com/media/img',
            mime_type: 'image/jpeg',
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          headers: new Headers({ 'content-type': 'image/jpeg' }),
          arrayBuffer: async () =>
            binary.buffer.slice(
              binary.byteOffset,
              binary.byteOffset + binary.byteLength,
            ),
        });
      global.fetch = fetchMock as unknown as typeof fetch;

      const saveBuffer = jest.fn(
        async (key: string, _buf: Buffer, _contentType: string) => key,
      );
      const storage = { saveBuffer } as unknown as StorageService;
      const service = createService({ accessToken: 'token-abc', storage });

      const stored = await service.downloadAndStoreMedia('media-img', {
        organizationId: 'org-1',
        reportId: 'rep-1',
      });

      expect(stored.storageKey).toBe(
        'reports/org-1/rep-1/evidence.jpg',
      );
      expect(stored.sizeBytes).toBe(binary.length);
      expect(saveBuffer).toHaveBeenCalledWith(
        'reports/org-1/rep-1/evidence.jpg',
        binary,
        'image/jpeg',
      );
    });
  });

  describe('OTP signature flow', () => {
    it('generates a 6-digit numeric OTP code', () => {
      const service = createService();
      for (let i = 0; i < 20; i += 1) {
        expect(service.generateOtpCode()).toMatch(/^\d{6}$/);
      }
    });

    it('sends OTP instructions and rejects malformed codes', async () => {
      const service = createService();
      const sendSpy = jest
        .spyOn(service, 'sendTextMessage')
        .mockResolvedValue();
      await service.sendOtpCode('573001234567', 'RCI-2026-0001', '482910');
      expect(sendSpy).toHaveBeenCalledTimes(1);
      const sentBody = sendSpy.mock.calls[0][1];
      expect(sentBody).toContain('RCI-2026-0001');
      expect(sentBody).toContain('482910');
      expect(sentBody).toContain('6 dígitos');

      await expect(
        service.sendOtpCode('573001234567', 'RCI-2026-0001', '1234'),
      ).rejects.toThrow(/6 dígitos/);
    });

    it('signs the pending report when worker replies with matching OTP', async () => {
      const sendTextMessage = jest.fn().mockResolvedValue(undefined);
      const updateMany = jest.fn().mockResolvedValue({ count: 1 });
      const prisma = {
        safetyReport: {
          findUnique: jest
            .fn()
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce({
              id: 'report-1',
              organizationId: 'org-1',
              reportCode: 'RCI-2026-0001',
              processingStatus: 'COMPLETED',
              mediaKey: null,
              mediaMimeType: null,
              pdfKey: 'reports/org-1/report-1/RCI-2026-0001.pdf',
              organization: { id: 'org-1' },
              worker: { id: 'worker-1' },
            }),
          findFirst: jest.fn().mockResolvedValue({
            id: 'report-1',
            reportCode: 'RCI-2026-0001',
          }),
          updateMany,
        },
        worker: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'worker-1',
            organizationId: 'org-1',
            isActive: true,
            organization: { isActive: true },
          }),
        },
      };
      const queue = { add: jest.fn() };
      const saveBuffer = jest.fn(async (key: string) => key);
      const generateSafetyReportPdf = jest
        .fn()
        .mockResolvedValue(Buffer.from('%PDF-signed'));
      const service = createService({
        nodeEnv: 'development',
        prisma,
        queue,
        storage: {
          saveBuffer,
          getBuffer: jest.fn(),
        } as unknown as StorageService,
        pdfService: { generateSafetyReportPdf },
      });
      jest.spyOn(service, 'sendTextMessage').mockImplementation(sendTextMessage);

      const payload: WhatsAppWebhookPayload = {
        object: 'whatsapp_business_account',
        entry: [
          {
            id: 'entry-1',
            changes: [
              {
                field: 'messages',
                value: {
                  messages: [
                    {
                      from: '3001234567',
                      id: 'wamid.otp-1',
                      timestamp: '1710000000',
                      type: 'text',
                      text: { body: '482910' },
                    },
                  ],
                },
              },
            ],
          },
        ],
      };

      const result = await service.handleIncomingWebhook(payload);

      expect(result.processed).toBe(1);
      expect(updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: 'report-1',
            organizationId: 'org-1',
            workerId: 'worker-1',
            otpCode: '482910',
          }),
        }),
      );
      expect(queue.add).not.toHaveBeenCalled();
      expect(generateSafetyReportPdf).toHaveBeenCalled();
      expect(saveBuffer).toHaveBeenCalledWith(
        'reports/org-1/report-1/RCI-2026-0001.pdf',
        expect.any(Buffer),
        'application/pdf',
      );
      expect(sendTextMessage).toHaveBeenCalledWith(
        '573001234567',
        expect.stringContaining('RCI-2026-0001'),
      );
    });

    it('does not create a report when a 6-digit OTP does not match', async () => {
      const create = jest.fn();
      const prisma = {
        safetyReport: {
          findUnique: jest.fn().mockResolvedValue(null),
          findFirst: jest.fn().mockResolvedValue(null),
          create,
        },
        worker: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'worker-1',
            organizationId: 'org-1',
            isActive: true,
            organization: { isActive: true },
          }),
        },
      };
      const queue = { add: jest.fn() };
      const service = createService({ nodeEnv: 'development', prisma, queue });
      const sendSpy = jest
        .spyOn(service, 'sendTextMessage')
        .mockResolvedValue();

      const result = await service.handleIncomingWebhook({
        object: 'whatsapp_business_account',
        entry: [
          {
            id: 'entry-1',
            changes: [
              {
                value: {
                  messages: [
                    {
                      from: '3001234567',
                      id: 'wamid.otp-invalid',
                      timestamp: '1710000000',
                      type: 'text',
                      text: { body: '000000' },
                    },
                  ],
                },
              },
            ],
          },
        ],
      });

      expect(result.processed).toBe(0);
      expect(create).not.toHaveBeenCalled();
      expect(queue.add).not.toHaveBeenCalled();
      expect(sendSpy).toHaveBeenCalledWith(
        '573001234567',
        expect.stringMatching(/no es válido/i),
      );
    });
  });

  describe('webhook idempotency and enqueueing', () => {
    it('ignores duplicate whatsappMessageId', async () => {
      const create = jest.fn();
      const prisma = {
        safetyReport: {
          findUnique: jest.fn().mockResolvedValue({ id: 'existing-report' }),
          create,
        },
        worker: { findUnique: jest.fn() },
      };
      const queue = { add: jest.fn() };
      const service = createService({ nodeEnv: 'development', prisma, queue });

      const result = await service.handleIncomingWebhook({
        object: 'whatsapp_business_account',
        entry: [
          {
            id: 'entry-1',
            changes: [
              {
                value: {
                  messages: [
                    {
                      from: '3001234567',
                      id: 'wamid.dup',
                      timestamp: '1710000000',
                      type: 'text',
                      text: { body: 'Derrame de aceite en piso' },
                    },
                  ],
                },
              },
            ],
          },
        ],
      });

      expect(result.processed).toBe(0);
      expect(create).not.toHaveBeenCalled();
      expect(queue.add).not.toHaveBeenCalled();
    });

    it('creates report and enqueues processing job for valid text', async () => {
      const create = jest.fn().mockResolvedValue({ id: 'report-new' });
      const prisma = {
        safetyReport: {
          findUnique: jest.fn().mockResolvedValue(null),
          count: jest.fn().mockResolvedValue(0),
          create,
        },
        worker: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'worker-1',
            organizationId: 'org-1',
            isActive: true,
            organization: { isActive: true },
          }),
        },
      };
      const queue = { add: jest.fn().mockResolvedValue(undefined) };
      const service = createService({ nodeEnv: 'development', prisma, queue });

      const result = await service.handleIncomingWebhook({
        object: 'whatsapp_business_account',
        entry: [
          {
            id: 'entry-1',
            changes: [
              {
                value: {
                  messages: [
                    {
                      from: '3001234567',
                      id: 'wamid.new',
                      timestamp: '1710000000',
                      type: 'text',
                      text: { body: '  Cable eléctrico pelado en tablero  ' },
                    },
                  ],
                },
              },
            ],
          },
        ],
      });

      expect(result.processed).toBe(1);
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            whatsappMessageId: 'wamid.new',
            rawMessage: 'Cable eléctrico pelado en tablero',
            reportCode: expect.stringMatching(/^RCI-\d{4}-0001$/),
          }),
        }),
      );
      expect(queue.add).toHaveBeenCalledWith(
        'process-safety-report',
        expect.objectContaining({
          reportId: 'report-new',
          organizationId: 'org-1',
          workerId: 'worker-1',
          workerPhone: '573001234567',
          rawText: 'Cable eléctrico pelado en tablero',
          sendWhatsAppReply: true,
        }),
        expect.objectContaining({ attempts: 3 }),
      );
    });
  });
});
