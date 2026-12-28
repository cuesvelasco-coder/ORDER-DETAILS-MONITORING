import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  FileSpreadsheet,
  Flag,
  Image as ImageIcon,
  Pencil,
  Printer,
  Save,
} from 'lucide-react';
import {
  BLUEPRINT_LIMITS,
  deriveOrderStatus,
  formatDueDate,
  getDueMeta,
  getProgressTone,
  getStatusLabel,
  type OrderRecord,
} from '../lib/types';
import { PrintableOrderSheet } from './PrintableOrderSheet';
import { SendSheetModal } from './SendSheetModal';

interface PriorityViewProps {
  orders: OrderRecord[];
  busyOrderId: string | null;
  onGoSummary: () => void;
  onGoEncode: () => void;
  onPreviewOrder: (orderId: string) => void;
  onEditOrder: (order: OrderRecord) => void;
  onTogglePriority: (order: OrderRecord) => void;
  onUpdateProgress: (orderId: string, progress: number, note: string) => Promise<void>;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

const QUICK_STEPS = [25, 50, 75, 100];

export function PriorityView({
  orders,
  busyOrderId,
  onGoSummary,
  onGoEncode,
  onPreviewOrder,
  onEditOrder,
  onTogglePriority,
  onUpdateProgress,
  onNotify,
}: PriorityViewProps) {
  const [drafts, setDrafts] = useState<Record<string, { progress: number; note: string }>>({});
  const [sheetModalOpen, setSheetModalOpen] = useState(false);
  const [printPayload, setPrintPayload] = useState<{ title: string; orders: OrderRecord[] } | null>(null);

  const priorityOrders = useMemo(
    () =>
      orders
        .filter((o) => o.isPriority)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [orders],
  );

  const activeOrders = useMemo(
    () => priorityOrders.filter((o) => o.status !== 'done_ready'),
    [priorityOrders],
  );

  const completedOrders = useMemo(
    () => priorityOrders.filter((o) => o.status === 'done_ready'),
    [priorityOrders],
  );

  const getDraft = (order: OrderRecord) =>
    drafts[order.id] ?? { progress: order.progress, note: order.progressNote };

  const setDraft = (order: OrderRecord, patch: Partial<{ progress: number; note: string }>) => {
    const current = getDraft(order);
    setDrafts((prev) => ({
      ...prev,
      [order.id]: { ...current, ...patch },
    }));
  };

  const handleSave = async (order: OrderRecord) => {
    const draft = getDraft(order);
    await onUpdateProgress(order.id, draft.progress, draft.note);
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[order.id];
      return next;
    });
  };

  const renderCard = (order: OrderRecord) => {
    const draft = getDraft(order);
    const hasChanges =
      draft.progress !== order.progress || draft.note.trim() !== order.progressNote.trim();
    const previewStatus = deriveOrderStatus(draft.progress);
    const tone = getProgressTone(previewStatus);
    const due = getDueMeta(order.dueDate, order.status);
    const busy = busyOrderId === order.id;

    return (
      <article
        key={order.id}
        className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <button
              type="button"
              onClick={() => onPreviewOrder(order.id)}
              aria-label={`Preview ${order.customerName}`}
              className="w-16 h-16 rounded-lg overflow-hidden border border-slate-200 bg-slate-100 shrink-0 flex items-center justify-center hover:border-[#B8860B] transition-colors"
            >
              {order.coverThumb ? (
                <img
                  src={order.coverThumb}
                  alt={`${order.customerName} reference`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <ImageIcon className="w-5 h-5 text-slate-400" />
              )}
            </button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                <span className="inline-flex items-center gap-1 font-semibold text-red-700">
                  <Flag className="w-3.5 h-3.5" />
                  Priority
                </span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className="font-mono tabular-nums text-slate-500">{order.orderCode}</span>
                {order.imageCount > 0 && (
                  <>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span className="text-slate-500 font-mono tabular-nums">
                      {order.imageCount} photo{order.imageCount === 1 ? '' : 's'}
                    </span>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={() => onPreviewOrder(order.id)}
                className="font-display text-lg font-bold text-slate-900 hover:text-[#8F6504] text-left transition-colors truncate block max-w-full mt-0.5"
              >
                {order.customerName}
              </button>
              <p className="text-sm text-slate-600 line-clamp-2 mt-1">
                {order.orderDetails}
              </p>
            </div>
          </div>

          <div className="sm:text-right shrink-0">
            <p className="font-mono text-xs tabular-nums text-slate-900 font-medium">
              Due {formatDueDate(order.dueDate)}
            </p>
            <p className={`text-xs mt-0.5 ${due.className}`}>{due.label}</p>
          </div>
        </div>

        {/* Inline Progress Controls */}
        <div className="pt-3 border-t border-slate-100 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-700">Order Progress Update</span>
            <span className={`font-mono font-semibold tabular-nums ${tone.text}`}>
              {draft.progress}% · {getStatusLabel(previewStatus, draft.progress)}
            </span>
          </div>

          <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
            <div
              className={`h-full transition-all duration-150 ${tone.bar}`}
              style={{ width: `${draft.progress}%` }}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
            <div className="md:col-span-5 flex items-center gap-2">
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={draft.progress}
                aria-label={`Progress for ${order.customerName}`}
                onChange={(e) => setDraft(order, { progress: Number(e.target.value) })}
                className="flex-1 h-2 cursor-pointer"
              />
              <div className="flex items-center gap-1 shrink-0">
                {QUICK_STEPS.map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => setDraft(order, { progress: pct })}
                    className={`px-2 py-1 text-[11px] font-mono tabular-nums rounded border transition-colors whitespace-nowrap ${
                      draft.progress === pct
                        ? pct === 100
                          ? 'bg-emerald-700 border-emerald-700 text-white'
                          : 'bg-[#141416] border-[#141416] text-[#E6B83A]'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
              </div>
            </div>

            <div className="md:col-span-7 flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                maxLength={BLUEPRINT_LIMITS.PROGRESS_NOTE_MAX}
                value={draft.note}
                onChange={(e) => setDraft(order, { note: e.target.value })}
                placeholder="Add latest progress update..."
                aria-label={`Progress note for ${order.customerName}`}
                className="flex-1 h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D4A017]/25 focus:border-[#B8860B]"
              />
              <button
                type="button"
                disabled={busy || !hasChanges}
                onClick={() => void handleSave(order)}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 h-9 text-xs font-semibold text-[#121214] bg-[#D4A017] hover:bg-[#C29112] rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-45"
              >
                <Save className="w-3.5 h-3.5" />
                {busy ? 'Saving...' : 'Save Update'}
              </button>
            </div>
          </div>
        </div>

        {/* Footer actions */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onPreviewOrder(order.id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
            >
              <Eye className="w-3.5 h-3.5" />
              Preview
            </button>
            <button
              type="button"
              onClick={() => onEditOrder(order)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
            >
              <Pencil className="w-3.5 h-3.5" />
              Edit
            </button>
            {order.status !== 'done_ready' && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void onUpdateProgress(
                    order.id,
                    100,
                    draft.note.trim() || 'Marked done and ready to ship.',
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-md transition-colors whitespace-nowrap disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Mark Ready to Ship
              </button>
            )}
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={() => onTogglePriority(order)}
            className="text-xs font-medium text-slate-500 hover:text-red-700 transition-colors whitespace-nowrap disabled:opacity-50"
          >
            Remove from Priority
          </button>
        </div>
      </article>
    );
  };

  const handlePrintPriority = (
    list: OrderRecord[] = priorityOrders,
    title = 'Velasco Cues — Priority Orders Sheet',
  ) => {
    setPrintPayload({ title, orders: list });
    window.setTimeout(() => {
      window.print();
    }, 80);
  };

  return (
    <>
      <div className="space-y-6 print:hidden">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
              Priority Queue
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Rush orders sorted by earliest due date with fast inline progress updates.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-mono tabular-nums text-slate-600 mr-1">
              {activeOrders.length} active · {completedOrders.length} ready
            </span>
            {priorityOrders.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => setSheetModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-[#141416] bg-white border border-[#C9961A]/60 hover:bg-[#D4A017]/10 rounded-lg transition-colors whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-4 h-4 text-[#8F6504]" />
                  Send to GSheet
                </button>
                <button
                  type="button"
                  onClick={() => handlePrintPriority()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Printer className="w-4 h-4" />
                  Print Sheet
                </button>
              </>
            )}
          </div>
        </div>

      {priorityOrders.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl px-6 py-14 text-center">
          <p className="font-display text-lg font-bold text-slate-900">
            No priority orders right now
          </p>
          <p className="text-sm text-slate-600 mt-1 max-w-md mx-auto">
            Mark any urgent order as Priority when encoding or from the Summary table so it appears here.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onGoEncode}
              className="px-4 py-2 text-sm font-semibold text-[#121214] bg-[#D4A017] hover:bg-[#C29112] rounded-lg transition-colors whitespace-nowrap"
            >
              Encode Priority Order
            </button>
            <button
              type="button"
              onClick={onGoSummary}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
            >
              View Summary
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-8">
          {activeOrders.length > 0 && (
            <section className="space-y-4">
              <h2 className="font-display text-base font-bold text-slate-900">
                Active Priority ({activeOrders.length})
              </h2>
              <div className="space-y-4">{activeOrders.map(renderCard)}</div>
            </section>
          )}

          {completedOrders.length > 0 && (
            <section className="space-y-4">
              <h2 className="font-display text-base font-bold text-emerald-800">
                Done · Ready to Ship ({completedOrders.length})
              </h2>
              <div className="space-y-4">{completedOrders.map(renderCard)}</div>
            </section>
          )}
        </div>
      )}
      </div>

      <PrintableOrderSheet
        title={printPayload?.title ?? 'Velasco Cues — Priority Orders Sheet'}
        orders={printPayload?.orders ?? priorityOrders}
      />

      <SendSheetModal
        open={sheetModalOpen}
        defaultScope="priority"
        allOrders={orders}
        filteredOrders={priorityOrders}
        onClose={() => setSheetModalOpen(false)}
        onPrintTable={(list, title) => handlePrintPriority(list, title)}
        onNotify={onNotify}
      />
    </>
  );
}
