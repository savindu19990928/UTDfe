import { execFile, spawn } from "node:child_process";

export interface EscPosBillItem {
  productName: string;
  quantity: number;
  unit?: string;
  unitPrice: number;
  returnedQuantity?: number;
}

export interface EscPosBillPayload {
  id: string;
  date: string;
  paymentMethod?: string;
  customerName?: string;
  items: EscPosBillItem[];
  subtotal: number;
  discount: number;
  discountAmount: number;
  total: number;
}

export interface WindowsPrinterDetail {
  name: string;
  driverName: string;
  portName: string;
  isDefault: boolean;
  status: number;
}

const LINE_WIDTH = 42;

const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;

function cmd(...bytes: number[]): Buffer {
  return Buffer.from(bytes);
}

function sanitizeAscii(input: string): string {
  return String(input || "")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u00A0/g, " ")
    .replace(/[^\x20-\x7E]/g, "?");
}

function formatPrice(amount: number): string {
  const num = Number.isFinite(amount) ? amount : 0;
  return `Rs. ${num.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;
}

function formatQuantity(qty: number): string {
  if (!Number.isFinite(qty)) return "0";
  return String(Number(Number(qty).toFixed(3)));
}

function formatPercent(val: number): string {
  if (!Number.isFinite(val)) return "0";
  return String(Number(val.toFixed(2)));
}

function wrapText(text: string, maxWidth: number): string[] {
  const clean = sanitizeAscii(text).trim();
  if (!clean) return [""];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    if (word.length > maxWidth) {
      if (current) {
        lines.push(current);
        current = "";
      }
      for (let i = 0; i < word.length; i += maxWidth) {
        lines.push(word.slice(i, i + maxWidth));
      }
      continue;
    }
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) {
    lines.push(current);
  }
  return lines;
}

function twoColumns(left: string, right: string, width = LINE_WIDTH): string[] {
  const l = sanitizeAscii(left);
  const r = sanitizeAscii(right);
  if (l.length + 1 + r.length <= width) {
    const spaces = width - l.length - r.length;
    return [`${l}${" ".repeat(spaces)}${r}`];
  }
  const wrappedLeft = wrapText(l, width);
  const lastIdx = wrappedLeft.length - 1;
  if (wrappedLeft[lastIdx].length + 1 + r.length <= width) {
    const spaces = width - wrappedLeft[lastIdx].length - r.length;
    wrappedLeft[lastIdx] = `${wrappedLeft[lastIdx]}${" ".repeat(spaces)}${r}`;
    return wrappedLeft;
  }
  return [...wrappedLeft, r.padStart(width)];
}

function textLine(text: string): Buffer {
  return Buffer.from(`${sanitizeAscii(text)}\n`, "ascii");
}

function textLines(lines: string[]): Buffer[] {
  return lines.map((line) => textLine(line));
}

export function buildSaleReceiptEscPos(bill: EscPosBillPayload): Buffer {
  const chunks: Buffer[] = [];
  const dashLine = "-".repeat(LINE_WIDTH);
  const doubleLine = "=".repeat(LINE_WIDTH);

  const paymentLabel =
    bill.paymentMethod === "card"
      ? "CARD"
      : bill.paymentMethod === "bank_transfer" || bill.paymentMethod === "transfer"
      ? "BANK TRANSFER"
      : bill.paymentMethod === "mixed"
      ? "MIXED"
      : "CASH";

  const items = Array.isArray(bill.items) ? bill.items : [];
  const totalQty = items.reduce((s, item) => s + Number(item.quantity || 0), 0);
  const returnedQty = items.reduce(
    (s, item) => s + Number(item.returnedQuantity || 0),
    0
  );
  const isFullyReturned = totalQty > 0 && returnedQty >= totalQty;
  const printedTime = new Date().toLocaleString("en-GB");

  // Initialize printer, Font A (12x24)
  chunks.push(cmd(ESC, 0x40));
  chunks.push(cmd(ESC, 0x4d, 0x00));

  // Header (Centered)
  chunks.push(cmd(ESC, 0x61, 0x01)); // Center
  chunks.push(cmd(ESC, 0x45, 0x01)); // Bold ON
  chunks.push(cmd(GS, 0x21, 0x01)); // Double height, normal width
  chunks.push(textLine("UNIVERSAL TOOL DEPOT"));
  chunks.push(cmd(GS, 0x21, 0x00)); // Normal size
  chunks.push(cmd(ESC, 0x45, 0x00)); // Bold OFF

  chunks.push(textLine("No. 200 Old Kottawa Road,"));
  chunks.push(textLine("Navinna, Maharagama"));
  chunks.push(textLine("Tel: 011 4294 939 | Mob: 077 917 7134"));
  chunks.push(textLine("universaltooldepot@gmail.com"));

  chunks.push(textLine(dashLine));
  chunks.push(cmd(ESC, 0x45, 0x01));
  chunks.push(textLine("SALES RECEIPT"));
  chunks.push(cmd(ESC, 0x45, 0x00));
  chunks.push(textLine(dashLine));

  if (returnedQty > 0) {
    chunks.push(cmd(ESC, 0x45, 0x01));
    chunks.push(
      textLine(
        isFullyReturned
          ? "[ RETURNED ]"
          : `[ PART RETURNED (${returnedQty}/${totalQty}) ]`
      )
    );
    chunks.push(cmd(ESC, 0x45, 0x00));
    chunks.push(textLine(dashLine));
  }

  // Metadata (Left aligned)
  chunks.push(cmd(ESC, 0x61, 0x00));
  chunks.push(...textLines(twoColumns("Invoice #:", bill.id || "-")));
  chunks.push(...textLines(twoColumns("Date:", bill.date || "-")));
  chunks.push(...textLines(twoColumns("Payment:", paymentLabel)));
  if (bill.customerName && bill.customerName.trim()) {
    chunks.push(
      ...textLines(twoColumns("Customer:", bill.customerName.trim()))
    );
  }

  // Items Header
  chunks.push(textLine(dashLine));
  chunks.push(cmd(ESC, 0x45, 0x01));
  chunks.push(...textLines(twoColumns("ITEM", "AMOUNT")));
  chunks.push(cmd(ESC, 0x45, 0x00));
  chunks.push(textLine(dashLine));

  // Items
  for (const item of items) {
    const qty = Number(item.quantity || 0);
    const unitPrice = Number(item.unitPrice || 0);
    const lineTotal = qty * unitPrice;

    chunks.push(cmd(ESC, 0x45, 0x01));
    chunks.push(...textLines(wrapText(item.productName || "Item", LINE_WIDTH)));
    chunks.push(cmd(ESC, 0x45, 0x00));

    const qtyPrice = `  ${formatQuantity(qty)} x ${formatPrice(unitPrice)}`;
    chunks.push(...textLines(twoColumns(qtyPrice, formatPrice(lineTotal))));

    if ((item.returnedQuantity || 0) > 0) {
      chunks.push(textLine(`  Returned: ${formatQuantity(item.returnedQuantity || 0)}`));
    }
  }

  // Totals
  chunks.push(textLine(dashLine));
  chunks.push(
    ...textLines(twoColumns("Subtotal", formatPrice(bill.subtotal || 0)))
  );
  if ((bill.discountAmount || 0) > 0) {
    chunks.push(
      ...textLines(
        twoColumns(
          `Discount (${formatPercent(bill.discount || 0)}%)`,
          `-${formatPrice(bill.discountAmount)}`
        )
      )
    );
  }
  chunks.push(textLine(doubleLine));
  chunks.push(cmd(ESC, 0x45, 0x01)); // Bold ON
  chunks.push(cmd(GS, 0x21, 0x01)); // Double height, normal width
  chunks.push(...textLines(twoColumns("TOTAL", formatPrice(bill.total || 0))));
  chunks.push(cmd(GS, 0x21, 0x00)); // Normal size
  chunks.push(cmd(ESC, 0x45, 0x00)); // Bold OFF
  chunks.push(textLine(doubleLine));

  // Footer (Centered)
  chunks.push(cmd(ESC, 0x61, 0x01));
  chunks.push(cmd(LF));
  if (returnedQty > 0) {
    chunks.push(
      textLine(
        isFullyReturned
          ? "All items on this invoice returned."
          : `${returnedQty} of ${totalQty} items returned.`
      )
    );
  }
  chunks.push(cmd(ESC, 0x45, 0x01));
  chunks.push(textLine("Thank you for your business!"));
  chunks.push(cmd(ESC, 0x45, 0x00));
  chunks.push(textLine(`Printed: ${printedTime}`));

  // Feed & Partial Cut
  chunks.push(cmd(ESC, 0x64, 0x05)); // Feed 5 lines
  chunks.push(cmd(GS, 0x56, 0x42, 0x00)); // Partial cut

  return Buffer.concat(chunks);
}

export function getWindowsPrinterDetails(): Promise<WindowsPrinterDetail[]> {
  if (process.platform !== "win32") {
    return Promise.resolve([]);
  }
  return new Promise((resolve) => {
    execFile(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "Get-CimInstance Win32_Printer | Select-Object Name, DriverName, PortName, Default, PrinterStatus | ConvertTo-Json -Compress"
      ],
      { timeout: 8000 },
      (err, stdout) => {
        if (err || !stdout.trim()) {
          resolve([]);
          return;
        }
        try {
          const parsed = JSON.parse(stdout.trim()) as
            | {
                Name?: string;
                DriverName?: string;
                PortName?: string;
                Default?: boolean;
                PrinterStatus?: number;
              }
            | Array<{
                Name?: string;
                DriverName?: string;
                PortName?: string;
                Default?: boolean;
                PrinterStatus?: number;
              }>;
          const list = Array.isArray(parsed) ? parsed : [parsed];
          resolve(
            list
              .filter((p) => p && p.Name)
              .map((p) => ({
                name: String(p.Name),
                driverName: String(p.DriverName || ""),
                portName: String(p.PortName || ""),
                isDefault: Boolean(p.Default),
                status: typeof p.PrinterStatus === "number" ? p.PrinterStatus : 0
              }))
          );
        } catch {
          resolve([]);
        }
      }
    );
  });
}

export function isLikelyEscPosPrinter(
  printerName?: string,
  driverName?: string
): boolean {
  const combined = `${printerName || ""} ${driverName || ""}`.toLowerCase();
  if (!combined.trim()) return false;

  // Never treat known virtual document/PDF printers as raw ESC/POS
  if (
    combined.includes("microsoft print to pdf") ||
    combined.includes("onenote") ||
    combined.includes("xps document writer") ||
    combined.includes("anydesk") ||
    combined.includes("adobe pdf") ||
    combined.includes("foxit") ||
    combined.includes("cutepdf")
  ) {
    return false;
  }

  return (
    combined.includes("generic / text only") ||
    combined.includes("generic text") ||
    combined.includes("esc/pos") ||
    combined.includes("escpos") ||
    combined.includes("thermal") ||
    combined.includes("receipt") ||
    combined.includes("pos-80") ||
    combined.includes("pos80") ||
    combined.includes("pos-58") ||
    combined.includes("pos58") ||
    combined.includes("xp-80") ||
    combined.includes("xprinter") ||
    combined.includes("rongta") ||
    combined.includes("bixolon") ||
    combined.includes("epson tm") ||
    combined.includes("tm-t") ||
    combined.includes("star tsp") ||
    combined.includes("sewoo") ||
    combined.includes("citizen ct")
  );
}

const RAW_PRINT_PS_SCRIPT = `
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$env:LIB = ''
$env:INCLUDE = ''
try {
  $printerName = $env:UTD_PRINTER_NAME
  $b64 = [Console]::In.ReadToEnd().Trim()
  if ([string]::IsNullOrWhiteSpace($printerName)) {
    throw 'Printer name is missing.'
  }
  if ([string]::IsNullOrWhiteSpace($b64)) {
    throw 'Print data is empty.'
  }
  $bytes = [Convert]::FromBase64String($b64)

  Add-Type -IgnoreWarnings -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public class UtdRawPrinter {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public class DOCINFOW {
        [MarshalAs(UnmanagedType.LPWStr)] public string pDocName;
        [MarshalAs(UnmanagedType.LPWStr)] public string pOutputFile;
        [MarshalAs(UnmanagedType.LPWStr)] public string pDataType;
    }

    [DllImport("winspool.Drv", EntryPoint = "OpenPrinterW", SetLastError = true, CharSet = CharSet.Unicode, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
    public static extern bool OpenPrinter([MarshalAs(UnmanagedType.LPWStr)] string szPrinter, out IntPtr hPrinter, IntPtr pd);

    [DllImport("winspool.Drv", EntryPoint = "ClosePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
    public static extern bool ClosePrinter(IntPtr hPrinter);

    [DllImport("winspool.Drv", EntryPoint = "StartDocPrinterW", SetLastError = true, CharSet = CharSet.Unicode, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
    public static extern bool StartDocPrinter(IntPtr hPrinter, Int32 level, [In, MarshalAs(UnmanagedType.LPStruct)] DOCINFOW di);

    [DllImport("winspool.Drv", EntryPoint = "EndDocPrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
    public static extern bool EndDocPrinter(IntPtr hPrinter);

    [DllImport("winspool.Drv", EntryPoint = "StartPagePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
    public static extern bool StartPagePrinter(IntPtr hPrinter);

    [DllImport("winspool.Drv", EntryPoint = "EndPagePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
    public static extern bool EndPagePrinter(IntPtr hPrinter);

    [DllImport("winspool.Drv", EntryPoint = "WritePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
    public static extern bool WritePrinter(IntPtr hPrinter, IntPtr pBytes, Int32 dwCount, out Int32 dwWritten);

    public static void SendBytes(string printerName, byte[] bytes) {
        IntPtr hPrinter = IntPtr.Zero;
        DOCINFOW di = new DOCINFOW();
        di.pDocName = "UTD POS Sale Receipt";
        di.pDataType = "RAW";

        if (!OpenPrinter(printerName, out hPrinter, IntPtr.Zero)) {
            throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error(), "Failed to open printer '" + printerName + "'.");
        }
        try {
            if (!StartDocPrinter(hPrinter, 1, di)) {
                throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error(), "Failed to start raw print job.");
            }
            try {
                if (!StartPagePrinter(hPrinter)) {
                    throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error(), "Failed to start print page.");
                }
                try {
                    IntPtr pUnmanagedBytes = Marshal.AllocCoTaskMem(bytes.Length);
                    try {
                        Marshal.Copy(bytes, 0, pUnmanagedBytes, bytes.Length);
                        int written = 0;
                        if (!WritePrinter(hPrinter, pUnmanagedBytes, bytes.Length, out written) || written != bytes.Length) {
                            throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error(), "Failed to write raw data to printer.");
                        }
                    } finally {
                        Marshal.FreeCoTaskMem(pUnmanagedBytes);
                    }
                } finally {
                    EndPagePrinter(hPrinter);
                }
            } finally {
                EndDocPrinter(hPrinter);
            }
        } finally {
            ClosePrinter(hPrinter);
        }
    }
}
"@

  [UtdRawPrinter]::SendBytes($printerName, $bytes)
} catch {
  $errMsg = $_.Exception.Message
  if ($_.Exception.InnerException) {
    $errMsg = $_.Exception.InnerException.Message
  }
  [Console]::Error.WriteLine($errMsg)
  exit 1
}
`;

export function printRawToWindowsPrinter(
  printerName: string,
  rawBuffer: Buffer
): Promise<{ success: boolean; error?: string }> {
  if (process.platform !== "win32") {
    return Promise.resolve({
      success: false,
      error: "Raw ESC/POS spooler printing is only supported on Windows."
    });
  }

  return new Promise((resolve) => {
    let settled = false;
    const done = (res: { success: boolean; error?: string }) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(res);
    };

    const encodedScript = Buffer.from(RAW_PRINT_PS_SCRIPT, "utf16le").toString(
      "base64"
    );

    const child = spawn(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-OutputFormat",
        "Text",
        "-EncodedCommand",
        encodedScript
      ],
      {
        env: {
          ...process.env,
          LIB: "",
          INCLUDE: "",
          UTD_PRINTER_NAME: printerName
        },
        windowsHide: true
      }
    );

    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });

    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        // ignore
      }
      done({
        success: false,
        error: "Timed out while sending receipt to ESC/POS printer."
      });
    }, 15000);

    child.on("error", (err) => {
      done({
        success: false,
        error: err.message || "Failed to launch raw print helper."
      });
    });

    child.on("close", (code) => {
      if (code === 0) {
        done({ success: true });
      } else {
        const cleanedStderr = stderr
          .replace(/#< CLIXML[\r\n]*/g, "")
          .replace(/<Objs[\s\S]*?<\/Objs>/g, "")
          .trim();
        const msg =
          cleanedStderr.split(/\r?\n/).find((l) => l.trim().length > 0) ||
          `Failed to print to "${printerName}" (exit code ${code}).`;
        done({ success: false, error: msg });
      }
    });

    child.stdin.write(rawBuffer.toString("base64"));
    child.stdin.end();
  });
}
