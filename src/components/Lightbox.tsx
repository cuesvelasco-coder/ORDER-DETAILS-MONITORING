import { useEffect } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';

export interface LightboxImage {
  src: string;
  label: string;
  meta?: string;
}

interface LightboxProps {
  images: LightboxImage[];
  index: number | null;
  onClose: () => void;
  onChangeIndex: (nextIndex: number) => void;
}

export function Lightbox({ images, index, onClose, onChangeIndex }: LightboxProps) {
  const isOpen = index !== null && images[index] !== undefined;

  useEffect(() => {
    if (!isOpen || index === null) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft' && images.length > 1) {
        onChangeIndex((index - 1 + images.length) % images.length);
      }
      if (e.key === 'ArrowRight' && images.length > 1) {
        onChangeIndex((index + 1) % images.length);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, index, images.length, onClose, onChangeIndex]);

  if (!isOpen || index === null) return null;
  const current = images[index];

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-950/92 p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Reference image viewer"
      onClick={onClose}
    >
      <div
        className="flex items-center justify-between gap-4 pb-3 text-white"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0">
          <p className="text-sm font-medium truncate">{current.label}</p>
          <p className="text-xs text-slate-300 font-mono tabular-nums">
            Photo {index + 1} of {images.length}
            {current.meta ? ` · ${current.meta}` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close image viewer"
          className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors shrink-0"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div
        className="relative flex-1 min-h-0 flex items-center justify-center"
        onClick={(e) => e.stopPropagation()}
      >
        {images.length > 1 && (
          <button
            type="button"
            onClick={() => onChangeIndex((index - 1 + images.length) % images.length)}
            aria-label="Previous photo"
            className="absolute left-1 sm:left-3 z-10 inline-flex items-center justify-center w-10 h-10 rounded-lg bg-white/12 hover:bg-white/24 text-white transition-colors"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        <img
          src={current.src}
          alt={current.label}
          referrerPolicy="no-referrer"
          className="max-h-full max-w-full object-contain rounded-lg"
        />

        {images.length > 1 && (
          <button
            type="button"
            onClick={() => onChangeIndex((index + 1) % images.length)}
            aria-label="Next photo"
            className="absolute right-1 sm:right-3 z-10 inline-flex items-center justify-center w-10 h-10 rounded-lg bg-white/12 hover:bg-white/24 text-white transition-colors"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>
    </div>
  );
}
