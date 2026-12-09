import { useCallback, useEffect, useState } from 'react';
import {
  Wrench,
  X,
  Printer,
  RefreshCw,
  Receipt,
  RotateCcw,
  Info
} from 'lucide-react';
import {
  DEFAULT_PRINT_SETTINGS,
  PrintSettings,
  SystemPrinterInfo,
  ThermalPrintMode,
  getAvailablePrinters,
  getPrintSettings,
  usePrintSettings
} from '../utils/printSettings';

interface SystemSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function SystemSettingsModal({
  isOpen,
  onClose
}: SystemSettingsModalProps) {
  const { settings, updateSettings } = usePrintSettings();
  const [draft, setDraft] = useState<PrintSettings>(settings);
  const [printers, setPrinters] = useState<SystemPrinterInfo[]>([]);
  const [isElectron, setIsElectron] = useState(true);
  const [loadingPrinters, setLoadingPrinters] = useState(false);

  const loadPrinters = useCallback(async () => {
    setLoadingPrinters(true);
    try {
      const res = await getAvailablePrinters();
      setPrinters(res.printers);
      setIsElectron(res.isElectron);
    } finally {
      setLoadingPrinters(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setDraft(getPrintSettings());
    void loadPrinters();
  }, [isOpen, loadPrinters]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSave = () => {
    updateSettings(draft);
    onClose();
  };

  const handleReset = () => {
    setDraft({ ...DEFAULT_PRINT_SETTINGS });
  };

  const hasSavedPrinter = (printerName: string) =>
    printerName === 'auto' || printers.some((p) => p.name === printerName);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 no-print"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="system-settings-title"
    >
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden">
        {/* Header */}
        <div className="bg-[#1a1a2e] px-6 py-5 flex items-start justify-between border-b border-[#2d4059]">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-[#f5a623]/20 text-[#f5a623]">
              <Wrench className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="system-settings-title"
                className="text-lg font-bold text-white"
              >
                System Settings
              </h2>
              <p className="text-xs text-gray-300 mt-0.5">
                Configure bill print format and default printers
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-gray-400 hover:text-white rounded-lg transition-colors"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-6">
          {/* Sale Bill Format Toggle */}
          <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-4">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-lg bg-[#1a1a2e]/10 text-[#1a1a2e] mt-0.5">
                  <Receipt className="w-4 h-4" />
                </div>
                <div>
                  <label
                    htmlFor="toggle-thermal-sale"
                    className="text-sm font-bold text-[#1a1a2e] block cursor-pointer"
                  >
                    Use 80mm Thermal Bill for Sale Bills
                  </label>
                  <p className="text-xs text-gray-600 mt-1 leading-relaxed">
                    {draft.useThermalForSale
                      ? 'Sale bills will print in 80mm thermal receipt format (default). Turning this off uses standard A4 invoice format.'
                      : 'Sale bills will print in standard A4 invoice format. Turn on to use 80mm thermal receipt format.'}
                  </p>
                  <p className="text-[11px] text-gray-500 mt-1 font-medium">
                    Note: Rental bills always use standard A4 format.
                  </p>
                </div>
              </div>

              <button
                id="toggle-thermal-sale"
                type="button"
                role="switch"
                aria-checked={draft.useThermalForSale}
                onClick={() =>
                  setDraft((prev) => ({
                    ...prev,
                    useThermalForSale: !prev.useThermalForSale
                  }))
                }
                className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-[#f5a623] focus:ring-offset-2 ${draft.useThermalForSale ? 'bg-[#1a1a2e]' : 'bg-gray-300'
                  }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${draft.useThermalForSale ? 'translate-x-5' : 'translate-x-0'
                    }`}
                />
              </button>
            </div>

            {draft.useThermalForSale && (
              <div className="mt-4 pt-3.5 border-t border-gray-200 space-y-1.5">
                <label
                  htmlFor="thermal-print-mode-select"
                  className="text-xs font-bold uppercase tracking-wider text-gray-600 block"
                >
                  Thermal Print Engine
                </label>
                <select
                  id="thermal-print-mode-select"
                  value={draft.thermalPrintMode}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      thermalPrintMode: e.target.value as ThermalPrintMode
                    }))
                  }
                  className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-sm font-medium text-[#1a1a2e] focus:outline-none focus:ring-2 focus:ring-[#f5a623] focus:border-[#f5a623]"
                >
                  <option value="auto">
                    Auto (ESC/POS Raw for thermal / Generic Text)
                  </option>
                  <option value="escpos">
                    ESC/POS Raw (Direct ESC/POS commands)
                  </option>
                  <option value="driver">
                    Windows Driver (HTML / Graphics)
                  </option>
                </select>
              </div>
            )}
          </div>

          {/* Printer Selection */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Printer className="w-4 h-4 text-[#1a1a2e]" />
                <h3 className="text-sm font-bold text-[#1a1a2e]">
                  Printer Selection
                </h3>
              </div>
              <button
                type="button"
                onClick={loadPrinters}
                disabled={loadingPrinters}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-[#1a1a2e] bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${loadingPrinters ? 'animate-spin' : ''}`}
                />
                Refresh Printers
              </button>
            </div>

            {!isElectron && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 flex items-start gap-2.5 text-xs text-amber-800">
                <Info className="w-4 h-4 flex-shrink-0 mt-0.5 text-amber-600" />
                <span>
                  Specific printer selection requires the desktop app. When running
                  in a browser, your browser print dialog will be used.
                </span>
              </div>
            )}

            {/* Sale Bill Printer */}
            <div className="space-y-1.5">
              <label
                htmlFor="sale-printer-select"
                className="text-xs font-bold uppercase tracking-wider text-gray-600 block"
              >
                Sale Bill Printer
              </label>
              <select
                id="sale-printer-select"
                value={draft.salePrinter}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, salePrinter: e.target.value }))
                }
                className="w-full px-3 py-2.5 bg-white border border-gray-300 rounded-xl text-sm font-medium text-[#1a1a2e] focus:outline-none focus:ring-2 focus:ring-[#f5a623] focus:border-[#f5a623]"
              >
                <option value="auto">Auto (System Default)</option>
                {!hasSavedPrinter(draft.salePrinter) && (
                  <option value={draft.salePrinter}>
                    {draft.salePrinter} (Not found)
                  </option>
                )}
                {printers.map((p) => (
                  <option key={p.name} value={p.name}>
                    {p.displayName}
                    {p.isDefault ? ' (Default)' : ''}
                    {p.driverName ? ` — ${p.driverName}` : ''}
                  </option>
                ))}
              </select>
            </div>

            {/* Rental Bill Printer */}
            <div className="space-y-1.5">
              <label
                htmlFor="rental-printer-select"
                className="text-xs font-bold uppercase tracking-wider text-gray-600 block"
              >
                Rental Bill Printer
              </label>
              <select
                id="rental-printer-select"
                value={draft.rentalPrinter}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    rentalPrinter: e.target.value
                  }))
                }
                className="w-full px-3 py-2.5 bg-white border border-gray-300 rounded-xl text-sm font-medium text-[#1a1a2e] focus:outline-none focus:ring-2 focus:ring-[#f5a623] focus:border-[#f5a623]"
              >
                <option value="auto">Auto (System Default)</option>
                {!hasSavedPrinter(draft.rentalPrinter) && (
                  <option value={draft.rentalPrinter}>
                    {draft.rentalPrinter} (Not found)
                  </option>
                )}
                {printers.map((p) => (
                  <option key={p.name} value={p.name}>
                    {p.displayName}
                    {p.isDefault ? ' (Default)' : ''}
                    {p.driverName ? ` — ${p.driverName}` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-gray-200 bg-gray-50 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-gray-600 hover:text-[#1a1a2e] hover:bg-gray-200/70 rounded-xl transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset to Defaults
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-white border border-gray-300 text-gray-700 rounded-xl text-sm font-bold hover:bg-gray-100 transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-5 py-2 bg-[#1a1a2e] hover:bg-[#2d4059] text-white rounded-xl text-sm font-bold transition-colors shadow-sm"
            >
              Save Settings
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
