import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Order, OrderStatus } from './entities/order.entity';

@Injectable()
export class OrdersScheduler {
  private readonly logger = new Logger(OrdersScheduler.name);

  constructor(
    @InjectRepository(Order)
    private readonly ordersRepository: Repository<Order>,
  ) {}

  /**
   * Hourly reconciliation of status against tour date, in both directions:
   *   past date   + New/Updated/Completed → Processed
   *   future date + Processed             → Updated  (the date was moved forward)
   *
   * OrdersService.update() already applies the same rule the moment a tour date is
   * edited in the app. This sweep is the safety net for the paths that bypass it —
   * Shopify webhooks, the bulk sync, backfills — and for orders that simply age past
   * their date with nobody touching them. Hourly keeps the lag bounded; it's two
   * indexed UPDATEs that normally affect zero rows.
   *
   * Canceled is never touched: it is a terminal state set deliberately.
   */
  @Cron(CronExpression.EVERY_HOUR)
  async syncStatusWithTourDate() {
    // UTC day boundary — tourDate is a date-only column, so compare date strings.
    // (Deriving this from local midnight and then calling toISOString() would shift
    // the day by one on any server not running at UTC+0.)
    const todayStr = new Date().toISOString().split('T')[0];

    const expired = await this.ordersRepository
      .createQueryBuilder()
      .update(Order)
      .set({ status: OrderStatus.PROCESSED })
      .where('status IN (:...statuses)', {
        statuses: [OrderStatus.NEW, OrderStatus.UPDATED, OrderStatus.COMPLETED],
      })
      .andWhere('tourDate IS NOT NULL')
      .andWhere('tourDate < :today', { today: todayStr })
      .execute();

    if (expired.affected && expired.affected > 0) {
      this.logger.log(
        `[Scheduler] Auto-processed ${expired.affected} order(s) with past tour dates (before ${todayStr})`,
      );
    }

    // Reverse: a tour date pushed back into the future must not stay Processed.
    const revived = await this.ordersRepository
      .createQueryBuilder()
      .update(Order)
      .set({ status: OrderStatus.UPDATED })
      .where('status = :processed', { processed: OrderStatus.PROCESSED })
      .andWhere('tourDate IS NOT NULL')
      .andWhere('tourDate >= :today', { today: todayStr })
      .execute();

    if (revived.affected && revived.affected > 0) {
      this.logger.log(
        `[Scheduler] Reverted ${revived.affected} order(s) to Updated — tour date moved to ${todayStr} or later`,
      );
    }
  }
}
