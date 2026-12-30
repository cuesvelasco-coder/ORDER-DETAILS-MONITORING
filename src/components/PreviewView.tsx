import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  FileSpreadsheet,
  Flag,
  Image as ImageIcon,
  Loader2,
  Pencil,
  Printer,
  Search,
  Trash2,
  ZoomIn,
} from 'lucide-react';
import { fetchOrderImages, fetchOrderUpdates } from '../lib/ordersService';
import {
  BLUEPRINT_LIMITS,
  deriveOrderStatus,
  formatDueDate,
  formatTimestamp,
  getDueMeta,
  getProgressTone,
  getStatusLabel,
  getStatusShortLabel,
  type OrderImageRecord,
  type OrderRecord,
  type OrderUpdateRecord,
} from '../lib/types';
import { Lightbox } from './Lightbox';
import { SendSheetModal } from './SendSheetModal';

interface PreviewViewProps {
  orders: OrderRecord[];
  selectedOrderId: string | null;
  busyOrderId: string | null;
  onSelectOrder: (orderId: string) => void;
  onGoEncode: () => void;
  onEditOrder: (order: OrderRecord) => void;
  onTogglePriority: (order: OrderRecord) => void;
  onUpdateProgress: (orderId: string, progress: number, note: string) => Promise<void>;
  onRequestDelete: (order: OrderRecord) => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

type RailFilter = 'all' | 'priority' | 'ready';

export function PreviewView({
  orders,
  selectedOrderId,
  busyOrderId,
  onSelectOrder,
  onGoEncode,
  onEditOrder,
  onTogglePriority,
  onUpdateProgress,
  onRequestDelete,
  onNotify,
}: PreviewViewProps) {
  const [search, setSearch] = useState('');
  const [railFilter, setRailFilter] = useState<RailFilter>('all');
  const [images, setImages] = useState<OrderImageRecord[]>([]);
  const [updates, setUpdates] = useState<OrderUpdateRecord[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [sheetModalOpen, setSheetModalOpen] = useState(false);

  const [newProgress, setNewProgress] = useState(0);
  const [newNote, setNewNote] = useState('');
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders
      .filter((o) => {
        if (railFilter === 'priority' && !o.isPriority) return false;
        if (railFilter === 'ready' && o.status !== 'done_ready') return false;
        if (!q) return true;
        return (
          o.customerName.toLowerCase().includes(q) ||
          o.orderCode.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [orders, search, railFilter]);

  const activeOrder = useMemo(() => {
    if (selectedOrderId) {
      const match = orders.find((o) => o.id === selectedOrderId);
      if (match) return match;
    }
    return filteredList[0] ?? orders[0] ?? null;
  }, [orders, selectedOrderId, filteredList]);

  useEffect(() => {
    if (!activeOrder) {
      setImages([]);
      setUpdates([]);
      return;
    }

    setNewProgress(activeOrder.progress);
    setNewNote('');

    let active = true;
    setLoadingDetail(true);
    Promise.all([
      activeOrder.imageCount > 0 ? fetchOrderImages(activeOrder.id) : Promise.resolve([]),
      fetchOrderUpdates(activeOrder.id),
    ])
      .then(([imgs, upds]) => {
        if (!active) return;
        setImages(imgs);
        setUpdates(upds);
      })
      .catch(() => {
        if (active) onNotify('Could not load full order details.', 'error');
      })
      .finally(() => {
        if (active) setLoadingDetail(false);
      });

    return () => {
      active = false;
    };
  }, [activeOrder?.id, activeOrder?.imageCount, historyRefreshKey, onNotify]);

  const handlePostUpdate = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeOrder) return;
    await onUpdateProgress(activeOrder.id, newProgress, newNote);
    setNewNote('');
    setHistoryRefreshKey((k) => k + 1);
  };

  if (orders.length === 0) {
    return (
      <div className="space-y-6">
        <div className="border-b border-slate-200 pb-4">
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Order Preview
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Inspect full order details, reference photos, and print-ready monitoring slips.
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-6 py-14 text-center">
          <p className="font-display text-lg font-bold text-slate-900">
            Nothing to preview yet
          </p>
          <p className="text-sm text-slate-600 mt-1 max-w-md mx-auto">
            Encode an order first to preview its reference gallery, progress timeline, and printable slip.
          </p>
          <button
            type="button"
            onClick={onGoEncode}
            className="mt-5 px-5 py-2.5 text-sm font-semibold text-[#121214] bg-[#D4A017] hover:bg-[#C29112] rounded-lg transition-colors whitespace-nowrap"
          >
            Encode First Order
          </button>
        </div>
      </div>
    );
  }

  const busy = activeOrder ? busyOrderId === activeOrder.id : false;
  const due = activeOrder ? getDueMeta(activeOrder.dueDate, activeOrder.status) : null;
  const tone = activeOrder ? getProgressTone(activeOrder.status) : null;
  const nextStatus = deriveOrderStatus(newProgress);
  const nextTone = getProgressTone(nextStatus);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4 print:hidden">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Order Preview
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Full order sheet with reference photos, progress history, and printable slip view.
          </p>
        </div>
        {activeOrder && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSheetModalOpen(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-[#141416] bg-white border border-[#C9961A]/60 hover:bg-[#D4A017]/10 rounded-lg transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4 text-[#8F6504]" />
              Send to GSheet
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              Print Slip
            </button>
            <button
              type="button"
              onClick={() => onEditOrder(activeOrder)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-[#121214] bg-[#D4A017] hover:bg-[#C29112] rounded-lg transition-colors whitespace-nowrap"
            >
              <Pencil className="w-4 h-4" />
              Edit Order
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Selectable Order Rail */}
        <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden print:hidden lg:sticky lg:top-20">
          <div className="p-3 border-b border-slate-200 space-y-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Find customer or order code..."
                className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D4A017]/25 focus:border-[#B8860B]"
              />
            </div>
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
              {(['all', 'priority', 'ready'] as RailFilter[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setRailFilter(id)}
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    railFilter === id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {id === 'all' ? 'All' : id === 'priority' ? 'Priority' : 'Ready'}
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-[60vh] overflow-y-auto divide-y divide-slate-100">
            {filteredList.length === 0 ? (
              <p className="p-5 text-sm text-slate-500 text-center">No matching orders.</p>
            ) : (
              filteredList.map((order) => {
                const selected = activeOrder?.id === order.id;
                const itemTone = getProgressTone(order.status);
                return (
                  <button
                    key={order.id}
                    type="button"
                    onClick={() => onSelectOrder(order.id)}
                    className={`w-full text-left px-4 py-3 transition-colors flex items-start gap-3 ${
                      selected ? 'bg-[#D4A017]/12' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="w-10 h-10 rounded-md overflow-hidden border border-slate-200 bg-slate-100 shrink-0 flex items-center justify-center">
                      {order.coverThumb ? (
                        <img
                          src={order.coverThumb}
                          alt={order.customerName}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <ImageIcon className="w-4 h-4 text-slate-400" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-sm font-semibold truncate ${
                            selected ? 'text-[#141416]' : 'text-slate-900'
                          }`}
                        >
                          {order.customerName}
                        </span>
                        <span className={`font-mono text-xs font-semibold tabular-nums shrink-0 ${itemTone.text}`}>
                          {order.progress}%
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5 flex flex-wrap items-center gap-x-1.5">
                        <span>{order.orderCode}</span>
                        {order.isPriority && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-sans font-semibold text-red-700">Priority</span>
                          </>
                        )}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Due {formatDueDate(order.dueDate)} · {getStatusShortLabel(order.status)}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Printable Order Monitoring Sheet */}
        {activeOrder && due && tone && (
          <section className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-7 print:col-span-12 print:border-0 print:p-0">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-200 pb-5">
              <div className="min-w-0">
                <div className="flex items-center gap-2.5 mb-3">
                  <img
                    src="./assets/aistudio/3D_Transparent__3__89e45e74.png"
                    alt="Velasco Cues logo"
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 object-contain shrink-0"
                  />
                  <span className="font-display text-xs font-bold tracking-wide text-[#141416]">
                    Velasco Cues · Order Monitoring Slip
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs mb-1.5">
                  <span className="font-mono font-semibold tabular-nums text-slate-600">
                    {activeOrder.orderCode}
                  </span>
                  {activeOrder.isPriority && (
                    <>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span className="inline-flex items-center gap-1 font-semibold text-red-700">
                        <Flag className="w-3.5 h-3.5" />
                        Priority Order
                      </span>
                    </>
                  )}
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span className={`font-semibold ${tone.text}`}>
                    {getStatusLabel(activeOrder.status, activeOrder.progress)}
                  </span>
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                  {activeOrder.customerName}
                </h2>
                <p className="text-xs text-slate-500 mt-1.5 font-mono tabular-nums">
                  Due {formatDueDate(activeOrder.dueDate)}
                  <span aria-hidden="true" className="mx-1.5">·</span>
                  <span className={`font-sans ${due.className}`}>{due.label}</span>
                  <span aria-hidden="true" className="mx-1.5">·</span>
                  <span className="font-sans">
                    Updated {formatTimestamp(activeOrder.updatedAt)}
                  </span>
                </p>
              </div>

              <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                <span className={`font-mono text-3xl font-semibold tabular-nums ${tone.text}`}>
                  {activeOrder.progress}%
                </span>
                <span className="text-xs text-slate-500">Completion</span>
              </div>
            </div>

            {/* Progress Bar */}
            <div className="space-y-2">
              <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className={`h-full transition-all duration-200 ${tone.bar}`}
                  style={{ width: `${activeOrder.progress}%` }}
                />
              </div>
              {activeOrder.progressNote && (
                <p className="text-sm text-slate-700">
                  <span className="font-semibold text-slate-900">Latest update:</span>{' '}
                  {activeOrder.progressNote}
                </p>
              )}
            </div>

            {/* Order Details */}
            <div className="space-y-2">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Order Details
              </h3>
              <div className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                {activeOrder.orderDetails}
              </div>
            </div>

            {/* Reference Photos Gallery */}
            <div className="space-y-3 pt-5 border-t border-slate-100">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Reference Photos
                </h3>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {activeOrder.imageCount} of {BLUEPRINT_LIMITS.MAX_IMAGES}
                </span>
              </div>

              {loadingDetail ? (
                <div className="flex items-center gap-2 text-sm text-slate-500 py-4">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Loading reference photos...
                </div>
              ) : images.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {images.map((img, i) => (
                    <button
                      key={img.id}
                      type="button"
                      onClick={() => setLightboxIndex(i)}
                      className="group relative aspect-[4/3] rounded-lg overflow-hidden border border-slate-200 bg-slate-50 hover:border-[#B8860B] transition-colors"
                    >
                      <img
                        src={img.dataUrl}
                        alt={`Reference photo ${i + 1}: ${img.fileName}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent px-2.5 py-2 flex items-center justify-between text-xs text-white">
                        <span className="font-mono tabular-nums">Photo {i + 1}</span>
                        <ZoomIn className="w-3.5 h-3.5 opacity-80 group-hover:opacity-100 print:hidden" />
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-500">No reference photos attached to this order.</p>
              )}
            </div>

            {/* Quick Progress Update Form (hidden on print) */}
            <form
              onSubmit={(e) => void handlePostUpdate(e)}
              className="pt-5 border-t border-slate-100 space-y-3 print:hidden"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Post Progress Update
                </h3>
                <span className={`text-xs font-mono font-semibold tabular-nums ${nextTone.text}`}>
                  {newProgress}% · {getStatusLabel(nextStatus, newProgress)}
                </span>
              </div>

              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={newProgress}
                onChange={(e) => setNewProgress(Number(e.target.value))}
                className="w-full h-2 cursor-pointer"
              />

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  maxLength={BLUEPRINT_LIMITS.PROGRESS_NOTE_MAX}
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  placeholder="Write update note (e.g., Printed, packed, ready for pickup)..."
                  className="flex-1 h-10 px-3.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D4A017]/25 focus:border-[#B8860B]"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center justify-center gap-1.5 px-4 h-10 text-sm font-semibold text-[#121214] bg-[#D4A017] hover:bg-[#C29112] rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {busy ? 'Saving...' : 'Update Progress'}
                </button>
              </div>
            </form>

            {/* Progress History */}
            <div className="pt-5 border-t border-slate-100 space-y-3">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Progress History
              </h3>
              {loadingDetail ? (
                <p className="text-xs text-slate-500">Loading history...</p>
              ) : updates.length > 0 ? (
                <ol className="divide-y divide-slate-100">
                  {updates.map((upd) => {
                    const ut = getProgressTone(upd.status);
                    return (
                      <li
                        key={upd.id}
                        className="py-2.5 flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 text-sm"
                      >
                        <div className="min-w-0">
                          <span className={`font-mono font-semibold tabular-nums mr-2 ${ut.text}`}>
                            {upd.progress}%
                          </span>
                          <span className="text-slate-700">
                            {upd.note || getStatusLabel(upd.status, upd.progress)}
                          </span>
                        </div>
                        <span className="text-xs font-mono tabular-nums text-slate-500 shrink-0">
                          {formatTimestamp(upd.createdAt)}
                        </span>
                      </li>
                    );
                  })}
                </ol>
              ) : (
                <p className="text-sm text-slate-500">No update history logged yet.</p>
              )}
            </div>

            {/* Secondary Management Actions */}
            <div className="pt-5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 print:hidden">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onTogglePriority(activeOrder)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap disabled:opacity-50 ${
                    activeOrder.isPriority
                      ? 'bg-red-50 border-red-200 text-red-700 hover:bg-red-100'
                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Flag className="w-3.5 h-3.5" />
                  {activeOrder.isPriority ? 'Remove Priority' : 'Mark as Priority'}
                </button>
                {activeOrder.status !== 'done_ready' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      await onUpdateProgress(
                        activeOrder.id,
                        100,
                        'Marked done and ready to ship.',
                      );
                      setHistoryRefreshKey((k) => k + 1);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Mark Done · Ready to Ship
                  </button>
                )}
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => onRequestDelete(activeOrder)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-50 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Order
              </button>
            </div>
          </section>
        )}
      </div>

      <Lightbox
        images={images.map((img, i) => ({
          src: img.dataUrl,
          label: img.fileName || `Reference Photo ${i + 1}`,
          meta: `${img.width}×${img.height}`,
        }))}
        index={lightboxIndex}
        onClose={() => setLightboxIndex(null)}
        onChangeIndex={setLightboxIndex}
      />

      <SendSheetModal
        open={sheetModalOpen}
        defaultScope="single"
        allOrders={orders}
        filteredOrders={filteredList}
        singleOrder={activeOrder}
        onClose={() => setSheetModalOpen(false)}
        onNotify={onNotify}
      />
    </div>
  );
}
