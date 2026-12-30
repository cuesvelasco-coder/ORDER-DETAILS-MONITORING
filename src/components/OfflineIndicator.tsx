import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWA';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 z-40 inline-flex items-center gap-2 rounded-lg bg-[#141416] border border-[#C9961A]/60 px-3.5 py-2 text-xs font-medium text-[#F5F5F3] shadow-lg print:hidden"
    >
      <WifiOff className="w-3.5 h-3.5 text-[#E6B83A] shrink-0" />
      <span>Offline mode — changes save locally and auto-sync online.</span>
    </div>
  );
}
