import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsOptional,
  IsString,
  MinLength,
  ValidateIf,
} from 'class-validator';

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

const isDefined = (_: unknown, value: unknown) => value !== undefined;

export class RegisterDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail({}, { message: 'Ingresa un correo electrónico válido' })
  email!: string;

  @IsString()
  @MinLength(6, { message: 'La contraseña debe tener al menos 6 caracteres' })
  password!: string;

  @Transform(trimString)
  @IsString()
  @MinLength(3, { message: 'El nombre completo es obligatorio' })
  fullName!: string;

  @ValidateIf(isDefined)
  @Transform(trimString)
  @IsString()
  @MinLength(2, {
    message: 'El nombre de la empresa debe tener al menos 2 caracteres',
  })
  organizationName?: string;

  @ValidateIf(isDefined)
  @Transform(trimString)
  @IsString()
  @MinLength(5, { message: 'El NIT debe tener al menos 5 caracteres' })
  organizationNit?: string;
}
