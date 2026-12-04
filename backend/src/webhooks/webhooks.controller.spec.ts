import { Test, TestingModule } from '@nestjs/testing';
import { WebhooksController } from './webhooks.controller';
import { WebhooksService } from './webhooks.service';
import { ShopifyWebhookGuard } from './webhooks.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';

/**
 * Shopify allows 5 seconds for a webhook response and re-delivers the order if
 * it does not get one. The re-delivery used to arrive while the first run was
 * still calling back out to Shopify, before anything had been written — which is
 * how bookings were filed twice.
 *
 * These tests pin the fix: the handler returns without waiting for processing,
 * and a failure after acknowledgement never turns into an error response (which
 * would make Shopify retry again).
 */
describe('WebhooksController — acknowledges before processing', () => {
  let controller: WebhooksController;
  let service: { handleOrderCreate: jest.Mock; handleOrderUpdate: jest.Mock };

  beforeEach(async () => {
    service = {
      handleOrderCreate: jest.fn().mockResolvedValue(undefined),
      handleOrderUpdate: jest.fn().mockResolvedValue(undefined),
    };

    // The guards are exercised by their own tests; here they are stubbed so the
    // controller can be built without a database.
    const module: TestingModule = await Test.createTestingModule({
      controllers: [WebhooksController],
      providers: [{ provide: WebhooksService, useValue: service }],
    })
      .overrideGuard(ShopifyWebhookGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<WebhooksController>(WebhooksController);
  });

  const payload = { id: 123456789, name: '#DS4493' };

  it('returns before processing has finished', async () => {
    let settle: () => void = () => undefined;
    service.handleOrderCreate.mockReturnValue(
      new Promise<void>((resolve) => {
        settle = resolve;
      }),
    );

    const response = controller.handleOrderCreate(payload, 'saharies.myshopify.com');

    // Processing is still in flight, yet we already have the response.
    expect(response).toEqual({ success: true, message: 'Order accepted' });
    expect(service.handleOrderCreate).toHaveBeenCalledWith(payload, 'saharies.myshopify.com');

    settle();
    await Promise.resolve();
  });

  it('still acknowledges when processing fails', async () => {
    const failure = new Error('Shopify API timed out');
    service.handleOrderCreate.mockRejectedValue(failure);
    const logged = jest
      .spyOn((controller as any).logger, 'error')
      .mockImplementation(() => undefined);

    const response = controller.handleOrderCreate(payload, 'saharies.myshopify.com');

    // A rejection must not surface as an HTTP error — that would make Shopify
    // retry, recreating the very race this change removes.
    expect(response).toEqual({ success: true, message: 'Order accepted' });

    await new Promise((r) => setImmediate(r));
    expect(logged).toHaveBeenCalled();
  });

  it('acknowledges order updates the same way', () => {
    const response = controller.handleOrderUpdate(payload, 'descubredesierto.myshopify.com');

    expect(response).toEqual({ success: true, message: 'Order accepted' });
    expect(service.handleOrderUpdate).toHaveBeenCalledWith(
      payload,
      'descubredesierto.myshopify.com',
    );
  });
});
