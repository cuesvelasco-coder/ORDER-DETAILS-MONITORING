import { useEffect, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import {
  CheckCircle2,
  Flag,
  ImagePlus,
  Loader2,
  Trash2,
  ZoomIn,
} from 'lucide-react';
import { compressImageFile, formatBytes } from '../lib/imageUtils';
import {
  createOrder,
  fetchOrderImages,
  updateOrder,
  validateOrderInput,
} from '../lib/ordersService';
import {
  BLUEPRINT_LIMITS,
  deriveOrderStatus,
  formatDueDate,
  getDueMeta,
  getProgressTone,
  getStatusLabel,
  getTodayDateInput,
  type DraftImageItem,
  type OrderImageRecord,
  type OrderRecord,
} from '../lib/types';
import { Lightbox } from './Lightbox';

interface EncodeViewProps {
  editingOrder: OrderRecord | null;
  onCancelEdit: () => void;
  onSaved: (orderId: string, openPreview: boolean, mode: 'create' | 'update') => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

const PROGRESS_PRESETS = [
  { value: 0, label: '0% Encoded' },
  { value: 25, label: '25%' },
  { value: 50, label: '50%' },
  { value: 75, label: '75%' },
  { value: 100, label: '100% Ready' },
];

export function EncodeView({
  editingOrder,
  onCancelEdit,
  onSaved,
  onNotify,
}: EncodeViewProps) {
  const [customerName, setCustomerName] = useState('');
  const [orderDetails, setOrderDetails] = useState('');
  const [dueDate, setDueDate] = useState(getTodayDateInput());
  const [isPriority, setIsPriority] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressNote, setProgressNote] = useState('');
  const [images, setImages] = useState<DraftImageItem[]>([]);
  const [previousImages, setPreviousImages] = useState<OrderImageRecord[]>([]);
  const [loadingImages, setLoadingImages] = useState(false);
  const [compressing, setCompressing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setFormError(null);
    if (!editingOrder) {
      setCustomerName('');
      setOrderDetails('');
      setDueDate(getTodayDateInput());
      setIsPriority(false);
      setProgress(0);
      setProgressNote('');
      setImages([]);
      setPreviousImages([]);
      setLoadingImages(false);
      return;
    }

    setCustomerName(editingOrder.customerName);
    setOrderDetails(editingOrder.orderDetails);
    setDueDate(editingOrder.dueDate);
    setIsPriority(editingOrder.isPriority);
    setProgress(editingOrder.progress);
    setProgressNote(editingOrder.progressNote);
    setImages([]);
    setPreviousImages([]);

    if (editingOrder.imageCount > 0) {
      let active = true;
      setLoadingImages(true);
      fetchOrderImages(editingOrder.id)
        .then((fetched) => {
          if (!active) return;
          setPreviousImages(fetched);
          setImages(
            fetched.map((img) => ({
              localId: img.id,
              existingId: img.id,
              fileName: img.fileName,
              mimeType: img.mimeType,
              dataUrl: img.dataUrl,
              width: img.width,
              height: img.height,
              approxBytes: Math.round((img.dataUrl.length * 3) / 4),
            })),
          );
        })
        .catch(() => {
          if (active) onNotify('Could not load existing reference photos.', 'error');
        })
        .finally(() => {
          if (active) setLoadingImages(false);
        });
      return () => {
        active = false;
      };
    }
  }, [editingOrder, onNotify]);

  const handleFiles = async (fileList: FileList | File[]) => {
    const incomingFiles = Array.from(fileList);
    if (!incomingFiles.length) return;

    const remaining = BLUEPRINT_LIMITS.MAX_IMAGES - images.length;
    if (remaining <= 0) {
      setFormError(`Maximum of ${BLUEPRINT_LIMITS.MAX_IMAGES} reference images allowed per order.`);
      return;
    }

    const toProcess = incomingFiles.slice(0, remaining);
    if (incomingFiles.length > remaining) {
      onNotify(
        `Only ${remaining} more photo${remaining === 1 ? '' : 's'} can be added (max 5).`,
        'error',
      );
    }

    setCompressing(true);
    setFormError(null);
    try {
      const processed: DraftImageItem[] = [];
      for (const file of toProcess) {
        const compressed = await compressImageFile(file);
        processed.push(compressed);
      }
      setImages((prev) => [...prev, ...processed].slice(0, BLUEPRINT_LIMITS.MAX_IMAGES));
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to process selected image.');
    } finally {
      setCompressing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const onFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      void handleFiles(e.target.files);
    }
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer.files) {
      void handleFiles(e.dataTransfer.files);
    }
  };

  const removeImage = (localId: string) => {
    setImages((prev) => prev.filter((item) => item.localId !== localId));
  };

  const submitForm = async (openPreview: boolean) => {
    const payload = {
      customerName,
      orderDetails,
      dueDate,
      isPriority,
      progress,
      progressNote,
      images,
    };

    const err = validateOrderInput(payload);
    if (err) {
      setFormError(err);
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      if (editingOrder) {
        await updateOrder(editingOrder, payload, previousImages);
        onNotify(`Updated ${editingOrder.orderCode}.`, 'success');
        onSaved(editingOrder.id, openPreview, 'update');
      } else {
        const newId = await createOrder(payload);
        onNotify('Order encoded successfully.', 'success');
        setCustomerName('');
        setOrderDetails('');
        setDueDate(getTodayDateInput());
        setIsPriority(false);
        setProgress(0);
        setProgressNote('');
        setImages([]);
        onSaved(newId, openPreview, 'create');
      }
    } catch (saveErr) {
      const msg = saveErr instanceof Error ? saveErr.message : 'Could not save order.';
      setFormError(msg);
      onNotify('Failed to save order. Please try again.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitForm(false);
  };

  const status = deriveOrderStatus(progress);
  const progressTone = getProgressTone(status);
  const dueMeta = getDueMeta(dueDate, status);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            {editingOrder ? `Edit ${editingOrder.orderCode}` : 'Encode Order'}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {editingOrder
              ? 'Update customer info, reference photos, due date, priority, or progress.'
              : 'Enter customer details, attach 1–5 reference photos, set due date, and mark priority if rush.'}
          </p>
        </div>
        {editingOrder && (
          <button
            type="button"
            onClick={onCancelEdit}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
          >
            Cancel Edit
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-6"
        >
          {formError && (
            <div
              role="alert"
              className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800"
            >
              {formError}
            </div>
          )}

          {/* Customer Name & Due Date */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-5">
            <div className="sm:col-span-7">
              <label
                htmlFor="customer-name"
                className="block text-sm font-semibold text-slate-900 mb-1.5"
              >
                Customer Name
              </label>
              <input
                id="customer-name"
                type="text"
                required
                maxLength={BLUEPRINT_LIMITS.CUSTOMER_NAME_MAX}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="e.g., Maria Santos"
                className="w-full h-11 px-3.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D4A017]/25 focus:border-[#B8860B] transition-colors"
              />
            </div>

            <div className="sm:col-span-5">
              <label
                htmlFor="due-date"
                className="block text-sm font-semibold text-slate-900 mb-1.5"
              >
                Due Date
              </label>
              <input
                id="due-date"
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full h-11 px-3.5 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D4A017]/25 focus:border-[#B8860B] transition-colors"
              />
            </div>
          </div>

          {/* Order Details */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="order-details"
                className="block text-sm font-semibold text-slate-900"
              >
                Order Details
              </label>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {orderDetails.length}/{BLUEPRINT_LIMITS.ORDER_DETAILS_MAX}
              </span>
            </div>
            <textarea
              id="order-details"
              required
              rows={4}
              maxLength={BLUEPRINT_LIMITS.ORDER_DETAILS_MAX}
              value={orderDetails}
              onChange={(e) => setOrderDetails(e.target.value)}
              placeholder="Items, quantity, sizes, colors, customization instructions, shipping address notes..."
              className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D4A017]/25 focus:border-[#B8860B] transition-colors resize-y"
            />
          </div>

          {/* Priority Indication */}
          <div className="pt-1 border-t border-slate-100">
            <div className="flex flex-wrap items-center justify-between gap-4 pt-3">
              <div>
                <p className="text-sm font-semibold text-slate-900">Priority Status</p>
                <p className="text-xs text-slate-600 mt-0.5">
                  Flag rush orders so they automatically appear in the Priority tab.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={isPriority}
                onClick={() => setIsPriority((p) => !p)}
                className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  isPriority
                    ? 'bg-red-600 border-red-600 text-white hover:bg-red-700'
                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Flag className="w-4 h-4" />
                {isPriority ? 'Priority: ON' : 'Mark as Priority'}
              </button>
            </div>
          </div>

          {/* Reference Images 1-5 */}
          <div className="pt-4 border-t border-slate-100 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  Reference Photos (1–5)
                </p>
                <p className="text-xs text-slate-600 mt-0.5">
                  Upload up to 5 reference images. Photos are automatically optimized for fast loading.
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-600 shrink-0">
                {images.length}/{BLUEPRINT_LIMITS.MAX_IMAGES}
              </span>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={onDrop}
              className={`grid grid-cols-2 sm:grid-cols-5 gap-3 p-3 rounded-lg border border-dashed transition-colors ${
                dragActive
                  ? 'border-[#B8860B] bg-[#D4A017]/10'
                  : 'border-[#D8D3C6] bg-[#FAF9F6]'
              }`}
            >
              {Array.from({ length: BLUEPRINT_LIMITS.MAX_IMAGES }).map((_, slotIdx) => {
                const item = images[slotIdx];
                if (item) {
                  return (
                    <div
                      key={item.localId}
                      className="group relative aspect-[4/3] rounded-lg overflow-hidden bg-white border border-slate-200"
                    >
                      <img
                        src={item.dataUrl}
                        alt={`Reference photo ${slotIdx + 1}: ${item.fileName}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/35 to-transparent px-2 py-1.5 flex items-center justify-between text-[11px] text-white font-mono tabular-nums">
                        <span>#{slotIdx + 1}</span>
                        <span>{formatBytes(item.approxBytes)}</span>
                      </div>
                      <div className="absolute top-1.5 right-1.5 flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={() => setLightboxIndex(slotIdx)}
                          aria-label={`Zoom reference photo ${slotIdx + 1}`}
                          className="p-1.5 rounded-md bg-slate-900/75 hover:bg-slate-900 text-white transition-colors"
                        >
                          <ZoomIn className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeImage(item.localId)}
                          aria-label={`Remove reference photo ${slotIdx + 1}`}
                          className="p-1.5 rounded-md bg-red-600/90 hover:bg-red-700 text-white transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                }

                const isNextSlot = slotIdx === images.length;
                return (
                  <button
                    key={`empty-slot-${slotIdx}`}
                    type="button"
                    disabled={compressing || loadingImages}
                    onClick={() => fileInputRef.current?.click()}
                    className={`aspect-[4/3] rounded-lg border border-dashed flex flex-col items-center justify-center gap-1 text-xs transition-colors ${
                      isNextSlot
                        ? 'border-[#C9961A] bg-white text-[#8F6504] hover:bg-[#D4A017]/10'
                        : 'border-slate-300 bg-white/70 text-slate-500 hover:border-slate-400 hover:text-slate-700'
                    } disabled:opacity-60`}
                  >
                    {compressing && isNextSlot ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <ImagePlus className="w-4 h-4" />
                    )}
                    <span className="font-medium">Photo {slotIdx + 1}</span>
                  </button>
                );
              })}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={onFileChange}
              className="sr-only"
              aria-label="Upload reference photos"
            />
            {loadingImages && (
              <p className="text-xs text-slate-500 flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Loading existing reference photos...
              </p>
            )}
          </div>

          {/* Order Progress Update */}
          <div className="pt-4 border-t border-slate-100 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="progress-range"
                className="text-sm font-semibold text-slate-900"
              >
                Order Progress Update
              </label>
              <span className={`text-sm font-mono font-semibold tabular-nums ${progressTone.text}`}>
                {progress}% · {getStatusLabel(status, progress)}
              </span>
            </div>

            <input
              id="progress-range"
              type="range"
              min={0}
              max={100}
              step={5}
              value={progress}
              onChange={(e) => setProgress(Number(e.target.value))}
              className="w-full h-2 cursor-pointer"
            />

            <div className="flex flex-wrap items-center gap-1.5">
              {PROGRESS_PRESETS.map((preset) => {
                const active = progress === preset.value;
                return (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() => setProgress(preset.value)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? preset.value === 100
                          ? 'bg-emerald-700 border-emerald-700 text-white'
                          : 'bg-[#141416] border-[#141416] text-[#E6B83A]'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div>
              <label
                htmlFor="progress-note"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Progress Update Note (optional)
              </label>
              <input
                id="progress-note"
                type="text"
                maxLength={BLUEPRINT_LIMITS.PROGRESS_NOTE_MAX}
                value={progressNote}
                onChange={(e) => setProgressNote(e.target.value)}
                placeholder="e.g., Layout approved, cutting started, ready for courier pickup..."
                className="w-full h-10 px-3.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D4A017]/25 focus:border-[#B8860B] transition-colors"
              />
            </div>
          </div>

          {/* Actions */}
          <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-end gap-3">
            <button
              type="button"
              disabled={saving || compressing}
              onClick={() => void submitForm(true)}
              className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
            >
              {editingOrder ? 'Save & Preview' : 'Save & View Preview'}
            </button>
            <button
              type="submit"
              disabled={saving || compressing}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#121214] bg-[#D4A017] hover:bg-[#C29112] rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
              {saving
                ? 'Saving...'
                : editingOrder
                  ? 'Save Changes'
                  : 'Save Order'}
            </button>
          </div>
        </form>

        {/* Live Slip Preview */}
        <aside className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5 lg:sticky lg:top-20">
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="min-w-0">
              <p className="text-xs text-slate-500 font-medium mb-1">
                Live Slip Preview
              </p>
              <h2 className="font-display text-xl font-bold text-slate-900 truncate">
                {customerName.trim() || 'Customer name'}
              </h2>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 mt-1 font-mono tabular-nums">
                <span>{editingOrder ? editingOrder.orderCode : 'Auto Order Code'}</span>
                <span aria-hidden="true">·</span>
                <span>Due {formatDueDate(dueDate)}</span>
                <span aria-hidden="true">·</span>
                <span className={dueMeta.className}>{dueMeta.label}</span>
              </div>
            </div>
            {isPriority && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 whitespace-nowrap shrink-0">
                <Flag className="w-3.5 h-3.5" />
                Priority
              </span>
            )}
          </div>

          <div>
            <p className="text-xs font-semibold text-slate-500 mb-1.5">Order Details</p>
            <p className="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed min-h-[3.5rem]">
              {orderDetails.trim() || 'Order specifications and notes will appear here as you type.'}
            </p>
          </div>

          <div className="space-y-2 pt-3 border-t border-slate-100">
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="font-semibold text-slate-900">Progress</span>
              <span className={`font-mono font-semibold tabular-nums ${progressTone.text}`}>
                {progress}% · {getStatusLabel(status, progress)}
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className={`h-full transition-transform origin-left duration-200 ${progressTone.bar}`}
                style={{ width: `${progress}%` }}
              />
            </div>
            {progressNote.trim() && (
              <p className="text-xs text-slate-600 pt-1">
                Latest update: {progressNote.trim()}
              </p>
            )}
          </div>

          <div className="space-y-2 pt-3 border-t border-slate-100">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span className="font-semibold text-slate-700">Reference Photos</span>
              <span className="font-mono tabular-nums">{images.length} attached</span>
            </div>
            {images.length > 0 ? (
              <div className="grid grid-cols-5 gap-2">
                {images.map((img, i) => (
                  <button
                    key={img.localId}
                    type="button"
                    onClick={() => setLightboxIndex(i)}
                    className="aspect-square rounded-md overflow-hidden border border-slate-200 bg-slate-50 hover:border-[#B8860B] transition-colors"
                  >
                    <img
                      src={img.dataUrl}
                      alt={`Preview photo ${i + 1}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">No photos attached yet.</p>
            )}
          </div>
        </aside>
      </div>

      <Lightbox
        images={images.map((img, i) => ({
          src: img.dataUrl,
          label: img.fileName || `Reference Photo ${i + 1}`,
          meta: `${img.width}×${img.height} · ${formatBytes(img.approxBytes)}`,
        }))}
        index={lightboxIndex}
        onClose={() => setLightboxIndex(null)}
        onChangeIndex={setLightboxIndex}
      />
    </div>
  );
}
