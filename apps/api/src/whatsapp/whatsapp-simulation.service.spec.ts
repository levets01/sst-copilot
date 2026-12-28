import { BadRequestException, NotFoundException } from '@nestjs/common';
import { StorageService } from '../common/storage/storage.service';
import { WhatsappSimulationService } from './whatsapp-simulation.service';
import { ReportSourceChannel } from '@prisma/client';

describe('WhatsappSimulationService', () => {
  function createService(options?: {
    prisma?: unknown;
    queue?: unknown;
    storage?: unknown;
  }): WhatsappSimulationService {
    const prisma = (options?.prisma ?? {}) as never;
    const queue = (options?.queue ?? {}) as never;
    const storage = (options?.storage ?? {
      saveBuffer: jest.fn(async (key: string) => key),
    }) as StorageService;
    return new WhatsappSimulationService(prisma, storage, queue);
  }

  const activeWorker = {
    id: 'worker-1',
    organizationId: 'org-1',
    phoneNumber: '573001234567',
    isActive: true,
  };

  function basePrisma() {
    return {
      worker: { findFirst: jest.fn().mockResolvedValue(activeWorker) },
      safetyReport: {
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn().mockResolvedValue({ id: 'report-1' }),
        update: jest.fn().mockResolvedValue({ id: 'report-1' }),
      },
    };
  }

  it('rejects empty simulation without text or file', async () => {
    const service = createService({ prisma: basePrisma() });
    await expect(
      service.simulateIncomingReport('org-1', { workerId: 'worker-1' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects worker outside the organization (multi-tenancy)', async () => {
    const prisma = basePrisma();
    prisma.worker.findFirst.mockResolvedValue(null);
    const service = createService({ prisma });
    await expect(
      service.simulateIncomingReport('org-1', {
        workerId: 'worker-other-org',
        text: 'Cable pelado en tablero',
      }),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.worker.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'worker-other-org',
          organizationId: 'org-1',
          isActive: true,
        }),
      }),
    );
  });

  it('creates WEB_SIMULATOR report and enqueues job for text', async () => {
    const prisma = basePrisma();
    const queue = { add: jest.fn().mockResolvedValue(undefined) };
    const service = createService({ prisma, queue });

    await service.simulateIncomingReport('org-1', {
      workerId: 'worker-1',
      text: '  Derrame de aceite en piso  ',
    });

    expect(prisma.safetyReport.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          organizationId: 'org-1',
          workerId: 'worker-1',
          sourceChannel: ReportSourceChannel.WEB_SIMULATOR,
          rawMessage: 'Derrame de aceite en piso',
        }),
      }),
    );
    expect(queue.add).toHaveBeenCalledWith(
      'process-safety-report',
      expect.objectContaining({
        reportId: 'report-1',
        organizationId: 'org-1',
        workerId: 'worker-1',
        workerPhone: '573001234567',
        sourceChannel: ReportSourceChannel.WEB_SIMULATOR,
        rawText: 'Derrame de aceite en piso',
        sendWhatsAppReply: false,
      }),
      expect.objectContaining({ attempts: 3 }),
    );
  });

  it('stores uploaded image evidence and queues localMediaKey', async () => {
    const prisma = basePrisma();
    const queue = { add: jest.fn().mockResolvedValue(undefined) };
    const saveBuffer = jest.fn(async (key: string) => key);
    const storage = { saveBuffer } as unknown as StorageService;
    const service = createService({ prisma, queue, storage });

    const file = {
      mimetype: 'image/jpeg',
      size: 4,
      buffer: Buffer.from('jpeg'),
      originalname: 'foto.jpg',
    } as Express.Multer.File;

    await service.simulateIncomingReport(
      'org-1',
      { workerId: 'worker-1' },
      file,
    );

    expect(saveBuffer).toHaveBeenCalledWith(
      'reports/org-1/report-1/evidence.jpg',
      file.buffer,
      'image/jpeg',
    );
    expect(prisma.safetyReport.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          mediaKey: 'reports/org-1/report-1/evidence.jpg',
          mediaMimeType: 'image/jpeg',
        }),
      }),
    );
    expect(queue.add).toHaveBeenCalledWith(
      'process-safety-report',
      expect.objectContaining({
        localMediaKey: 'reports/org-1/report-1/evidence.jpg',
        mediaMimeType: 'image/jpeg',
      }),
      expect.anything(),
    );
  });

  it('rejects unsupported file types in simulation', async () => {
    const service = createService({ prisma: basePrisma() });
    const file = {
      mimetype: 'application/pdf',
      size: 4,
      buffer: Buffer.from('pdf'),
      originalname: 'doc.pdf',
    } as Express.Multer.File;

    await expect(
      service.simulateIncomingReport(
        'org-1',
        { workerId: 'worker-1' },
        file,
      ),
    ).rejects.toThrow(BadRequestException);
  });
});
