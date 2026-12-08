import { app, BrowserWindow, Menu, ipcMain } from "electron";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isDev = !app.isPackaged;

let mainWindow: BrowserWindow | null = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs")
    }
  });

  if (isDev) {
    mainWindow.loadURL("http://localhost:3000");
  } else {
    mainWindow.loadFile(
      path.join(__dirname, "../dist/index.html")
    );
  }
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  createWindow();
});


app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

interface SilentPrintOptions {
  deviceName?: string;
  isThermal80mm?: boolean;
}

type ExtendedPrinterInfo = Electron.PrinterInfo & {
  isDefault?: boolean;
  status?: number;
};

async function executeSilentPrint(
  webContents: Electron.WebContents,
  options?: SilentPrintOptions
): Promise<{ success: boolean; error?: string }> {
  const requestedDeviceName =
    options?.deviceName && options.deviceName !== "auto"
      ? options.deviceName
      : undefined;

  try {
    if (typeof webContents.getPrintersAsync === "function") {
      const printers: ExtendedPrinterInfo[] = await webContents.getPrintersAsync();
      if (!printers || printers.length === 0) {
        return {
          success: false,
          error: "No printer found. Please connect or configure a printer."
        };
      }

      let targetPrinter: ExtendedPrinterInfo | undefined;
      if (requestedDeviceName) {
        targetPrinter = printers.find((p) => p.name === requestedDeviceName);
        if (!targetPrinter) {
          return {
            success: false,
            error: `Selected printer "${requestedDeviceName}" was not found. Please check System Settings or printer connection.`
          };
        }
      } else {
        targetPrinter = printers.find((p) => p.isDefault);
      }

      if (targetPrinter && typeof targetPrinter.status === "number") {
        if ((targetPrinter.status & 0x00000080) !== 0) {
          return {
            success: false,
            error: `Printer "${targetPrinter.displayName || targetPrinter.name}" is offline. Please check the printer connection.`
          };
        }
        if ((targetPrinter.status & 0x00000010) !== 0) {
          return {
            success: false,
            error: `Printer "${targetPrinter.displayName || targetPrinter.name}" is out of paper.`
          };
        }
        if ((targetPrinter.status & 0x00000008) !== 0) {
          return {
            success: false,
            error: `Printer "${targetPrinter.displayName || targetPrinter.name}" has a paper jam.`
          };
        }
        if ((targetPrinter.status & 0x00000001) !== 0) {
          return {
            success: false,
            error: `Printer "${targetPrinter.displayName || targetPrinter.name}" is paused.`
          };
        }
        if ((targetPrinter.status & (0x00000002 | 0x00001000 | 0x00100000)) !== 0) {
          return {
            success: false,
            error: `Printer "${targetPrinter.displayName || targetPrinter.name}" reported an error. Please check the printer.`
          };
        }
      }
    }
  } catch (err) {
    console.warn("Could not query printers:", err);
  }

  return new Promise((resolve) => {
    let settled = false;
    const done = (result: { success: boolean; error?: string }) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      resolve(result);
    };

    const timeout = setTimeout(() => {
      done({
        success: false,
        error: "Print request timed out. Please check if your printer is connected and ready."
      });
    }, 15000);

    try {
      const printOptions: Electron.WebContentsPrintOptions = {
        silent: true,
        printBackground: true
      };
      if (requestedDeviceName) {
        printOptions.deviceName = requestedDeviceName;
      }
      if (options?.isThermal80mm) {
        printOptions.margins = { marginType: "none" };
        printOptions.color = false;
      }

      webContents.print(
        printOptions,
        (success, failureReason) => {
          if (!success) {
            const errorMsg =
              failureReason || "Failed to print. Please check your printer connection.";
            console.error("Silent print failed:", errorMsg);
            done({
              success: false,
              error: errorMsg
            });
          } else {
            done({ success: true });
          }
        }
      );
    } catch (err: unknown) {
      const errorMsg =
        err instanceof Error
          ? err.message
          : "Failed to print. Please check your printer connection.";
      console.error("Silent print error:", errorMsg);
      done({
        success: false,
        error: errorMsg
      });
    }
  });
}

ipcMain.handle("get-printers", async (event) => {
  try {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || typeof win.webContents.getPrintersAsync !== "function") {
      return [];
    }
    const printers: ExtendedPrinterInfo[] = await win.webContents.getPrintersAsync();
    return (printers || []).map((p) => ({
      name: String(p.name || ""),
      displayName: String(p.displayName || p.name || ""),
      isDefault: Boolean(p.isDefault),
      status: typeof p.status === "number" ? p.status : 0
    }));
  } catch (err) {
    console.warn("Failed to list printers:", err);
    return [];
  }
});

ipcMain.handle("print-silent", async (event, options?: SilentPrintOptions) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win) {
    return {
      success: false,
      error: "Print window is not available."
    };
  }
  return await executeSilentPrint(win.webContents, options);
});

ipcMain.on("print-silent", async (event, options?: SilentPrintOptions) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win) {
    event.sender.send("print-silent-error", "Print window is not available.");
    return;
  }
  const result = await executeSilentPrint(win.webContents, options);
  if (!result.success) {
    event.sender.send(
      "print-silent-error",
      result.error || "Failed to print. Please check your printer connection."
    );
  }
});
