import { ArlRiskLevel } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  MinLength,
  ValidateIf,
} from 'class-validator';

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class UpdateOrganizationDto {
  @ValidateIf((_, value) => value !== undefined)
  @Transform(trimString)
  @IsString()
  @MinLength(2, { message: 'La razón social es obligatoria' })
  name?: string;

  @ValidateIf((_, value) => value !== undefined)
  @Transform(trimString)
  @IsString()
  @MinLength(5, { message: 'El NIT es obligatorio' })
  nit?: string;

  @Transform(trimString)
  @IsOptional()
  @IsString()
  economicActivity?: string | null;

  @Transform(trimString)
  @IsOptional()
  @IsString()
  arlName?: string | null;

  @IsOptional()
  @IsEnum(ArlRiskLevel)
  riskLevel?: ArlRiskLevel;

  @Transform(trimString)
  @IsOptional()
  @IsString()
  address?: string | null;

  @Transform(trimString)
  @IsOptional()
  @IsString()
  city?: string | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
