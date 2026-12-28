import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { OrganizationAccessGuard } from '../common/guards/organization-access.guard';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { UpdateOrganizationDto } from './dto/update-organization.dto';
import { OrganizationsService } from './organizations.service';

@UseGuards(JwtAuthGuard)
@Controller('organizations')
export class OrganizationsController {
  constructor(private readonly organizationsService: OrganizationsService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.organizationsService.listForUser(user.id);
  }

  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateOrganizationDto,
  ) {
    return this.organizationsService.create(user.id, dto);
  }

  @UseGuards(OrganizationAccessGuard)
  @Get(':organizationId')
  findOne(@Param('organizationId') organizationId: string) {
    return this.organizationsService.findOne(organizationId);
  }

  @UseGuards(OrganizationAccessGuard)
  @Patch(':organizationId')
  update(
    @Param('organizationId') organizationId: string,
    @Body() dto: UpdateOrganizationDto,
  ) {
    return this.organizationsService.update(organizationId, dto);
  }

  @UseGuards(OrganizationAccessGuard)
  @Delete(':organizationId')
  deactivate(@Param('organizationId') organizationId: string) {
    return this.organizationsService.deactivate(organizationId);
  }

  @UseGuards(OrganizationAccessGuard)
  @Post(':organizationId/logo')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 2 * 1024 * 1024 },
    }),
  )
  uploadLogo(
    @Param('organizationId') organizationId: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.organizationsService.uploadLogo(organizationId, file);
  }

  @UseGuards(OrganizationAccessGuard)
  @Get(':organizationId/logo')
  async getLogo(
    @Param('organizationId') organizationId: string,
    @Res() res: Response,
  ) {
    const { buffer, contentType } =
      await this.organizationsService.getLogoBuffer(organizationId);
    res.setHeader('Content-Type', contentType);
    res.setHeader(
      'Content-Disposition',
      `inline; filename="logo.${contentType === 'image/png' ? 'png' : 'jpg'}"`,
    );
    res.send(buffer);
  }
}
