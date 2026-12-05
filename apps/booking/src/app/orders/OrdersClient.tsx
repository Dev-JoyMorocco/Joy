'use client';

import * as React from 'react';
import {
  ColumnDef,
  ColumnFiltersState,
  SortingState,
  VisibilityState,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table';

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuTrigger,
  DropdownMenuCheckboxItem,
  DropdownMenuItem,
} from '@/components/ui/dropdown-menu';

import { PlusCircle, ChevronDown, Download, Clock, Users, MapPin, Calendar as CalendarIcon, Search, AlertCircle, TrendingUp, ChevronUp, X } from 'lucide-react';
import { Separator } from '@/components/ui/separator';

import type { Order, ShopifyStore, TransportType, OrderStatus, TourType } from '@/lib/types';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

import { useRouter, useSearchParams } from 'next/navigation';
import { format } from 'date-fns';
import { useToast } from '@/hooks/use-toast';

import { Checkbox } from '@/components/ui/checkbox';
import type { DateRange } from 'react-day-picker';
import { DatePickerWithRange } from '@/components/ui/date-range-picker';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

import { BulkActionsBar } from '@/components/orders/BulkActionsBar';
import { useIsMobile } from '@/hooks/use-mobile';
import CustomerCell from '@/components/orders/CustomerCell';
import { cn } from '@/lib/utils';
import { useOrders, useShopifyStores, useTransportTypes } from '@/lib/hooks';
import api from '@/lib/api-client';
import { useAuthContext } from '@/context/AuthContext';
import { Skeleton } from '@/components/ui/skeleton';
import TourCell from '@/components/orders/TourCell';
import { useMountedRef } from '@/hooks/use-mounted-ref';
import { Badge } from '@/components/ui/badge';
import { useLocalStorage } from '@/hooks/use-local-storage';
import { resolveStoreColor, storeBadgeStyle } from '@/lib/store-colors';
import type { StoreColor } from '@/lib/types';
import { Loader2 } from 'lucide-react';

const formatCurrency = (amount: number) =>
  new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(amount);

