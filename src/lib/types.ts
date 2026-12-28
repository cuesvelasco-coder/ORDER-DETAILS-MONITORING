import type { Timestamp } from 'firebase/firestore';

export type OrderStatus = 'encoded' | 'in_progress' | 'done_ready';
export type AppTab = 'encode' | 'summary' | 'priority' | 'preview';

// Verbatim constraints synchronized with firebase-blueprint.json & firestore.rules
export const BLUEPRINT_LIMITS = {
  ORDER_CODE_MIN: 3,
  ORDER_CODE_MAX: 32,
  ORDER_CODE_PATTERN: /^[A-Za-z0-9-]+$/,
  CUSTOMER_NAME_MIN: 1,
  CUSTOMER_NAME_MAX: 120,
  ORDER_DETAILS_MIN: 1,
  ORDER_DETAILS_MAX: 2000,
  DUE_DATE_PATTERN: /^\d{4}-\d{2}-\d{2}$/,
  PROGRESS_MIN: 0,
  PROGRESS_MAX: 100,
  PROGRESS_NOTE_MAX: 500,
  MAX_IMAGES: 5,
  FILE_NAME_MAX: 120,
  IMAGE_DATA_URL_MAX: 450_000,
  COVER_THUMB_MAX: 45_000,
  ALLOWED_MIME_TYPES: ['image/jpeg', 'image/webp', 'image/png'] as const,
} as const;

export interface OrderRecord {
  id: string;
  orderCode: string;
  customerName: string;
  orderDetails: string;
  dueDate: string; // YYYY-MM-DD
  isPriority: boolean;
  progress: number; // 0..100
  status: OrderStatus;
  progressNote: string;
  imageCount: number;
  coverThumb: string;
  ownerId: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface OrderImageRecord {
  id: string;
  orderId: string;
  ownerId: string;
  slotIndex: number; // 1..5
  fileName: string;
  mimeType: 'image/jpeg' | 'image/webp' | 'image/png';
  dataUrl: string;
  width: number;
  height: number;
  createdAt?: Timestamp | null;
}

export interface OrderUpdateRecord {
  id: string;
  orderId: string;
  ownerId: string;
  progress: number;
  status: OrderStatus;
  note: string;
  createdAt?: Timestamp | null;
}

export interface DraftImageItem {
  localId: string;
  existingId?: string;
  fileName: string;
  mimeType: 'image/jpeg' | 'image/webp' | 'image/png';
  dataUrl: string;
  thumbDataUrl?: string;
  width: number;
  height: number;
  approxBytes: number;
}

export interface OrderFormInput {
  customerName: string;
  orderDetails: string;
  dueDate: string;
  isPriority: boolean;
  progress: number;
  progressNote: string;
  images: DraftImageItem[];
}

export function deriveOrderStatus(progress: number): OrderStatus {
  const clamped = Math.max(0, Math.min(100, Math.round(progress)));
  if (clamped === 0) return 'encoded';
  if (clamped === 100) return 'done_ready';
  return 'in_progress';
}

export function getStatusLabel(status: OrderStatus, progress?: number): string {
  if (status === 'done_ready' || progress === 100) return 'Done · Ready to Ship';
  if (status === 'encoded' || progress === 0) return 'Encoded';
  return 'In Progress';
}

export function getStatusShortLabel(status: OrderStatus): string {
  if (status === 'done_ready') return 'Ready to Ship';
  if (status === 'encoded') return 'Encoded';
  return 'In Progress';
}

export function getProgressTone(status: OrderStatus): {
  text: string;
  bar: string;
} {
  if (status === 'done_ready') {
    return { text: 'text-emerald-700', bar: 'bg-emerald-600' };
  }
  if (status === 'in_progress') {
    return { text: 'text-[#8F6504]', bar: 'bg-[#C9961A]' };
  }
  return { text: 'text-slate-600', bar: 'bg-slate-400' };
}

export function generateOrderCode(): string {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return `ORD-${yy}${mm}${dd}-${suffix}`;
}

export function getTodayDateInput(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDueDate(isoDate: string): string {
  if (!BLUEPRINT_LIMITS.DUE_DATE_PATTERN.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function getDaysUntilDue(isoDate: string): number {
  if (!BLUEPRINT_LIMITS.DUE_DATE_PATTERN.test(isoDate)) return 9999;
  const [y, m, d] = isoDate.split('-').map(Number);
  const target = new Date(y, m - 1, d);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function getDueMeta(
  isoDate: string,
  status: OrderStatus,
): { label: string; isOverdue: boolean; isUrgent: boolean; className: string } {
  if (status === 'done_ready') {
    return {
      label: 'Ready to ship',
      isOverdue: false,
      isUrgent: false,
      className: 'text-emerald-700',
    };
  }
  const days = getDaysUntilDue(isoDate);
  if (days < 0) {
    return {
      label: `Overdue ${Math.abs(days)}d`,
      isOverdue: true,
      isUrgent: true,
      className: 'text-red-700 font-semibold',
    };
  }
  if (days === 0) {
    return {
      label: 'Due today',
      isOverdue: false,
      isUrgent: true,
      className: 'text-red-700 font-semibold',
    };
  }
  if (days <= 2) {
    return {
      label: `Due in ${days}d`,
      isOverdue: false,
      isUrgent: true,
      className: 'text-amber-700 font-medium',
    };
  }
  return {
    label: `In ${days}d`,
    isOverdue: false,
    isUrgent: false,
    className: 'text-slate-500',
  };
}

export function formatTimestamp(ts?: Timestamp | null): string {
  if (!ts) return 'Just now';
  try {
    const dt = ts.toDate();
    return dt.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return 'Just now';
  }
}

export function sanitizeFileName(raw: string): string {
  const cleaned = raw.trim().replace(/[^\w.\- ()]/g, '_');
  if (!cleaned) return 'reference-photo.jpg';
  return cleaned.slice(0, BLUEPRINT_LIMITS.FILE_NAME_MAX);
}

export function exportOrdersToCsv(orders: OrderRecord[]): void {
  const headers = [
    'Order Code',
    'Customer Name',
    'Order Details',
    'Due Date',
    'Priority',
    'Progress (%)',
    'Status',
    'Latest Progress Update',
    'Reference Photos',
  ];

  const escapeCsv = (val: string | number | boolean): string => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = orders.map((o) =>
    [
      o.orderCode,
      o.customerName,
      o.orderDetails,
      o.dueDate,
      o.isPriority ? 'Yes' : 'No',
      o.progress,
      getStatusLabel(o.status, o.progress),
      o.progressNote,
      o.imageCount,
    ]
      .map(escapeCsv)
      .join(','),
  );

  const csv = [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `order-monitoring-${getTodayDateInput()}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
