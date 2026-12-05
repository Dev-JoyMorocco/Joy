'use client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from "@/components/ui/button";
import { MoreHorizontal, PlusCircle, ArrowLeft, Copy, Check, Webhook, Trash2, RefreshCw, Phone } from "lucide-react";
import AppLayout from "@/components/layout/AppLayout";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogHeader, AlertDialogTitle, AlertDialogFooter } from "@/components/ui/alert-dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { useState, useEffect, useCallback } from "react";
import type { ShopifyStore } from "@/lib/types";
import { useToast } from "@/hooks/use-toast";
import { useShopifyStores } from "@/lib/hooks";
import { Skeleton } from "@/components/ui/skeleton";
import { useRouter } from "next/navigation";
import api from "@/lib/api-client";
import { type StoreColor } from "@/lib/types";
import {
  STORE_COLOR_PRESETS,
  normalizeStoreColor,
  resolveStoreColor,
  storeBadgeStyle,
} from "@/lib/store-colors";
import { cn } from "@/lib/utils";
import { useAuthContext } from "@/context/AuthContext";

const API_URL = process.env.NEXT_PUBLIC_API_URL || '';

const WEBHOOK_ENDPOINTS = [
  { label: 'Order Created', path: '/webhooks/shopify/orders/create' },
  { label: 'Order Updated', path: '/webhooks/shopify/orders/updated' },
  { label: 'Order Cancelled', path: '/webhooks/shopify/orders/cancelled' },
];

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = useCallback(async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [text]);
  return (
    <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" onClick={handleCopy} title="Copy URL">
      {copied ? <Check className="h-3.5 w-3.5 text-green-500" /> : <Copy className="h-3.5 w-3.5" />}
    </Button>
  );
}

const defaultNewStore = {
    internalName: '',
    shopifyDomain: '',
    accessToken: '',
    webhookSecret: '',
};

