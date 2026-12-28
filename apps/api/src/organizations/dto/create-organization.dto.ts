import { ArlRiskLevel } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString, MinLength } from 'class-validator';

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateOrganizationDto {
  @Transform(trimString)
  @IsString()
  @MinLength(2, { message: 'La razón social es obligatoria' })
  name!: string;

  @Transform(trimString)
  @IsString()
  @MinLength(5, { message: 'El NIT es obligatorio' })
  nit!: string;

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
}
