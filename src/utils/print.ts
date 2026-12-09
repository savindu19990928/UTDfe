import { Bill } from '../types';
import { ThermalPrintMode, getPrintSettings } from './printSettings';

export interface PrintResult {
  success: boolean;
  error?: string;
}

export interface TriggerPrintOptions {
  billType?: 'sale' | 'rental';
  bill?: Bill;
}

const PRINT_PAGE_STYLE_ID = 'utd-print-page-style';
const CSS_PX_PER_MM = 96 / 25.4;

/**
 * Dynamically sets @page size and body class so 80mm thermal receipts
 * and A4 invoices each print with exact paper dimensions.
 * Returns the computed thermal receipt height in mm when in thermal-80mm mode.
 */
export function applyPrintPageMode(mode: 'thermal-80mm' | 'a4'): number | undefined {
  if (typeof document === 'undefined') return undefined;

  let styleEl = document.getElementById(PRINT_PAGE_STYLE_ID) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = PRINT_PAGE_STYLE_ID;
    document.head.appendChild(styleEl);
  }

  if (mode === 'thermal-80mm') {
    document.body.classList.add('print-thermal-80mm');
    const printArea = document.getElementById('print-area');
    const pxHeight = printArea
      ? Math.ceil(printArea.getBoundingClientRect().height)
      : 0;
    const heightMm =
      pxHeight > 0
        ? Math.max(80, Math.ceil(pxHeight / CSS_PX_PER_MM) + 18)
        : 200;
    styleEl.textContent = `@media print { @page { size: 80mm ${heightMm}mm; margin: 0; } }`;
    return heightMm;
  } else {
    styleEl.textContent = '@media print { @page { size: A4; margin: 0.5cm; } }';
    document.body.classList.remove('print-thermal-80mm');
    return undefined;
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

  const heightMm = applyPrintPageMode(isThermal80mm ? 'thermal-80mm' : 'a4');
  const pageWidthMicrons = isThermal80mm ? 80000 : undefined;
  const pageHeightMicrons =
    isThermal80mm && heightMm ? heightMm * 1000 : undefined;

  const escPosBill =
    isThermal80mm && options?.bill
      ? {
          id: options.bill.id,
          date: options.bill.date,
          paymentMethod: options.bill.paymentMethod,
          customerName: options.bill.customer?.name,
          items: options.bill.items.map((item) => ({
            productName: item.product.name,
            quantity: item.quantity,
            unit: item.product.unit,
            unitPrice: item.product.salePrice,
            returnedQuantity: item.returnedQuantity
          })),
          subtotal: options.bill.subtotal,
          discount: options.bill.discount,
          discountAmount: options.bill.discountAmount,
          total: options.bill.total
        }
      : undefined;

  // Allow Chromium one animation frame to apply updated @page & print styles
  await new Promise<void>((resolve) => {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    } else {
      resolve();
    }
  });

  const api = (
    window as Window & {
      electronAPI?: {
        printSilent?: (opts?: {
          deviceName?: string;
          isThermal80mm?: boolean;
          pageWidthMicrons?: number;
          pageHeightMicrons?: number;
          thermalPrintMode?: ThermalPrintMode;
          escPosBill?: unknown;
        }) => Promise<PrintResult>;
      };
    }
  ).electronAPI;
  if (api && typeof api.printSilent === 'function') {
    try {
      const maybePromise = api.printSilent({
        deviceName,
        isThermal80mm,
        pageWidthMicrons,
        pageHeightMicrons,
        thermalPrintMode: settings.thermalPrintMode,
        escPosBill
      });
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
