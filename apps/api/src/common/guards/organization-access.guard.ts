import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { OrganizationMemberRole } from '@prisma/client';
import { AuthenticatedUser } from '../decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';

export interface OrganizationRequest {
  user?: AuthenticatedUser;
  params: { organizationId?: string };
  organizationRole?: OrganizationMemberRole;
}

@Injectable()
export class OrganizationAccessGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<OrganizationRequest>();
    const user = request.user;
    const organizationId = request.params?.organizationId;

    if (!user) {
      throw new ForbiddenException('Usuario no autenticado');
    }

    if (!organizationId || !this.isUuid(organizationId)) {
      throw new BadRequestException('Identificador de empresa inválido');
    }

    const membership = await this.prisma.userOrganization.findUnique({
      where: {
        userId_organizationId: {
          userId: user.id,
          organizationId,
        },
      },
      include: {
        organization: {
          select: { id: true, isActive: true },
        },
      },
    });

    if (!membership || !membership.organization.isActive) {
      throw new ForbiddenException(
        'No tienes acceso autorizado a esta empresa o se encuentra inactiva',
      );
    }

    request.organizationRole = membership.role;
    return true;
  }

  private isUuid(value: string): boolean {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    );
  }
}
