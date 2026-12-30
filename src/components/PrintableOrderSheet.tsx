import {
  formatDueDate,
  getDueMeta,
  getStatusLabel,
  getTodayDateInput,
  type OrderRecord,
} from '../lib/types';

interface PrintableOrderSheetProps {
  title: string;
  orders: OrderRecord[];
}

export function PrintableOrderSheet({ title, orders }: PrintableOrderSheetProps) {
  const priorityCount = orders.filter((o) => o.isPriority).length;
  const readyCount = orders.filter((o) => o.status === 'done_ready').length;
  const activeCount = orders.length - readyCount;

  return (
    <div className="hidden print:block bg-white text-[#141416] p-4">
      {/* Branded Report Header */}
      <div className="flex items-center justify-between border-b-2 border-[#C9961A] pb-3 mb-4">
        <div className="flex items-center gap-3">
          <img
            src="./assets/aistudio/3D_Transparent__3__89e45e74.png"
            alt="Velasco Cues logo"
            referrerPolicy="no-referrer"
            className="w-11 h-11 object-contain"
          />
          <div>
            <h1 className="font-display text-lg font-bold tracking-tight text-[#121214]">
              {title || 'Velasco Cues — Order Monitoring Sheet'}
            </h1>
            <p className="text-xs text-slate-600 font-mono tabular-nums">
              Printed {getTodayDateInput()} · Total: {orders.length} · Priority: {priorityCount} · Active: {activeCount} · Ready to Ship: {readyCount}
            </p>
          </div>
        </div>
      </div>

      {/* Spreadsheet-style Printable Table */}
      <table className="w-full border-collapse text-[11px]">
        <thead>
          <tr className="bg-[#121214] text-white">
            <th className="border border-slate-700 py-1.5 px-2 text-left">Code</th>
            <th className="border border-slate-700 py-1.5 px-2 text-left">Customer</th>
            <th className="border border-slate-700 py-1.5 px-2 text-left">Order Details</th>
            <th className="border border-slate-700 py-1.5 px-2 text-left">Due Date</th>
            <th className="border border-slate-700 py-1.5 px-2 text-center">Priority</th>
            <th className="border border-slate-700 py-1.5 px-2 text-right">Progress</th>
            <th className="border border-slate-700 py-1.5 px-2 text-left">Status</th>
            <th className="border border-slate-700 py-1.5 px-2 text-left">Latest Update</th>
            <th className="border border-slate-700 py-1.5 px-2 text-center">Photos</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((order, idx) => {
            const due = getDueMeta(order.dueDate, order.status);
            return (
              <tr key={order.id} className={idx % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                <td className="border border-slate-300 py-1.5 px-2 font-mono whitespace-nowrap">
                  {order.orderCode}
                </td>
                <td className="border border-slate-300 py-1.5 px-2 font-semibold">
                  {order.customerName}
                </td>
                <td className="border border-slate-300 py-1.5 px-2 whitespace-pre-wrap">
                  {order.orderDetails}
                </td>
                <td className="border border-slate-300 py-1.5 px-2 whitespace-nowrap font-mono">
                  <div>{formatDueDate(order.dueDate)}</div>
                  <div className="text-[10px] text-slate-600 font-sans">{due.label}</div>
                </td>
                <td
                  className={`border border-slate-300 py-1.5 px-2 text-center whitespace-nowrap ${
                    order.isPriority ? 'font-bold text-red-700' : 'text-slate-600'
                  }`}
                >
                  {order.isPriority ? 'PRIORITY' : 'Normal'}
                </td>
                <td className="border border-slate-300 py-1.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                  {order.progress}%
                </td>
                <td
                  className={`border border-slate-300 py-1.5 px-2 whitespace-nowrap ${
                    order.status === 'done_ready' ? 'font-bold text-emerald-700' : ''
                  }`}
                >
                  {getStatusLabel(order.status, order.progress)}
                </td>
                <td className="border border-slate-300 py-1.5 px-2">
                  {order.progressNote || '—'}
                </td>
                <td className="border border-slate-300 py-1.5 px-2 text-center font-mono">
                  {order.imageCount}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
