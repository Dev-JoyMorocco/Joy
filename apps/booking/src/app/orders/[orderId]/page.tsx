'use client';

import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ArrowLeft, PlusCircle, Save, CalendarIcon, CreditCard, Trash2, Printer } from 'lucide-react';
import AppLayout from '@/components/layout/AppLayout';
import { useOrder, useOrders, useSupplements, useTransportTypes, useRoomTypeRules, useOrderHistory } from '@/lib/hooks';
type TourOption = { shopifyProductId: string; title: string; tourMappingId: string | null; tourCode: string | null };
import api from '@/lib/api-client';
import { useEffect, useMemo, useState } from 'react';
import { useLocalStorage } from '@/hooks/use-local-storage';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { useUnsavedChanges } from '@/hooks/use-unsaved-changes';
import SupplementForm from './SupplementForm';
import { OrderTimeline } from '@/components/orders/OrderTimeline';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { cn } from '@/lib/utils';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { format } from 'date-fns';
import { useToast } from '@/hooks/use-toast';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Switch } from '@/components/ui/switch';

const DRIVER_FIELD_LABELS: Record<string, string> = {
  tourDate: 'Tour Date', tourHour: 'Tour Hour', pax: 'Passengers',
  campType: 'Camp Type', roomType: 'Room Type', pickupLocation: 'Pickup Location',
  accommodationName: 'Host Name', note: 'Note',
};

