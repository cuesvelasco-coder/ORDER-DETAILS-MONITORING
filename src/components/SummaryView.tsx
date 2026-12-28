import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  Flag,
  Image as ImageIcon,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2,
} from 'lucide-react';
import {
  exportOrdersToCsv,
  formatDueDate,
  getDaysUntilDue,
  getDueMeta,
  getProgressTone,
  getStatusShortLabel,
  type OrderRecord,
} from '../lib/types';
import { PrintableOrderSheet } from './PrintableOrderSheet';
import { SendSheetModal } from './SendSheetModal';

type FilterMode = 'all' | 'priority' | 'in_progress' | 'ready' | 'overdue';
type SortMode = 'due_asc' | 'priority' | 'progress_desc' | 'newest';

interface SummaryViewProps {
  orders: OrderRecord[];
  loading: boolean;
  busyOrderId: string | null;
  onGoEncode: () => void;
  onEditOrder: (order: OrderRecord) => void;
  onPreviewOrder: (orderId: string) => void;
  onTogglePriority: (order: OrderRecord) => void;
  onMarkReady: (order: OrderRecord) => void;
  onRequestDelete: (order: OrderRecord) => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

export function SummaryView({
  orders,
  loading,
  busyOrderId,
  onGoEncode,
  onEditOrder,
  onPreviewOrder,
  onTogglePriority,
  onMarkReady,
  onRequestDelete,
  onNotify,
}: SummaryViewProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterMode>('all');
  const [sortBy, setSortBy] = useState<SortMode>('due_asc');
  const [sheetModalOpen, setSheetModalOpen] = useState(false);
  const [printPayload, setPrintPayload] = useState<{ title: string; orders: OrderRecord[] } | null>(null);

  const stats = useMemo(() => {
    const total = orders.length;
    const priority = orders.filter((o) => o.isPriority).length;
    const ready = orders.filter((o) => o.status === 'done_ready').length;
    const inProgress = orders.filter((o) => o.status !== 'done_ready').length;
    return { total, priority, inProgress, ready };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = orders.filter((o) => {
      if (filter === 'priority' && !o.isPriority) return false;
      if (filter === 'in_progress' && o.status === 'done_ready') return false;
      if (filter === 'ready' && o.status !== 'done_ready') return false;
      if (filter === 'overdue' && (o.status === 'done_ready' || getDaysUntilDue(o.dueDate) >= 0)) {
        return false;
      }
      if (!q) return true;
      return (
        o.customerName.toLowerCase().includes(q) ||
        o.orderCode.toLowerCase().includes(q) ||
        o.orderDetails.toLowerCase().includes(q) ||
        o.progressNote.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'priority') {
        if (a.isPriority !== b.isPriority) return a.isPriority ? -1 : 1;
        return a.dueDate.localeCompare(b.dueDate);
      }
      if (sortBy === 'progress_desc') {
        return b.progress - a.progress || a.dueDate.localeCompare(b.dueDate);
      }
      if (sortBy === 'newest') {
        const at = a.createdAt?.toMillis?.() ?? 0;
        const bt = b.createdAt?.toMillis?.() ?? 0;
        return bt - at;
      }
      return a.dueDate.localeCompare(b.dueDate);
    });
  }, [orders, search, filter, sortBy]);

  const filterTabs: Array<{ id: FilterMode; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'priority', label: 'Priority' },
    { id: 'in_progress', label: 'Active' },
    { id: 'ready', label: 'Ready to Ship' },
    { id: 'overdue', label: 'Overdue' },
  ];

