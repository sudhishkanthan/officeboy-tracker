export interface SystemTelemetry {
  clicks: number;
  keys: number;
  totalClicks: number;
  totalKeys: number;
  activeApplication: string;
  executableName: string;
  windowTitle: string;
  idleSeconds: number;
  openApps?: Array<{ app: string; exe: string; title: string }>;
}

export interface TrayStatusData {
  shiftToken?: string;
  shutdownToken?: string;
  lanInput?: { clicks: number; keys: number };
  sessionStartedAt?: string;
  activeSeconds?: number;
  idleSeconds?: number;
  breakSeconds?: number;
  employeeId?: string;
  employeeName?: string;
  employeeCode?: string;
  serverUrl?: string;
  status?: string;
  activeApp?: string;
  productive?: boolean;
  productionActive?: boolean;
}

export interface ElectronAPI {
  isElectron: boolean;
  platform: string;
  getVersion: () => Promise<string>;
  getServerUrl?: () => Promise<string>;
  getServerPort?: () => Promise<number>;
  isMaximized: () => Promise<boolean>;
  minimize: () => void;
  maximize: () => void;
  close: () => void;
  hideToTray: () => void;
  showFromTray: () => void;
  openExternal: (url: string) => Promise<void>;
  factoryReset?: () => Promise<{ success: boolean; error?: string }>;
  getHostname?: () => Promise<string>;
  getDeviceInfo?: () => Promise<{ hostname: string; platform: string; osVersion: string; username: string }>;
  getLanIps: () => Promise<Array<{ ip: string; iface: string }>>;
  allowFirewall: () => Promise<{ success: boolean; message: string }>;
  captureScreenFrame: () => Promise<string | null>;
  getSystemTelemetry: () => Promise<SystemTelemetry>;
  showNotification: (options: { title: string; body: string; icon?: string }) => Promise<void>;
  updateTrayStatus: (statusData: TrayStatusData) => Promise<void>;
  setAutoStart: (enable: boolean) => Promise<boolean>;
  getAutoStart: () => Promise<boolean>;
  selectExecutable?: () => Promise<{ filePath: string; folderPath: string; fileName: string; suggestedName: string } | null>;
  discoverCompanyHosts?: (timeoutMs?: number) => Promise<Array<{ companyCode: string; companyName: string; adminName?: string; lanIp: string; port: number; lanUrl: string; hostIp?: string }>>;
  setWidgetMode?: (enabled: boolean) => Promise<void>;
  onQuickToggleLogin?: (callback: () => void) => () => void;
  triggerQuickToggleLogin?: () => void;
  onTrayAction: (callback: (action: string) => void) => () => void;
  onServerStatus: (callback: (status: any) => void) => () => void;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}
