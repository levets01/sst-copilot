import { EppComplianceStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateWorkerDto {
  @Transform(trimString)
  @IsString()
  @MinLength(3, { message: 'El nombre del trabajador es obligatorio' })
  fullName!: string;

  @Transform(trimString)
  @IsString()
  @MinLength(5, { message: 'El número de cédula es obligatorio' })
  documentNumber!: string;

  @Transform(trimString)
  @IsString()
  @MinLength(10, {
    message:
      'Ingresa un número de WhatsApp válido (ej. 3001234567 o 573001234567)',
  })
  phoneNumber!: string;

  @Transform(trimString)
  @IsString()
  @MinLength(2, { message: 'El cargo es obligatorio' })
  jobTitle!: string;

  @Transform(trimString)
  @IsOptional()
  @IsString()
  area?: string | null;

  @IsOptional()
  @IsEnum(EppComplianceStatus)
  eppStatus?: EppComplianceStatus;

  @IsOptional()
  @IsDateString()
  eppLastDeliveredAt?: string | null;

  @Transform(trimString)
  @IsOptional()
  @IsString()
  eppNotes?: string | null;
}
