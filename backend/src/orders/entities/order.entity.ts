import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
  Index,
} from 'typeorm';
import { ShopifyStore } from '../../shopify-stores/entities/shopify-store.entity';
import { User } from '../../users/entities/user.entity';
import { Supplement } from '../../supplements/entities/supplement.entity';
import { OrderHistory } from './order-history.entity';
import { TransportType } from '../../transport-types/entities/transport-type.entity';
import { TourCodeMapping } from '../../tour-mappings/entities/tour-mapping.entity';

export enum OrderStatus {
  NEW = 'New',
  UPDATED = 'Updated',
  COMPLETED = 'Completed',
  PROCESSED = 'Processed',
  CANCELED = 'Canceled',
}

export enum TourType {
  SHARED = 'Shared',
  PRIVATE = 'Private',
}

export enum PaymentStatus {
  PENDING = 'pending',
  DEPOSIT_PAID = 'deposit_paid',
  PARTIALLY_PAID = 'partially_paid',
  FULLY_PAID = 'fully_paid',
  REFUNDED = 'refunded',
}

export enum FinancialStatus {
  PENDING = 'pending',
  AUTHORIZED = 'authorized',
  PARTIALLY_PAID = 'partially_paid',
  PAID = 'paid',
  PARTIALLY_REFUNDED = 'partially_refunded',
  REFUNDED = 'refunded',
  VOIDED = 'voided',
}

@Entity('orders')
// One order row = one Shopify line item. Enforced in the database by
// AddOrderUniqueConstraint; a retried webhook can no longer file a second copy.
@Index(['shopifyOrderId', 'lineItemIndex'], { unique: true })
@Index(['tourDate', 'status'])
@Index(['storeId', 'status'])
export class Order {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // ==================== Shopify Information ====================
  @Column()
  @Index()
  shopifyOrderId: string;

  @Column()
  shopifyOrderNumber: string;

  @Column()
  shopifyLineItemId: string;

  @Column({ nullable: true })
  shopifyProductId: string;

  @Column({ type: 'int', default: 0 })
  lineItemIndex: number;

  @Column()
  storeId: string;

  // createForeignKeyConstraints: false because the migrations own this one.
  // Left to itself, synchronize builds a second foreign key on storeId with the
  // default ON UPDATE NO ACTION, which checks before the migration's cascading
  // key gets to move the rows — and renaming a store fails with "Key
  // (internalName)=(...) is still referenced from table orders". Declared the
  // same way as `transport` and `users.assignedTransportCode` below.
  @ManyToOne(() => ShopifyStore, { createForeignKeyConstraints: false })
  @JoinColumn({ name: 'storeId', referencedColumnName: 'internalName' })
  store: ShopifyStore;

  // ⭐ NEW: When order was created in Shopify (for proper sorting)
  @Column({ type: 'timestamp', nullable: true })
  @Index()
  shopifyCreatedAt: Date;

  // ==================== Customer Information ====================
  @Column()
  customerName: string;

  @Column({ nullable: true })
  customerCompany: string;

  @Column()
  @Index()
  customerEmail: string;

  @Column({ nullable: true })
  customerPhone: string;

  @Column({ nullable: true })
  billingPhone: string;

  @Column({ name: 'shopify_customer_id', nullable: true })
  shopifyCustomerId?: string;

  // ==================== Tour Details ====================
  @Column({ type: 'date', nullable: true })
  @Index()
  tourDate: Date;

  @Column({ type: 'varchar', nullable: true })
  tourHour: string;

  @Column({ type: 'int' })
  pax: number;

  @Column({ nullable: true })
  @Index()
  tourCode: string;

  @Column({ type: 'uuid', nullable: true })
  @Index()
  tourMappingId: string | null;

  @ManyToOne(() => TourCodeMapping, { nullable: true, eager: false })
  @JoinColumn({ name: 'tourMappingId' })
  tourMapping: TourCodeMapping;

  @Column()
  tourTitle: string;

  @Column({ type: 'enum', enum: TourType, nullable: true })
  tourType: TourType;

  @Column({ nullable: true })
  campType: string;

  @Column({ nullable: true })
  roomType: string;

  @Column({ nullable: true })
  pickupLocation: string;

  @Column({ nullable: true })
  accommodationName: string;

  @Column({ nullable: true })
  stops: string;

  // ==================== Status ====================
  @Column({
    type: 'enum',
    enum: OrderStatus,
    default: OrderStatus.NEW,
  })
  @Index()
  status: OrderStatus;

  // ==================== Payment Tracking ====================
  @Column({ type: 'decimal', precision: 10, scale: 2 })
  lineItemPrice: number;

  @Column({ type: 'decimal', precision: 10, scale: 2, default: 0 })
  lineItemDiscount: number;

  @Column({ type: 'decimal', precision: 10, scale: 2 })
  shopifyTotalAmount: number;

  @Column({ type: 'decimal', precision: 10, scale: 2 })
  originalTotalAmount: number;

  @Column({ type: 'decimal', precision: 10, scale: 2 })
  depositAmount: number;

  @Column({ type: 'decimal', precision: 10, scale: 2 })
  balanceAmount: number;

  @Column({ default: 'EUR' })
  currency: string;

  @Column({
    type: 'enum',
    enum: PaymentStatus,
    default: PaymentStatus.DEPOSIT_PAID,
  })
  paymentStatus: PaymentStatus;

  @Column({
    type: 'enum',
    enum: FinancialStatus,
    nullable: true,
  })
  financialStatus: FinancialStatus;

  // ==================== Logistics ====================
  @Column({ nullable: true })
  @Index()
  transport: string;

  @ManyToOne(() => TransportType, { nullable: true, eager: false, createForeignKeyConstraints: false })
  @JoinColumn({ name: 'transport', referencedColumnName: 'code' })
  transportType: TransportType;

  @Column({ type: 'text', nullable: true })
  note: string;

  @Column({ type: 'text', nullable: true })
  comment: string;

  @Column({ type: 'varchar', nullable: true })
  language: string;

  @Column({ type: 'jsonb', nullable: true })
  driverPendingChanges: Array<{ field: string; oldValue: string; newValue: string; changedAt: string }> | null;

  // ==================== Driver Assignment ====================
  @Column({ type: 'uuid', nullable: true })
  @Index()
  driverId: string;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'driverId' })
  driver: User;

  @Column({ type: 'text', nullable: true })
  driverNotes: string;

  @Column({ type: 'timestamp', nullable: true })
  assignedAt: Date;

  // ==================== Shopify Raw Data ====================
  @Column({ type: 'jsonb', default: {} })
  lineItemProperties: Record<string, any>;

  @Column({ type: 'jsonb', default: {} })
  shopifyMetadata: Record<string, any>;

  @Column({ type: 'simple-array', nullable: true })
  tags: string[];
  
  // ==================== Relationships ====================
  @OneToMany(() => Supplement, (supplement) => supplement.order)
  supplements: Supplement[];

  // ⭐ NEW: Order history
  @OneToMany(() => OrderHistory, (history) => history.order)
  history: OrderHistory[];

  // ==================== Timestamps ====================
  @CreateDateColumn()
  createdAt: Date; // When imported to our DB

  @UpdateDateColumn()
  updatedAt: Date;

  @Column({ type: 'timestamp', nullable: true })
  confirmedAt: Date;

  @Column({ type: 'timestamp', nullable: true })
  canceledAt: Date;
}