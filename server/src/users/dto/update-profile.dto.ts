import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsOptional, IsString, IsBoolean, IsInt, IsArray, ArrayMaxSize,
  MaxLength, Min, Max, Matches,
} from 'class-validator';

/**
 * DTO pour PATCH /users/me — tous les champs sont optionnels.
 * Validation stricte pour éviter d'injecter du XSS dans les pages publiques
 * (avatar/banner data-URL acceptés mais bornés à ~2 Mo via MaxLength).
 */
export class UpdateProfileDto {
  @ApiPropertyOptional({ description: 'Nom affiché publiquement (fallback = username)' })
  @IsOptional() @IsString() @MaxLength(40)
  displayName?: string;

  @ApiPropertyOptional({ description: 'URL ou data-URL base64 de l\'avatar' })
  @IsOptional() @IsString() @MaxLength(2_500_000)
  avatarUrl?: string;

  @ApiPropertyOptional({ description: 'URL ou data-URL base64 de la bannière' })
  @IsOptional() @IsString() @MaxLength(2_500_000)
  bannerUrl?: string;

  @ApiPropertyOptional({ description: 'Bio courte (280 caractères max)' })
  @IsOptional() @IsString() @MaxLength(280)
  bio?: string;

  @ApiPropertyOptional({ description: 'Couleur d\'accent au format hex #RRGGBB' })
  @IsOptional() @IsString()
  @Matches(/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/, { message: 'accentColor doit être un hex #RRGGBB(AA)' })
  accentColor?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80)
  location?: string;

  @ApiPropertyOptional({ description: 'Année de naissance (ex. 1995)' })
  @IsOptional() @IsInt() @Min(1900) @Max(new Date().getFullYear())
  birthYear?: number;

  @ApiPropertyOptional({ description: 'Profil visible publiquement' })
  @IsOptional() @IsBoolean()
  isPublic?: boolean;

  @ApiPropertyOptional({ description: 'Top 10 personnel — IDs IGDB ordonnés (max 10)', type: [Number] })
  @IsOptional() @IsArray() @ArrayMaxSize(10)
  pinnedGameIds?: number[];

  // ─── Contacts sociaux (Phase E) ──────────────────────────────────────────
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100)
  discordTag?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100)
  twitterUrl?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100)
  twitchUrl?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100)
  steamUrl?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(50)
  psnId?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(50)
  xboxGamertag?: string;
}
