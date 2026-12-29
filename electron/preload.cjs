const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  platform: process.platform,
  getVersion: () => ipcRenderer.invoke('app:get-version'),
  getServerUrl: () => ipcRenderer.invoke('app:get-server-url'),
  getServerPort: () => ipcRenderer.invoke('app:get-server-port'),
  isMaximized: () => ipcRenderer.invoke('window:is-maximized'),
  minimize: () => ipcRenderer.send('window:minimize'),
  maximize: () => ipcRenderer.send('window:maximize'),
  close: () => ipcRenderer.send('window:close'),
  hideToTray: () => ipcRenderer.send('window:hide-to-tray'),
  showFromTray: () => ipcRenderer.send('window:show-from-tray'),
  openExternal: (url) => ipcRenderer.invoke('app:open-external', url),
  factoryReset: () => ipcRenderer.invoke('app:factory-reset'),
  getHostname: () => ipcRenderer.invoke('system:get-hostname'),
  getDeviceInfo: () => ipcRenderer.invoke('system:get-device-info'),
  getLanIps: () => ipcRenderer.invoke('net:get-lan-ips'),
  allowFirewall: () => ipcRenderer.invoke('net:allow-firewall'),
  captureScreenFrame: () => ipcRenderer.invoke('screen:capture-frame'),
  getSystemTelemetry: () => ipcRenderer.invoke('system:get-telemetry'),
  showNotification: (options) => ipcRenderer.invoke('app:show-notification', options),
  updateTrayStatus: (statusData) => ipcRenderer.invoke('tray:update-status', statusData),
  setAutoStart: (enable) => ipcRenderer.invoke('app:set-auto-start', enable),
  getAutoStart: () => ipcRenderer.invoke('app:get-auto-start'),
  selectExecutable: () => ipcRenderer.invoke('dialog:select-exe'),
  discoverCompanyHosts: (timeoutMs) => ipcRenderer.invoke('net:discover-company-hosts', timeoutMs),
  setWidgetMode: (enabled) => ipcRenderer.invoke('window:set-widget-mode', enabled),
  onTrayAction: (callback) => {
    const handler = (_event, action) => callback(action);
    ipcRenderer.on('tray:action', handler);
    return () => ipcRenderer.removeListener('tray:action', handler);
  },
  onQuickToggleLogin: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('app:quick-toggle-login', handler);
    return () => ipcRenderer.removeListener('app:quick-toggle-login', handler);
  },
  triggerQuickToggleLogin: () => ipcRenderer.send('app:trigger-quick-toggle-login'),
  onServerStatus: (callback) => {
    const handler = (_event, status) => callback(status);
    ipcRenderer.on('server:status', handler);
    return () => ipcRenderer.removeListener('server:status', handler);
  },
});
