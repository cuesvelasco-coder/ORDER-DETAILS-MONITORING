import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { LogOut, Loader2 } from 'lucide-react';
import { AuthGate } from './components/AuthGate';
import { ConfirmDialog } from './components/ConfirmDialog';
import { EncodeView } from './components/EncodeView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PreviewView } from './components/PreviewView';
import { PriorityView } from './components/PriorityView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SummaryView } from './components/SummaryView';
import { useAuth } from './context/AuthContext';
import { useOnlineStatus } from './hooks/usePWA';
import { db, handleFirestoreError, OperationType } from './lib/firebase';
import {
  deleteOrderWithChildren,
  toggleOrderPriority,
  updateOrderProgress,
} from './lib/ordersService';
import type { AppTab, OrderRecord } from './lib/types';

interface ToastState {
  message: string;
  tone: 'success' | 'error';
}

const NAV_TABS: Array<{ id: AppTab; label: string }> = [
  { id: 'encode', label: 'Encode' },
  { id: 'summary', label: 'Summary' },
  { id: 'priority', label: 'Priority' },
  { id: 'preview', label: 'Preview' },
];

export default function App() {
  const { user, authReady, signOutUser } = useAuth();
  const uid = user?.uid;

  const [activeTab, setActiveTab] = useState<AppTab>('encode');
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [editingOrder, setEditingOrder] = useState<OrderRecord | null>(null);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<OrderRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [listenerError, setListenerError] = useState<string | null>(null);
  const isOnline = useOnlineStatus();
  const wasOfflineRef = useRef(false);

  const notify = useCallback((message: string, tone: 'success' | 'error' = 'success') => {
    setToast({ message, tone });
  }, []);

  useEffect(() => {
    if (!isOnline) {
      wasOfflineRef.current = true;
    } else if (wasOfflineRef.current) {
      wasOfflineRef.current = false;
      notify('Back online — syncing saved changes.');
    }
  }, [isOnline, notify]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!authReady || !uid) {
      setOrders([]);
      setOrdersLoading(false);
      setListenerError(null);
      return;
    }

    setOrdersLoading(true);
    setListenerError(null);

    const path = 'orders';
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      limit(100),
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const docs = snapshot.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<OrderRecord, 'id'>),
          }))
          .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
        setOrders(docs);
        setOrdersLoading(false);
      },
      (error) => {
        setOrdersLoading(false);
        setListenerError('Unable to sync orders right now. Please reload the page.');
        handleFirestoreError(error, OperationType.LIST, path);
      },
    );

    return unsubscribe;
  }, [authReady, uid]);

  const priorityCount = useMemo(
    () => orders.filter((o) => o.isPriority && o.status !== 'done_ready').length,
    [orders],
  );

  const handleTabChange = (tab: AppTab) => {
    if (tab !== 'encode' && editingOrder) {
      setEditingOrder(null);
    }
    setActiveTab(tab);
  };

  const handleEditOrder = (order: OrderRecord) => {
    setEditingOrder(order);
    setActiveTab('encode');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePreviewOrder = (orderId: string) => {
    setSelectedOrderId(orderId);
    setEditingOrder(null);
    setActiveTab('preview');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaved = (orderId: string, openPreview: boolean, mode: 'create' | 'update') => {
    setSelectedOrderId(orderId);
    if (mode === 'update' || openPreview) {
      setEditingOrder(null);
    }
    if (openPreview) {
      setActiveTab('preview');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (mode === 'update') {
      setActiveTab('summary');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleTogglePriority = async (order: OrderRecord) => {
    setBusyOrderId(order.id);
    try {
      await toggleOrderPriority(order.id, !order.isPriority);
      notify(
        !order.isPriority
          ? `${order.customerName} added to Priority.`
          : `${order.customerName} removed from Priority.`,
      );
    } catch {
      notify('Could not update priority status.', 'error');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleUpdateProgress = async (orderId: string, progress: number, note: string) => {
    setBusyOrderId(orderId);
    try {
      await updateOrderProgress(orderId, progress, note);
      notify(
        progress === 100
          ? 'Order marked Done · Ready to Ship.'
          : `Progress updated to ${progress}%.`,
      );
    } catch {
      notify('Could not update progress.', 'error');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleMarkReady = (order: OrderRecord) => {
    void handleUpdateProgress(order.id, 100, 'Marked done and ready to ship.');
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    setBusyOrderId(pendingDelete.id);
    try {
      const deletedId = pendingDelete.id;
      const deletedName = pendingDelete.customerName;
      await deleteOrderWithChildren(deletedId);
      if (selectedOrderId === deletedId) setSelectedOrderId(null);
      if (editingOrder?.id === deletedId) setEditingOrder(null);
      setPendingDelete(null);
      notify(`Deleted order for ${deletedName}.`);
    } catch {
      notify('Could not delete order.', 'error');
    } finally {
      setDeleting(false);
      setBusyOrderId(null);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F4F3EF] flex items-center justify-center">
        <div className="flex items-center gap-2.5 text-sm text-slate-600">
          <Loader2 className="w-4 h-4 animate-spin text-[#B8860B]" />
          <span>Loading workspace...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthGate />;
  }

  return (
    <div className="min-h-screen bg-[#F4F3EF] flex flex-col">
      {/* Top Bar Contract: 3 clean zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-[#121214] border-b border-[#C9961A]/40 print:hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Velasco Cues logo + wordmark */}
          <button
            type="button"
            onClick={() => handleTabChange('encode')}
            className="flex items-center gap-3 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A017] rounded-lg pr-1"
          >
            <img
              src="./assets/aistudio/3D_Transparent__3__89e45e74.png"
              alt="Velasco Cues logo"
              referrerPolicy="no-referrer"
              className="w-11 h-11 object-contain scale-[1.2] shrink-0"
            />
            <span className="font-display text-lg font-bold tracking-tight text-[#F5F5F3] whitespace-nowrap shrink-0">
              Order Monitoring
            </span>
          </button>

          {/* Zone 2: Primary 4-page navigation (desktop) */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 h-full"
          >
            {NAV_TABS.map((tab) => {
              const active = activeTab === tab.id;
              const suffix =
                tab.id === 'summary' && orders.length > 0
                  ? ` (${orders.length})`
                  : tab.id === 'priority' && priorityCount > 0
                    ? ` (${priorityCount})`
                    : '';
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleTabChange(tab.id)}
                  className={`relative h-full inline-flex items-center text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'text-[#E6B83A] font-semibold'
                      : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  <span>{tab.label}</span>
                  {suffix && (
                    <span className="ml-1 font-mono text-xs tabular-nums opacity-80">
                      {suffix}
                    </span>
                  )}
                  {active && (
                    <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#D4A017]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Install & Sign out */}
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-zinc-300 hover:text-white hover:bg-white/10 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>

        {/* Mobile navigation row */}
        <nav
          aria-label="Mobile navigation"
          className="md:hidden grid grid-cols-4 border-t border-white/10 bg-[#18181B]"
        >
          {NAV_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleTabChange(tab.id)}
                className={`relative py-2.5 text-xs font-medium text-center transition-colors whitespace-nowrap ${
                  active ? 'text-[#E6B83A] font-semibold' : 'text-zinc-300'
                }`}
              >
                {tab.label}
                {active && (
                  <span className="absolute inset-x-3 bottom-0 h-[2px] bg-[#D4A017]" />
                )}
              </button>
            );
          })}
        </nav>
      </header>

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-8 py-6 sm:py-8">
        {listenerError && (
          <div
            role="alert"
            className="mb-6 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800"
          >
            {listenerError}
          </div>
        )}

        {activeTab === 'encode' && (
          <EncodeView
            editingOrder={editingOrder}
            onCancelEdit={() => {
              setEditingOrder(null);
              setActiveTab('summary');
            }}
            onSaved={handleSaved}
            onNotify={notify}
          />
        )}

        {activeTab === 'summary' && (
          <SummaryView
            orders={orders}
            loading={ordersLoading}
            busyOrderId={busyOrderId}
            onGoEncode={() => {
              setEditingOrder(null);
              setActiveTab('encode');
            }}
            onEditOrder={handleEditOrder}
            onPreviewOrder={handlePreviewOrder}
            onTogglePriority={(order) => void handleTogglePriority(order)}
            onMarkReady={handleMarkReady}
            onRequestDelete={setPendingDelete}
            onNotify={notify}
          />
        )}

        {activeTab === 'priority' && (
          <PriorityView
            orders={orders}
            busyOrderId={busyOrderId}
            onGoSummary={() => setActiveTab('summary')}
            onGoEncode={() => {
              setEditingOrder(null);
              setActiveTab('encode');
            }}
            onPreviewOrder={handlePreviewOrder}
            onEditOrder={handleEditOrder}
            onTogglePriority={(order) => void handleTogglePriority(order)}
            onUpdateProgress={handleUpdateProgress}
            onNotify={notify}
          />
        )}

        {activeTab === 'preview' && (
          <PreviewView
            orders={orders}
            selectedOrderId={selectedOrderId}
            busyOrderId={busyOrderId}
            onSelectOrder={setSelectedOrderId}
            onGoEncode={() => {
              setEditingOrder(null);
              setActiveTab('encode');
            }}
            onEditOrder={handleEditOrder}
            onTogglePriority={(order) => void handleTogglePriority(order)}
            onUpdateProgress={handleUpdateProgress}
            onRequestDelete={setPendingDelete}
            onNotify={notify}
          />
        )}
      </main>

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-lg text-sm font-medium shadow-lg border print:hidden ${
            toast.tone === 'error'
              ? 'bg-red-700 border-red-800 text-white'
              : 'bg-[#141416] border-[#C9961A]/50 text-[#F5F5F3]'
          }`}
        >
          {toast.message}
        </div>
      )}

      <OfflineIndicator />

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete Order?"
        description={
          pendingDelete
            ? `This will permanently remove ${pendingDelete.orderCode} (${pendingDelete.customerName}), its attached reference photos, and its progress history.`
            : ''
        }
        confirmLabel="Delete Order"
        destructive
        busy={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => !deleting && setPendingDelete(null)}
      />
    </div>
  );
}
