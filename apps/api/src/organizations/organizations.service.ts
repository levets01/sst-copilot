import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OrganizationMemberRole, Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { StorageService } from '../common/storage/storage.service';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { UpdateOrganizationDto } from './dto/update-organization.dto';

@Injectable()
export class OrganizationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storageService: StorageService,
  ) {}

  async listForUser(userId: string) {
    const memberships = await this.prisma.userOrganization.findMany({
      where: {
        userId,
        organization: { isActive: true },
      },
      include: {
        organization: {
          include: {
            _count: {
              select: {
                workers: true,
                safetyReports: true,
              },
            },
          },
        },
      },
      orderBy: {
        organization: { name: 'asc' },
      },
    });

    return memberships.map((item) => ({
      ...item.organization,
      memberRole: item.role,
    }));
  }

  async findOne(organizationId: string) {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      include: {
        _count: {
          select: {
            workers: true,
            safetyReports: true,
          },
        },
      },
    });

    if (!org) {
      throw new NotFoundException('Empresa no encontrada');
    }

    return org;
  }

  async create(userId: string, dto: CreateOrganizationDto) {
    const normalizedNit = dto.nit.trim();
    const existing = await this.prisma.organization.findUnique({
      where: { nit: normalizedNit },
    });

    if (existing) {
      throw new ConflictException(
        'Ya existe una empresa registrada con este NIT',
      );
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const organization = await tx.organization.create({
          data: {
            name: dto.name.trim(),
            nit: normalizedNit,
            economicActivity: this.trimToUndefined(dto.economicActivity),
            arlName: this.trimToUndefined(dto.arlName),
            riskLevel: dto.riskLevel,
            address: this.trimToUndefined(dto.address),
            city: this.trimToUndefined(dto.city),
          },
        });

        await tx.userOrganization.create({
          data: {
            userId,
            organizationId: organization.id,
            role: OrganizationMemberRole.OWNER,
          },
        });

        return organization;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Ya existe una empresa registrada con este NIT',
        );
      }
      throw error;
    }
  }

  async update(organizationId: string, dto: UpdateOrganizationDto) {
    const current = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { id: true },
    });
    if (!current) {
      throw new NotFoundException('Empresa no encontrada');
    }

    if (dto.nit !== undefined) {
      const existing = await this.prisma.organization.findFirst({
        where: {
          nit: dto.nit.trim(),
          NOT: { id: organizationId },
        },
      });
      if (existing) {
        throw new ConflictException('Ya existe otra empresa con ese NIT');
      }
    }

    try {
      return await this.prisma.organization.update({
        where: { id: organizationId },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.nit !== undefined ? { nit: dto.nit.trim() } : {}),
          ...(dto.economicActivity !== undefined
            ? { economicActivity: this.trimNullable(dto.economicActivity) }
            : {}),
          ...(dto.arlName !== undefined
            ? { arlName: this.trimNullable(dto.arlName) }
            : {}),
          ...(dto.riskLevel !== undefined ? { riskLevel: dto.riskLevel } : {}),
          ...(dto.address !== undefined
            ? { address: this.trimNullable(dto.address) }
            : {}),
          ...(dto.city !== undefined
            ? { city: this.trimNullable(dto.city) }
            : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Ya existe otra empresa con ese NIT');
      }
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException('Empresa no encontrada');
      }
      throw error;
    }
  }

  async deactivate(organizationId: string) {
    await this.findOne(organizationId);
    return this.prisma.organization.update({
      where: { id: organizationId },
      data: { isActive: false },
      include: {
        _count: {
          select: {
            workers: true,
            safetyReports: true,
          },
        },
      },
    });
  }

  async uploadLogo(organizationId: string, file: Express.Multer.File) {
    if (!file?.buffer?.length) {
      throw new BadRequestException('Debes adjuntar una imagen de logo');
    }

    const allowed = ['image/png', 'image/jpeg', 'image/jpg'];
    if (!allowed.includes(file.mimetype)) {
      throw new BadRequestException(
        'Formato de logo no soportado. Usa PNG o JPG.',
      );
    }

    await this.findOne(organizationId);

    const ext = file.mimetype === 'image/png' ? 'png' : 'jpg';
    const key = `organizations/${organizationId}/logo.${ext}`;
    await this.storageService.saveBuffer(key, file.buffer, file.mimetype);

    return this.prisma.organization.update({
      where: { id: organizationId },
      data: { logoKey: key },
    });
  }

  async getLogoBuffer(
    organizationId: string,
  ): Promise<{ buffer: Buffer; contentType: string }> {
    const org = await this.findOne(organizationId);
    if (!org.logoKey) {
      throw new NotFoundException('La empresa aún no tiene un logo cargado');
    }
    const buffer = await this.storageService.getBuffer(org.logoKey);
    const contentType = org.logoKey.endsWith('.png')
      ? 'image/png'
      : 'image/jpeg';
    return { buffer, contentType };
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
