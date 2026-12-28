import { ReportManagementStatus } from '@prisma/client';
import { IsEnum, IsOptional, IsString } from 'class-validator';

export class UpdateReportDto {
  @IsOptional()
  @IsEnum(ReportManagementStatus)
  managementStatus?: ReportManagementStatus;

  @IsOptional()
  @IsString()
  closureNotes?: string;
}
