import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EppComplianceStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { normalizeColombianPhone } from '../common/utils/phone.util';
import { WhatsappService } from '../whatsapp/whatsapp.service';
import { CreateWorkerDto } from './dto/create-worker.dto';
import { UpdateWorkerDto } from './dto/update-worker.dto';

@Injectable()
export class WorkersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly whatsappService: WhatsappService,
  ) {}

  async list(organizationId: string, search?: string) {
    const trimmed = search?.trim();
    return this.prisma.worker.findMany({
      where: {
        organizationId,
        ...(trimmed
          ? {
              OR: [
                { fullName: { contains: trimmed, mode: 'insensitive' } },
                { documentNumber: { contains: trimmed, mode: 'insensitive' } },
                { phoneNumber: { contains: trimmed } },
                { jobTitle: { contains: trimmed, mode: 'insensitive' } },
                { area: { contains: trimmed, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        _count: {
          select: { safetyReports: true },
        },
      },
      orderBy: { fullName: 'asc' },
    });
  }

  async findOne(organizationId: string, workerId: string) {
    const worker = await this.prisma.worker.findFirst({
      where: { id: workerId, organizationId },
      include: {
        _count: {
          select: { safetyReports: true },
        },
      },
    });

    if (!worker) {
      throw new NotFoundException('Trabajador no encontrado en esta empresa');
    }

    return worker;
  }

  async create(organizationId: string, dto: CreateWorkerDto) {
    const normalizedPhone = this.normalizeAndValidatePhone(dto.phoneNumber);

    const existingPhone = await this.prisma.worker.findUnique({
      where: { phoneNumber: normalizedPhone },
    });
    if (existingPhone) {
      throw new ConflictException(
        'Este número de WhatsApp ya está registrado para otro trabajador',
      );
    }

    const documentNumber = dto.documentNumber.trim();
    const existingDoc = await this.prisma.worker.findUnique({
      where: {
        organizationId_documentNumber: {
          organizationId,
          documentNumber,
        },
      },
    });
    if (existingDoc) {
      throw new ConflictException(
        'Ya existe un trabajador con este número de documento en la empresa',
      );
    }

    try {
      return await this.prisma.worker.create({
        data: {
          organizationId,
          fullName: dto.fullName.trim(),
          documentNumber,
          phoneNumber: normalizedPhone,
          jobTitle: dto.jobTitle.trim(),
          area: this.trimToUndefined(dto.area),
          eppStatus: dto.eppStatus ?? EppComplianceStatus.PENDING,
          eppLastDeliveredAt: dto.eppLastDeliveredAt
            ? new Date(dto.eppLastDeliveredAt)
            : undefined,
          eppNotes: this.trimToUndefined(dto.eppNotes),
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'El teléfono o número de documento ya está registrado para otro trabajador',
        );
      }
      throw error;
    }
  }

  async update(organizationId: string, workerId: string, dto: UpdateWorkerDto) {
    const worker = await this.prisma.worker.findFirst({
      where: { id: workerId, organizationId },
    });
    if (!worker) {
      throw new NotFoundException('Trabajador no encontrado en esta empresa');
    }

    let normalizedPhone: string | undefined;
    if (dto.phoneNumber !== undefined) {
      normalizedPhone = this.normalizeAndValidatePhone(dto.phoneNumber);
      const existingPhone = await this.prisma.worker.findFirst({
        where: {
          phoneNumber: normalizedPhone,
          NOT: { id: workerId },
        },
      });
      if (existingPhone) {
        throw new ConflictException(
          'Este número de WhatsApp ya pertenece a otro trabajador',
        );
      }
    }

    if (dto.documentNumber !== undefined) {
      const existingDoc = await this.prisma.worker.findFirst({
        where: {
          organizationId,
          documentNumber: dto.documentNumber.trim(),
          NOT: { id: workerId },
        },
      });
      if (existingDoc) {
        throw new ConflictException(
          'Ya existe otro trabajador con ese número de documento en la empresa',
        );
      }
    }

    try {
      return await this.prisma.worker.update({
        where: { id: workerId },
        data: {
          ...(dto.fullName !== undefined
            ? { fullName: dto.fullName.trim() }
            : {}),
          ...(dto.documentNumber !== undefined
            ? { documentNumber: dto.documentNumber.trim() }
            : {}),
          ...(normalizedPhone !== undefined
            ? { phoneNumber: normalizedPhone }
            : {}),
          ...(dto.jobTitle !== undefined
            ? { jobTitle: dto.jobTitle.trim() }
            : {}),
          ...(dto.area !== undefined
            ? { area: this.trimNullable(dto.area) }
            : {}),
          ...(dto.eppStatus !== undefined ? { eppStatus: dto.eppStatus } : {}),
          ...(dto.eppLastDeliveredAt !== undefined
            ? {
                eppLastDeliveredAt:
                  dto.eppLastDeliveredAt === null
                    ? null
                    : new Date(dto.eppLastDeliveredAt),
              }
            : {}),
          ...(dto.eppNotes !== undefined
            ? { eppNotes: this.trimNullable(dto.eppNotes) }
            : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'El teléfono o número de documento ya está registrado para otro trabajador',
        );
      }
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException('Trabajador no encontrado en esta empresa');
      }
      throw error;
    }
  }

  async sendWhatsappReminder(
    organizationId: string,
    workerId: string,
    customMessage?: string,
  ) {
    const worker = await this.prisma.worker.findFirst({
      where: { id: workerId, organizationId },
      include: { organization: true },
    });

    if (!worker) {
      throw new NotFoundException('Trabajador no encontrado en esta empresa');
    }

    if (!worker.isActive) {
      throw new BadRequestException(
        'No se puede enviar recordatorio a un trabajador inactivo',
      );
    }

    const eppHint =
      worker.eppStatus === EppComplianceStatus.EXPIRED
        ? 'tu dotación de EPP registra vencimiento y requiere renovación inmediata'
        : worker.eppStatus === EppComplianceStatus.PENDING
          ? 'tienes pendiente validar o recibir tu dotación de EPP'
          : 'recuerda mantener al día el uso obligatorio de tus EPP y reportar cualquier condición insegura por este canal';

    const message =
      customMessage?.trim() ||
      [
        `Hola ${worker.fullName.split(' ')[0]}, recordatorio SG-SST de *${worker.organization.name}*:`,
        `Según nuestra matriz de seguridad, ${eppHint}.`,
        worker.eppNotes ? `Observación SST: ${worker.eppNotes}` : null,
        'Si identificas un peligro o necesitas reposición de EPP, responde con una foto o nota de voz.',
      ]
        .filter(Boolean)
        .join('\n');

    await this.whatsappService.sendTextMessage(worker.phoneNumber, message);

    const updated = await this.prisma.worker.update({
      where: { id: worker.id },
      data: { lastWhatsappReminderAt: new Date() },
      include: {
        _count: { select: { safetyReports: true } },
      },
    });

    return {
      sent: true,
      sentAt: updated.lastWhatsappReminderAt,
      messagePreview: message,
      worker: updated,
    };
  }

  async remove(organizationId: string, workerId: string) {
    const worker = await this.prisma.worker.findFirst({
      where: { id: workerId, organizationId },
      include: { _count: { select: { safetyReports: true } } },
    });
    if (!worker) {
      throw new NotFoundException('Trabajador no encontrado en esta empresa');
    }

    if (worker._count.safetyReports > 0) {
      return this.prisma.worker.update({
        where: { id: workerId },
        data: { isActive: false },
      });
    }

    return this.prisma.worker.delete({
      where: { id: workerId },
    });
  }

  private normalizeAndValidatePhone(rawPhone: string): string {
    const normalizedPhone = normalizeColombianPhone(rawPhone);
    if (!/^57\d{10}$/.test(normalizedPhone)) {
      throw new BadRequestException(
        'Número de teléfono WhatsApp inválido. Usa formato 573001234567 o 3001234567.',
      );
    }
    return normalizedPhone;
  }

  private trimToUndefined(value?: string | null): string | undefined {
    if (value === null || value === undefined) {
      return undefined;
    }
    return value.trim();
  }

  private trimNullable(value: string | null): string | null {
    return value === null ? null : value.trim();
  }
}
