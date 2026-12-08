import { getPrintSettings } from './printSettings';

export interface PrintResult {
  success: boolean;
  error?: string;
}

export interface TriggerPrintOptions {
  billType?: 'sale' | 'rental';
}

const PRINT_PAGE_STYLE_ID = 'utd-print-page-style';

/**
 * Dynamically sets @page size and body class so 80mm thermal receipts
 * and A4 invoices each print with exact paper dimensions.
 */
export function applyPrintPageMode(mode: 'thermal-80mm' | 'a4'): void {
  if (typeof document === 'undefined') return;

  let styleEl = document.getElementById(PRINT_PAGE_STYLE_ID) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = PRINT_PAGE_STYLE_ID;
    document.head.appendChild(styleEl);
  }

  if (mode === 'thermal-80mm') {
    styleEl.textContent = '@page { size: 80mm auto; margin: 0; }';
    document.body.classList.add('print-thermal-80mm');
  } else {
    styleEl.textContent = '@page { size: A4; margin: 0.5cm; }';
    document.body.classList.remove('print-thermal-80mm');
  }
}

/**
 * Triggers silent printing in Electron (via electronAPI.printSilent) or falls
 * back to browser window.print() when not running in Electron.
 * Always resolves with `{ success, error }` so callers can show a print error popup.
 */
export async function triggerSilentPrint(
  options?: TriggerPrintOptions
): Promise<PrintResult> {
  const settings = getPrintSettings();
  const billType = options?.billType ?? 'rental';
  const isThermal80mm = billType === 'sale' && settings.useThermalForSale;
  const selectedPrinter =
    billType === 'sale' ? settings.salePrinter : settings.rentalPrinter;
  const deviceName =
    selectedPrinter && selectedPrinter !== 'auto' ? selectedPrinter : undefined;

  applyPrintPageMode(isThermal80mm ? 'thermal-80mm' : 'a4');

  const api = (
    window as Window & {
      electronAPI?: {
        printSilent?: (opts?: {
          deviceName?: string;
          isThermal80mm?: boolean;
        }) => Promise<PrintResult>;
      };
    }
  ).electronAPI;
  if (api && typeof api.printSilent === 'function') {
    try {
      const maybePromise = api.printSilent({ deviceName, isThermal80mm });
      if (maybePromise && typeof maybePromise.then === 'function') {
        const res = await maybePromise;
        if (res && typeof res === 'object' && 'success' in res) {
          if (!res.success) {
            return {
              success: false,
              error:
                res.error ||
                `Failed to print the ${billType} bill. Please check your printer connection.`
            };
          }
          return { success: true };
        }
      }
      return { success: true };
    } catch (err: unknown) {
      return {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : `Failed to print the ${billType} bill. Please check your printer connection.`
      };
    }
  }

  try {
    if (typeof window.print !== 'function') {
      return {
        success: false,
        error: 'Printing is not available in this environment.'
      };
    }
    window.print();
    return { success: true };
  } catch (err: unknown) {
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : `Failed to print the ${billType} bill.`
    };
  }
}
