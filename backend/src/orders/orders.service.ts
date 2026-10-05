import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Order, OrderStatus } from './entities/order.entity'; // ⭐ Import OrderStatus enum
import { OrderHistory, OrderHistoryType } from './entities/order-history.entity'; // ⭐ Add this
import { CreateOrderDto } from './dto/create-order.dto';
import { UpdateOrderDto } from './dto/update-order.dto';
import { TourMappingsService } from '../tour-mappings/tour-mappings.service';
import { RoomTypeRulesService } from '../room-type-rules/room-type-rules.service';
import { NotificationsService } from '../notifications/notifications.service';
import { EventsGateway } from '../events/events.gateway';

/**
 * Normalises a tour date to a 'YYYY-MM-DD' string for comparison.
 * Postgres `date` columns come back as strings even though the entity types them as
 * Date, and the DTO sends strings — so both shapes have to be handled.
 */
function toDateOnly(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === 'string') return value.slice(0, 10);
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return null;
}

// Allowed sort fields whitelist (security: prevent SQL injection)
const ALLOWED_SORT_FIELDS = [
  'shopifyCreatedAt',
  'tourDate',
  'customerName',
  'status',
  'createdAt',
  'updatedAt',
  'pax',
  'lineItemPrice',
];

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    @InjectRepository(Order)
    private ordersRepository: Repository<Order>,
    @InjectRepository(OrderHistory)
    private historyRepository: Repository<OrderHistory>,
    private tourMappingsService: TourMappingsService,
    private roomTypeRulesService: RoomTypeRulesService,
    private notificationsService: NotificationsService,
    private eventsGateway: EventsGateway,
  ) {}

  async create(createOrderDto: CreateOrderDto): Promise<Order> {
    const order = this.ordersRepository.create(createOrderDto);
    
    // Resolve tourMappingId → populate tourCode, shopifyProductId, tourTitle
    if (createOrderDto.tourMappingId) {
      try {
        const mapping = await this.tourMappingsService.findOne(createOrderDto.tourMappingId);
        order.tourMappingId = mapping.id;
        order.tourCode = mapping.tourCode ?? order.tourCode;
        order.shopifyProductId = mapping.shopifyProductId ?? order.shopifyProductId;
        order.tourTitle = mapping.productTitle ?? order.tourTitle ?? mapping.tourCode ?? 'Unknown Tour';
      } catch (error) {
        this.logger.warn(`Failed to resolve tourMappingId on create: ${error.message}`);
      }
    } else if (order.storeId && !order.tourCode) {
      // Auto-assign tour code from mapping using Shopify product ID (webhook path)
      try {
        const mapping = order.shopifyProductId
          ? await this.tourMappingsService.findByStoreAndProductId(order.storeId, order.shopifyProductId)
          : null;

        if (mapping) {
          order.tourCode = mapping.tourCode ?? order.tourCode;
          order.tourMappingId = mapping.id;
        }
      } catch (error) {
        this.logger.warn(`Failed to auto-assign tour code: ${error.message}`);
      }
    }
    
    // ⭐ NEW: Auto-assign room type if not provided
    if (!order.roomType && order.campType && order.pax) {
      try {
        this.logger.debug(`Auto-assigning room type for campType="${order.campType}", pax=${order.pax}`);
        
        const matchingRule = await this.roomTypeRulesService.findMatchingRule(
          order.campType,
          order.pax,
        );
        
        if (matchingRule) {
          order.roomType = matchingRule.defaultRoomType;
          this.logger.debug(`Auto-assigned room type: "${order.roomType}" (rule: ${matchingRule.paxMin}-${matchingRule.paxMax} PAX)`);
        } else {
          this.logger.warn(`No matching room rule found for campType="${order.campType}", pax=${order.pax}`);
        }
      } catch (error) {
        this.logger.warn(`Failed to auto-assign room type: ${error?.message}`);
      }
    }
    
    const saved = await this.ordersRepository.save(order);

    // Notify Owner, Admin, Travel Agent about the new order
    this.notificationsService
      .notifyNewOrder(saved.id, saved.shopifyOrderNumber, saved.storeId)
      .catch((err) => this.logger.warn(`Push notification failed for order ${saved.shopifyOrderNumber}: ${err.message}`));

    return saved;
  }

  async findAll(
    params: {
      page: number;
      pageSize: number;
      storeId?: string;
      status?: string;
      shopifyOrderId?: string;
      tourType?: string;
      transport?: string;
      startDate?: string;
      endDate?: string;
      customerName?: string;
      search?: string;
      sortBy?: string;
      sortOrder?: 'ASC' | 'DESC';
    },
    user?: any,
  ) {
    const query = this.ordersRepository.createQueryBuilder('order');

    // Filter by accessible stores for TravelAgent
    if (user?.role === 'Travel Agent') {
      if (!user.accessibleShopifyStores || user.accessibleShopifyStores.length === 0) {
        return { orders: [], total: 0, totalPages: 0, page: params.page, pageSize: params.pageSize };
      }
      query.andWhere('order.storeId IN (:...stores)', { stores: user.accessibleShopifyStores });
    }

    // Driver: see ALL orders assigned to their transport, from last month onward (any status)
    if (user?.role === 'Driver') {
      if (!user.assignedTransportCode) {
        return { orders: [], total: 0, totalPages: 0, page: params.page, pageSize: params.pageSize };
      }
      const oneMonthAgo = new Date();
      oneMonthAgo.setMonth(oneMonthAgo.getMonth() - 1);
      const oneMonthAgoStr = oneMonthAgo.toISOString().split('T')[0];
      query.andWhere('order.transport = :driverTransport', { driverTransport: user.assignedTransportCode });
      query.andWhere('order.tourDate >= :driverStartDate', { driverStartDate: oneMonthAgoStr });
    }

    // ⭐ FIX: Only add filters if value is truthy and not "undefined" string
    if (params.storeId && params.storeId !== 'undefined') {
      query.andWhere('order.storeId = :storeId', {
        storeId: params.storeId,
      });
    }

    if (params.status && params.status !== 'undefined') {
      query.andWhere('order.status = :status', {
        status: params.status,
      });
    }

    if (params.shopifyOrderId && params.shopifyOrderId !== 'undefined') {
      query.andWhere('order.shopifyOrderId = :shopifyOrderId', {
        shopifyOrderId: params.shopifyOrderId,
      });
    }

    if (params.tourType && params.tourType !== 'undefined') {
      query.andWhere('order.tourType = :tourType', {
        tourType: params.tourType,
      });
    }

    if (params.transport && params.transport !== 'undefined') {
      query.andWhere('order.transport = :transport', {
        transport: params.transport,
      });
    }

    if (params.startDate && params.startDate !== 'undefined') {
      query.andWhere('order.tourDate >= :startDate', {
        startDate: params.startDate,
      });
    }

    if (params.endDate && params.endDate !== 'undefined') {
      query.andWhere('order.tourDate <= :endDate', {
        endDate: params.endDate,
      });
    }

    if (params.customerName && params.customerName !== 'undefined') {
      query.andWhere('LOWER(order.customerName) LIKE LOWER(:customerName)', {
        customerName: `%${params.customerName}%`,
      });
    }

    if (params.search && params.search !== 'undefined') {
      // Each whitespace-separated term must match at least one searchable field,
      // so "john casablanca" finds a John whose pickup is in Casablanca. Terms are
      // AND-ed (narrowing), fields are OR-ed (broad). % and _ are escaped so a
      // literal underscore in an email doesn't act as a wildcard.
      const SEARCH_FIELDS = [
        'order.customerName',
        'order.customerEmail',
        'order.customerPhone',
        'order.shopifyOrderNumber',
        'order.tourTitle',
        'order.tourCode',
        'order.pickupLocation',
      ];
      const terms = params.search
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 6); // cap so a pasted paragraph can't build a monster query

      terms.forEach((term, i) => {
        const key = `search${i}`;
        const escaped = term.replace(/[\\%_]/g, (c) => `\\${c}`);
        const clause = SEARCH_FIELDS
          .map((f) => `LOWER(${f}) LIKE LOWER(:${key}) ESCAPE '\\'`)
          .join(' OR ');
        query.andWhere(`(${clause})`, { [key]: `%${escaped}%` });
      });
    }

    const hasDateFilter =
      (params.startDate && params.startDate !== 'undefined') ||
      (params.endDate && params.endDate !== 'undefined');

    const sortBy =
      params.sortBy && ALLOWED_SORT_FIELDS.includes(params.sortBy)
        ? params.sortBy
        : hasDateFilter
          ? 'tourDate'
          : 'shopifyCreatedAt';

    const sortOrder =
      params.sortOrder
        ? params.sortOrder === 'ASC'
          ? 'ASC'
          : 'DESC'
        : hasDateFilter
          ? 'ASC'
          : 'DESC';

    query
      .orderBy(`order.${sortBy}`, sortOrder)
      .addOrderBy('order.createdAt', 'DESC')
      .addOrderBy('order.lineItemIndex', 'ASC')
      .skip((params.page - 1) * params.pageSize)
      .take(params.pageSize);

    const [orders, total] = await query.getManyAndCount();

    return {
      orders,
      total,
      totalPages: Math.ceil(total / params.pageSize),
      page: params.page,
      pageSize: params.pageSize,
    };
  }

  async findOne(id: string, user?: any): Promise<Order> {
    // ⭐ Validate UUID format
    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (!uuidRegex.test(id)) {
      throw new BadRequestException(
        `Invalid order ID format. Expected UUID, got: ${id}`,
      );
    }

    const order = await this.ordersRepository.findOne({ where: { id }, relations: ['tourMapping'] });

    if (!order) {
      throw new NotFoundException(`Order with ID ${id} not found`);
    }

    if (user?.role === 'Travel Agent') {
      if (!user.accessibleShopifyStores || !user.accessibleShopifyStores.includes(order.storeId)) {
        throw new ForbiddenException(`You don't have access to orders from store ${order.storeId}`);
      }
    }

    if (user?.role === 'Driver') {
      if (!user.assignedTransportCode || order.transport !== user.assignedTransportCode) {
        throw new ForbiddenException(`You don't have access to this order`);
      }
    }

    return order;
  }

  /**
   * The tour date drives the Processed status, in both directions:
   *   past date   + New/Updated/Completed → Processed
   *   future date + Processed             → Updated (the date was just moved forward)
   *
   * Canceled is terminal and never touched. Returns null when no change is needed.
   * OrdersScheduler applies the same rule hourly for orders changed outside this path.
   */
  private resolveStatusForTourDate(
    status: OrderStatus,
    tourDate: string | null,
  ): OrderStatus | null {
    if (!tourDate || status === OrderStatus.CANCELED) return null;

    // UTC day boundary, matching OrdersScheduler. Date-only strings compare correctly
    // with <, so no Date parsing is involved.
    const today = new Date().toISOString().split('T')[0];
    const isPast = tourDate < today;

    if (isPast && status !== OrderStatus.PROCESSED) return OrderStatus.PROCESSED;
    if (!isPast && status === OrderStatus.PROCESSED) return OrderStatus.UPDATED;
    return null;
  }

  async update(
    id: string,
    updateOrderDto: UpdateOrderDto,
    userId?: string,
  ): Promise<Order> {
    const order = await this.findOne(id);

    // ⭐ NEW: Auto-change status from "New" to "Updated" on any edit
    if (order.status === OrderStatus.NEW && Object.keys(updateOrderDto).length > 0) {
      // Only auto-change if the update is NOT just setting status to something else
      if (!updateOrderDto.status || updateOrderDto.status === OrderStatus.NEW) {
        updateOrderDto.status = OrderStatus.UPDATED;
        this.logger.debug(`Auto-changing status New → Updated for order ${order.shopifyOrderNumber}`);
      }
    }

    // Keep status in sync the moment the tour date moves across today's boundary,
    // rather than waiting for the hourly scheduler to notice. Applied before the
    // change-tracking below so it lands in the order history like any other edit.
    if (updateOrderDto.tourDate !== undefined) {
      const newTourDate = toDateOnly(updateOrderDto.tourDate);
      if (newTourDate !== toDateOnly(order.tourDate)) {
        const resolved = this.resolveStatusForTourDate(
          (updateOrderDto.status ?? order.status) as OrderStatus,
          newTourDate,
        );
        if (resolved) {
          this.logger.debug(
            `Tour date moved to ${newTourDate} — status ${updateOrderDto.status ?? order.status} → ${resolved} for order ${order.shopifyOrderNumber}`,
          );
          updateOrderDto.status = resolved;
        }
      }
    }

    // Track what changed
    const changes: Array<{
      field: string;
      oldValue: any;
      newValue: any;
    }> = [];

    // Check each field for changes
    // Resolve tourMappingId → populate tourCode, shopifyProductId, tourTitle
    if (updateOrderDto.tourMappingId !== undefined) {
      if (updateOrderDto.tourMappingId) {
        try {
          const mapping = await this.tourMappingsService.findOne(updateOrderDto.tourMappingId);
          updateOrderDto.tourCode = mapping.tourCode ?? undefined;
          updateOrderDto.shopifyProductId = mapping.shopifyProductId ?? undefined;
          updateOrderDto.tourTitle = mapping.productTitle ?? mapping.tourCode ?? undefined;
        } catch (error) {
          this.logger.warn(`Failed to resolve tourMappingId on update: ${error.message}`);
        }
      } else {
        // Explicit null clears the FK but keeps existing tourCode/tourTitle
        updateOrderDto.tourMappingId = null;
      }
    }

    const fieldsToTrack = [
      'status',
      'customerName',
      'customerPhone',
      'customerEmail',
      'tourDate',
      'tourHour',
      'pax',
      'tourType',
      'tourMappingId',
      'tourCode',
      'campType',
      'roomType',
      'pickupLocation',
      'accommodationName',
      'transport',
      'note',
      'driverId',
      'driverNotes',
    ];

    for (const field of fieldsToTrack) {
      if (
        updateOrderDto[field] !== undefined &&
        order[field] !== updateOrderDto[field]
      ) {
        changes.push({
          field,
          oldValue: order[field],
          newValue: updateOrderDto[field],
        });
      }
    }

    // Apply updates
    Object.assign(order, updateOrderDto);

    // Track driver-visible state via driverPendingChanges:
    // - New assignment  → set [{field:'_assignment', newValue: transportCode}]
    // - Transport removed → clear to null
    // - Field changes on assigned order → strip _assignment marker, append field diffs
    const DRIVER_RELEVANT_FIELDS = ['tourDate', 'tourHour', 'pax', 'campType', 'roomType', 'pickupLocation', 'accommodationName', 'note'];
    const transportChanged = changes.some(c => c.field === 'transport');
    const driverRelevantChanges = changes.filter(c => DRIVER_RELEVANT_FIELDS.includes(c.field));
    if (transportChanged && order.transport) {
      order.driverPendingChanges = [{
        field: '_assignment',
        oldValue: '',
        newValue: order.transport,
        changedAt: new Date().toISOString(),
      }];
    } else if (transportChanged && !order.transport) {
      order.driverPendingChanges = null;
    } else if (order.transport && driverRelevantChanges.length > 0) {
      const existing = (order.driverPendingChanges ?? []).filter(c => c.field !== '_assignment');
      order.driverPendingChanges = [
        ...existing,
        ...driverRelevantChanges.map(c => ({
          field: c.field,
          oldValue: String(c.oldValue ?? ''),
          newValue: String(c.newValue ?? ''),
          changedAt: new Date().toISOString(),
        })),
      ];
    }

    const savedOrder = await this.ordersRepository.save(order);

    // Create history entries
    for (const change of changes) {
      if (change.field === 'status') {
        // Status change
        await this.historyRepository.save({
          orderId: order.id,
          type: OrderHistoryType.STATUS_CHANGE,
          userId,
          oldStatus: change.oldValue,
          newStatus: change.newValue,
        });
      } else if (change.field === 'driverId') {
        // Driver assignment/unassignment
        if (change.newValue && !change.oldValue) {
          // Assigned
          await this.historyRepository.save({
            orderId: order.id,
            type: OrderHistoryType.DRIVER_ASSIGNED,
            userId,
            driverId: change.newValue,
          });
        } else if (!change.newValue && change.oldValue) {
          // Unassigned
          await this.historyRepository.save({
            orderId: order.id,
            type: OrderHistoryType.DRIVER_UNASSIGNED,
            userId,
            driverId: change.oldValue,
          });
        } else {
          // Changed
          await this.historyRepository.save({
            orderId: order.id,
            type: OrderHistoryType.FIELD_UPDATED,
            userId,
            fieldName: 'driverId',
            oldValue: String(change.oldValue || ''),
            newValue: String(change.newValue || ''),
          });
        }
      } else {
        // Regular field update
        await this.historyRepository.save({
          orderId: order.id,
          type: OrderHistoryType.FIELD_UPDATED,
          userId,
          fieldName: change.field,
          oldValue: String(change.oldValue || ''),
          newValue: String(change.newValue || ''),
        });
      }
    }

    // Notify driver when transport is assigned/changed only (not for unassign, not for field updates)
    const relevantChanges = changes.filter(c => c.field !== 'driverId');
    const transportChange = changes.find(c => c.field === 'transport');

    this.logger.log(
      `Order ${savedOrder.shopifyOrderNumber}: transport="${savedOrder.transport}" transportChanged=${transportChanged} changes=[${relevantChanges.map(c => c.field).join(',')}]`,
    );

    if (savedOrder.transport && transportChanged) {
      // Transport assigned or changed to a new code — notify new driver
      this.notificationsService
        .notifyDriverTourReady(savedOrder.id, savedOrder.shopifyOrderNumber, savedOrder.transport!, savedOrder.tourDate)
        .catch((err) => this.logger.warn(`Driver assignment notif failed [${savedOrder.shopifyOrderNumber}]: ${err.message}`));
    } else if (savedOrder.transport && relevantChanges.length > 0) {
      // Field changed on already-assigned order — push update details to driver
      this.notificationsService
        .notifyDriverTourUpdated(savedOrder.id, savedOrder.shopifyOrderNumber, savedOrder.transport!, relevantChanges)
        .catch((err) => this.logger.warn(`Driver update notif failed [${savedOrder.shopifyOrderNumber}]: ${err.message}`));
    }

    // Broadcast to all connected clients so their orders lists refresh immediately
    this.eventsGateway.emitOrdersUpdated(savedOrder.storeId);

    return savedOrder;
  }

  async remove(id: string): Promise<void> {
    const order = await this.findOne(id);
    await this.ordersRepository.remove(order);
  }

  // ⭐ NEW: Add note to order
  async addNote(
    orderId: string,
    note: string,
    userId: string,
  ): Promise<OrderHistory> {
    const order = await this.findOne(orderId);

    const historyEntry = this.historyRepository.create({
      orderId: order.id,
      type: OrderHistoryType.NOTE_ADDED,
      userId,
      note,
    });

    return await this.historyRepository.save(historyEntry);
  }

  // ⭐ NEW: Get order history
  async getHistory(orderId: string): Promise<OrderHistory[]> {
    const order = await this.findOne(orderId);

    return await this.historyRepository.find({
      where: { orderId: order.id },
      relations: ['user'],
      order: { createdAt: 'DESC' },
    });
  }

  async driverConfirm(id: string, userId: string): Promise<Order> {
    const order = await this.findOne(id);

    const allPending = order.driverPendingChanges ?? [];
    // Strip internal _assignment marker — only real field changes belong in history
    const fieldChanges = allPending.filter(c => c.field !== '_assignment');
    const wasNewAssignment = allPending.some(c => c.field === '_assignment') && fieldChanges.length === 0;

    order.driverPendingChanges = null;

    // Set status based on whether tour date has passed
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tourDate = order.tourDate ? new Date(order.tourDate + 'T00:00:00') : null;
    order.status = (tourDate && tourDate < today) ? OrderStatus.PROCESSED : OrderStatus.COMPLETED;

    const savedOrder = await this.ordersRepository.save(order);

    await this.historyRepository.save({
      orderId: order.id,
      type: OrderHistoryType.DRIVER_CONFIRMED,
      userId,
      metadata: {
        confirmedChanges: fieldChanges,
        confirmedType: wasNewAssignment ? 'new_assignment' : 'field_update',
        transport: order.transport,
      },
    });

    this.eventsGateway.emitOrdersUpdated(savedOrder.storeId);
    return savedOrder;
  }

  // ⭐ NEW: Track supplement added (call this from supplements service)
  async trackSupplementAdded(
    orderId: string,
    supplementId: string,
    label: string,
    amount: number,
    userId: string,
  ): Promise<void> {
    await this.historyRepository.save({
      orderId,
      type: OrderHistoryType.SUPPLEMENT_ADDED,
      userId,
      supplementId,
      supplementLabel: label,
      supplementAmount: amount,
    });
  }

  // ⭐ NEW: Track supplement removed (call this from supplements service)
  async trackSupplementRemoved(
    orderId: string,
    supplementId: string,
    label: string,
    amount: number,
    userId: string,
  ): Promise<void> {
    await this.historyRepository.save({
      orderId,
      type: OrderHistoryType.SUPPLEMENT_REMOVED,
      userId,
      supplementId,
      supplementLabel: label,
      supplementAmount: amount,
    });
  }

  async findDuplicates(): Promise<{
    totalGroups: number;
    totalDuplicates: number;
    groups: Array<{
      shopifyOrderId: string;
      lineItemIndex: number;
      keep: Partial<Order>;
      duplicates: Partial<Order>[];
    }>;
  }> {
    const rows: { shopifyOrderId: string; lineItemIndex: string; ids: string[] }[] =
      await this.ordersRepository.query(`
        SELECT "shopifyOrderId", "lineItemIndex", array_agg(id ORDER BY "createdAt" ASC) as ids
        FROM orders
        GROUP BY "shopifyOrderId", "lineItemIndex"
        HAVING COUNT(*) > 1
      `);

    if (!rows.length) return { totalGroups: 0, totalDuplicates: 0, groups: [] };

    const allIds = rows.flatMap((r) => r.ids);
    const orders = await this.ordersRepository.find({
      where: { id: In(allIds) },
      select: ['id', 'shopifyOrderId', 'shopifyOrderNumber', 'lineItemIndex', 'customerName', 'tourDate', 'tourCode', 'createdAt'],
    });

    const orderMap = new Map(orders.map((o) => [o.id, o]));

    const groups = rows.map((row) => {
      const [keepId, ...dupIds] = row.ids;
      return {
        shopifyOrderId: row.shopifyOrderId,
        lineItemIndex: Number(row.lineItemIndex),
        keep: orderMap.get(keepId)!,
        duplicates: dupIds.map((id) => orderMap.get(id)!).filter(Boolean),
      };
    });

    return {
      totalGroups: groups.length,
      totalDuplicates: groups.reduce((sum, g) => sum + g.duplicates.length, 0),
      groups,
    };
  }

  /**
   * Finds bookings stored more than once that findDuplicates() cannot see.
   *
   * findDuplicates() groups on (shopifyOrderId, lineItemIndex), so it only catches
   * exact re-inserts of the same key. It misses copies that landed under a different
   * lineItemIndex or a different shopifyOrderId, which still show up to staff as the
   * same booking repeated. This groups on the booking itself instead.
   *
   * Grouping on content alone would also flag legitimate rows: one Shopify order can
   * genuinely hold two line items for the same customer, date and tour. The
   * discriminator is shopifyLineItemId — if it repeats within a group, the same
   * Shopify line really was written twice. Groups are therefore classified rather
   * than pre-selected, and nothing is deleted here.
   */
  async findContentDuplicates(): Promise<{
    totalGroups: number;
    confirmedGroups: number;
    possibleGroups: number;
    groups: Array<{
      customerName: string;
      tourDate: string | null;
      tourCode: string | null;
      copies: number;
      confirmed: boolean;
      distinctShopifyOrderIds: number;
      distinctShopifyLineItemIds: number;
      createdSpanSeconds: number;
      orders: Partial<Order>[];
    }>;
  }> {
    const rows: Array<{
      customerName: string;
      tourDate: string | null;
      tourCode: string | null;
      copies: number;
      distinct_order_ids: number;
      distinct_line_item_ids: number;
      span_seconds: number;
      ids: string[];
    }> = await this.ordersRepository.query(`
      SELECT "customerName",
             "tourDate",
             "tourCode",
             COUNT(*)::int                               AS copies,
             COUNT(DISTINCT "shopifyOrderId")::int       AS distinct_order_ids,
             COUNT(DISTINCT "shopifyLineItemId")::int    AS distinct_line_item_ids,
             EXTRACT(EPOCH FROM (MAX("createdAt") - MIN("createdAt")))::int AS span_seconds,
             array_agg(id ORDER BY "createdAt" ASC)      AS ids
      FROM orders
      WHERE status <> 'Canceled'
      GROUP BY "customerName", "tourDate", "tourCode"
      HAVING COUNT(*) > 1
      ORDER BY COUNT(*) DESC, MIN("createdAt") DESC
    `);

    if (!rows.length) {
      return { totalGroups: 0, confirmedGroups: 0, possibleGroups: 0, groups: [] };
    }

    const allIds = rows.flatMap((r) => r.ids);
    const orders = await this.ordersRepository.find({
      where: { id: In(allIds) },
      select: [
        'id', 'shopifyOrderId', 'shopifyOrderNumber', 'shopifyLineItemId',
        'lineItemIndex', 'customerName', 'customerEmail', 'tourDate', 'tourCode',
        'storeId', 'status', 'pax', 'createdAt',
      ],
    });
    const orderMap = new Map(orders.map((o) => [o.id, o]));

    const groups = rows.map((row) => ({
      customerName: row.customerName,
      tourDate: row.tourDate,
      tourCode: row.tourCode,
      copies: row.copies,
      // The same Shopify line item written more than once — not a real multi-item order.
      confirmed: row.distinct_line_item_ids < row.copies,
      distinctShopifyOrderIds: row.distinct_order_ids,
      distinctShopifyLineItemIds: row.distinct_line_item_ids,
      createdSpanSeconds: row.span_seconds ?? 0,
      orders: row.ids.map((id) => orderMap.get(id)!).filter(Boolean),
    }));

    return {
      totalGroups: groups.length,
      confirmedGroups: groups.filter((g) => g.confirmed).length,
      possibleGroups: groups.filter((g) => !g.confirmed).length,
      groups,
    };
  }

  async deleteDuplicates(ids: string[]): Promise<{ deleted: number }> {
    if (!ids.length) return { deleted: 0 };
    await this.ordersRepository
      .createQueryBuilder()
      .delete()
      .whereInIds(ids)
      .execute();
    return { deleted: ids.length };
  }
}