function toISODateOnly(d?: Date) {
  if (!d) return undefined;
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Store badge. The colour is whatever was chosen for that store in Admin
 * (Integrations → Edit store); stores with no colour set fall back to one
 * derived from the name, so a newly connected store is still distinguishable
 * before anyone picks one.
 */
const StoreBadge = ({ storeId, color }: { storeId?: string; color?: StoreColor | null }) => {
  if (!storeId) return null;
  return (
    <Badge
      variant="outline"
      className="text-[11px] font-semibold uppercase tracking-wide px-1.5 py-0 leading-5"
      style={storeBadgeStyle(resolveStoreColor(storeId, color))}
    >
      {storeId}
    </Badge>
  );
};

// Mobile Order Card
const OrderCard = ({ order, allOrders, storeColors }: { order: Order, allOrders: Order[], storeColors: Record<string, StoreColor | null> }) => {
    const router = useRouter();

    const getStatusColor = (status?: Order['status']) => {
        switch (status) {
            case 'New': return 'bg-primary/10 text-primary border-primary/20';
            case 'Updated': return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/50 dark:text-yellow-300 border-yellow-200 dark:border-yellow-800/50';
            case 'Completed': return 'bg-green-100 text-green-800 dark:bg-green-900/50 dark:text-green-300 border-green-200 dark:border-green-800/50';
            case 'Processed': return 'bg-teal-100 text-teal-800 dark:bg-teal-900/50 dark:text-teal-300 border-teal-200 dark:border-teal-800/50';
            case 'Canceled': return 'bg-destructive/10 text-destructive border-destructive/20';
            default: return 'bg-muted text-muted-foreground border-border';
        }
    };
    
    const getTourTypeColor = (type?: Order['tourType']) => {
        return type === 'Private'
        ? 'bg-purple-100 text-purple-800 dark:bg-purple-900/50 dark:text-purple-300 border-purple-200 dark:border-purple-800/50'
        : 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/50 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800/50';
    };

    const handleCardClick = (e: React.MouseEvent<HTMLDivElement>) => {
        const target = e.target as HTMLElement;
        if (target.closest('[data-radix-popover-trigger]') || target.closest('a, button')) {
            return;
        }
        router.push(`/orders/${order.id}`);
    };

    return (
        <Card className="hover:bg-muted/50 cursor-pointer" onClick={handleCardClick}>
            <CardHeader className="flex-row items-start justify-between gap-4 pb-3">
                <div className="flex-1 space-y-1.5 min-w-0">
                    {/* Store on the first line, order number beneath it */}
                    <div><StoreBadge storeId={(order as any).storeId} color={storeColors[(order as any).storeId]} /></div>
                    {order.shopifyOrderNumber && (
                        <div className="text-xs font-medium text-muted-foreground">{order.shopifyOrderNumber}</div>
                    )}
                    <CardTitle className="text-base font-semibold leading-none">
                        <CustomerCell order={order} allOrders={allOrders} />
                    </CardTitle>
                    <div className="flex items-center gap-2 flex-wrap">
                        {order.tourType && <Badge variant="outline" className={cn("text-xs", getTourTypeColor(order.tourType))}>{order.tourType}</Badge>}
                        <TourCell order={order} />
                    </div>
                </div>
                 <div className="flex items-center gap-2 flex-wrap justify-end">
                    {order.status && <Badge variant="outline" className={cn("text-xs", getStatusColor(order.status))}>{order.status}</Badge>}
                </div>
            </CardHeader>
            <CardContent className="space-y-3 pt-0 text-sm">
                <div className="space-y-2 text-muted-foreground">
                    <div className="flex items-center flex-wrap gap-x-4 gap-y-1">
                        {order.tourDate && <div className="flex items-center gap-2"><CalendarIcon className="h-4 w-4" /><span className="font-medium text-foreground">{format(new Date(order.tourDate), "dd-MM-yy")}</span></div>}
                        {order.tourHour && <div className="flex items-center gap-2"><Clock className="h-4 w-4" /><span className="font-medium text-foreground">{order.tourHour}</span></div>}
                        <div className="flex items-center gap-2"><Users className="h-4 w-4" /><span className="font-medium text-foreground">{order.pax} pax</span></div>
                    </div>
                    {order.pickupLocation && (
                        <div className="flex items-start gap-2 pt-1">
                            <MapPin className="h-4 w-4 mt-0.5 flex-shrink-0" />
                            <span className="line-clamp-2">{order.pickupLocation}</span>
                        </div>
                    )}
                </div>

                {(order.campType || order.roomType || order.transport) && <Separator className="my-3" />}

                {(order.campType || order.roomType || order.transport) && (
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        {order.campType && <p>Camp: <span className="font-medium">{order.campType}</span></p>}
                        {order.roomType && <p>Room: <span className="font-medium">{order.roomType}</span></p>}
                        {order.transport && <p>Transport: <span className="font-medium">{order.transport}</span></p>}
                    </div>
                )}
            </CardContent>
        </Card>
    );
};


export default function OrdersClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const isMobile = useIsMobile();
  const { user: currentUser } = useAuthContext();
  const canCreateOrder = currentUser?.role === 'Owner' || currentUser?.role === 'Admin';
  const [mounted, setMounted] = React.useState(false);
  const [statsCollapsed, setStatsCollapsed] = useLocalStorage('orders-stats-collapsed', false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  // server pagination
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = useLocalStorage('orders-page-size', 25);

  // filters — seeded from URL and kept in sync so Back button restores them
  const [statusTab, setStatusTab] = React.useState<string>(
    () => searchParams?.get('status') || 'all'
  );
  // `search` drives the input (instant), `debouncedSearch` drives the query (300ms)
  const [search, setSearch] = React.useState(
    () => searchParams?.get('search') || ''
  );
  const [debouncedSearch, setDebouncedSearch] = React.useState(search);

  React.useEffect(() => {
    if (search === debouncedSearch) return;
    const t = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(t);
  }, [search, debouncedSearch]);

  // True while the user has typed something the results don't reflect yet
  const isSearchPending = search !== debouncedSearch;

  const [filters, setFilters] = React.useState(() => {
    const from = searchParams?.get('from');
    const to = searchParams?.get('to');
    return {
      dateRange: from
        ? { from: new Date(from), to: to ? new Date(to) : undefined } as DateRange
        : undefined as DateRange | undefined,
      storeId: searchParams?.get('storeId') || 'all',
      tourType: searchParams?.get('tourType') || 'all',
      transport: searchParams?.get('transport') || 'all',
    };
  });

  // Keep URL in sync with filter state so Back button restores them
  React.useEffect(() => {
    const params = new URLSearchParams();
    if (statusTab !== 'all') params.set('status', statusTab);
    if (debouncedSearch.trim()) params.set('search', debouncedSearch.trim());
    if (filters.storeId !== 'all') params.set('storeId', filters.storeId);
    if (filters.tourType !== 'all') params.set('tourType', filters.tourType);
    if (filters.transport !== 'all') params.set('transport', filters.transport);
    if (filters.dateRange?.from) params.set('from', toISODateOnly(filters.dateRange.from)!);
    if (filters.dateRange?.to) params.set('to', toISODateOnly(filters.dateRange.to)!);
    router.replace(`?${params.toString()}`, { scroll: false });
  }, [statusTab, debouncedSearch, filters, router]);

  // Filter params shared by the table query and the export query, so an export
  // always covers exactly what the current filters match — not just the page shown.
  const filterParams = React.useMemo(() => ({
    storeId: filters.storeId === 'all' ? undefined : filters.storeId,
    status: statusTab === 'all' ? undefined : statusTab as OrderStatus,
    tourType: filters.tourType === 'all' ? undefined : filters.tourType as TourType,
    transport: filters.transport === 'all' ? undefined : filters.transport,
    startDate: toISODateOnly(filters.dateRange?.from),
    endDate: toISODateOnly(filters.dateRange?.to),
    search: debouncedSearch.trim() || undefined,
  }), [filters, statusTab, debouncedSearch]);

  const {
    orders,
    total,
    totalPages,
    loading: isLoading,
    error: ordersError,
    refetch: refetchOrders,
  } = useOrders({
    page,
    pageSize,
    ...filterParams,
  });

  const { stores: shopifyStores, error: storesError } = useShopifyStores();

  // internalName -> the colour chosen in Admin (null = derive it from the name)
  const storeColors = React.useMemo(
    () =>
      Object.fromEntries(
        (shopifyStores ?? []).map((s: any) => [s.internalName, (s.color ?? null) as StoreColor | null]),
      ) as Record<string, StoreColor | null>,
    [shopifyStores],
  );
  const { transportTypes: allTransportTypes, error: transportsError } = useTransportTypes(false);

  // KPI stats (independent from current filter state)
  const today = React.useMemo(() => new Date().toISOString().slice(0, 10), []);
  const tomorrow = React.useMemo(() => {
    const d = new Date(); d.setDate(d.getDate() + 1);
    return d.toISOString().slice(0, 10);
  }, []);
  const next7 = React.useMemo(() => {
    const d = new Date(); d.setDate(d.getDate() + 7);
    return d.toISOString().slice(0, 10);
  }, []);
  const { total: todayTotal, orders: todayOrders, loading: todayLoading } = useOrders({ startDate: today, endDate: today, pageSize: 200 });
  const { total: newTotal, loading: newLoading } = useOrders({ status: 'New' as OrderStatus, pageSize: 1 });
  const { total: tomorrowTotal, orders: tomorrowOrders, loading: tomorrowLoading } = useOrders({ startDate: tomorrow, endDate: tomorrow, pageSize: 200 });
  const { total: upcomingTotal, loading: upcomingLoading } = useOrders({ startDate: today, endDate: next7, pageSize: 1 });
  const todayPax = React.useMemo(() => todayOrders.reduce((s, o) => s + (o.pax || 0), 0), [todayOrders]);
  const tomorrowPax = React.useMemo(() => tomorrowOrders.reduce((s, o) => s + (o.pax || 0), 0), [tomorrowOrders]);
  const tomorrowHasPending = React.useMemo(
    () => tomorrowOrders.some(o => o.status !== 'Completed' && o.status !== 'Canceled'),
    [tomorrowOrders],
  );

  // Filter active for dropdowns
  const activeTransportTypes = React.useMemo(
    () => (allTransportTypes || []).filter(t => t.isActive),
    [allTransportTypes]
  );

  React.useEffect(() => {
    if (ordersError) toast({ title: 'Failed to load orders', description: ordersError, variant: 'destructive' });
  }, [ordersError, toast]);
  React.useEffect(() => {
    if (storesError) toast({ title: 'Failed to load stores', description: storesError, variant: 'destructive' });
  }, [storesError, toast]);
  React.useEffect(() => {
    if (transportsError) toast({ title: 'Failed to load transport types', description: transportsError, variant: 'destructive' });
  }, [transportsError, toast]);


  // table state
  const [sorting, setSorting] = React.useState<SortingState>([
    // { id: 'shopifyOrderNumber', desc: true },
  ]);
  const [columnFilters, setColumnFilters] = React.useState<ColumnFiltersState>([]);
  const [columnVisibility, setColumnVisibility] = useLocalStorage<VisibilityState>('orders-column-visibility', {});
  const [rowSelection, setRowSelection] = React.useState({});
  // "Select all N matching the filters" — spans every page, not just the rows on screen
  const [selectAllMatching, setSelectAllMatching] = React.useState(false);
  const [isExporting, setIsExporting] = React.useState(false);

  // Any filter change invalidates a cross-page selection
  React.useEffect(() => {
    setSelectAllMatching(false);
    setRowSelection({});
  }, [filterParams]);

  // Pull every order matching the current filters, page by page
  const fetchAllFiltered = React.useCallback(async (): Promise<Order[]> => {
    const CHUNK = 200;
    const MAX_ROWS = 10000; // safety valve so a huge filter can't hang the browser
    const all: Order[] = [];
    let currentPage = 1;
    let pages = 1;
    do {
      const res = await api.orders.list({ ...filterParams, page: currentPage, pageSize: CHUNK } as any);
      all.push(...(res.orders ?? []));
      pages = res.totalPages || 1;
      currentPage += 1;
    } while (currentPage <= pages && all.length < MAX_ROWS);
    return all;
  }, [filterParams]);

  // helper: patch an order
  const patchOrder = React.useCallback(
    async (orderId: string, patch: Partial<Order>, successMsg: string) => {
      try {
        await api.orders.update(orderId, patch as any);
        toast({ title: 'Saved', description: successMsg });
        refetchOrders();
      } catch (e: any) {
        toast({
          title: 'Update failed',
          description: e.message || 'Could not save changes.',
          variant: 'destructive',
        });
      }
    },
    [refetchOrders, toast],
  );

  const handleExport = async (format: 'csv' | 'pdf') => {
    if (isExporting) return;

    const selectedRows = table.getFilteredSelectedRowModel().rows;
    // An explicit per-row selection wins; otherwise export everything the filters
    // match (all pages), never just the rows currently rendered.
    const useAllFiltered = selectAllMatching || selectedRows.length === 0;

    // Open the print window up-front, while we still have the user gesture —
    // popup blockers reject a window.open() that happens after an await.
    let printWindow: Window | null = null;
    if (format === 'pdf') {
      printWindow = window.open('', '_blank');
      printWindow?.document.write(
        '<!DOCTYPE html><html><head><meta charset="utf-8"><title>Preparing export…</title></head>' +
        '<body style="font-family:Arial,sans-serif;padding:24px;color:#111">Preparing export…</body></html>',
      );
    }

    let rowsToExport: any[];
    setIsExporting(true);
    try {
      if (useAllFiltered) {
        if (total > pageSize) {
          toast({ title: 'Preparing export', description: `Fetching ${total} order(s)…` });
        }
        rowsToExport = await fetchAllFiltered();
      } else {
        rowsToExport = selectedRows.map((r) => r.original);
      }
    } catch (e: any) {
      setIsExporting(false);
      printWindow?.close();
      toast({
        title: 'Export failed',
        description: e?.message || 'Could not load orders for export.',
        variant: 'destructive',
      });
      return;
    }
    setIsExporting(false);

    if (!rowsToExport.length) {
      printWindow?.close();
      toast({ title: 'Nothing to export', description: 'No orders to export.' });
      return;
    }

    if (format === 'csv') {
      const headers = [
        'Order #', 'Status', 'Customer', 'Email', 'Phone',
        'Tour Type', 'Transport', 'Arrival Date', 'Departure Date',
        'Pax', 'Total', 'Deposit', 'Balance', 'Store', 'Created At',
      ];
      const rows = rowsToExport.map((o: any) => [
        o.shopifyOrderNumber ?? '',
        o.status ?? '',
        o.customerName ?? '',
        o.customerEmail ?? '',
        o.customerPhone ?? '',
        o.tourType ?? '',
        o.transport ?? '',
        o.arrivalDate ?? '',
        o.departureDate ?? '',
        o.pax ?? '',
        o.totalPrice ?? '',
        o.depositAmount ?? '',
        o.balanceAmount ?? '',
        o.storeId ?? '',
        o.createdAt ? new Date(o.createdAt).toLocaleDateString() : '',
      ]);

      const csvContent = [headers, ...rows]
        .map((row) =>
          row.map((cell: any) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','),
        )
        .join('\n');

      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `orders-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      URL.revokeObjectURL(url);

      toast({
        title: 'Export Complete',
        description: `${rowsToExport.length} order(s) exported as CSV.`,
      });
    } else {
      // PDF — build a print-ready HTML page and open in new window
      const printRows = rowsToExport.map((o: any) => `
        <tr>
          <td>${o.shopifyOrderNumber ?? ''}</td>
          <td>${o.customerName ?? ''}</td>
          <td>${o.customerEmail ?? ''}</td>
          <td>${o.tourCode ?? ''}</td>
          <td>${o.tourDate ? new Date(o.tourDate).toLocaleDateString('en-GB') : ''}</td>
          <td>${o.pax ?? ''}</td>
          <td>${o.status ?? ''}</td>
          <td>${o.tourType ?? ''}</td>
          <td>${o.transport ?? ''}</td>
          <td style="text-align:right">${o.lineItemPrice ? Number(o.lineItemPrice).toFixed(2) + ' €' : ''}</td>
        </tr>`).join('');

      const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Orders Export — ${new Date().toLocaleDateString('en-GB')}</title>
  <style>
    @page { size: A4 landscape; margin: 10mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: Arial, sans-serif; font-size: 11px; color: #111; padding: 20px; }
    h1 { font-size: 16px; margin-bottom: 4px; }
    p { font-size: 11px; color: #666; margin-bottom: 16px; }
    table { width: 100%; border-collapse: collapse; table-layout: auto; }
    th { background: #f3f4f6; text-align: left; padding: 6px 8px; border: 1px solid #e5e7eb; font-size: 10px; text-transform: uppercase; letter-spacing: 0.05em; }
    td { padding: 5px 8px; border: 1px solid #e5e7eb; vertical-align: top; }
    tr:nth-child(even) td { background: #f9fafb; }
    /* Repeat the header on every printed page and never split a row */
    thead { display: table-header-group; }
    tfoot { display: table-footer-group; }
    tr { page-break-inside: avoid; break-inside: avoid; }
    @media print {
      body { padding: 0; }
      th { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      tr:nth-child(even) td { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
  </style>
</head>
<body>
  <h1>Joy Morocco — Orders</h1>
  <p>Exported ${new Date().toLocaleString('en-GB')} · ${rowsToExport.length} order(s)</p>
  <table>
    <thead>
      <tr>
        <th>Order #</th><th>Customer</th><th>Email</th><th>Tour</th>
        <th>Tour Date</th><th>PAX</th><th>Status</th><th>Type</th>
        <th>Transport</th><th>Amount</th>
      </tr>
    </thead>
    <tbody>${printRows}</tbody>
  </table>
</body>
</html>`;

      const win = printWindow ?? window.open('', '_blank');
      if (!win) {
        toast({
          title: 'Popup blocked',
          description: 'Allow popups for this site to export as PDF.',
          variant: 'destructive',
        });
        return;
      }

      win.document.open();
      win.document.write(html);
      win.document.close();
      win.focus();
      setTimeout(() => win.print(), 500);

      toast({ title: 'PDF Ready', description: `Print dialog opened for ${rowsToExport.length} order(s).` });
    }
  };

  // statuses WITHOUT New/Updated (backend auto)
  const selectableStatuses: OrderStatus[] = ['Completed', 'Canceled'] as OrderStatus[];

  const statusConfig: Partial<Record<Order['status'], string>> = {
    New: 'bg-blue-500',
    Updated: 'bg-yellow-500',
    Completed: 'bg-green-500',
    Processed: 'bg-teal-500',
    Canceled: 'bg-red-500',
  };

  const columns: ColumnDef<Order>[] = [
    {
      id: 'select',
      header: ({ table }) => (
        <Checkbox
          checked={
            selectAllMatching ||
            table.getIsAllPageRowsSelected() ||
            (table.getIsSomePageRowsSelected() && 'indeterminate')
          }
          onCheckedChange={(value) => {
            if (!value) setSelectAllMatching(false);
            table.toggleAllPageRowsSelected(!!value);
          }}
          aria-label="Select all"
        />
      ),
      cell: ({ row }) => (
        <Checkbox
          checked={row.getIsSelected()}
          onCheckedChange={(value) => {
            setSelectAllMatching(false);
            row.toggleSelected(!!value);
          }}
          aria-label="Select row"
        />
      ),
      enableSorting: false,
      enableHiding: false,
    },
    {
      accessorKey: 'shopifyOrderNumber',
      header: 'Order',
      cell: ({ row }) => {
        const order = row.original as any;
        return (
          <div className="space-y-1">
            <div className="font-medium">{order.shopifyOrderNumber}</div>
            <div className="hidden md:block"><StoreBadge storeId={order.storeId} color={storeColors[order.storeId]} /></div>
          </div>
        );
      },
    },
    {
      accessorKey: 'customerName',
      header: 'Customer',
      cell: ({ row }) => <CustomerCell order={row.original as any} allOrders={orders} />,
    },
    {
      accessorKey: 'tourDate',
      header: 'Tour Date',
      cell: ({ row }) => {
        const tourDate = (row.original as any).tourDate;
        if (!tourDate) return <span className="text-muted-foreground">N/A</span>;
        return format(new Date(tourDate), 'dd-MM-yy');
      },
    },
    {
      accessorKey: 'tourCode',
      header: 'Tour',
      cell: ({ row }) => {
          return (
              <div>
                  <TourCell order={row.original as any} />
                  <div className="text-xs text-muted-foreground mt-1">{row.original.pax} PAX</div>
              </div>
          )
      }
    },
    
    // status: show chip always, dropdown allows Completed/Canceled only
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => {
        const order = row.original as any;
        const current = order.status as Order['status'];

        const chip = (
          <div className="flex items-center gap-2">
            <span className={cn('h-2 w-2 rounded-full', statusConfig[current])} />
            <span>{current}</span>
          </div>
        );

        return (
          <Select
            value={selectableStatuses.includes(current) ? current : undefined}
            onValueChange={(value: Order['status']) => {
              patchOrder(order.id, { status: value }, `Order ${order.shopifyOrderNumber} status set to ${value}.`);
            }}
          >
            <SelectTrigger className="w-[140px]">
              <SelectValue placeholder={<>{chip}</>} />
            </SelectTrigger>
            <SelectContent>
              {selectableStatuses.map((s) => (
                <SelectItem key={s} value={s}>
                  <div className="flex items-center gap-2">
                    <span className={cn('h-2 w-2 rounded-full', statusConfig[s])} />
                    <span>{s}</span>
                  </div>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        );
      },
    },

    // transport: locked unless status === Completed
    {
      accessorKey: 'transport',
      header: 'Transport',
      cell: ({ row }) => {
        const order = row.original as any;
        const isLocked = order.status !== 'Completed';
        const currentTransport = allTransportTypes?.find((t: TransportType) => t.code === order.transport);
        const isInactive = currentTransport && !currentTransport.isActive;

        return (
          <Select
            value={order.transport ?? ''}
            disabled={isLocked}
            onValueChange={(v) => {
              patchOrder(
                order.id,
                { transport: v === 'none' ? null : v },
                `Transport updated for ${order.shopifyOrderNumber}.`
              );
            }}
          >
            <SelectTrigger className={cn('w-[120px]', isLocked && 'opacity-50 cursor-not-allowed')}>
              <SelectValue placeholder="Select...">
                {order.transport ? (
                  <span className={isInactive ? 'text-muted-foreground' : ''}>{order.transport}</span>
                ) : (
                  <span className="text-muted-foreground">{isLocked ? '—' : 'None'}</span>
                )}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {activeTransportTypes.map((t: TransportType) => (
                <SelectItem key={t.id} value={t.code}>{t.code}</SelectItem>
              ))}
              <SelectItem value="none">No Transport</SelectItem>
            </SelectContent>
          </Select>
        );
      },
    },
    {
      accessorKey: 'lineItemPrice',
      header: () => <div className="text-right">Amount</div>,
      cell: ({ row }) => {
        const order = row.original as any;
        const subtotal = Number(order.lineItemPrice ?? 0);
        const deposit = Number(order.depositAmount ?? 0);
        const balance = subtotal - deposit;

        return (
          <div className="text-right">
            <div className="font-medium">{formatCurrency(subtotal)}</div>
            <div className="text-xs text-muted-foreground">
              {formatCurrency(deposit)} /{' '}
              <span className="text-orange-600">{formatCurrency(balance)}</span>
            </div>
          </div>
        );
      },
    },
     {
        accessorKey: 'createdAt',
        header: 'Created At',
        cell: ({ row }) => {
            const date = (row.original as any).createdAt;
            if (!date) return 'N/A';
            return format(new Date(date), 'dd-MM-yy HH:mm');
        }
    },
     {
        accessorKey: 'shopifyCreatedAt',
        header: 'Created (Shopify)',
        cell: ({ row }) => {
            const date = (row.original as any).shopifyCreatedAt;
            if (!date) return 'N/A';
            return format(new Date(date), 'dd-MM-yy HH:mm');
        }
    },
  ];

  const table = useReactTable({
    data: orders,
    columns,
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,

    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),

    onColumnVisibilityChange: setColumnVisibility,
    onRowSelectionChange: setRowSelection,

    state: { sorting, columnFilters, columnVisibility, rowSelection },
    
    initialState: {
        columnVisibility: {
            createdAt: false,
            shopifyCreatedAt: false,
        }
    },
  });

  // responsive columns
  React.useEffect(() => {
    // Only run this logic on initial mount
    if (Object.keys(columnVisibility).length > 0) return;

    const initialVisibility = {
      tourCode: !isMobile,
      transport: !isMobile,
      lineItemPrice: !isMobile,
      createdAt: false,
      shopifyCreatedAt: false,
    };
    table.setColumnVisibility(initialVisibility);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMobile]);


  const NON_NAVIGATING_COLUMNS = ['select', 'transport', 'customerName', 'status', 'tourCode'];

  // Export scope: an explicit row selection, otherwise everything the filters match
  const selectedRowCount = table.getFilteredSelectedRowModel().rows.length;
  const exportsAllFiltered = selectAllMatching || selectedRowCount === 0;
  const exportScopeLabel = exportsAllFiltered
    ? `Exports all ${total} filtered order(s)`
    : `Exports ${selectedRowCount} selected order(s)`;
  // Offer "select all matching" once the page is fully selected but more pages exist
  const showSelectAllBanner =
    !isMobile && !isLoading && total > orders.length &&
    (selectAllMatching || (orders.length > 0 && table.getIsAllPageRowsSelected()));

  const renderDesktopSkeleton = () => {
    const visibleColumnCount = table.getVisibleLeafColumns().length;
    return [...Array(10)].map((_, i) => (
      <TableRow key={i}>
        {[...Array(visibleColumnCount)].map((_, j) => (
          <TableCell key={j}>
            <Skeleton className="h-6 w-full" />
          </TableCell>
        ))}
      </TableRow>
    ));
  };

  const renderMobileSkeleton = () => {
     return [...Array(5)].map((_, i) => (
        <Card key={i}>
            <CardHeader className="flex-row items-start justify-between gap-4 pb-2">
                <Skeleton className="h-6 w-3/4" />
                <div className="flex items-center gap-2">
                    <Skeleton className="h-6 w-16" />
                    <Skeleton className="h-6 w-16" />
                </div>
            </CardHeader>
            <CardContent className="space-y-3 pt-2">
                <Skeleton className="h-5 w-full" />
                <Skeleton className="h-5 w-1/2" />
            </CardContent>
        </Card>
    ));
  }

  // Column labels + hide internal ids
  const columnLabel: Record<string, string> = {
    shopifyOrderNumber: 'Order',
    customerName: 'Customer',
    tourDate: 'Tour Date',
    tourCode: 'Tour',
    status: 'Status',
    transport: 'Transport',
    lineItemPrice: 'Amount',
    createdAt: 'Created At',
    shopifyCreatedAt: 'Created (Shopify)',
  };

    // ⭐ ADD THIS - Don't render until component is mounted
  if (!mounted) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center p-12">
          <Loader2 className="h-8 w-8 animate-spin" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Tabs defaultValue="all" value={statusTab} onValueChange={(value) => { setStatusTab(value); setPage(1); }}>
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Orders</CardTitle>
              <CardDescription>Newest Shopify orders appear first.</CardDescription>
            </div>
            <button
              type="button"
              onClick={() => setStatsCollapsed((v) => !v)}
              className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors border rounded-md px-2.5 py-1.5"
            >
              <TrendingUp className="h-3.5 w-3.5" />
              {statsCollapsed ? 'Show Stats' : 'Hide Stats'}
              <ChevronUp className={cn('h-3.5 w-3.5 transition-transform', statsCollapsed && 'rotate-180')} />
            </button>
          </div>

          {(() => {
            const todayDate = new Date();
            const tomorrowDate = new Date(); tomorrowDate.setDate(tomorrowDate.getDate() + 1);
            const next7Date = new Date(); next7Date.setDate(next7Date.getDate() + 7);

            const kpis = [
              {
                label: "Today's Tours",
                value: todayLoading ? null : todayTotal,
                sub: todayLoading ? null : `${todayPax} pax`,
                icon: CalendarIcon,
                color: 'text-blue-600 bg-blue-50',
                onClick: () => {
                  setFilters(f => ({ ...f, dateRange: { from: todayDate, to: todayDate } }));
                  setStatusTab('all');
                  setPage(1);
                },
              },
              {
                label: "Tomorrow's Tours",
                value: tomorrowLoading ? null : tomorrowTotal,
                sub: tomorrowLoading ? null : (tomorrowHasPending ? `${tomorrowPax} pax — pending` : `${tomorrowPax} pax`),
                icon: CalendarIcon,
                color: (!tomorrowLoading && tomorrowHasPending) ? 'text-red-600 bg-red-50' : 'text-indigo-600 bg-indigo-50',
                alert: !tomorrowLoading && tomorrowHasPending,
                onClick: () => {
                  setFilters(f => ({ ...f, dateRange: { from: tomorrowDate, to: tomorrowDate } }));
                  setStatusTab('all');
                  setPage(1);
                },
              },
              {
                label: 'New Orders',
                value: newLoading ? null : newTotal,
                sub: newLoading ? null : (newTotal > 0 ? 'Need attention' : 'All clear'),
                icon: AlertCircle,
                color: (newTotal ?? 0) > 0 ? 'text-amber-600 bg-amber-50' : 'text-green-600 bg-green-50',
                onClick: () => {
                  setStatusTab('New');
                  setFilters(f => ({ ...f, dateRange: undefined }));
                  setPage(1);
                },
              },
              {
                label: 'Next 7 Days',
                value: upcomingLoading ? null : upcomingTotal,
                sub: upcomingLoading ? null : 'Upcoming tours',
                icon: TrendingUp,
                color: 'text-purple-600 bg-purple-50',
                onClick: () => {
                  setFilters(f => ({ ...f, dateRange: { from: todayDate, to: next7Date } }));
                  setStatusTab('all');
                  setPage(1);
                },
              },
            ];

            if (statsCollapsed) {
              return (
                <div className="flex flex-wrap gap-x-4 gap-y-1 pt-2">
                  {kpis.map((kpi) => (
                    <button
                      key={kpi.label}
                      type="button"
                      className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
                      onClick={kpi.onClick}
                    >
                      <span className={cn('font-medium', kpi.alert && 'text-red-600')}>
                        {kpi.value === null ? '…' : kpi.value}
                      </span>
                      {kpi.label}
                    </button>
                  ))}
                </div>
              );
            }

            return (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 pt-2">
                {kpis.map((kpi) => {
                  const Icon = kpi.icon;
                  return (
                    <button
                      key={kpi.label}
                      type="button"
                      className="text-left w-full"
                      onClick={kpi.onClick}
                    >
                      <div className={cn(
                        'rounded-lg border p-2.5 sm:p-3 flex items-center gap-2 sm:gap-3 transition-shadow cursor-pointer hover:shadow-sm',
                        kpi.alert && 'border-red-200 bg-red-50/30',
                      )}>
                        <div className={cn('rounded-full p-1.5 sm:p-2 shrink-0', kpi.color)}>
                          <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-[11px] sm:text-xs text-muted-foreground truncate leading-tight">{kpi.label}</p>
                          {kpi.value === null
                            ? <Skeleton className="h-5 w-10 mt-0.5" />
                            : <p className={cn('text-lg sm:text-xl font-bold leading-tight', kpi.alert && 'text-red-600')}>{kpi.value}</p>
                          }
                          {kpi.sub && kpi.value !== null && (
                            <p className={cn('text-[11px] sm:text-xs truncate', kpi.alert ? 'text-red-500' : 'text-muted-foreground')}>{kpi.sub}</p>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            );
          })()}
        </CardHeader>

        <CardContent>
          {/* Filters */}
          {(() => {
            const hasActiveFilters =
              filters.dateRange !== undefined ||
              filters.storeId !== 'all' ||
              filters.tourType !== 'all' ||
              filters.transport !== 'all' ||
              statusTab !== 'all' ||
              search.trim() !== '';

            // Clearing skips the debounce — an explicit action should feel immediate
            function clearSearch() {
              setSearch('');
              setDebouncedSearch('');
              setPage(1);
            }

            function clearFilters() {
              setFilters({ dateRange: undefined, storeId: 'all', tourType: 'all', transport: 'all' });
              setStatusTab('all');
              clearSearch();
            }

            const statusTabs = (
              <TabsList className="w-max h-8 gap-0">
                <TabsTrigger value="all" className="h-7 px-3 text-xs">All</TabsTrigger>
                <TabsTrigger value="New" className="h-7 px-3 text-xs">New</TabsTrigger>
                <TabsTrigger value="Updated" className="h-7 px-3 text-xs">Updated</TabsTrigger>
                <TabsTrigger value="Completed" className="h-7 px-3 text-xs">Completed</TabsTrigger>
                <TabsTrigger value="Processed" className="h-7 px-3 text-xs">Processed</TabsTrigger>
                <TabsTrigger value="Canceled" className="h-7 px-3 text-xs">Canceled</TabsTrigger>
              </TabsList>
            );

            const clearBtn = hasActiveFilters && (
              <Button variant="ghost" size="sm" className="shrink-0 h-9 px-2.5 text-xs text-muted-foreground gap-1" onClick={clearFilters}>
                <X className="h-3.5 w-3.5" />
                Clear
              </Button>
            );

            if (isMobile) {
              return (
                <div className="space-y-3 mb-4 pt-3">
                  {/* Row 1 — search + clear */}
                  <div className="space-y-1.5">
                    <label
                      htmlFor="orders-search-mobile"
                      className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                    >
                      <Search className="h-3.5 w-3.5" />
                      Search orders
                    </label>
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        {isSearchPending
                          ? <Loader2 className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-primary animate-spin pointer-events-none" />
                          : <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />}
                        {/* text-base keeps iOS from zooming in on focus */}
                        <Input
                          id="orders-search-mobile"
                          placeholder="Name, email, phone, order # or tour"
                          value={search}
                          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                          className="pl-10 pr-9 h-11 text-base rounded-lg border-2 border-primary/30 bg-background shadow-sm focus-visible:border-primary"
                        />
                        {search && (
                          <button
                            type="button"
                            onClick={clearSearch}
                            aria-label="Clear search"
                            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted-foreground hover:bg-muted"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                      {clearBtn}
                    </div>
                    {debouncedSearch.trim() && !isLoading && (
                      <p className="text-xs text-muted-foreground">
                        {total} result{total === 1 ? '' : 's'} for “{debouncedSearch.trim()}”
                      </p>
                    )}
                  </div>

                  {/* Row 2 — status chips scrollable */}
                  <div className="overflow-x-auto -mx-4 px-4 pb-0.5">
                    {statusTabs}
                  </div>

                  {/* Row 3 — secondary filters 2-col grid */}
                  <div className="grid grid-cols-2 gap-2">
                    {/* Date range — two native date inputs styled as buttons */}
                    <div className="relative">
                      <Button
                        type="button"
                        variant="outline"
                        className={cn('w-full justify-start gap-2 font-normal text-xs pointer-events-none', !filters.dateRange?.from && 'text-muted-foreground')}
                        tabIndex={-1}
                        aria-hidden="true"
                      >
                        <CalendarIcon className="h-3.5 w-3.5 shrink-0" />
                        {filters.dateRange?.from ? format(filters.dateRange.from, 'dd-MM-yy') : 'From'}
                      </Button>
                      <input
                        type="date"
                        value={toISODateOnly(filters.dateRange?.from) ?? ''}
                        max={toISODateOnly(filters.dateRange?.to)}
                        onChange={(e) => {
                          const v = e.target.value;
                          const from = v ? new Date(v + 'T12:00:00') : undefined;
                          setFilters(f => {
                            const to = f.dateRange?.to;
                            return { ...f, dateRange: (from || to) ? { from, to } : undefined };
                          });
                          setPage(1);
                        }}
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                        aria-label="From date"
                      />
                    </div>
                    <div className="relative">
                      <Button
                        type="button"
                        variant="outline"
                        className={cn('w-full justify-start gap-2 font-normal text-xs pointer-events-none', !filters.dateRange?.to && 'text-muted-foreground')}
                        tabIndex={-1}
                        aria-hidden="true"
                      >
                        <CalendarIcon className="h-3.5 w-3.5 shrink-0" />
                        {filters.dateRange?.to ? format(filters.dateRange.to, 'dd-MM-yy') : 'To'}
                      </Button>
                      <input
                        type="date"
                        value={toISODateOnly(filters.dateRange?.to) ?? ''}
                        min={toISODateOnly(filters.dateRange?.from)}
                        onChange={(e) => {
                          const v = e.target.value;
                          const to = v ? new Date(v + 'T12:00:00') : undefined;
                          setFilters(f => {
                            const from = f.dateRange?.from;
                            return { ...f, dateRange: (from || to) ? { from, to } : undefined };
                          });
                          setPage(1);
                        }}
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                        aria-label="To date"
                      />
                    </div>
                    <Select value={filters.tourType} onValueChange={(value) => { setFilters({ ...filters, tourType: value }); setPage(1); }}>
                      <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="Tour Type" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Types</SelectItem>
                        <SelectItem value="Shared">Shared</SelectItem>
                        <SelectItem value="Private">Private</SelectItem>
                      </SelectContent>
                    </Select>
                    <Select value={filters.transport} onValueChange={(value) => { setFilters({ ...filters, transport: value }); setPage(1); }}>
                      <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="Transport" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Transport</SelectItem>
                        {activeTransportTypes.map((t) => (<SelectItem key={t.id} value={t.code}>{t.code}</SelectItem>))}
                      </SelectContent>
                    </Select>
                    <div className="col-span-2">
                      <Select value={filters.storeId} onValueChange={(value) => { setFilters({ ...filters, storeId: value }); setPage(1); }}>
                        <SelectTrigger className="h-9 text-xs w-full"><SelectValue placeholder="All Stores" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All Stores</SelectItem>
                          {(shopifyStores || []).map((store) => (<SelectItem key={store.id} value={(store as any).internalName}>{(store as any).internalName}</SelectItem>))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>
              );
            }

            // Desktop — old flat layout
            return (
              <div className="space-y-2 mb-4">
                {/* Row 1 — status tabs + secondary filters inline */}
                <div className="flex flex-wrap items-center gap-2">
                  {statusTabs}
                  <DatePickerWithRange
                    date={filters.dateRange}
                    onDateChange={(range) => { setFilters({ ...filters, dateRange: range }); setPage(1); }}
                    numberOfMonths={2}
                    buttonClassName="h-9 text-xs"
                  />
                  <Select value={filters.tourType} onValueChange={(value) => { setFilters({ ...filters, tourType: value }); setPage(1); }}>
                    <SelectTrigger className="h-9 text-xs w-[120px]"><SelectValue placeholder="Tour Type" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Types</SelectItem>
                      <SelectItem value="Shared">Shared</SelectItem>
                      <SelectItem value="Private">Private</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select value={filters.transport} onValueChange={(value) => { setFilters({ ...filters, transport: value }); setPage(1); }}>
                    <SelectTrigger className="h-9 text-xs w-[130px]"><SelectValue placeholder="Transport" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Transport</SelectItem>
                      {activeTransportTypes.map((t) => (<SelectItem key={t.id} value={t.code}>{t.code}</SelectItem>))}
                    </SelectContent>
                  </Select>
                  <Select value={filters.storeId} onValueChange={(value) => { setFilters({ ...filters, storeId: value }); setPage(1); }}>
                    <SelectTrigger className="h-9 text-xs w-[130px]"><SelectValue placeholder="All Stores" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Stores</SelectItem>
                      {(shopifyStores || []).map((store) => (<SelectItem key={store.id} value={(store as any).internalName}>{(store as any).internalName}</SelectItem>))}
                    </SelectContent>
                  </Select>
                  {clearBtn}
                </div>

                {/* Row 2 — search */}
                <div className="flex items-center gap-3">
                  <div className="relative flex-1">
                    {isSearchPending
                      ? <Loader2 className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-primary animate-spin pointer-events-none" />
                      : <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />}
                    <Input
                      placeholder="Search by name, email, phone, order # or tour — multiple words narrow the results"
                      value={search}
                      onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                      className="pl-10 pr-9 h-9"
                    />
                    {search && (
                      <button
                        type="button"
                        onClick={clearSearch}
                        aria-label="Clear search"
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted-foreground hover:bg-muted"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  {debouncedSearch.trim() && !isLoading && (
                    <p className="shrink-0 text-xs text-muted-foreground">
                      {total} result{total === 1 ? '' : 's'}
                    </p>
                  )}
                </div>
              </div>
            );
          })()}


          <div>
            {isMobile ? (
                <div className="space-y-4">
                    {isLoading ? renderMobileSkeleton() : orders.map(order => (
                        <OrderCard key={order.id} order={order} allOrders={orders} storeColors={storeColors} />
                    ))}
                    {(!isLoading && orders.length === 0) && (
                        <div className="text-center text-muted-foreground py-12">No results.</div>
                    )}
                </div>
            ) : (
                <>
                    <div className="flex items-center pb-4 gap-2">
                        <div className="ml-auto flex items-center gap-2">
                            <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button variant="outline">
                                Columns <ChevronDown className="ml-2 h-4 w-4" />
                                </Button>
                            </DropdownMenuTrigger>

                            <DropdownMenuContent align="end">
                                <DropdownMenuLabel>Show / hide columns</DropdownMenuLabel>

                                {table
                                .getAllColumns()
                                .filter((c) => c.getCanHide())
                                .map((column) => (
                                    <DropdownMenuCheckboxItem
                                    key={column.id}
                                    checked={column.getIsVisible()}
                                    onCheckedChange={(value) => column.toggleVisibility(!!value)}
                                    >
                                    {columnLabel[column.id] || column.id}
                                    </DropdownMenuCheckboxItem>
                                ))}
                            </DropdownMenuContent>
                            </DropdownMenu>

                            <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-10 gap-1"
                                    disabled={isExporting}
                                >
                                    {isExporting
                                      ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                      : <Download className="h-3.5 w-3.5" />}
                                    <span className="sr-only sm:not-sr-only sm:whitespace-nowrap">
                                    Export
                                    </span>
                                </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end">
                                <DropdownMenuLabel className="font-normal text-xs text-muted-foreground">
                                    {exportScopeLabel}
                                </DropdownMenuLabel>
                                <DropdownMenuItem disabled={isExporting} onClick={() => handleExport('csv')}>
                                    Export as CSV
                                </DropdownMenuItem>
                                <DropdownMenuItem disabled={isExporting} onClick={() => handleExport('pdf')}>
                                    Export as PDF
                                </DropdownMenuItem>
                                </DropdownMenuContent>
                            </DropdownMenu>

                            {canCreateOrder && (
                            <Button size="sm" className="h-10 gap-1" onClick={() => router.push('/orders/new')}>
                              <PlusCircle className="h-3.5 w-3.5" />
                              <span className="sr-only sm:not-sr-only sm:whitespace-nowrap">Add Order</span>
                            </Button>
                            )}
                        </div>
                    </div>

                    {showSelectAllBanner && (
                        <div className="mb-4 flex flex-wrap items-center justify-center gap-2 rounded-md border bg-muted/50 px-4 py-2.5 text-sm">
                            {selectAllMatching ? (
                                <>
                                    <span>All <strong>{total}</strong> orders matching the current filters are selected for export.</span>
                                    <Button
                                        variant="link"
                                        size="sm"
                                        className="h-auto p-0"
                                        onClick={() => { setSelectAllMatching(false); table.resetRowSelection(); }}
                                    >
                                        Clear selection
                                    </Button>
                                </>
                            ) : (
                                <>
                                    <span>All <strong>{orders.length}</strong> orders on this page are selected.</span>
                                    <Button
                                        variant="link"
                                        size="sm"
                                        className="h-auto p-0"
                                        onClick={() => setSelectAllMatching(true)}
                                    >
                                        Select all {total} orders matching the filters
                                    </Button>
                                </>
                            )}
                        </div>
                    )}

                    <div className="rounded-md border">
                        <Table>
                            <TableHeader>
                            {table.getHeaderGroups().map((headerGroup) => (
                                <TableRow key={headerGroup.id}>
                                {headerGroup.headers.map((header) => (
                                    <TableHead key={header.id}>
                                    {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                                    </TableHead>
                                ))}
                                </TableRow>
                            ))}
                            </TableHeader>

                            <TableBody>
                            {isLoading ? (
                                renderDesktopSkeleton()
                            ) : table.getRowModel().rows?.length ? (
                                table.getRowModel().rows.map((row) => (
                                <TableRow key={row.id} data-state={row.getIsSelected() && 'selected'}>
                                    {row.getVisibleCells().map((cell) => (
                                    <TableCell
                                        key={cell.id}
                                        onClick={(e) => {
                                        if (NON_NAVIGATING_COLUMNS.includes(cell.column.id)) {
                                            e.stopPropagation();
                                            return;
                                        }
                                        router.push(`/orders/${(row.original as any).id}`);
                                        }}
                                        className={NON_NAVIGATING_COLUMNS.includes(cell.column.id) ? '' : 'cursor-pointer'}
                                    >
                                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                                    </TableCell>
                                    ))}
                                </TableRow>
                                ))
                            ) : (
                                <TableRow>
                                <TableCell colSpan={columns.length} className="h-24 text-center">
                                    No results.
                                </TableCell>
                                </TableRow>
                            )}
                            </TableBody>
                        </Table>
                    </div>
                </>
            )}

            {/* pagination */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 py-4">
              <div className="text-sm text-muted-foreground">
                Page {page} / {totalPages} • {total} orders
                {!isMobile && (selectAllMatching ? ` • all ${total} selected` : ` • ${selectedRowCount} selected`)}
              </div>

              <div className="flex items-center gap-2">
                <Select
                  value={String(pageSize)}
                  onValueChange={(v) => {
                    const newPageSize = Number(v);
                    const newPage = Math.floor(((page - 1) * pageSize) / newPageSize) + 1;
                    setPage(newPage);
                    setPageSize(newPageSize);
                  }}
                >
                  <SelectTrigger className="w-[120px] hidden sm:flex">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[10, 25, 50, 100].map((n) => (
                      <SelectItem key={n} value={String(n)}>
                        {n} / page
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Button variant="outline" size="sm" onClick={() => setPage(1)} disabled={page <= 1} className="hidden sm:flex">
                  First
                </Button>

                <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1}>
                  Previous
                </Button>

                <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page >= totalPages}>
                  Next
                </Button>

                <Button variant="outline" size="sm" onClick={() => setPage(totalPages)} disabled={page >= totalPages} className="hidden sm:flex">
                  Last
                </Button>
              </div>
            </div>

            <BulkActionsBar
              selectedCount={selectedRowCount}
              onClearSelection={() => { setSelectAllMatching(false); table.resetRowSelection(); }}
              onBulkUpdate={async (field, value) => {
                const selectedRows = table.getFilteredSelectedRowModel().rows;
                if (!selectedRows.length) return;
                try {
                  await Promise.all(
                    selectedRows.map((row) =>
                      api.orders.update(row.original.id, { [field]: value } as any),
                    ),
                  );
                  toast({
                    title: 'Bulk Update Complete',
                    description: `Updated ${field} for ${selectedRows.length} order(s).`,
                  });
                  table.resetRowSelection();
                  refetchOrders();
                } catch {
                  toast({
                    variant: 'destructive',
                    title: 'Bulk Update Failed',
                    description: 'Some orders could not be updated. Please try again.',
                  });
                }
              }}
              transportTypes={activeTransportTypes}
            />
          </div>
        </CardContent>
      </Card>
    </Tabs>
  );
}
