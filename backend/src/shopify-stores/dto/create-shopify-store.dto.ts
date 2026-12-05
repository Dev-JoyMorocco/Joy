import { IsString, IsOptional, IsEnum, IsNotEmpty, Validate } from 'class-validator';
import { Transform } from 'class-transformer';
import { IsStoreColorConstraint, normalizeStoreColor } from './store-colors.validator';
import { StoreStatus } from '../entities/shopify-store.entity';

export class CreateShopifyStoreDto {
  @IsString()
  @IsNotEmpty()
  internalName: string;

  @IsString()
  @IsNotEmpty()
  shopifyDomain: string;

  @IsString()
  @IsNotEmpty()
  accessToken: string;

  @IsString()
  @IsOptional()
  apiVersion?: string;

  @IsEnum(StoreStatus)
  @IsOptional()
  status?: StoreStatus;

  // 🔑 Webhook secret
  @IsString()
  @IsOptional()
  webhookSecret?: string;

  // Badge colour, as '#rrggbb'. Normalised on the way in so '#ABC', 'abcdef'
  // and a legacy palette name all land in the column the same way, and so the
  // apps never have to guess at the format. Null means "derive it from the
  // store name", which is what a store with no colour set has always done.
  @IsOptional()
  @Validate(IsStoreColorConstraint)
  @Transform(({ value }) => normalizeStoreColor(value))
  color?: string | null;
}
