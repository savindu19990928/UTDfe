import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("electronAPI", {
  ping: () => "pong",
  getPrinters: (): Promise<
    Array<{ name: string; displayName: string; isDefault: boolean; status: number }>
  > => ipcRenderer.invoke("get-printers"),
  printSilent: (options?: {
    deviceName?: string;
    isThermal80mm?: boolean;
  }): Promise<{ success: boolean; error?: string }> =>
    ipcRenderer.invoke("print-silent", options)
});
