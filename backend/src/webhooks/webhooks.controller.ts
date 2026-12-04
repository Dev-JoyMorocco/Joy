import { Controller, Post, Body, Headers, UseGuards, HttpCode, Logger } from '@nestjs/common';
import { WebhooksService } from './webhooks.service';
import { ShopifyWebhookGuard } from './webhooks.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';

@Controller('webhooks/shopify')
export class WebhooksController {
  private readonly logger = new Logger(WebhooksController.name);

  constructor(private readonly webhooksService: WebhooksService) {}

  /**
   * Acknowledge first, process after.
   *
   * Shopify waits 5 seconds for a webhook response and re-delivers the order if
   * it does not get one. Processing calls back out to Shopify several times —
   * store locale, product metafields, itinerary — so it routinely passed that
   * limit, and the re-delivery arrived while the first run was still working,
   * before anything had been written. That is what filed bookings twice.
   *
   * Returning immediately removes the retry entirely. If background processing
   * then fails, the raw payload is in webhook_logs and the six-hourly sync
   * re-files anything missing.
   */
  private processInBackground(label: string, work: Promise<unknown>): void {
    work.catch((error) => {
      this.logger.error(`❌ ${label} failed after acknowledgement: ${error?.message}`, error?.stack);
    });
  }

  @Post('orders/create')
  @HttpCode(200)
  @UseGuards(ShopifyWebhookGuard)
  handleOrderCreate(
    @Body() payload: any,
    @Headers('x-shopify-shop-domain') shopDomain: string,
  ) {
    this.logger.log(`📩 Webhook received: orders/create from ${shopDomain}`);
    this.logger.log(`📦 Order ID: ${payload?.id}, Order #: ${payload?.name}`);

    this.processInBackground(
      `orders/create ${payload?.id}`,
      this.webhooksService.handleOrderCreate(payload, shopDomain),
    );

    return { success: true, message: 'Order accepted' };
  }

  @Post('orders/updated')
  @HttpCode(200)
  @UseGuards(ShopifyWebhookGuard)
  handleOrderUpdate(
    @Body() payload: any,
    @Headers('x-shopify-shop-domain') shopDomain: string,
  ) {
    this.logger.log(`📩 Webhook received: orders/updated from ${shopDomain}`);
    this.logger.log(`📦 Order ID: ${payload?.id}, Order #: ${payload?.name}`);

    this.processInBackground(
      `orders/updated ${payload?.id}`,
      this.webhooksService.handleOrderUpdate(payload, shopDomain),
    );

    return { success: true, message: 'Order accepted' };
  }

  @Post('backfill')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('Owner')
  @HttpCode(200)
  backfill() {
    return this.webhooksService.backfillOrders();
  }

  @Post('backfill-product-ids')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('Owner')
  @HttpCode(200)
  backfillProductIds() {
    return this.webhooksService.backfillProductIds();
  }

  @Post('backfill-line-item-properties')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('Owner')
  @HttpCode(200)
  backfillLineItemProperties() {
    return this.webhooksService.backfillLineItemProperties();
  }

  @Post('orders/cancelled')
  @HttpCode(200)
  @UseGuards(ShopifyWebhookGuard)
  async handleOrderCancel(
    @Body() payload: any,
    @Headers('x-shopify-shop-domain') shopDomain: string,
  ) {
    this.logger.log(`📩 Webhook received: orders/cancelled from ${shopDomain}`);
    this.logger.log(`📦 Order ID: ${payload?.id}, Order #: ${payload?.name}`);
    
    try {
      await this.webhooksService.handleOrderCancel(payload, shopDomain);
      this.logger.log('✅ Order cancelled successfully');
      return { success: true, message: 'Order cancelled successfully' };
    } catch (error) {
      this.logger.error(`❌ Error cancelling order: ${error.message}`);
      throw error;
    }
  }
}
