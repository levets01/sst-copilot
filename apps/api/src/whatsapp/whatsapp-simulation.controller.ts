import {
  Body,
  Controller,
  Param,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { OrganizationAccessGuard } from '../common/guards/organization-access.guard';
import { SimulateWhatsappReportDto } from './dto/simulate-whatsapp-report.dto';
import { WhatsappSimulationService } from './whatsapp-simulation.service';

@UseGuards(JwtAuthGuard, OrganizationAccessGuard)
@Controller('organizations/:organizationId/whatsapp')
export class WhatsappSimulationController {
  constructor(
    private readonly whatsappSimulationService: WhatsappSimulationService,
  ) {}

  @Post('simulate')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  simulate(
    @Param('organizationId') organizationId: string,
    @Body() dto: SimulateWhatsappReportDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.whatsappSimulationService.simulateIncomingReport(
      organizationId,
      dto,
      file,
    );
  }
}
