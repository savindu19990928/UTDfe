import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("electronAPI", {
  ping: () => "pong",
  getPrinters: (): Promise<
    Array<{
      name: string;
      displayName: string;
      driverName?: string;
      isDefault: boolean;
      status: number;
    }>
  > => ipcRenderer.invoke("get-printers"),
  printSilent: (options?: {
    deviceName?: string;
    isThermal80mm?: boolean;
    pageWidthMicrons?: number;
    pageHeightMicrons?: number;
    thermalPrintMode?: "auto" | "escpos" | "driver";
    escPosBill?: unknown;
  }): Promise<{ success: boolean; error?: string }> =>
    ipcRenderer.invoke("print-silent", options)
});