export default function IntegrationsPage() {
  const router = useRouter();
  const { stores, loading: isLoading, refetch } = useShopifyStores();
  
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [newStore, setNewStore] = useState(defaultNewStore);

  const [editingStore, setEditingStore] = useState<ShopifyStore | null>(null);
  const [editCreds, setEditCreds] = useState({ accessToken: '', webhookSecret: ''});
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState<StoreColor | null>(null);
  // What is in the hex box. Kept apart from editColor so a half-typed code
  // ('#0e') stays on screen instead of being normalised away mid-keystroke.
  const [editColorText, setEditColorText] = useState('');

  const [deletingStore, setDeletingStore] = useState<ShopifyStore | null>(null);
  const [storeToDelete, setStoreToDelete] = useState<ShopifyStore | null>(null);

  const { toast } = useToast();
  const { user } = useAuthContext();
  const isOwner = user?.role === 'Owner';

  useEffect(() => {
    if (!isAddDialogOpen) {
      setNewStore(defaultNewStore);
    }
  }, [isAddDialogOpen]);

  useEffect(() => {
    if (!editingStore) {
        setEditCreds({ accessToken: '', webhookSecret: ''});
        setEditName('');
        setEditColor(null);
        setEditColorText('');
    } else {
        setEditName(editingStore.internalName);
        const stored = normalizeStoreColor(editingStore.color);
        setEditColor(stored);
        setEditColorText(stored ?? '');
    }
  }, [editingStore]);
  
  // ⭐ ADDED: Helper to notify other pages
  const notifyStoresUpdated = () => {
    // Emit event to notify orders page
    window.dispatchEvent(new CustomEvent('stores-updated'));
    // Refetch stores
    refetch();
  };

  const handleDisconnect = async () => {
    if (!deletingStore) return;
    try {
        // ⭐ CHANGED: Toggle status instead of delete
        await api.stores.toggleStatus(deletingStore.id);
        
        const newStatus = deletingStore.status === 'active' ? 'inactive' : 'active';
        
        toast({ 
          title: newStatus === 'inactive' ? 'Store Deactivated' : 'Store Activated', 
          description: `${deletingStore.internalName} has been ${newStatus === 'inactive' ? 'deactivated' : 'activated'}.`
        });
        
        notifyStoresUpdated();
        setDeletingStore(null);
    } catch (e: any) {
        toast({ variant: "destructive", title: 'Failed to update status', description: e.message });
    }
  }
  
  const handleSave = async () => {
    if (!editingStore) return;

    const trimmedName = editName.trim();
    const isRename = !!trimmedName && trimmedName !== editingStore.internalName;

    if (!trimmedName) {
      toast({ variant: 'destructive', title: 'Name required', description: 'The internal name cannot be empty.' });
      return;
    }

    try {
        // Only send a credential that was actually typed — the inputs start blank
        // and an empty string would otherwise wipe the stored token.
        const payload: Record<string, string | null> = {};
        if (editCreds.accessToken) payload.accessToken = editCreds.accessToken;
        if (editCreds.webhookSecret) payload.webhookSecret = editCreds.webhookSecret;
        if (isRename) payload.internalName = trimmedName;
        if (editColor !== ((editingStore.color as StoreColor | null) ?? null)) payload.color = editColor;

        if (Object.keys(payload).length === 0) {
          setEditingStore(null);
          return;
        }

        await api.stores.update(editingStore.id, payload);
        toast({
          title: isRename ? 'Store renamed' : 'Credentials saved',
          description: isRename
            ? `"${editingStore.internalName}" is now "${trimmedName}". Every order, tour mapping and user access list was updated with it.`
            : `Credentials for ${editingStore.internalName} have been updated.`,
        });
        setEditingStore(null);
        notifyStoresUpdated(); // ⭐ CHANGED: Use helper
    } catch (e: any) {
        toast({ variant: "destructive", title: 'Failed to save', description: e.message });
    }
  }
  
  const handleConnect = async () => {
    try {
        await api.stores.create(newStore);
        toast({ title: "Store Connected", description: `Store ${newStore.internalName} has been connected.` });
        setIsAddDialogOpen(false);
        notifyStoresUpdated();
    } catch (e: any) {
        toast({ variant: "destructive", title: 'Failed to connect', description: e.message });
    }
  }

  const [isSyncing, setIsSyncing] = useState(false);
  const [isFixingPhones, setIsFixingPhones] = useState(false);

  const handleSync = async () => {
    setIsSyncing(true);
    try {
      await api.sync.run();
      toast({ title: 'Sync started', description: 'Fetching new orders from Shopify in the background.' });
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Sync failed', description: e.message });
    } finally {
      setIsSyncing(false);
    }
  };

  const handleFixPhones = async () => {
    setIsFixingPhones(true);
    try {
      const result = await api.sync.fixPhones();
      toast({ title: 'Phone numbers fixed', description: `Updated ${result.updated} order(s) with correct country code.` });
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Fix failed', description: e.message });
    } finally {
      setIsFixingPhones(false);
    }
  };

  const handleDeleteStore = async () => {
    if (!storeToDelete) return;
    try {
      await api.stores.delete(storeToDelete.id);
      toast({ title: 'Store Deleted', description: `Store "${storeToDelete.internalName}" has been permanently deleted.` });
      setStoreToDelete(null);
      notifyStoresUpdated();
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Delete Failed', description: e.message });
      setStoreToDelete(null);
    }
  }

  const renderSkeleton = () => (
    [...Array(2)].map((_, i) => (
      <TableRow key={i}>
        <TableCell><Skeleton className="h-6 w-16" /></TableCell>
        <TableCell><Skeleton className="h-6 w-48" /></TableCell>
        <TableCell className="hidden sm:table-cell"><Skeleton className="h-6 w-24" /></TableCell>
        <TableCell><Skeleton className="h-6 w-20" /></TableCell>
        <TableCell><Skeleton className="h-8 w-8" /></TableCell>
      </TableRow>
    ))
  );

  return (
    <AppLayout>
        <Card>
            <CardHeader>
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-4">
                        <Button variant="outline" size="icon" className="h-8 w-8 shrink-0" onClick={() => router.back()}>
                            <ArrowLeft className="h-4 w-4" />
                            <span className="sr-only">Back</span>
                        </Button>
                        <div className="grid gap-1">
                            <CardTitle>Integration Management</CardTitle>
                            <CardDescription>Connect and manage your Shopify stores.</CardDescription>
                        </div>
                    </div>
                    <div className="flex items-center gap-2">
                        {isOwner && (
                          <>
                            <Button size="sm" variant="outline" className="gap-1" onClick={handleFixPhones} disabled={isFixingPhones}>
                              <Phone className={`h-4 w-4 ${isFixingPhones ? 'animate-pulse' : ''}`} />
                              <span className="hidden sm:inline">{isFixingPhones ? 'Fixing…' : 'Fix Phones'}</span>
                            </Button>
                            <Button size="sm" variant="outline" className="gap-1" onClick={handleSync} disabled={isSyncing}>
                              <RefreshCw className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`} />
                              <span className="hidden sm:inline">{isSyncing ? 'Syncing…' : 'Sync Now'}</span>
                            </Button>
                          </>
                        )}
                        <Button size="sm" className="gap-1" onClick={() => setIsAddDialogOpen(true)}>
                            <PlusCircle className="mr-2 h-4 w-4" />
                            Connect New Store
                        </Button>
                    </div>
                </div>
            </CardHeader>
            <CardContent>
                <div className="rounded-md border">
                    <Table>
                        <TableHeader>
                        <TableRow>
                            <TableHead>Internal Name</TableHead>
                            <TableHead>Shopify Domain</TableHead>
                            <TableHead className="hidden sm:table-cell">API Version</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead>
                                <span className="sr-only">Actions</span>
                            </TableHead>
                        </TableRow>
                        </TableHeader>
                        <TableBody>
                        {isLoading ? renderSkeleton() : stores.map(store => (
                            <TableRow key={store.id}>
                                <TableCell className="font-medium">
                                        <span
                                            className="inline-flex items-center rounded-full border px-1.5 leading-5 text-[11px] font-semibold uppercase tracking-wide"
                                            style={storeBadgeStyle(resolveStoreColor(store.internalName, (store as any).color))}
                                        >{store.internalName}</span>
                                    </TableCell>
                                <TableCell>{store.shopifyDomain}</TableCell>
                                <TableCell className="hidden sm:table-cell">{store.apiVersion}</TableCell>
                                <TableCell>
                                    <Badge variant={store.status === 'active' ? 'default' : 'destructive'}>
                                        {store.status}
                                    </Badge>
                                </TableCell>
                                <TableCell>
                                    <DropdownMenu>
                                        <DropdownMenuTrigger asChild>
                                        <Button variant="ghost" className="h-8 w-8 p-0">
                                            <span className="sr-only">Open menu</span>
                                            <MoreHorizontal className="h-4 w-4" />
                                        </Button>
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent align="end">
                                            <DropdownMenuItem onClick={() => setEditingStore(store)}>Edit store</DropdownMenuItem>
                                            <DropdownMenuItem
                                              className={store.status === 'active' ? 'text-destructive focus:text-destructive' : ''}
                                              onClick={() => setDeletingStore(store)}
                                            >
                                              {store.status === 'active' ? 'Deactivate' : 'Activate'}
                                            </DropdownMenuItem>
                                            {isOwner && (
                                              <DropdownMenuItem
                                                className="text-destructive focus:text-destructive"
                                                onClick={() => setStoreToDelete(store)}
                                              >
                                                <Trash2 className="mr-2 h-4 w-4" />
                                                Delete Store
                                              </DropdownMenuItem>
                                            )}
                                        </DropdownMenuContent>
                                    </DropdownMenu>
                                </TableCell>
                            </TableRow>
                        ))}
                        </TableBody>
                    </Table>
                </div>
            </CardContent>
        </Card>

        {/* Webhook Endpoints Card */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Webhook className="h-5 w-5 text-muted-foreground" />
              <div>
                <CardTitle>Webhook Endpoints</CardTitle>
                <CardDescription className="mt-1">
                  Register these URLs in your Shopify store under <strong>Settings → Notifications → Webhooks</strong>.
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {WEBHOOK_ENDPOINTS.map(({ label, path }) => {
                const url = `${API_URL}${path}`;
                return (
                  <div key={path} className="flex items-center gap-3 rounded-lg border bg-muted/40 px-4 py-3">
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium text-muted-foreground mb-1">{label}</p>
                      <p className="text-sm font-mono truncate select-all">{url}</p>
                    </div>
                    <CopyButton text={url} />
                  </div>
                );
              })}
            </div>
            <p className="text-xs text-muted-foreground mt-4">
              Use <strong>JSON</strong> format when registering webhooks in Shopify. Set the <strong>Webhook secret</strong> to match the key configured per store above.
            </p>
          </CardContent>
        </Card>

        {/* Add Store Dialog */}
        <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Connect a new Shopify Store</DialogTitle>
                    <DialogDescription>
                        Enter the details for the new Shopify store you want to integrate.
                    </DialogDescription>
                </DialogHeader>
                <div className="grid gap-4 py-4">
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-4 sm:items-center sm:gap-4">
                        <Label htmlFor="name" className="sm:text-right">
                            Internal Name
                        </Label>
                        <Input id="name" placeholder="e.g. 'FR' for French store" className="col-span-3" value={newStore.internalName} onChange={(e) => setNewStore(s => ({...s, internalName: e.target.value}))}/>
                    </div>
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-4 sm:items-center sm:gap-4">
                        <Label htmlFor="domain" className="sm:text-right">
                            Shopify Domain
                        </Label>
                        <Input id="domain" placeholder="your-store.myshopify.com" className="col-span-3" value={newStore.shopifyDomain} onChange={(e) => setNewStore(s => ({...s, shopifyDomain: e.target.value}))}/>
                    </div>
                     <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-4 sm:items-center sm:gap-4">
                        <Label htmlFor="token" className="sm:text-right">
                            Access Token
                        </Label>
                        <Input id="token" type="password" placeholder="shpat_••••••••••••" className="col-span-3" value={newStore.accessToken} onChange={(e) => setNewStore(s => ({...s, accessToken: e.target.value}))}/>
                    </div>
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-4 sm:items-center sm:gap-4">
                        <Label htmlFor="webhookKey" className="sm:text-right">
                            Webhook Key
                        </Label>
                        <Input id="webhookKey" type="password" placeholder="••••••••••••••••" className="col-span-3" value={newStore.webhookSecret} onChange={(e) => setNewStore(s => ({...s, webhookSecret: e.target.value}))}/>
                    </div>
                </div>
                 <DialogFooter>
                    <Button variant="outline" onClick={() => setIsAddDialogOpen(false)}>Cancel</Button>
                    <Button onClick={handleConnect}>Connect Store</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>

        {/* Edit Store Dialog */}
        <Dialog open={!!editingStore} onOpenChange={(isOpen) => !isOpen && setEditingStore(null)}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Edit {editingStore?.internalName}</DialogTitle>
                    <DialogDescription>
                        Rename the store, or replace its access token and webhook key. Leave a key blank to keep the one already stored.
                    </DialogDescription>
                </DialogHeader>
                <div className="grid gap-4 py-4">
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-4 sm:items-center sm:gap-4">
                        <Label htmlFor="edit-name" className="sm:text-right">
                            Internal Name
                        </Label>
                        <Input
                            id="edit-name"
                            value={editName}
                            className="col-span-3"
                            onChange={(e) => setEditName(e.target.value)}
                        />
                    </div>
                    {editingStore && editName.trim() && editName.trim() !== editingStore.internalName && (
                        <p className="text-xs text-muted-foreground -mt-1">
                            Renaming to <strong className="text-foreground">{editName.trim()}</strong> also updates every
                            order, tour mapping and user access list that refers to{' '}
                            <strong className="text-foreground">{editingStore.internalName}</strong>.
                        </p>
                    )}
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-4 sm:items-start sm:gap-4">
                        <Label className="sm:text-right sm:pt-2">Badge Colour</Label>
                        <div className="col-span-3 space-y-3">
                            <div className="flex items-center gap-2">
                                {/* The native picker is the whole spectrum, an
                                    eyedropper on most desktop browsers, and the
                                    familiar colour wheel on a phone. */}
                                <input
                                    type="color"
                                    aria-label="Pick a badge colour"
                                    value={editColor ?? resolveStoreColor(editName || editingStore?.internalName)}
                                    onChange={(e) => {
                                        setEditColor(e.target.value.toLowerCase());
                                        setEditColorText(e.target.value.toLowerCase());
                                    }}
                                    className="h-10 w-12 shrink-0 cursor-pointer rounded-md border border-input bg-background p-1"
                                />
                                <Input
                                    aria-label="Badge colour hex code"
                                    value={editColorText}
                                    placeholder="#0ea5e9"
                                    spellCheck={false}
                                    autoCapitalize="none"
                                    maxLength={7}
                                    onChange={(e) => {
                                        const raw = e.target.value;
                                        setEditColorText(raw);
                                        // Commit only once it is a whole colour, so the
                                        // preview does not flicker through the greys of
                                        // a partly typed code.
                                        const parsed = normalizeStoreColor(raw);
                                        if (parsed) setEditColor(parsed);
                                        else if (!raw.trim()) setEditColor(null);
                                    }}
                                    onBlur={() => setEditColorText(editColor ?? '')}
                                    className="font-mono"
                                />
                            </div>

                            <div className="flex flex-wrap gap-2">
                                {STORE_COLOR_PRESETS.map((c) => (
                                    <button
                                        key={c}
                                        type="button"
                                        aria-label={c}
                                        aria-pressed={editColor === c}
                                        title={c}
                                        onClick={() => {
                                            setEditColor(c);
                                            setEditColorText(c);
                                        }}
                                        style={{ backgroundColor: c }}
                                        className={cn(
                                            'h-9 w-9 shrink-0 rounded-md border-2 transition-transform',
                                            editColor === c
                                                ? 'ring-2 ring-offset-2 ring-primary ring-offset-background scale-105 border-transparent'
                                                : 'border-transparent hover:scale-105',
                                        )}
                                    />
                                ))}
                            </div>

                            <div className="flex flex-wrap items-center gap-3">
                                <span className="text-xs text-muted-foreground">Preview</span>
                                <span
                                    className="inline-flex items-center rounded-full border px-1.5 leading-5 text-[11px] font-semibold uppercase tracking-wide"
                                    style={storeBadgeStyle(
                                        resolveStoreColor(editName || editingStore?.internalName, editColor),
                                    )}
                                >
                                    {editName || editingStore?.internalName || 'STORE'}
                                </span>
                                {editColor !== null && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setEditColor(null);
                                            setEditColorText('');
                                        }}
                                        className="text-xs text-muted-foreground underline hover:text-foreground"
                                    >
                                        Reset to automatic
                                    </button>
                                )}
                            </div>

                            <p className="text-xs text-muted-foreground">
                                Shown beside every order from this store. Any colour will do — the
                                label switches between black and white so it stays readable. Left
                                automatic, a colour is picked from the store name.
                            </p>
                        </div>
                    </div>
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-4 sm:items-center sm:gap-4">
                        <Label htmlFor="edit-domain" className="sm:text-right">
                            Shopify Domain
                        </Label>
                        <Input id="edit-domain" value={editingStore?.shopifyDomain || ''} className="col-span-3" disabled />
                    </div>
                     <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-4 sm:items-center sm:gap-4">
                        <Label htmlFor="edit-token" className="sm:text-right">
                            Access Token
                        </Label>
                        <Input id="edit-token" type="password" placeholder="shpat_••••••••••••" className="col-span-3" value={editCreds.accessToken} onChange={(e) => setEditCreds(c => ({...c, accessToken: e.target.value}))}/>
                    </div>
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-4 sm:items-center sm:gap-4">
                        <Label htmlFor="edit-webhookKey" className="sm:text-right">
                            Webhook Key
                        </Label>
                        <Input id="edit-webhookKey" type="password" placeholder="••••••••••••••••" className="col-span-3" value={editCreds.webhookSecret} onChange={(e) => setEditCreds(c => ({...c, webhookSecret: e.target.value}))}/>
                    </div>
                </div>
                 <DialogFooter>
                    <Button variant="outline" onClick={() => setEditingStore(null)}>Cancel</Button>
                    <Button onClick={handleSave}>Save changes</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>

        {/* Toggle Status Confirmation */}
        <AlertDialog open={!!deletingStore} onOpenChange={() => setDeletingStore(null)}>
            <AlertDialogContent>
                <AlertDialogHeader>
                <AlertDialogTitle>
                  {deletingStore?.status === 'active' ? 'Deactivate Store?' : 'Activate Store?'}
                </AlertDialogTitle>
                <AlertDialogDescription>
                    {deletingStore?.status === 'active' ? (
                      <>
                        This will deactivate the <strong>{deletingStore?.internalName}</strong> store. 
                        Orders will remain in the database, but webhooks will be ignored.
                      </>
                    ) : (
                      <>
                        This will activate the <strong>{deletingStore?.internalName}</strong> store. 
                        Webhooks will be processed and orders will sync.
                      </>
                    )}
                </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction 
                  onClick={handleDisconnect} 
                  className={deletingStore?.status === 'active' ? 'bg-destructive hover:bg-destructive/90' : ''}
                >
                  {deletingStore?.status === 'active' ? 'Deactivate' : 'Activate'}
                </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>

        {/* Delete Store Confirmation */}
        <AlertDialog open={!!storeToDelete} onOpenChange={() => setStoreToDelete(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Permanently delete store?</AlertDialogTitle>
              <AlertDialogDescription>
                This will permanently delete <strong>{storeToDelete?.internalName}</strong> ({storeToDelete?.shopifyDomain}) and all its data. This action cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={handleDeleteStore} className="bg-destructive hover:bg-destructive/90">
                Delete Permanently
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

    </AppLayout>
  );
}