  const handlePrintSheet = (list: OrderRecord[] = filteredOrders, title = 'Velasco Cues — Order Monitoring Sheet') => {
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
              Order Summary
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Monitor all encoded orders, send to Google Sheets, print reports, and mark orders ready to ship.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {orders.length > 0 && (
              <>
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
                  onClick={() => handlePrintSheet()}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Printer className="w-4 h-4" />
                  Print Sheet
                </button>
                <button
                  type="button"
                  onClick={() => exportOrdersToCsv(filteredOrders)}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Download className="w-4 h-4" />
                  CSV
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onGoEncode}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-[#121214] bg-[#D4A017] hover:bg-[#C29112] rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Encode Order
            </button>
          </div>
        </div>

      {/* Flat 4-Column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Total Orders</p>
          <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900 mt-1">
            {stats.total}
          </p>
        </div>
        <div className="p-5 border-l border-slate-200 lg:border-l-0">
          <p className="text-xs font-medium text-slate-500">Priority Orders</p>
          <p className="font-mono text-2xl font-semibold tabular-nums text-red-700 mt-1">
            {stats.priority}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Active / Pending</p>
          <p className="font-mono text-2xl font-semibold tabular-nums text-[#8F6504] mt-1">
            {stats.inProgress}
          </p>
        </div>
        <div className="p-5 border-l border-slate-200 lg:border-l-0">
          <p className="text-xs font-medium text-slate-500">Done · Ready to Ship</p>
          <p className="font-mono text-2xl font-semibold tabular-nums text-emerald-700 mt-1">
            {stats.ready}
          </p>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#E8E4DA] rounded-lg overflow-x-auto">
          {filterTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filter === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customer or code..."
              className="w-full h-10 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D4A017]/25 focus:border-[#B8860B]"
            />
          </div>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortMode)}
            aria-label="Sort orders"
            className="h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#D4A017]/25 focus:border-[#B8860B]"
          >
            <option value="due_asc">Sort: Due Date</option>
            <option value="priority">Sort: Priority First</option>
            <option value="progress_desc">Sort: Progress</option>
            <option value="newest">Sort: Newest</option>
          </select>
        </div>
      </div>

      {/* Data View */}
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="p-4 flex items-center gap-4 animate-pulse">
              <div className="w-12 h-12 rounded-lg bg-slate-200 shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-40 bg-slate-200 rounded" />
                <div className="h-3 w-72 max-w-full bg-slate-100 rounded" />
              </div>
              <div className="h-4 w-24 bg-slate-200 rounded hidden sm:block" />
            </div>
          ))}
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl px-6 py-14 text-center">
          <p className="font-display text-lg font-bold text-slate-900">
            {orders.length === 0 ? 'No orders encoded yet' : 'No matching orders found'}
          </p>
          <p className="text-sm text-slate-600 mt-1 max-w-md mx-auto">
            {orders.length === 0
              ? 'Encode your first customer order with reference photos, due date, and progress tracking.'
              : 'Try adjusting your search or filter tab to see more orders.'}
          </p>
          {orders.length === 0 && (
            <button
              type="button"
              onClick={onGoEncode}
              className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#121214] bg-[#D4A017] hover:bg-[#C29112] rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Encode First Order
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/75 text-xs font-semibold text-slate-600">
                  <th className="py-3 pl-5 pr-3">Customer &amp; Order</th>
                  <th className="py-3 px-3 whitespace-nowrap">Due Date</th>
                  <th className="py-3 px-3 whitespace-nowrap">Progress</th>
                  <th className="py-3 px-3 whitespace-nowrap">Priority</th>
                  <th className="py-3 pl-3 pr-5 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredOrders.map((order) => {
                  const due = getDueMeta(order.dueDate, order.status);
                  const tone = getProgressTone(order.status);
                  const busy = busyOrderId === order.id;

                  return (
                    <tr
                      key={order.id}
                      className="hover:bg-slate-50/80 transition-colors align-middle"
                    >
                      <td className="py-3.5 pl-5 pr-3 min-w-[260px]">
                        <div className="flex items-start gap-3">
                          <button
                            type="button"
                            onClick={() => onPreviewOrder(order.id)}
                            aria-label={`Preview ${order.customerName}`}
                            className="w-11 h-11 rounded-lg overflow-hidden border border-slate-200 bg-slate-100 shrink-0 flex items-center justify-center hover:border-[#B8860B] transition-colors"
                          >
                            {order.coverThumb ? (
                              <img
                                src={order.coverThumb}
                                alt={`${order.customerName} reference`}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <ImageIcon className="w-4 h-4 text-slate-400" />
                            )}
                          </button>
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => onPreviewOrder(order.id)}
                              className="font-semibold text-slate-900 hover:text-[#8F6504] text-left transition-colors truncate block max-w-[260px]"
                            >
                              {order.customerName}
                            </button>
                            <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5 flex flex-wrap items-center gap-x-1.5">
                              <span>{order.orderCode}</span>
                              {order.imageCount > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    {order.imageCount} photo{order.imageCount === 1 ? '' : 's'}
                                  </span>
                                </>
                              )}
                            </p>
                            <p className="text-xs text-slate-600 line-clamp-1 mt-0.5 max-w-[320px]">
                              {order.progressNote || order.orderDetails}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <div className="font-mono text-xs tabular-nums text-slate-900">
                          {formatDueDate(order.dueDate)}
                        </div>
                        <div className={`text-xs mt-0.5 ${due.className}`}>{due.label}</div>
                      </td>

                      <td className="py-3.5 px-3 whitespace-nowrap min-w-[165px]">
                        <div className="flex items-center justify-between gap-2 text-xs mb-1">
                          <span className={`font-medium ${tone.text}`}>
                            {getStatusShortLabel(order.status)}
                          </span>
                          <span className={`font-mono font-semibold tabular-nums ${tone.text}`}>
                            {order.progress}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className={`h-full ${tone.bar}`}
                            style={{ width: `${order.progress}%` }}
                          />
                        </div>
                      </td>

                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onTogglePriority(order)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap disabled:opacity-50 ${
                            order.isPriority
                              ? 'bg-red-50 border-red-200 text-red-700 hover:bg-red-100'
                              : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <Flag className="w-3.5 h-3.5" />
                          {order.isPriority ? 'Priority' : 'Set Priority'}
                        </button>
                      </td>

                      <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {order.status !== 'done_ready' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => onMarkReady(order)}
                              title="Mark 100% Done & Ready to Ship"
                              aria-label={`Mark ${order.customerName} ready to ship`}
                              className="p-2 rounded-lg text-emerald-700 hover:bg-emerald-50 transition-colors disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onPreviewOrder(order.id)}
                            title="Preview Order"
                            aria-label={`Preview ${order.customerName}`}
                            className="p-2 rounded-lg text-slate-600 hover:text-[#8F6504] hover:bg-[#D4A017]/12 transition-colors"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditOrder(order)}
                            title="Edit Order"
                            aria-label={`Edit ${order.customerName}`}
                            className="p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onRequestDelete(order)}
                            title="Delete Order"
                            aria-label={`Delete ${order.customerName}`}
                            className="p-2 rounded-lg text-slate-500 hover:text-red-700 hover:bg-red-50 transition-colors disabled:opacity-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
      </div>

      <PrintableOrderSheet
        title={printPayload?.title ?? 'Velasco Cues — Order Monitoring Sheet'}
        orders={printPayload?.orders ?? filteredOrders}
      />

      <SendSheetModal
        open={sheetModalOpen}
        defaultScope="filtered"
        allOrders={orders}
        filteredOrders={filteredOrders}
        onClose={() => setSheetModalOpen(false)}
        onPrintTable={(list, title) => handlePrintSheet(list, title)}
        onNotify={onNotify}
      />
    </>
  );
}
