import { useCallback, useEffect, useState } from 'react';

export type ThermalPrintMode = 'auto' | 'escpos' | 'driver';

export interface PrintSettings {
  useThermalForSale: boolean;
  thermalPrintMode: ThermalPrintMode;
  salePrinter: string;
  rentalPrinter: string;
}

export interface SystemPrinterInfo {
  name: string;
  displayName: string;
  driverName?: string;
  isDefault: boolean;
  status: number;
}

export const DEFAULT_PRINT_SETTINGS: PrintSettings = {
  useThermalForSale: true,
  thermalPrintMode: 'auto',
  salePrinter: 'auto',
  rentalPrinter: 'auto'
};

const PRINT_SETTINGS_STORAGE_KEY = 'utd_print_settings';
const PRINT_SETTINGS_EVENT = 'utd-print-settings-changed';

function normalizePrintSettings(raw: unknown): PrintSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_PRINT_SETTINGS };
  }
  const obj = raw as Record<string, unknown>;
  const mode = obj.thermalPrintMode;
  return {
    useThermalForSale:
      typeof obj.useThermalForSale === 'boolean'
        ? obj.useThermalForSale
        : DEFAULT_PRINT_SETTINGS.useThermalForSale,
    thermalPrintMode:
      mode === 'auto' || mode === 'escpos' || mode === 'driver'
        ? mode
        : DEFAULT_PRINT_SETTINGS.thermalPrintMode,
    salePrinter:
      typeof obj.salePrinter === 'string' && obj.salePrinter.trim().length > 0
        ? obj.salePrinter
        : DEFAULT_PRINT_SETTINGS.salePrinter,
    rentalPrinter:
      typeof obj.rentalPrinter === 'string' && obj.rentalPrinter.trim().length > 0
        ? obj.rentalPrinter
        : DEFAULT_PRINT_SETTINGS.rentalPrinter
  };
}

export function getPrintSettings(): PrintSettings {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...DEFAULT_PRINT_SETTINGS };
  }
  try {
    const raw = window.localStorage.getItem(PRINT_SETTINGS_STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_PRINT_SETTINGS };
    }
    return normalizePrintSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_PRINT_SETTINGS };
  }
}

export function savePrintSettings(settings: PrintSettings): void {
  const normalized = normalizePrintSettings(settings);
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.setItem(
      PRINT_SETTINGS_STORAGE_KEY,
      JSON.stringify(normalized)
    );
    window.dispatchEvent(new Event(PRINT_SETTINGS_EVENT));
  } catch (err) {
    console.warn('Could not save print settings:', err);
  }
}

export function usePrintSettings() {
  const [settings, setSettings] = useState<PrintSettings>(() => getPrintSettings());

  useEffect(() => {
    const sync = () => {
      setSettings(getPrintSettings());
    };
    const handleStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === PRINT_SETTINGS_STORAGE_KEY) {
        sync();
      }
    };
    window.addEventListener(PRINT_SETTINGS_EVENT, sync);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(PRINT_SETTINGS_EVENT, sync);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const updateSettings = useCallback((next: PrintSettings) => {
    savePrintSettings(next);
    setSettings(getPrintSettings());
  }, []);

  return { settings, updateSettings };
}

export async function getAvailablePrinters(): Promise<{
  printers: SystemPrinterInfo[];
  isElectron: boolean;
}> {
  const api = (
    window as Window & {
      electronAPI?: { getPrinters?: () => Promise<SystemPrinterInfo[]> };
    }
  ).electronAPI;
  if (!api || typeof api.getPrinters !== 'function') {
    return { printers: [], isElectron: false };
  }
  try {
    const printers = await api.getPrinters();
    return {
      printers: Array.isArray(printers) ? printers : [],
      isElectron: true
    };
  } catch (err) {
    console.warn('Failed to fetch available printers:', err);
    return { printers: [], isElectron: true };
  }
}
