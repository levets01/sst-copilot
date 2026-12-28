import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ReportManagementStatus,
  SafetyReportType,
  SafetyRiskLevel,
} from '@prisma/client';
import { IsString, Length, Matches } from 'class-validator';
import { Response } from 'express';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { OrganizationAccessGuard } from '../common/guards/organization-access.guard';
import { SimulateReportDto } from './dto/simulate-report.dto';
import { UpdateReportDto } from './dto/update-report.dto';
import { ReportsService } from './reports.service';

class VerifyOtpDto {
  @IsString()
  @Length(6, 6, { message: 'El código OTP debe tener exactamente 6 dígitos' })
  @Matches(/^\d{6}$/, {
    message: 'El código OTP debe contener únicamente 6 dígitos numéricos',
  })
  otpCode!: string;
}

@UseGuards(JwtAuthGuard, OrganizationAccessGuard)
@Controller('organizations/:organizationId/reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get()
  list(
    @Param('organizationId') organizationId: string,
    @Query('managementStatus') managementStatus?: ReportManagementStatus,
    @Query('riskLevel') riskLevel?: SafetyRiskLevel,
    @Query('reportType') reportType?: SafetyReportType,
    @Query('search') search?: string,
  ) {
    return this.reportsService.list(organizationId, {
      managementStatus,
      riskLevel,
      reportType,
      search,
    });
  }

  @Get('stats')
  stats(@Param('organizationId') organizationId: string) {
    return this.reportsService.getStats(organizationId);
  }

  @Get('export-zip')
  async exportZip(
    @Param('organizationId') organizationId: string,
    @Query('startDate') startDate: string | undefined,
    @Query('endDate') endDate: string | undefined,
    @Res() res: Response,
  ) {
    const { buffer, filename } = await this.reportsService.exportAuditZip(
      organizationId,
      startDate,
      endDate,
    );
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
    res.setHeader('Cache-Control', 'no-store');
    res.send(buffer);
  }

  @Post('simulate')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  simulate(
    @Param('organizationId') organizationId: string,
    @Body() dto: SimulateReportDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.reportsService.simulateIncomingReport(
      organizationId,
      dto,
      file,
    );
  }

  @Get(':reportId')
  findOne(
    @Param('organizationId') organizationId: string,
    @Param('reportId') reportId: string,
  ) {
    return this.reportsService.findOne(organizationId, reportId);
  }

  @Patch(':reportId')
  update(
    @Param('organizationId') organizationId: string,
    @Param('reportId') reportId: string,
    @Body() dto: UpdateReportDto,
  ) {
    return this.reportsService.update(organizationId, reportId, dto);
  }

  @Post(':reportId/verify-otp')
  verifyOtp(
    @Param('organizationId') organizationId: string,
    @Param('reportId') reportId: string,
    @Body() dto: VerifyOtpDto,
  ) {
    return this.reportsService.verifyOtp(organizationId, reportId, dto.otpCode);
  }

  @Get(':reportId/pdf')
  async downloadPdf(
    @Param('organizationId') organizationId: string,
    @Param('reportId') reportId: string,
    @Query('download') download: string | undefined,
    @Res() res: Response,
  ) {
    const { buffer, filename } = await this.reportsService.getPdfBuffer(
      organizationId,
      reportId,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `${download === '1' ? 'attachment' : 'inline'}; filename="${filename}"`,
    );
    res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
    res.setHeader('Cache-Control', 'no-store');
    res.send(buffer);
  }

  @Get(':reportId/media')
  async getMedia(
    @Param('organizationId') organizationId: string,
    @Param('reportId') reportId: string,
    @Res() res: Response,
  ) {
    const { buffer, contentType } = await this.reportsService.getMediaBuffer(
      organizationId,
      reportId,
    );
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.send(buffer);
  }
}