function DriverHistoryTab({ orderId, orderNumber }: { orderId: string; orderNumber: string }) {
  const { history, loading } = useOrderHistory(orderId);
  const confirmations = history.filter((h) => h.type === 'driver_confirmed');

  function exportCsv() {
    const rows: string[][] = [['Date', 'Type', 'Field', 'Old Value', 'New Value']];
    confirmations.forEach((h) => {
      const meta = (h as any).metadata ?? {};
      const isNewAssignment = meta.confirmedType === 'new_assignment';
      const changes: any[] = (meta.confirmedChanges ?? []).filter((c: any) => c.field !== '_assignment');
      const dateStr = format(new Date(h.createdAt), 'dd/MM/yyyy HH:mm');

      if (isNewAssignment) {
        rows.push([dateStr, 'New Assignment', '—', '—', meta.transport ?? '—']);
      } else if (changes.length === 0) {
        rows.push([dateStr, 'Update Confirmed', '—', '—', '—']);
      } else {
        changes.forEach((c: any) => {
          rows.push([dateStr, 'Update Confirmed', DRIVER_FIELD_LABELS[c.field] ?? c.field, c.oldValue ?? '', c.newValue ?? '']);
        });
      }
    });
    const bom = '﻿';
    const csv = bom + rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `driver-history-${orderNumber}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (loading) return <Skeleton className="h-32 w-full" />;

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-3">
        <div>
          <CardTitle className="text-base">Driver Confirmation History</CardTitle>
          <CardDescription className="mt-0.5">{confirmations.length} confirmation{confirmations.length !== 1 ? 's' : ''}</CardDescription>
        </div>
        {confirmations.length > 0 && (
          <Button size="sm" variant="outline" onClick={exportCsv}>Export CSV</Button>
        )}
      </CardHeader>
      <CardContent>
        {confirmations.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-6">No driver confirmations yet.</p>
        ) : (
          <div className="space-y-3">
            {confirmations.map((h) => {
              const meta = (h as any).metadata ?? {};
              const isNewAssignment = meta.confirmedType === 'new_assignment';
              const changes: any[] = (meta.confirmedChanges ?? []).filter((c: any) => c.field !== '_assignment');

              return (
                <div key={h.id} className={`rounded-md border p-3 space-y-2 ${isNewAssignment ? 'border-blue-200 bg-blue-50/40' : 'border-amber-200 bg-amber-50/40'}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${isNewAssignment ? 'bg-blue-100 text-blue-700' : 'bg-amber-100 text-amber-700'}`}>
                      {isNewAssignment ? 'New assignment received' : 'Changes confirmed'}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {format(new Date(h.createdAt), 'dd MMM yyyy, HH:mm')}
                    </span>
                  </div>

                  {isNewAssignment ? (
                    <p className="text-sm text-blue-800">
                      Driver acknowledged receipt of tour assignment
                      {meta.transport ? <> · <span className="font-semibold">{meta.transport}</span></> : ''}.
                    </p>
                  ) : changes.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Driver confirmed the tour update.</p>
                  ) : (
                    <div className="space-y-1.5 pt-1">
                      {changes.map((c: any, i: number) => (
                        <div key={i} className="text-sm grid grid-cols-[140px_1fr] gap-x-3 items-baseline">
                          <span className="font-medium text-amber-900 truncate">{DRIVER_FIELD_LABELS[c.field] ?? c.field}</span>
                          <span className="flex items-center gap-1.5 flex-wrap">
                            <span className="line-through text-muted-foreground">{c.oldValue || '—'}</span>
                            <span className="text-muted-foreground">→</span>
                            <span className="font-semibold">{c.newValue || '—'}</span>
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

const orderSchema = z.object({
  status: z.enum(['New', 'Updated', 'Completed', 'Processed', 'Canceled']),
  customerName: z.string().min(1, 'Customer name is required'),
  customerCompany: z.string().optional().nullable(),
  customerEmail: z.string().email().optional().or(z.literal('')),
  customerPhone: z.string().optional().nullable(),
  language: z.string().optional().nullable(),

  transportCode: z.string().optional().nullable(),
  driverName: z.string().optional().nullable(),
  note: z.string().optional().nullable(),
  comment: z.string().optional().nullable(),

  tourDate: z.date().nullable(),
  tourHour: z.string().optional().nullable(),
  tourType: z.enum(['Shared', 'Private']).nullable(),
  tourCode: z.string().optional().nullable(),
  campType: z.string().optional().nullable(),
  roomType: z.string().optional().nullable(),
  accommodationName: z.string().optional().nullable(),
  pickupLocation: z.string().optional().nullable(),
  pax: z.coerce.number().int().min(1, 'At least one passenger is required'),
});

type OrderFormValues = z.infer<typeof orderSchema>;
type StatusValue = OrderFormValues['status'];

const formatCurrency = (amount: string | number) =>
  new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(Number(amount || 0));

function cleanString(v: unknown) {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string') return v as any;
  const t = v.trim();
  return t.length ? t : null;
}

function normalizeTransportCode(v: unknown) {
  const t = cleanString(v);
  if (t === 'none') return null;
  return t;
}

export default function OrderDetailsPage() {
  const params = useParams();
  const router = useRouter();
  const { toast } = useToast();

  const orderId = typeof params?.orderId === 'string' ? params.orderId : '';
  const invalidOrderId = !orderId;

  const { order, loading: orderLoading, error: orderError, refetch: refetchOrder } = useOrder(orderId);
  const { total: customerOrdersTotal } = useOrders(
    order?.customerEmail ? { search: order.customerEmail, pageSize: 1 } : undefined
  );
  const {
    supplements = [],
    loading: supplementsLoading,
    error: supplementsError,
    refetch: refetchSupplements,
  } = useSupplements(orderId);
  const {
    transportTypes: allTransportTypes = [],
    loading: transportLoading,
    error: transportsError,
  } = useTransportTypes(false);

  const activeTransportTypes = useMemo(
    () => allTransportTypes.filter((t) => t.isActive),
    [allTransportTypes]
  );

  const { roomRules, loading: roomRulesLoading } = useRoomTypeRules();

  const [tourOptions, setTourOptions] = useState<TourOption[]>([]);
  useEffect(() => {
    if (!order?.storeId) return;
    api.tourMappings.tourOptions(order.storeId)
      .then(setTourOptions)
      .catch(() => {});
  }, [order?.storeId]);

  const [isSupplementFormOpen, setSupplementFormOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  // selectedOption drives the Tour select — null means no tour or custom
  const [selectedOption, setSelectedOption] = useState<TourOption | null>(null);
  // isCustomTour = true when the user picks "Custom" or the order has a code with no Shopify product match
  const [isCustomTour, setIsCustomTour] = useState(false);
  const [activeTab, setActiveTab] = useLocalStorage('order-detail-tab', 'details');
  const [formInitialized, setFormInitialized] = useState(false);

  const form = useForm<OrderFormValues>({
    resolver: zodResolver(orderSchema),
    defaultValues: {
      status: 'New',
      customerName: '',
      customerCompany: null,
      customerEmail: '',
      customerPhone: '',
      language: null,
      transportCode: null,
      driverName: '',
      note: '',
      comment: '',
      tourDate: null,
      tourHour: '',
      tourType: null,
      tourCode: null,
      campType: '',
      roomType: '',
      accommodationName: '',
      pickupLocation: '',
      pax: 1,
    },
  });

  const {
    formState: { isDirty },
  } = form;

  const { showPrompt, confirmLeave, stayOnPage, guard } = useUnsavedChanges(isDirty);

  const currentStatus = form.watch('status');

  // Derive room type options from the rule that matches current PAX
  const paxValue = form.watch('pax');
  const roomTypeOptions = useMemo(() => {
    const pax = Number(paxValue) || 1;
    const rule = roomRules.find(
      (r) => r.isActive && pax >= r.paxMin && pax <= r.paxMax,
    );
    if (!rule) return [];
    const opts = [rule.defaultRoomType, ...(rule.allowedRoomTypes || [])];
    return [...new Set(opts.filter(Boolean))];
  }, [roomRules, paxValue]);

  // Keep the skeleton until after form.reset() fires (it runs post-render via useEffect).
  // Without this, the form briefly shows empty default values before being populated.
  const isLoading = orderLoading || supplementsLoading || transportLoading || roomRulesLoading || (!!order && !formInitialized);

  useEffect(() => {
    if (!order || orderLoading || transportLoading || roomRulesLoading) return;

    form.reset({
      status: (order.status || 'New') as StatusValue,
      customerName: order.customerName ?? '',
      customerCompany: order.customerCompany ?? null,
      customerEmail: order.customerEmail ?? '',
      customerPhone: order.customerPhone ?? '',
      language: order.language ?? order.storeId ?? null,
      transportCode: order.transport ?? null,
      driverName: order.driverNotes ?? '',
      note: order.note ?? '',
      comment: order.comment ?? '',

      tourCode: order.tourCode ?? null,
      tourDate: order.tourDate ? new Date(order.tourDate) : null,
      tourHour: order.tourHour ?? '',
      tourType: order.tourType ? (order.tourType as 'Shared' | 'Private') : null,
      campType: order.campType ?? '',
      roomType: order.roomType ?? '',
      accommodationName: order.accommodationName ?? '',
      pickupLocation: order.pickupLocation ?? '',
      pax: Number(order.pax || 1),
    });
    // Pre-select the tour option.
    // Priority 1: FK relation loaded on the order (fastest, no flicker)
    // Priority 2: match tourOptions by tourMappingId or shopifyProductId
    // Priority 3: order has a tourCode but no Shopify product match → custom mode
    if (order.tourMapping) {
      setSelectedOption({
        shopifyProductId: order.tourMapping.shopifyProductId,
        title: order.tourMapping.productTitle ?? order.tourTitle ?? '',
        tourMappingId: order.tourMappingId,
        tourCode: order.tourCode,
      });
      setIsCustomTour(false);
    } else {
      const matchByFk = order.tourMappingId
        ? tourOptions.find((o: TourOption) => o.tourMappingId === order.tourMappingId)
        : null;
      const matchByProductId = order.shopifyProductId
        ? tourOptions.find((o: TourOption) => o.shopifyProductId === order.shopifyProductId)
        : null;
      const matched = matchByFk ?? matchByProductId ?? null;
      setSelectedOption(matched);
      // If the order has a code but no product match, enter custom mode
      setIsCustomTour(!matched && !!order.tourCode);
    }
    setFormInitialized(true);
  }, [order, orderLoading, transportLoading, roomRulesLoading, form, tourOptions]);

  useEffect(() => {
    const err = orderError || supplementsError || transportsError;
    if (!err) return;
    toast({
      title: 'Load error',
      description: String(err),
      variant: 'destructive',
    });
  }, [orderError, supplementsError, transportsError, toast]);

  const totalSupplementAmount = useMemo(
    () => supplements.reduce((acc, s) => acc + Number(s.amount || 0), 0),
    [supplements]
  );

  const money = useMemo(() => {
    const lineItem = Number(order?.lineItemPrice || 0);
    const deposit = Number(order?.depositAmount || 0);
    const subtotal = lineItem + totalSupplementAmount;
    const balance = subtotal - deposit;
    return { lineItem, deposit, subtotal, balance };
  }, [order?.lineItemPrice, order?.depositAmount, totalSupplementAmount]);

  async function onSubmit(values: OrderFormValues) {
    if (!orderId) return;

    setIsSaving(true);

    const payload: Record<string, any> = {
      status: values.status,

      customerName: values.customerName,
      customerCompany: cleanString(values.customerCompany),
      customerEmail: cleanString(values.customerEmail),
      customerPhone: cleanString(values.customerPhone),

      transport: normalizeTransportCode(values.transportCode),
      driverNotes: cleanString(values.driverName),
      note: cleanString(values.note),
      comment: cleanString(values.comment),
      language: cleanString(values.language),

      tourDate: values.tourDate ? format(values.tourDate, 'yyyy-MM-dd') : null,
      tourHour: cleanString(values.tourHour),
      tourType: values.tourType ?? null,

      ...(selectedOption?.tourMappingId
        ? { tourMappingId: selectedOption.tourMappingId }
        : selectedOption
          ? { tourMappingId: null, shopifyProductId: selectedOption.shopifyProductId, tourTitle: selectedOption.title }
          : { tourMappingId: null, tourCode: cleanString(values.tourCode) }),
      campType: cleanString(values.campType),
      roomType: cleanString(values.roomType),
      accommodationName: cleanString(values.accommodationName),
      pickupLocation: cleanString(values.pickupLocation),

      pax: Number(values.pax),
    };

    try {
      await api.orders.update(orderId, payload);
      toast({
        title: 'Order Updated',
        description: `Order ${order?.shopifyOrderNumber} saved.`,
      });
      form.reset(values);
      await refetchOrder();
    } catch (e: any) {
      toast({
        title: 'Update Failed',
        description: e?.message || 'Could not update order.',
        variant: 'destructive',
      });
    } finally {
      setIsSaving(false);
    }
  }

  // Only these two are user-selectable. New / Updated / Processed are set by the
  // backend from Shopify webhooks.
  const statuses: StatusValue[] = ['Completed', 'Canceled'];

  // Keyed loosely so an unexpected status from the API still resolves to a colour
  // instead of undefined, which would strip the dot's class and leave it invisible.
  const statusConfig: Record<string, string> = {
    New: 'bg-primary',
    Updated: 'bg-yellow-500',
    Completed: 'bg-green-500',
    Processed: 'bg-teal-500',
    Canceled: 'bg-red-500',
  };

  // Rendered in both the desktop and mobile headers — kept as one function so the
  // two can't drift apart again.
  function renderStatusSelect() {
    return (
      <FormField
        control={form.control}
        name="status"
        render={({ field }) => {
          const value = (field.value || 'New') as StatusValue;
          // The Select must contain an item matching the current value, or Radix has
          // no selected item and the trigger renders blank. A backend-managed status
          // is added as a disabled entry so it displays without becoming selectable.
          const options: StatusValue[] = statuses.includes(value)
            ? statuses
            : [value, ...statuses];
          return (
            <FormItem>
              <Select value={value} onValueChange={field.onChange}>
                <FormControl>
                  <SelectTrigger className="h-8 text-xs w-auto min-w-[120px]">
                    <div className="flex items-center gap-2">
                      <span className={cn('h-2 w-2 rounded-full shrink-0', statusConfig[value] ?? 'bg-muted-foreground')} />
                      <span>{value}</span>
                    </div>
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  {options.map((s) => {
                    const selectable = statuses.includes(s);
                    return (
                      <SelectItem key={s} value={s} disabled={!selectable}>
                        <div className="flex items-center gap-2">
                          <span className={cn('h-2 w-2 rounded-full', statusConfig[s] ?? 'bg-muted-foreground')} />
                          <span>{s}</span>
                          {!selectable && (
                            <span className="text-[10px] text-muted-foreground">automatic</span>
                          )}
                        </div>
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </FormItem>
          );
        }}
      />
    );
  }

  if (invalidOrderId) {
    return (
      <AppLayout>
        <Card>
          <CardHeader>
            <CardTitle>Invalid Order</CardTitle>
          </CardHeader>
          <CardContent>
            <p>No valid order ID provided.</p>
            <Button onClick={() => router.back()} className="mt-4">
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back to Orders
            </Button>
          </CardContent>
        </Card>
      </AppLayout>
    );
  }

  if (isLoading) {
    return (
      <AppLayout>
        <div className="space-y-6">
          <div className="sticky top-0 z-10 -mx-4 -mt-4 lg:-mx-6 lg:-mt-6 bg-background/95 backdrop-blur-sm border-b">
            <Skeleton className="h-[148px] w-full" />
          </div>
          <div className="py-6">
            <Skeleton className="h-96 w-full" />
          </div>
        </div>
      </AppLayout>
    );
  }

  if (!order || orderError) {
    return (
      <AppLayout>
        <Card>
          <CardHeader>
            <CardTitle>{orderError ? 'Error' : 'Order Not Found'}</CardTitle>
          </CardHeader>
          <CardContent>
            <p>{orderError || 'The requested order could not be found.'}</p>
            <Button onClick={() => router.back()} className="mt-4">
              <ArrowLeft className="mr-2 h-4 w-4" />
              Go Back
            </Button>
          </CardContent>
        </Card>
      </AppLayout>
    );
  }

  return (
    <>
      <AlertDialog open={showPrompt}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Unsaved Changes</AlertDialogTitle>
            <AlertDialogDescription>
              You have unsaved changes that will be lost if you leave this page.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={stayOnPage}>Stay on page</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmLeave}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Leave anyway
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AppLayout>
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)}>
          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
            <div className="sticky top-0 z-10 -mx-4 -mt-4 lg:-mx-6 lg:-mt-6 bg-background/95 backdrop-blur-sm border-b">
              <div className="px-4 pt-4 lg:px-6 lg:pt-6 pb-2">
                <Card className="bg-transparent border-none shadow-none">
                  <CardHeader className="p-0">
                    {/* Row 1: back + title + actions */}
                    <div className="flex items-start gap-3">
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-8 w-8 shrink-0 mt-0.5"
                        onClick={() => guard(() => router.back())}
                      >
                        <ArrowLeft className="h-4 w-4" />
                        <span className="sr-only">Back</span>
                      </Button>

                      <div className="flex-1 min-w-0">
                        <nav className="flex items-center gap-1.5 text-xs text-muted-foreground mb-0.5">
                          <button
                            type="button"
                            className="hover:text-foreground transition-colors"
                            onClick={() => guard(() => router.back())}
                          >
                            Orders
                          </button>
                          <span>/</span>
                          <span className="text-foreground font-medium">{order.shopifyOrderNumber} · {format(new Date(order.createdAt), "dd-MM-yy 'at' h:mm a")}</span>
                        </nav>
                        <h1 className="text-foreground font-medium tracking-tight truncate">
                          {order.customerName}
                        </h1>
                        <p className="text-xs text-muted-foreground mt-0.5 flex items-center flex-wrap gap-x-2 gap-y-0.5">
                          {order.customerPhone && (
                            <span className="flex items-center gap-1">
                              <span>{order.customerPhone}</span>
                              <a
                                href={`https://wa.me/${order.customerPhone.replace(/\D/g, '')}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center text-green-600 hover:text-green-700"
                                title="Open in WhatsApp"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current" xmlns="http://www.w3.org/2000/svg">
                                  <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
                                </svg>
                              </a>
                            </span>
                          )}
                          {customerOrdersTotal > 0 && (
                            <span className="font-medium text-foreground">
                              {order.customerEmail && customerOrdersTotal > 1 ? (
                                <Link
                                  href={`/orders?search=${encodeURIComponent(order.customerEmail)}`}
                                  className="text-primary underline decoration-dotted hover:no-underline"
                                  title={`View all orders from ${order.customerEmail}`}
                                >
                                  {customerOrdersTotal} order{customerOrdersTotal !== 1 ? 's' : ''}
                                </Link>
                              ) : (
                                <>{customerOrdersTotal} order{customerOrdersTotal !== 1 ? 's' : ''}</>
                              )}
                              {' · '}{order.storeId}
                            </span>
                          )}
                        </p>
                      </div>

                      {/* Desktop action buttons */}
                      <div className="hidden sm:flex items-center gap-2 shrink-0">
                        {order.financialStatus && (
                          <Badge
                            variant="secondary"
                            className={cn(
                              'text-xs shrink-0',
                              order.financialStatus === 'paid' && 'bg-green-100 text-green-800',
                              order.financialStatus === 'partially_paid' && 'bg-yellow-100 text-yellow-800',
                              order.financialStatus === 'refunded' && 'bg-red-100 text-red-800'
                            )}
                          >
                            <CreditCard className="mr-1 h-3 w-3" />
                            {order.financialStatus.replace('_', ' ')}
                          </Badge>
                        )}

                        {renderStatusSelect()}

                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          onClick={() => window.print()}
                          title="Print order"
                        >
                          <Printer className="h-4 w-4" />
                        </Button>
                        <Button type="submit" disabled={isSaving || !isDirty}>
                          <Save className="mr-2 h-4 w-4" />
                          {isSaving ? 'Saving...' : 'Save Changes'}
                        </Button>
                      </div>
                    </div>

                    {/* Row 2: status + financial + mobile save */}
                    <div className="flex items-center gap-2 mt-3 flex-wrap sm:hidden">
                      {order.financialStatus && (
                        <Badge
                          variant="secondary"
                          className={cn(
                            'text-xs shrink-0',
                            order.financialStatus === 'paid' && 'bg-green-100 text-green-800',
                            order.financialStatus === 'partially_paid' && 'bg-yellow-100 text-yellow-800',
                            order.financialStatus === 'refunded' && 'bg-red-100 text-red-800'
                          )}
                        >
                          <CreditCard className="mr-1 h-3 w-3" />
                          {order.financialStatus.replace('_', ' ')}
                        </Badge>
                      )}

                      {renderStatusSelect()}

                      {/* Mobile save */}
                      <Button type="submit" size="sm" disabled={isSaving || !isDirty} className="ml-auto">
                        <Save className="mr-1.5 h-3.5 w-3.5" />
                        {isSaving ? 'Saving…' : 'Save'}
                      </Button>
                    </div>
                  </CardHeader>
                </Card>
              </div>

              <div className="overflow-x-auto px-4 lg:px-6">
                <div className="-mx-4 px-4 sm:mx-0 sm:px-0 border-b">
                  <TabsList className="bg-transparent p-0 -mb-px h-auto">
                    <TabsTrigger value="details" className="data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none border-b-2 border-transparent rounded-none px-3 py-2 text-sm font-medium text-muted-foreground transition-none focus-visible:ring-0">
                      Tour Details
                    </TabsTrigger>
                    <TabsTrigger value="customer" className="data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none border-b-2 border-transparent rounded-none px-3 py-2 text-sm font-medium text-muted-foreground transition-none focus-visible:ring-0">
                      Customer
                    </TabsTrigger>
                    <TabsTrigger value="payment" className="data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none border-b-2 border-transparent rounded-none px-3 py-2 text-sm font-medium text-muted-foreground transition-none focus-visible:ring-0">
                      Payment &amp; Supplements
                    </TabsTrigger>
                    <TabsTrigger value="history" className="data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none border-b-2 border-transparent rounded-none px-3 py-2 text-sm font-medium text-muted-foreground transition-none focus-visible:ring-0">
                      History
                    </TabsTrigger>
                    <TabsTrigger value="driver-history" className="data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none border-b-2 border-transparent rounded-none px-3 py-2 text-sm font-medium text-muted-foreground transition-none focus-visible:ring-0">
                      Driver History
                    </TabsTrigger>
                  </TabsList>
                </div>
              </div>
            </div>

            <div className="py-6 space-y-6">
              <TabsContent value="details">
                <Card>
                  <CardHeader>
                    <CardTitle>Tour Details</CardTitle>
                    <CardDescription className="flex items-center gap-2 flex-wrap">
                      {order.tourMapping?.productTitle ?? order.tourTitle}
                      {order.tourCode && (
                        <Badge variant="outline" className="text-xs font-mono">{order.tourCode}</Badge>
                      )}
                      {!order.tourMapping && order.tourMappingId && (
                        <Badge variant="secondary" className="text-xs">unlinked</Badge>
                      )}
                    </CardDescription>
                  </CardHeader>

                  <CardContent>
                    {/* flex: left = editable fields, right = stops route (xl+) */}
                    <div className="flex flex-col xl:flex-row xl:gap-8">
                    <div className="flex-1 space-y-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      <FormField
                        control={form.control}
                        name="tourDate"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Tour Date</FormLabel>
                            {/* Mobile: styled button + invisible native date input overlay */}
                            <div className="relative sm:hidden">
                              <Button
                                type="button"
                                variant="outline"
                                className={cn('w-full pl-3 text-left font-normal pointer-events-none', !field.value && 'text-muted-foreground')}
                                tabIndex={-1}
                                aria-hidden="true"
                              >
                                {field.value ? format(field.value, 'dd-MM-yy') : <span>Pick a date</span>}
                                <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                              </Button>
                              <input
                                type="date"
                                value={field.value ? format(field.value, 'yyyy-MM-dd') : ''}
                                onChange={(e) => {
                                  const v = e.target.value;
                                  field.onChange(v ? new Date(v + 'T12:00:00') : null);
                                }}
                                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                                aria-label="Tour Date"
                              />
                            </div>
                            {/* Desktop: Radix calendar popover */}
                            <div className="hidden sm:block">
                              <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
                                <PopoverTrigger asChild>
                                  <FormControl>
                                    <Button
                                      type="button"
                                      variant="outline"
                                      className={cn('w-full pl-3 text-left font-normal', !field.value && 'text-muted-foreground')}
                                    >
                                      {field.value ? format(field.value, 'dd-MM-yy') : <span>Pick a date</span>}
                                      <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                                    </Button>
                                  </FormControl>
                                </PopoverTrigger>
                                <PopoverContent className="w-auto p-0" align="start" avoidCollisions collisionPadding={8}>
                                  <Calendar
                                    mode="single"
                                    selected={field.value ?? undefined}
                                    onSelect={(d) => { field.onChange(d ?? null); setCalendarOpen(false); }}
                                    autoFocus
                                  />
                                </PopoverContent>
                              </Popover>
                            </div>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="tourHour"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Tour Hour</FormLabel>
                            <FormControl>
                              <Input {...field} value={field.value ?? ''} />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="pax"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Passengers (PAX)</FormLabel>
                            <FormControl>
                              <Input type="number" {...field} />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />


                      <FormField
                        control={form.control}
                        name="tourType"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Tour Type</FormLabel>
                            <Select value={field.value ?? ''} onValueChange={(v) => field.onChange(v || null)}>
                              <FormControl>
                                <SelectTrigger>
                                  <SelectValue placeholder="Select..." />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                <SelectItem value="Shared">Shared</SelectItem>
                                <SelectItem value="Private">Private</SelectItem>
                              </SelectContent>
                            </Select>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      {/* Tour selector */}
                      <FormItem>
                        <FormLabel>Tour</FormLabel>
                        <Select
                          value={isCustomTour ? '__custom__' : (selectedOption?.shopifyProductId ?? '__none__')}
                          onValueChange={(v: string) => {
                            if (v === '__none__') {
                              setSelectedOption(null);
                              setIsCustomTour(false);
                              form.setValue('tourCode', null, { shouldDirty: true });
                            } else if (v === '__custom__') {
                              setSelectedOption(null);
                              setIsCustomTour(true);
                              form.setValue('tourCode', form.getValues('tourCode'), { shouldDirty: true });
                            } else {
                              const opt = tourOptions.find((o: TourOption) => o.shopifyProductId === v) ?? null;
                              setSelectedOption(opt);
                              setIsCustomTour(false);
                              form.setValue('tourCode', opt?.tourCode ?? null, { shouldDirty: true });
                            }
                          }}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select tour…" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__none__">— No tour —</SelectItem>
                            <SelectItem value="__custom__">— Custom tour code —</SelectItem>
                            {tourOptions.map((o: TourOption) => (
                              <SelectItem key={o.shopifyProductId} value={o.shopifyProductId}>
                                {o.title}
                                {o.tourCode && (
                                  <span className="ml-2 text-xs text-muted-foreground font-mono">({o.tourCode})</span>
                                )}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {isCustomTour && (
                          <FormField
                            control={form.control}
                            name="tourCode"
                            render={({ field }) => (
                              <FormControl>
                                <Input
                                  {...field}
                                  value={field.value ?? ''}
                                  placeholder="Enter tour code e.g. MARR3D"
                                  className="mt-2 font-mono"
                                />
                              </FormControl>
                            )}
                          />
                        )}
                      </FormItem>

                      <FormField
                        control={form.control}
                        name="campType"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Camp Type</FormLabel>
                            <FormControl>
                              <Input {...field} value={field.value ?? ''} />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="roomType"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Room Type</FormLabel>
                            <FormControl>
                              {roomTypeOptions.length > 0 ? (
                                <Select
                                  value={field.value ?? '__none__'}
                                  onValueChange={(v) => field.onChange(v === '__none__' ? null : v)}
                                >
                                  <SelectTrigger>
                                    <SelectValue placeholder="Select room type" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="__none__">— None —</SelectItem>
                                    {[...new Set([...(field.value ? [field.value] : []), ...roomTypeOptions])].map((opt) => (
                                      <SelectItem key={opt} value={opt}>{opt}</SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              ) : (
                                <Input {...field} value={field.value ?? ''} placeholder="e.g. 1xDouble" />
                              )}
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="accommodationName"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Host Name</FormLabel>
                            <FormControl>
                              <Input {...field} value={field.value ?? ''} />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="pickupLocation"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Pickup Location</FormLabel>
                            <FormControl>
                              <Input {...field} value={field.value ?? ''} />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>

                    <Separator />

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <FormField
                        control={form.control}
                        name="transportCode"
                        render={({ field }) => {
                          const currentTransport = allTransportTypes.find((t) => t.code === field.value);
                          const isInactive = currentTransport ? !currentTransport.isActive : false;
                          const isTransportLocked = currentStatus !== 'Completed';

                          return (
                            <FormItem>
                              <FormLabel>
                                Transport
                                {isTransportLocked && (
                                  <span className="ml-2 text-xs text-muted-foreground font-normal">(requires Completed status)</span>
                                )}
                              </FormLabel>
                              <Select
                                value={field.value ?? 'none'}
                                onValueChange={(v) => field.onChange(v === 'none' ? null : v)}
                                disabled={isTransportLocked}
                              >
                                <FormControl>
                                  <SelectTrigger>
                                    <SelectValue placeholder="Select transport...">
                                      {field.value ? (
                                        <span className={isInactive ? 'text-muted-foreground' : ''}>
                                          {field.value}{isInactive ? ' ⚠️ (Inactive)' : ''}
                                        </span>
                                      ) : (
                                        'None'
                                      )}
                                    </SelectValue>
                                  </SelectTrigger>
                                </FormControl>
                                <SelectContent>
                                  {activeTransportTypes.map((t) => (
                                    <SelectItem key={t.code} value={t.code}>
                                      {t.code}
                                    </SelectItem>
                                  ))}

                                  {isInactive && field.value && (
                                    <SelectItem value={field.value}>
                                      {field.value} ⚠️ (Inactive)
                                    </SelectItem>
                                  )}

                                  <SelectItem value="none">None</SelectItem>
                                </SelectContent>
                              </Select>
                              <FormMessage />
                            </FormItem>
                          );
                        }}
                      />

                      <FormField
                        control={form.control}
                        name="driverName"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Driver Name</FormLabel>
                            <FormControl>
                              <Input {...field} value={field.value ?? ''} />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>
                    </div>{/* end flex-1 */}

                    {/* Itinerary sidebar */}
                    {(() => {
                      type DayStops = { day: string; stops: string[] };
                      function parseStops(o: typeof order): DayStops[] | string[] {
                        if (o?.stops) {
                          try {
                            const p = JSON.parse(o.stops);
                            if (Array.isArray(p) && p.length > 0) {
                              if (typeof p[0] === 'object' && p[0] !== null && 'day' in p[0]) return p as DayStops[];
                              return p.map(String).filter(Boolean);
                            }
                          } catch {}
                          return o.stops.split(/[,\n;]/).map((s: string) => s.trim()).filter(Boolean);
                        }
                        return [];
                      }
                      const parsed = parseStops(order);
                      if (parsed.length === 0) return null;
                      const isGrouped = typeof parsed[0] === 'object';

                      return (
                        <div className="xl:w-64 shrink-0 border-t pt-6 xl:border-t-0 xl:border-l xl:pl-8 xl:pt-0">
                          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-4">Itinerary</p>

                          {isGrouped ? (
                            <div className="space-y-5 max-h-[420px] overflow-y-auto pr-1">
                              {(parsed as DayStops[]).map((dayData, di) => (
                                <div key={dayData.day}>
                                  {/* day label */}
                                  <div className="flex items-center gap-2 mb-2">
                                    <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-primary text-primary-foreground text-[10px] font-bold shrink-0">
                                      {di + 1}
                                    </span>
                                    <span className="text-xs font-semibold text-foreground">{dayData.day}</span>
                                  </div>

                                  {/* stops list */}
                                  <div className="relative pl-2.5 ml-2.5 border-l-2 border-dashed border-border space-y-1.5">
                                    {dayData.stops.map((spot, i) => (
                                      <div key={i} className="flex items-start gap-2">
                                        <div className="w-1.5 h-1.5 rounded-full bg-primary/60 shrink-0 mt-1.5" />
                                        <span className="text-sm leading-tight text-foreground/90">{spot}</span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="relative">
                              <div className="absolute left-[5px] top-2 bottom-2 w-px bg-border" />
                              {order.pickupLocation && (
                                <div className="relative flex items-start gap-3 pb-4">
                                  <div className="w-2.5 h-2.5 rounded-full bg-primary shrink-0 mt-1 ring-2 ring-background z-10 relative" />
                                  <span className="text-sm font-medium leading-tight">{order.pickupLocation}</span>
                                </div>
                              )}
                              {(parsed as string[]).map((spot, i) => (
                                <div key={i} className="relative flex items-start gap-3 pb-3">
                                  <div className="w-2.5 h-2.5 rounded-full border-2 border-primary bg-background shrink-0 mt-1 z-10 relative" />
                                  <span className="text-sm leading-tight">{spot}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                    </div>{/* end flex wrapper */}

                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="customer">
                <Card>
                  <CardHeader>
                    <CardTitle>Customer</CardTitle>
                  </CardHeader>
                  <CardContent className="grid md:grid-cols-2 gap-6">
                    <FormField
                      control={form.control}
                      name="customerName"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Full Name</FormLabel>
                          <FormControl>
                            <Input {...field} className="font-semibold" value={field.value ?? ''} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="customerCompany"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Company</FormLabel>
                          <FormControl>
                            <Input {...field} value={field.value ?? ''} placeholder="Company name (optional)" />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="customerEmail"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Email</FormLabel>
                          <FormControl>
                            <Input {...field} value={field.value ?? ''} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="customerPhone"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Phone</FormLabel>
                          <div className="flex gap-2 items-center">
                            <FormControl>
                              <Input {...field} value={field.value ?? ''} />
                            </FormControl>
                            {field.value && (
                              <a
                                href={`https://wa.me/${field.value.replace(/\D/g, '')}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="shrink-0 text-green-600 hover:text-green-700"
                                title="Open in WhatsApp"
                              >
                                <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current" xmlns="http://www.w3.org/2000/svg">
                                  <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
                                </svg>
                              </a>
                            )}
                          </div>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="language"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Language</FormLabel>
                          <Select value={field.value ?? ''} onValueChange={(v) => field.onChange(v || null)}>
                            <FormControl>
                              <SelectTrigger>
                                <SelectValue placeholder="Select language" />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              {[
                                { code: 'EN', label: 'English' },
                                { code: 'ES', label: 'Spanish' },
                                { code: 'FR', label: 'French' },
                                { code: 'DE', label: 'German' },
                                { code: 'IT', label: 'Italian' },
                                { code: 'PT', label: 'Portuguese' },
                                { code: 'NL', label: 'Dutch' },
                                { code: 'AR', label: 'Arabic' },
                                { code: 'RU', label: 'Russian' },
                                { code: 'ZH', label: 'Chinese' },
                                { code: 'JA', label: 'Japanese' },
                                { code: 'PL', label: 'Polish' },
                              ].map(({ code, label }) => (
                                <SelectItem key={code} value={code}>
                                  {label} ({code})
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="payment">
                <Card>
                  <CardHeader>
                    <CardTitle>Payment &amp; Supplements</CardTitle>
                  </CardHeader>

                  <CardContent className="space-y-4">
                    <div className="space-y-2 rounded-md border bg-muted/50 p-4 text-sm">
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Line Item Price</span>
                        <span className="font-medium">{formatCurrency(money.lineItem)}</span>
                      </div>

                      {totalSupplementAmount !== 0 && (
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">
                            {totalSupplementAmount > 0 ? 'Supplements' : 'Discounts'}
                          </span>
                          <span className={cn('font-medium', totalSupplementAmount < 0 && 'text-green-600')}>
                            {totalSupplementAmount > 0 ? '+' : ''}
                            {formatCurrency(totalSupplementAmount)}
                          </span>
                        </div>
                      )}

                      <Separator className="my-2" />

                      <div className="flex justify-between font-semibold">
                        <span>Subtotal</span>
                        <span>{formatCurrency(money.subtotal)}</span>
                      </div>

                      <div className="flex justify-between text-green-600">
                        <span className="font-medium">Deposit Paid</span>
                        <span className="font-medium">-{formatCurrency(money.deposit)}</span>
                      </div>

                      <Separator className="my-2 bg-muted-foreground/20" />

                      <div
                        className={cn(
                          'flex justify-between font-semibold text-base',
                          money.balance > 0 ? 'text-orange-600' : 'text-green-600'
                        )}
                      >
                        <span>Balance {money.balance > 0 ? 'Due' : 'Credit'}</span>
                        <span>{formatCurrency(Math.abs(money.balance))}</span>
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mt-6 mb-2">
                        <h4 className="text-sm font-medium">Supplement Details</h4>

                        <Dialog open={isSupplementFormOpen} onOpenChange={setSupplementFormOpen}>
                          <DialogTrigger asChild>
                            <Button size="sm" variant="outline" className="gap-1">
                              <PlusCircle className="h-4 w-4" />
                              Add
                            </Button>
                          </DialogTrigger>

                          <DialogContent>
                            <DialogHeader>
                              <DialogTitle>Add Supplement</DialogTitle>
                              <DialogDescription>Add an extra charge or discount to this order.</DialogDescription>
                            </DialogHeader>

                            <SupplementForm
                              orderId={orderId}
                              onFormSubmit={() => {
                                setSupplementFormOpen(false);
                                refetchSupplements();
                              }}
                            />
                          </DialogContent>
                        </Dialog>
                      </div>

                      {supplements.length > 0 ? (
                        <div className="rounded-md border">
                          <Table>
                            <TableHeader>
                              <TableRow>
                                <TableHead>Label</TableHead>
                                <TableHead className="text-right">Amount</TableHead>
                                <TableHead className="text-center w-[80px]">Driver</TableHead>
                                <TableHead className="w-[50px]" />
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {supplements.map((s) => (
                                <TableRow key={s.id}>
                                  <TableCell className="font-medium">{s.label}</TableCell>
                                  <TableCell
                                    className={cn('text-right font-medium', Number(s.amount) < 0 && 'text-green-600')}
                                  >
                                    {formatCurrency(s.amount)}
                                  </TableCell>
                                  <TableCell className="text-center">
                                    <Switch
                                      checked={s.visibleToDriver}
                                      onCheckedChange={async (checked) => {
                                        try {
                                          await api.supplements.updateVisibility(s.id, checked);
                                          refetchSupplements();
                                        } catch (e: any) {
                                          toast({ variant: 'destructive', title: 'Update Failed', description: e.message });
                                        }
                                      }}
                                    />
                                  </TableCell>
                                  <TableCell>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon"
                                      className="h-8 w-8 text-destructive hover:text-destructive"
                                      onClick={async () => {
                                        if (confirm(`Delete supplement "${s.label}"?`)) {
                                          try {
                                            await api.supplements.delete(s.id);
                                            toast({
                                              title: 'Supplement Deleted',
                                              description: `${s.label} has been removed.`,
                                            });
                                            refetchSupplements();
                                          } catch (e: any) {
                                            toast({
                                              variant: 'destructive',
                                              title: 'Delete Failed',
                                              description: e.message,
                                            });
                                          }
                                        }
                                      }}
                                    >
                                      <Trash2 className="h-4 w-4" />
                                      <span className="sr-only">Delete</span>
                                    </Button>
                                  </TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </div>
                      ) : (
                        <div className="text-sm text-muted-foreground text-center py-4 border border-dashed rounded-md">
                          No supplements added.
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="history">
                <OrderTimeline orderId={orderId} />
              </TabsContent>

              <TabsContent value="driver-history">
                <DriverHistoryTab orderId={orderId} orderNumber={order.shopifyOrderNumber} />
              </TabsContent>


              <Card>
                <CardHeader>
                  <CardTitle>Operational Note</CardTitle>
                </CardHeader>
                <CardContent>
                  <FormField
                    control={form.control}
                    name="note"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <Textarea
                            placeholder="Add any operational notes here..."
                            className="min-h-[100px]"
                            {...field}
                            value={field.value ?? ''}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Comment</CardTitle>
                  <CardDescription>Only you and other staff can see comments</CardDescription>
                </CardHeader>
                <CardContent>
                  <FormField
                    control={form.control}
                    name="comment"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <Textarea
                            placeholder="Add a staff comment..."
                            className="min-h-[100px]"
                            {...field}
                            value={field.value ?? ''}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </CardContent>
              </Card>
            </div>

            <div className="sticky bottom-0 -mx-4 -mb-6 mt-6 sm:hidden">
              <div className="bg-background/95 backdrop-blur-sm border-t p-4">
                <Button type="submit" disabled={isSaving || !isDirty} className="w-full">
                  <Save className="mr-2 h-4 w-4" />
                  {isSaving ? 'Saving...' : 'Save Changes'}
                </Button>
              </div>
            </div>
          </Tabs>
        </form>
      </Form>
    </AppLayout>
    </>
  );
}