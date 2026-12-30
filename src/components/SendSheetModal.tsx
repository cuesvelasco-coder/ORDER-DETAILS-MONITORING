import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  Printer,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  createOrdersGoogleSheet,
  extractSpreadsheetId,
  SheetsAuthError,
  updateExistingGoogleSheet,
  type SheetExportResult,
} from '../lib/sheetsService';
import { getTodayDateInput, type OrderRecord } from '../lib/types';

export type SheetScopeOption = 'filtered' | 'all' | 'priority' | 'single';

interface SendSheetModalProps {
  open: boolean;
  defaultScope: SheetScopeOption;
  allOrders: OrderRecord[];
  filteredOrders: OrderRecord[];
  singleOrder?: OrderRecord | null;
  onClose: () => void;
  onPrintTable?: (ordersToPrint: OrderRecord[], reportTitle: string) => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

const LAST_SHEET_STORAGE_KEY = 'velasco_last_gsheet_id';
const LAST_SHEET_TITLE_KEY = 'velasco_last_gsheet_title';

export function SendSheetModal({
  open,
  defaultScope,
  allOrders,
  filteredOrders,
  singleOrder = null,
  onClose,
  onPrintTable,
  onNotify,
}: SendSheetModalProps) {
  const { requestSheetsAccessToken, clearSheetsAccessToken } = useAuth();

  const [scope, setScope] = useState<SheetScopeOption>(defaultScope);
  const [mode, setMode] = useState<'create' | 'update'>('create');
  const [sheetTitle, setSheetTitle] = useState('');
  const [existingSheetInput, setExistingSheetInput] = useState('');
  const [lastSheetTitle, setLastSheetTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SheetExportResult | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    setScope(defaultScope);
    setMode('create');
    setError(null);
    setResult(null);
    setCopied(false);

    const today = getTodayDateInput();
    if (defaultScope === 'priority') {
      setSheetTitle(`Velasco Cues — Priority Orders (${today})`);
    } else if (defaultScope === 'single' && singleOrder) {
      setSheetTitle(`Velasco Cues — ${singleOrder.orderCode} (${singleOrder.customerName})`);
    } else {
      setSheetTitle(`Velasco Cues — Order Monitoring (${today})`);
    }

    try {
      const savedId = window.localStorage.getItem(LAST_SHEET_STORAGE_KEY) ?? '';
      const savedTitle = window.localStorage.getItem(LAST_SHEET_TITLE_KEY) ?? '';
      setExistingSheetInput(savedId);
      setLastSheetTitle(savedTitle);
    } catch {
      // Ignore storage restrictions
    }
  }, [open, defaultScope, singleOrder]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onClose]);

  const targetOrders = useMemo(() => {
    if (scope === 'single' && singleOrder) return [singleOrder];
    if (scope === 'priority') {
      return allOrders
        .filter((o) => o.isPriority)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    }
    if (scope === 'all') {
      return [...allOrders].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    }
    return filteredOrders;
  }, [scope, singleOrder, allOrders, filteredOrders]);

  const summaryCounts = useMemo(() => {
    const priority = targetOrders.filter((o) => o.isPriority).length;
    const ready = targetOrders.filter((o) => o.status === 'done_ready').length;
    return { total: targetOrders.length, priority, ready };
  }, [targetOrders]);

  if (!open) return null;

  const handleConfirmSend = async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setError('You are currently offline. Connect to the internet to send to Google Sheets, or click Print Table Instead.');
      return;
    }
    if (targetOrders.length === 0) {
      setError('There are no orders in the selected list to send.');
      return;
    }

    let spreadsheetId: string | null = null;
    if (mode === 'update') {
      spreadsheetId = extractSpreadsheetId(existingSheetInput);
      if (!spreadsheetId) {
        setError('Please paste a valid Google Sheets URL or Spreadsheet ID.');
        return;
      }
    }

    setBusy(true);
    setError(null);
    try {
      const execute = async (forceRefresh: boolean): Promise<SheetExportResult> => {
        const token = await requestSheetsAccessToken(forceRefresh);
        if (mode === 'update' && spreadsheetId) {
          return updateExistingGoogleSheet(token, spreadsheetId, targetOrders, sheetTitle);
        }
        return createOrdersGoogleSheet(token, targetOrders, sheetTitle);
      };

      let exported: SheetExportResult;
      try {
        exported = await execute(false);
      } catch (firstErr) {
        if (firstErr instanceof SheetsAuthError) {
          clearSheetsAccessToken();
          exported = await execute(true);
        } else {
          throw firstErr;
        }
      }

      setResult(exported);
      try {
        window.localStorage.setItem(LAST_SHEET_STORAGE_KEY, exported.spreadsheetId);
        window.localStorage.setItem(LAST_SHEET_TITLE_KEY, exported.title);
      } catch {
        // Ignore storage errors
      }
      setLastSheetTitle(exported.title);
      setExistingSheetInput(exported.spreadsheetId);
      onNotify(`Sent ${exported.rowCount} order${exported.rowCount === 1 ? '' : 's'} to Google Sheets.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send orders to Google Sheets.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyUrl = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.spreadsheetUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify('Could not copy link automatically.', 'error');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px] print:hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gsheet-modal-title"
      onClick={() => !busy && onClose()}
    >
      <div
        className="w-full max-w-lg rounded-xl bg-white border border-[#E2DFD5] p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#121214] text-[#E6B83A] flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div>
              <h2
                id="gsheet-modal-title"
                className="font-display text-lg font-bold text-[#141416]"
              >
                Send to Google Sheets
              </h2>
              <p className="text-xs text-slate-500">
                Create or update a print-ready Google Sheet with your orders.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {result ? (
          <div className="space-y-5">
            <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-4 space-y-2">
              <div className="flex items-center gap-2 text-emerald-800 font-semibold text-sm">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Ready in Google Sheets</span>
              </div>
              <p className="text-sm text-emerald-900">
                <span className="font-semibold">{result.title}</span> (tab:{' '}
                <span className="font-mono">{result.sheetTitle}</span>) updated with{' '}
                <span className="font-mono font-semibold tabular-nums">{result.rowCount}</span>{' '}
                order{result.rowCount === 1 ? '' : 's'}.
              </p>
              <p className="text-xs text-emerald-800/80">
                Open the sheet to share with your team or press Ctrl+P / Cmd+P inside Google Sheets to print.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <a
                href={result.spreadsheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#121214] bg-[#D4A017] hover:bg-[#C29112] rounded-lg transition-colors whitespace-nowrap"
              >
                <ExternalLink className="w-4 h-4" />
                Open Google Sheet
              </a>
              <button
                type="button"
                onClick={() => void handleCopyUrl()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
              >
                <Copy className="w-4 h-4" />
                {copied ? 'Copied' : 'Copy Link'}
              </button>
              {onPrintTable && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onPrintTable(targetOrders, sheetTitle);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Printer className="w-4 h-4" />
                  Print Now
                </button>
              )}
            </div>

            <div className="pt-3 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {error && (
              <div
                role="alert"
                className="rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-sm text-red-800"
              >
                {error}
              </div>
            )}

            {/* Choose orders to send */}
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-slate-700">Which orders to send?</p>
              <div className="flex flex-wrap gap-1.5">
                {singleOrder && (
                  <button
                    type="button"
                    onClick={() => setScope('single')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                      scope === 'single'
                        ? 'bg-[#141416] border-[#141416] text-[#E6B83A]'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    This Order ({singleOrder.orderCode})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setScope('filtered')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                    scope === 'filtered'
                      ? 'bg-[#141416] border-[#141416] text-[#E6B83A]'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  Current View ({filteredOrders.length})
                </button>
                <button
                  type="button"
                  onClick={() => setScope('all')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                    scope === 'all'
                      ? 'bg-[#141416] border-[#141416] text-[#E6B83A]'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  All Orders ({allOrders.length})
                </button>
                <button
                  type="button"
                  onClick={() => setScope('priority')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                    scope === 'priority'
                      ? 'bg-[#141416] border-[#141416] text-[#E6B83A]'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  Priority Only ({allOrders.filter((o) => o.isPriority).length})
                </button>
              </div>
              <p className="text-xs font-mono tabular-nums text-slate-500 pt-0.5">
                {summaryCounts.total} order{summaryCounts.total === 1 ? '' : 's'} ·{' '}
                {summaryCounts.priority} priority · {summaryCounts.ready} ready to ship
              </p>
            </div>

            {/* Create vs Update */}
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-slate-700">Destination</p>
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#E8E4DA] rounded-lg">
                <button
                  type="button"
                  onClick={() => setMode('create')}
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    mode === 'create'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Create New Sheet
                </button>
                <button
                  type="button"
                  onClick={() => setMode('update')}
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    mode === 'update'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Update Existing Sheet
                </button>
              </div>
            </div>

            {mode === 'create' ? (
              <div>
                <label
                  htmlFor="gsheet-title"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Spreadsheet Title
                </label>
                <input
                  id="gsheet-title"
                  type="text"
                  maxLength={120}
                  value={sheetTitle}
                  onChange={(e) => setSheetTitle(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D4A017]/25 focus:border-[#B8860B]"
                />
              </div>
            ) : (
              <div>
                <label
                  htmlFor="gsheet-url"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Google Sheet URL or Spreadsheet ID
                </label>
                <input
                  id="gsheet-url"
                  type="text"
                  value={existingSheetInput}
                  onChange={(e) => setExistingSheetInput(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D4A017]/25 focus:border-[#B8860B]"
                />
                {lastSheetTitle && (
                  <p className="text-xs text-slate-500 mt-1">
                    Last used: {lastSheetTitle}
                  </p>
                )}
              </div>
            )}

            {/* Explicit Confirmation Warning */}
            <div className="rounded-lg bg-[#FAF9F6] border border-[#E2DFD5] px-3.5 py-2.5 text-xs text-slate-700 leading-relaxed">
              {mode === 'create'
                ? `This will create a new Google Sheet in your Google account with ${summaryCounts.total} order${summaryCounts.total === 1 ? '' : 's'}, formatted with Velasco Cues headers ready for sharing or printing.`
                : `Confirm overwrite: this will replace the existing rows in the first tab of that Google Sheet with ${summaryCounts.total} order${summaryCounts.total === 1 ? '' : 's'}.`}
            </div>

            <div className="pt-2 flex flex-wrap items-center justify-between gap-2">
              {onPrintTable ? (
                <button
                  type="button"
                  disabled={busy || summaryCounts.total === 0}
                  onClick={() => {
                    onClose();
                    onPrintTable(targetOrders, sheetTitle);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print Table Instead
                </button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={onClose}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy || summaryCounts.total === 0}
                  onClick={() => void handleConfirmSend()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-[#121214] bg-[#D4A017] hover:bg-[#C29112] rounded-lg transition-colors whitespace-nowrap disabled:opacity-55"
                >
                  {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                  {busy
                    ? 'Sending...'
                    : mode === 'create'
                      ? 'Confirm & Create Sheet'
                      : 'Confirm & Update Sheet'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
