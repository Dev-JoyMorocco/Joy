import { IsString, IsOptional, IsEnum, IsNotEmpty, IsIn } from 'class-validator';
import { STORE_COLORS } from '@joy/shared/types';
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

  // Badge colour. Restricted to the shared palette so Admin and Booking cannot
  // drift apart, and null is allowed to mean "derive it from the name".
  @IsOptional()
  @IsIn([...STORE_COLORS, null])
  color?: string | null;
}
