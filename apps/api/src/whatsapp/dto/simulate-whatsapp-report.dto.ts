import { IsOptional, IsString, IsUUID } from 'class-validator';

export class SimulateWhatsappReportDto {
  @IsUUID('4', { message: 'Selecciona un trabajador válido' })
  workerId!: string;

  @IsOptional()
  @IsString()
  text?: string;
}
