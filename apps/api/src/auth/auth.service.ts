import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { OrganizationMemberRole, Prisma, UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../common/prisma/prisma.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async login(dto: LoginDto) {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    const validPassword = await bcrypt.compare(dto.password, user.passwordHash);
    if (!validPassword) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    return this.buildAuthResponse(user.id, user.email, user.fullName, user.role);
  }

  async register(dto: RegisterDto) {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const organizationName = dto.organizationName?.trim();
    const organizationNit = dto.organizationNit?.trim();

    if (Boolean(organizationName) !== Boolean(organizationNit)) {
      throw new BadRequestException(
        'Debes indicar el nombre y el NIT de la empresa inicial, o dejar ambos campos vacíos',
      );
    }

    const existing = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (existing) {
      throw new ConflictException(
        'Ya existe una cuenta registrada con este correo electrónico',
      );
    }

    if (organizationNit) {
      const existingOrg = await this.prisma.organization.findUnique({
        where: { nit: organizationNit },
      });
      if (existingOrg) {
        throw new ConflictException(
          'Ya existe una empresa registrada con este NIT',
        );
      }
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);

    try {
      const createdUser = await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email: normalizedEmail,
            passwordHash,
            fullName: dto.fullName.trim(),
            role: UserRole.CONSULTANT,
          },
        });

        if (organizationName && organizationNit) {
          const org = await tx.organization.create({
            data: {
              name: organizationName,
              nit: organizationNit,
            },
          });
          await tx.userOrganization.create({
            data: {
              userId: user.id,
              organizationId: org.id,
              role: OrganizationMemberRole.OWNER,
            },
          });
        }

        return user;
      });

      return this.buildAuthResponse(
        createdUser.id,
        createdUser.email,
        createdUser.fullName,
        createdUser.role,
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const target = Array.isArray(error.meta?.target)
          ? error.meta.target.join(',')
          : String(error.meta?.target ?? '');
        if (target.includes('nit')) {
          throw new ConflictException(
            'Ya existe una empresa registrada con este NIT',
          );
        }
        throw new ConflictException(
          'Ya existe una cuenta registrada con este correo electrónico',
        );
      }
      throw error;
    }
  }

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        isActive: true,
        organizations: {
          include: {
            organization: true,
          },
          orderBy: {
            organization: { name: 'asc' },
          },
        },
      },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Sesión inválida o usuario inactivo');
    }

    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      organizations: user.organizations
        .filter((item) => item.organization.isActive)
        .map((item) => ({
          ...item.organization,
          memberRole: item.role,
        })),
    };
  }

  private async buildAuthResponse(
    id: string,
    email: string,
    fullName: string,
    role: UserRole,
  ) {
    const accessToken = await this.jwtService.signAsync({
      sub: id,
      email,
    });
    const profile = await this.getProfile(id);

    return {
      accessToken,
      user: {
        id,
        email,
        fullName,
        role,
      },
      organizations: profile.organizations,
    };
  }
}
