const electron = require('electron');
const path = require('path');
const child_process = require('child_process');

if (typeof electron === 'string' || !electron || !electron.app) {
  const electronBin = typeof electron === 'string' ? electron : require('electron');
  const child = child_process.spawn(electronBin, [path.resolve(__dirname, '..'), ...process.argv.slice(2)], {
    stdio: 'inherit',
    windowsHide: false,
  });
  child.on('close', (code) => process.exit(code || 0));
  return;
}

const { app, BrowserWindow, ipcMain, shell, Menu, Tray, nativeImage, Notification, dialog, powerMonitor, globalShortcut } = electron;
const http = require('http');
const net = require('net');
const fs = require('fs');
const os = require('os');

let mainWindow = null;
let splashWindow = null;
let serverProcess = null;
let isQuitting = false;
let tray = null;
let isStartHidden = process.argv.includes('--hidden') || process.argv.includes('-hidden');

let currentTrayData = {
  employeeName: 'Unassigned',
  employeeCode: '',
  status: 'Standby',
  activeApp: 'Desktop Workplace',
  productive: false,
  productionActive: false,
};

let activePort = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
let activeServerUrl = process.env.ELECTRON_START_URL || `http://localhost:${activePort}`;
const CHROME_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';

// Windows GPU & sandbox stability flags
if (process.platform === 'win32' && app?.commandLine) {
  app.commandLine.appendSwitch('disable-gpu-sandbox');
  app.commandLine.appendSwitch('no-sandbox');
}

// Enforce single instance lock
const gotTheLock = app ? app.requestSingleInstanceLock() : true;
if (app && !gotTheLock) {
  app.quit();
  process.exit(0);
}

process.on('uncaughtException', (err) => {
  console.error('[Electron Uncaught Exception]:', err);
});

process.on('unhandledRejection', (reason) => {
  console.error('[Electron Unhandled Rejection]:', reason);
});

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

function isPortAvailable(port) {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.once('error', () => resolve(false));
    s.once('listening', () => {
      s.close(() => resolve(true));
    });
    s.listen(port, '0.0.0.0');
  });
}

function isServerListening(url) {
  return new Promise((resolve) => {
    try {
      const u = new URL(url);
      const req = http.request(
        {
          hostname: u.hostname === 'localhost' ? '127.0.0.1' : u.hostname,
          port: u.port,
          path: '/api/lan/info',
          method: 'GET',
          timeout: 1500,
        },
        (res) => {
          if (res.statusCode !== 200) {
            return resolve(false);
          }
          let raw = '';
          res.setEncoding('utf8');
          res.on('data', (c) => { raw += c; });
          res.on('end', () => {
            try {
              const data = JSON.parse(raw);
              // Strictly verify it's Office Boy Tracker, NOT a foreign CRM/web server on the same port!
              if (data && (data.isHost === true || data.companyCode !== undefined || data.connectedLanEmployees !== undefined)) {
                return resolve(true);
              }
            } catch {}
            resolve(false);
          });
        }
      );
      req.on('error', () => resolve(false));
      req.on('timeout', () => {
        req.destroy();
        resolve(false);
      });
      req.end();
    } catch {
      resolve(false);
    }
  });
}

async function resolveServerPort() {
  if (process.env.PORT) {
    const p = parseInt(process.env.PORT, 10);
    return isNaN(p) ? 3000 : p;
  }

  // 1. If port 3000 is ALREADY running an Office Boy Tracker instance, reuse it
  const isObt = await isServerListening('http://127.0.0.1:3000');
  if (isObt) {
    console.log('[Electron] Port 3000 is already running an active Office Boy Tracker service.');
    return 3000;
  }

  // 2. If port 3000 is completely free, use port 3000
  const isFree3000 = await isPortAvailable(3000);
  if (isFree3000) {
    console.log('[Electron] Port 3000 is free. Using default port 3000.');
    return 3000;
  }

  // 3. Port 3000 is occupied by a foreign application (e.g. an existing CRM, Node/React app, etc.)
  console.warn('[Electron] Port 3000 is occupied by another application (e.g. CRM/Dev Server). Scanning for next free port...');
  for (let candidate = 3001; candidate <= 3050; candidate++) {
    const isCandidateObt = await isServerListening(`http://127.0.0.1:${candidate}`);
    if (isCandidateObt) {
      console.log(`[Electron] Found existing Office Boy Tracker running on port ${candidate}`);
      return candidate;
    }
    const isFree = await isPortAvailable(candidate);
    if (isFree) {
      console.log(`[Electron] Selected free port ${candidate} for Office Boy Tracker.`);
      return candidate;
    }
  }

  return 3000;
}

function startServerProcess(portToUse) {
  const isPackaged = app.isPackaged;
  const port = portToUse || activePort || 3000;
  const userDataDir = path.join(app.getPath('userData'), 'data');
  if (!fs.existsSync(userDataDir)) {
    try {
      fs.mkdirSync(userDataDir, { recursive: true });
    } catch { }
  }

  const distCandidates = [
    path.join(process.resourcesPath || '', 'app.asar.unpacked', 'dist'),
    path.join(__dirname, '..', 'dist'),
    path.join(__dirname, 'dist'),
  ];
  const detectedDistPath = distCandidates.find((p) => p && fs.existsSync(p)) || '';

  const env = {
    ...process.env,
    PORT: String(port),
    NODE_ENV: 'production',
    ELECTRON_RUN_AS_NODE: '1',
    OBT_DATA_DIR: isPackaged
      ? userDataDir
      : process.env.OBT_DATA_DIR || path.resolve(__dirname, '..', 'data'),
    ELECTRON_DIST_PATH: detectedDistPath,
  };

  const bundledServerCandidates = [
    path.join(process.resourcesPath || '', 'app.asar.unpacked', 'dist-server', 'server.cjs'),
    path.join(__dirname, '..', 'dist-server', 'server.cjs'),
    path.join(__dirname, 'dist-server', 'server.cjs'),
  ];
  const bundledServer = bundledServerCandidates.find((p) => p && fs.existsSync(p));

  if (bundledServer) {
    console.log('[Electron] Starting bundled server process:', bundledServer);
    serverProcess = child_process.fork(bundledServer, [], {
      cwd: isPackaged ? app.getPath('userData') : path.resolve(__dirname, '..'),
      env,
      execArgv: [],
      silent: true,
    });
  } else {
    const rootDir = path.resolve(__dirname, '..');
    const tsxCli = path.join(rootDir, 'node_modules', 'tsx', 'dist', 'cli.mjs');
    const serverTs = path.join(rootDir, 'server.ts');
    console.log('[Electron] Starting background server process via tsx...');
    serverProcess = child_process.spawn('node', [tsxCli, serverTs], {
      cwd: rootDir,
      env: { ...env, NODE_ENV: 'development' },
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false,
    });
  }

  serverProcess.stdout.on('data', (data) => {
    process.stdout.write(`[Server] ${data.toString()}`);
  });

  serverProcess.stderr.on('data', (data) => {
    process.stderr.write(`[Server ERR] ${data.toString()}`);
  });

  serverProcess.on('error', (err) => {
    console.error('[Electron] Server process spawn error:', err);
  });

  serverProcess.on('exit', (code, signal) => {
    console.log(`[Electron] Server process exited with code ${code}, signal ${signal}`);
    serverProcess = null;
  });
}

function killServerProcess() {
  if (serverProcess && serverProcess.pid) {
    console.log(`[Electron] Terminating background server process (PID: ${serverProcess.pid})...`);
    try {
      if (process.platform === 'win32') {
        child_process.execSync(`taskkill /pid ${serverProcess.pid} /T /F`, { stdio: 'ignore' });
      } else {
        serverProcess.kill('SIGTERM');
      }
    } catch {
      // Process might already be dead
    }
    serverProcess = null;
  }
}

function getSplashHtml() {
  const assetCandidates = [
    path.join(__dirname, '..', 'public', 'assets'),
    path.join(__dirname, '..', 'dist', 'assets'),
    path.join(__dirname, 'assets'),
    path.join(process.resourcesPath || '', 'app.asar.unpacked', 'public', 'assets'),
    path.join(process.resourcesPath || '', 'app.asar.unpacked', 'dist', 'assets'),
  ];

  let logo1Src = '';
  let logo2Src = '';

  for (const dir of assetCandidates) {
    if (!logo1Src) {
      const p1 = path.join(dir, '1.png');
      if (fs.existsSync(p1)) {
        try {
          logo1Src = `data:image/png;base64,${fs.readFileSync(p1).toString('base64')}`;
        } catch { }
      }
    }
    if (!logo2Src) {
      const p2 = path.join(dir, '2.png');
      if (fs.existsSync(p2)) {
        try {
          logo2Src = `data:image/png;base64,${fs.readFileSync(p2).toString('base64')}`;
        } catch { }
      }
    }
  }

  return `data:text/html;charset=utf-8,${encodeURIComponent(`
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Office Boy Tracker</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: transparent;
      background-color: transparent;
      display: flex;
      align-items: center;
      justify-content: center;
      user-select: none;
      -webkit-app-region: drag;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    .splash-box {
      width: 620px;
      height: 340px;
      border-radius: 28px;
      background-color: #0f1010;
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 30px 80px rgba(0, 0, 0, 0.75), 0 0 0 1px rgba(255, 255, 255, 0.08);
      overflow: hidden;
      transition: background-color 0.6s cubic-bezier(0.4, 0, 0.2, 1), box-shadow 0.6s cubic-bezier(0.4, 0, 0.2, 1);
    }
    .splash-box.phase-2 {
      background-color: #30659f;
      box-shadow: 0 30px 80px rgba(48, 101, 159, 0.45), 0 0 0 1px rgba(255, 255, 255, 0.16);
    }
    .logo-view {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 32px;
      transition: opacity 0.55s ease, transform 0.65s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .logo-img {
      max-width: 82%;
      max-height: 72%;
      object-fit: contain;
      filter: drop-shadow(0 10px 24px rgba(0, 0, 0, 0.4));
    }
    #phase1 {
      opacity: 1;
      transform: scale(1);
    }
    #phase2 {
      opacity: 0;
      transform: scale(0.96);
      pointer-events: none;
    }
    .splash-box.phase-2 #phase1 {
      opacity: 0;
      transform: scale(1.04);
      pointer-events: none;
    }
    .splash-box.phase-2 #phase2 {
      opacity: 1;
      transform: scale(1);
      pointer-events: auto;
    }
    .loader-track {
      position: absolute;
      bottom: 0;
      left: 0;
      right: 0;
      height: 4px;
      background: rgba(255, 255, 255, 0.08);
    }
    .loader-fill {
      height: 100%;
      width: 0%;
      background: linear-gradient(90deg, #facc15, #38bdf8);
      animation: fillProgress 6s linear forwards;
    }
    @keyframes fillProgress {
      0% { width: 0%; }
      100% { width: 100%; }
    }
  </style>
</head>
<body>
  <div class="splash-box" id="box">
    <div class="logo-view" id="phase1">
      ${logo1Src ? `<img class="logo-img" src="${logo1Src}" alt="Nexus Path Studios" />` : '<div style="color:#ffffff;font-size:24px;font-weight:bold;letter-spacing:2px;">NEXUS PATH STUDIOS</div>'}
    </div>
    <div class="logo-view" id="phase2">
      ${logo2Src ? `<img class="logo-img" src="${logo2Src}" alt="Office Boy Tracker" />` : '<div style="color:#ffffff;font-size:24px;font-weight:bold;letter-spacing:2px;">OFFICE BOY TRACKER</div>'}
    </div>
    <div class="loader-track">
      <div class="loader-fill"></div>
    </div>
  </div>
  <script>
    setTimeout(() => {
      const b = document.getElementById('box');
      if (b) b.classList.add('phase-2');
    }, 3000);
  </script>
</body>
</html>
`)}`;
}

function createSplashWindow() {
  if (splashWindow && !splashWindow.isDestroyed()) return;
  splashWindow = new BrowserWindow({
    width: 620,
    height: 340,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    center: true,
    resizable: false,
    show: false,
    backgroundColor: '#00000000',
    icon: path.join(__dirname, '..', 'public', 'assets', '1.ico'),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
    },
  });

  splashWindow.loadURL(getSplashHtml());
  splashWindow.once('ready-to-show', () => {
    if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.show();
    }
  });

  splashWindow.on('closed', () => {
    splashWindow = null;
  });
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1080,
    minHeight: 700,
    title: 'Office Boy Tracker — Enterprise Admin Console',
    backgroundColor: '#0F172A',
    icon: path.join(__dirname, '..', 'public', 'assets', '1.ico'),
    show: false,
    frame: false, // Removes default Windows title bar and OS window frame
    titleBarStyle: 'hidden',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
    },
  });

  // Windows emits the confirmed session end on BrowserWindow, not app.
  mainWindow.on('session-end', recordShutdown);

  // Allow Firebase Auth and Google OAuth popup windows
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    const isOAuthPopup =
      url.includes('firebaseapp.com') ||
      url.includes('accounts.google.com') ||
      url.includes('google.com/accounts') ||
      url.includes('apis.google.com') ||
      url.includes('google.com/o/oauth2') ||
      url.includes('oauth2');

    if (isOAuthPopup) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520,
          height: 680,
          title: 'Google Sign-In — Office Boy Tracker',
          autoHideMenuBar: true,
          modal: false,
          webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: false,
          },
        },
      };
    }

    if (url.startsWith('http:') || url.startsWith('https:')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  // Inject Chrome user-agent on OAuth popup windows to prevent Google "403: disallowed_useragent"
  mainWindow.webContents.on('did-create-window', (childWindow) => {
    childWindow.webContents.setUserAgent(CHROME_USER_AGENT);
    childWindow.setMenuBarVisibility(false);
  });

  mainWindow.once('ready-to-show', () => {
    if (isStartHidden) {
      console.log('[Electron] Started with --autostart / --hidden: Main window stays minimized to System Tray.');
      if (Notification.isSupported()) {
        new Notification({
          title: 'Office Boy Tracker',
          body: 'Started in background on system startup. Telemetry is active in System Tray.',
          icon: path.join(__dirname, 'tray-icon.png'),
        }).show();
      }
    }
  });

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
      if (Notification.isSupported()) {
        new Notification({
          title: 'Office Boy Tracker',
          body: 'Tracker minimized to System Tray. Shift telemetry continues in background.',
          icon: path.join(__dirname, 'tray-icon.png'),
        }).show();
      }
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Resolve port, automatically detecting and bypassing any foreign CRM/web server port collisions
  resolveServerPort()
    .then((resolvedPort) => {
      activePort = resolvedPort;
      activeServerUrl = process.env.ELECTRON_START_URL || `http://localhost:${resolvedPort}`;
      console.log(`[Electron] Selected application server URL: ${activeServerUrl} (Port: ${activePort})`);
      waitForServerAndLoad(activeServerUrl, activePort);
    })
    .catch((err) => {
      console.error('[Electron] Error resolving server port, falling back to 3000:', err);
      activePort = 3000;
      activeServerUrl = process.env.ELECTRON_START_URL || 'http://localhost:3000';
      waitForServerAndLoad(activeServerUrl, activePort);
    });
}

async function waitForServerAndLoad(url, portToUse) {
  const port = portToUse || activePort || 3000;
  const startTime = Date.now();
  const MIN_SPLASH_TIME = 6000; // 3 sec for 1.png (transparent) + 3 sec for 2.png (#30659f)
  const maxAttempts = 60; // 60 * 500ms = 30 seconds
  let attempts = 0;

  // Check if Office Boy Tracker server is already running on this port
  const alreadyUp = await isServerListening(url);
  if (!alreadyUp) {
    startServerProcess(port);
  }

  const pollInterval = setInterval(async () => {
    attempts += 1;
    const isUp = await isServerListening(url);

    if (isUp) {
      clearInterval(pollInterval);
      await pendingEnds.retry().catch(console.warn);
      const elapsed = Date.now() - startTime;
      const remainingWait = Math.max(0, MIN_SPLASH_TIME - elapsed);

      console.log(`[Electron] Server ready in ${elapsed}ms. Holding splash screen for ${remainingWait}ms (total 6000ms)...`);
      setTimeout(() => {
        if (splashWindow && !splashWindow.isDestroyed()) {
          try {
            splashWindow.destroy();
          } catch {}
          splashWindow = null;
        }
        if (mainWindow && !mainWindow.isDestroyed()) {
          console.log(`[Electron] Splash screen complete. Navigating to ${url}...`);
          mainWindow.loadURL(url);
          if (!isStartHidden) {
            mainWindow.show();
            mainWindow.focus();
          }
        }
      }, remainingWait);
      return;
    }

    if (attempts >= maxAttempts) {
      clearInterval(pollInterval);
      console.error(`[Electron] Timed out waiting for server at ${url}`);
      if (splashWindow && !splashWindow.isDestroyed()) {
        try {
          splashWindow.destroy();
        } catch {}
        splashWindow = null;
      }
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.loadURL(
          `data:text/html;charset=utf-8,${encodeURIComponent(`
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Office Boy Tracker - Connection Error</title>
  <style>
    body { background: #0F172A; color: #F8FAFC; font-family: sans-serif; display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100vh; margin: 0; }
    .box { background: #1E293B; border: 1px solid #EF4444; border-radius: 12px; padding: 32px; max-width: 480px; text-align: center; }
    h2 { color: #EF4444; margin-bottom: 12px; font-size: 18px; }
    p { font-size: 13px; color: #94A3B8; line-height: 1.5; margin-bottom: 20px; }
    button { background: #FACC15; color: #0F172A; font-weight: 700; border: none; border-radius: 6px; padding: 10px 20px; cursor: pointer; font-size: 12px; }
  </style>
</head>
<body>
  <div class="box">
    <h2>Server Connection Timeout</h2>
    <p>Could not connect to the local Office Boy Tracker server on <strong>${url}</strong>.<br/>Please ensure port ${activePort} is not blocked and check the terminal logs.</p>
    <button onclick="window.location.reload()">Retry Connection</button>
  </div>
</body>
</html>
`)}`
        );
      }
    }
  }, 500);
}

// Build Native Menu
function setupApplicationMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac
      ? [
        {
          label: app.name,
          submenu: [
            { role: 'about' },
            { type: 'separator' },
            { role: 'services' },
            { type: 'separator' },
            { role: 'hide' },
            { role: 'hideOthers' },
            { role: 'unhide' },
            { type: 'separator' },
            { role: 'quit' },
          ],
        },
      ]
      : []),
    {
      label: '&File',
      submenu: [
        {
          label: 'Reload Workspace',
          accelerator: 'CmdOrCtrl+R',
          click: () => {
            if (mainWindow) mainWindow.reload();
          },
        },
        {
          label: 'Force Reload',
          accelerator: 'CmdOrCtrl+Shift+R',
          click: () => {
            if (mainWindow) mainWindow.webContents.reloadIgnoringCache();
          },
        },
        { type: 'separator' },
        {
          label: isMac ? 'Close Window' : 'Exit',
          accelerator: isMac ? 'Cmd+W' : 'Alt+F4',
          click: () => {
            app.quit();
          },
        },
      ],
    },
    {
      label: '&Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: '&View',
      submenu: [
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        {
          label: 'Toggle Developer Tools',
          accelerator: 'CmdOrCtrl+Shift+I',
          click: () => {
            if (mainWindow) mainWindow.webContents.toggleDevTools();
          },
        },
      ],
    },
    {
      label: '&Help',
      submenu: [
        {
          label: 'Office Boy Tracker Documentation',
          click: () => {
            shell.openExternal('https://github.com/sudhishkanthan/officeboy-tracker');
          },
        },
        {
          label: 'API Specification (Swagger JSON)',
          click: () => {
            shell.openExternal(`${SERVER_URL}/api/openapi.json`);
          },
        },
        { type: 'separator' },
        {
          label: 'About Office Boy Tracker',
          click: () => {
            const { dialog } = require('electron');
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'About Office Boy Tracker',
              message: 'Office Boy Tracker Enterprise Desktop Console',
              detail: `Version: ${app.getVersion()}\nElectron: ${process.versions.electron}\nNode: ${process.versions.node}\nChrome: ${process.versions.chrome}\nArchitecture: ${process.arch}\nPlatform: ${process.platform}`,
            });
          },
        },
      ],
    },
  ];

  Menu.setApplicationMenu(null);
}

let telemetryProcess = null;
let telemetryRestartTimer = null;
let currentTelemetry = {
  intervalClicks: 0,
  intervalKeys: 0,
  totalClicks: 0,
  totalKeys: 0,
  activeApplication: 'Desktop Workplace',
  executableName: 'explorer.exe',
  windowTitle: 'Windows Desktop',
  openApps: [],
  idleSeconds: 0,
  lastUpdated: Date.now(),
};

function getTelemetryCollectorExePath() {
  const unpackedPath = path.join(process.resourcesPath || '', 'app.asar.unpacked', 'electron', 'telemetry-collector.exe');
  const localExePath = path.join(__dirname, 'telemetry-collector.exe');
  const parentExePath = path.join(__dirname, '..', 'electron', 'telemetry-collector.exe');
  const userDataExe = path.join(app.getPath('userData'), 'telemetry-collector.exe');

  // Check candidates that are on real physical disk (not inside .asar)
  const physicalCandidates = [
    unpackedPath,
    path.join(process.resourcesPath || '', 'telemetry-collector.exe'),
    userDataExe,
  ];

  // In development, __dirname is not in asar
  if (!__dirname.includes('app.asar')) {
    physicalCandidates.push(localExePath);
    physicalCandidates.push(parentExePath);
  }

  for (const cand of physicalCandidates) {
    if (cand && !cand.includes('.asar\\') && !cand.includes('.asar/') && fs.existsSync(cand)) {
      return cand;
    }
  }

  // If inside asar or portable, extract/copy to userData so Windows OS can execute it
  try {
    const asarSource = path.join(__dirname, 'telemetry-collector.exe');
    if (fs.existsSync(asarSource)) {
      const buffer = fs.readFileSync(asarSource);
      fs.writeFileSync(userDataExe, buffer);
      return userDataExe;
    }
  } catch (e) {
    console.warn('[Telemetry] Could not copy binary to userData:', e.message);
  }

  return null;
}

function startTelemetryCollector() {
  if (process.platform !== 'win32') return;

  if (telemetryRestartTimer) {
    clearTimeout(telemetryRestartTimer);
    telemetryRestartTimer = null;
  }
  if (telemetryProcess) return;

  const exePath = getTelemetryCollectorExePath();

  if (!exePath) {
    console.log('[Telemetry] Native collector binary not found on physical disk, fallback enabled.');
    return;
  }

  try {
    console.log('[Telemetry] Starting native telemetry collector:', exePath);
    telemetryProcess = child_process.spawn(exePath, [], {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    });

    telemetryProcess.on('error', (err) => {
      console.warn('[Telemetry] Native collector spawn error (non-fatal, continuing with fallback):', err.message);
      telemetryProcess = null;
      if (!isQuitting) {
        telemetryRestartTimer = setTimeout(() => {
          startTelemetryCollector();
        }, 3000);
      }
    });

    let buffer = '';
    telemetryProcess.stdout.on('data', (data) => {
      buffer += data.toString('utf8');
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop();

      for (const line of lines) {
        if (!line.trim() || !line.startsWith('{')) continue;
        try {
          const parsed = JSON.parse(line);
          if (parsed.type === 'telemetry') {
            const clicks = Math.max(0, Number(parsed.clicks) || 0);
            const keys = Math.max(0, Number(parsed.keys) || 0);
            currentTelemetry.intervalClicks += clicks;
            currentTelemetry.intervalKeys += keys;
            currentTelemetry.totalClicks += clicks;
            currentTelemetry.totalKeys += keys;
            if (parsed.app) currentTelemetry.activeApplication = parsed.app;
            if (parsed.exe) currentTelemetry.executableName = parsed.exe;
            if (parsed.title) currentTelemetry.windowTitle = parsed.title;
            if (Array.isArray(parsed.openApps)) currentTelemetry.openApps = parsed.openApps;
            if (typeof parsed.idleSeconds === 'number') currentTelemetry.idleSeconds = parsed.idleSeconds;
            currentTelemetry.lastUpdated = Date.now();
          }
        } catch { }
      }
    });

    telemetryProcess.on('exit', (code) => {
      console.log('[Telemetry] Collector process exited with code', code);
      telemetryProcess = null;
      if (!isQuitting) {
        telemetryRestartTimer = setTimeout(() => {
          console.log('[Telemetry] Watchdog restarting native telemetry collector...');
          startTelemetryCollector();
        }, 3000);
      }
    });
  } catch (err) {
    console.error('[Telemetry] Failed to start native collector:', err);
    telemetryProcess = null;
    if (!isQuitting) {
      telemetryRestartTimer = setTimeout(() => {
        startTelemetryCollector();
      }, 3000);
    }
  }
}

function stopTelemetryCollector() {
  if (telemetryRestartTimer) {
    clearTimeout(telemetryRestartTimer);
    telemetryRestartTimer = null;
  }
  if (telemetryProcess && telemetryProcess.pid) {
    try {
      if (process.platform === 'win32') {
        child_process.execSync(`taskkill /pid ${telemetryProcess.pid} /T /F`, { stdio: 'ignore' });
      } else {
        telemetryProcess.kill();
      }
    } catch { }
    telemetryProcess = null;
  }
}

// Register IPC handlers
ipcMain.handle('app:get-version', () => app.getVersion());
ipcMain.handle('app:get-server-url', () => activeServerUrl);
ipcMain.handle('app:get-server-port', () => activePort);
ipcMain.handle('system:get-hostname', () => os.hostname() || process.env.COMPUTERNAME || 'WINDOWS-PC');
ipcMain.handle('system:get-device-info', () => ({
  hostname: os.hostname() || process.env.COMPUTERNAME || 'WINDOWS-PC',
  platform: process.platform,
  osVersion: `${os.type()} ${os.release()} ${os.arch()}`,
  username: os.userInfo ? os.userInfo().username : process.env.USERNAME || '',
}));
ipcMain.handle('app:open-external', (_event, url) => shell.openExternal(url));
ipcMain.handle('app:factory-reset', async () => {
  try {
    // Only the authenticated server can reset the database.
    if (mainWindow && mainWindow.webContents && mainWindow.webContents.session) {
      await mainWindow.webContents.session.clearStorageData();
    }
    console.log('[Electron] Cleared renderer session storage.');
    return { success: true };
  } catch (err) {
    console.warn('[Electron] Factory reset error:', err.message);
    return { success: false, error: err.message };
  }
});
ipcMain.handle('window:is-maximized', () => (mainWindow ? mainWindow.isMaximized() : false));

ipcMain.handle('system:get-telemetry', () => {
  const clicks = currentTelemetry.intervalClicks;
  const keys = currentTelemetry.intervalKeys;
  // Reset interval delta
  currentTelemetry.intervalClicks = 0;
  currentTelemetry.intervalKeys = 0;

  return {
    clicks,
    keys,
    totalClicks: currentTelemetry.totalClicks,
    totalKeys: currentTelemetry.totalKeys,
    activeApplication: currentTelemetry.activeApplication || 'Desktop Workplace',
    executableName: currentTelemetry.executableName || 'explorer.exe',
    windowTitle: currentTelemetry.windowTitle || '',
    openApps: currentTelemetry.openApps || [],
    idleSeconds: currentTelemetry.idleSeconds || 0,
  };
});

ipcMain.handle('net:get-lan-ips', () => {
  const os = require('os');
  const interfaces = os.networkInterfaces();
  const results = [];
  for (const [name, addrs] of Object.entries(interfaces)) {
    if (!addrs) continue;
    for (const addr of addrs) {
      if (addr.family === 'IPv4' && !addr.internal) {
        results.push({ ip: addr.address, iface: name });
      }
    }
  }
  return results;
});

ipcMain.handle('net:discover-company-hosts', async (_event, timeoutMs = 2500) => {
  const dgram = require('dgram');
  const client = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  const discovered = new Map();

  return new Promise((resolve) => {
    client.on('error', (err) => {
      console.warn('[UDP Client Discovery] Error:', err.message);
      try { client.close(); } catch {}
      resolve(Array.from(discovered.values()));
    });

    client.on('message', (msg, rinfo) => {
      try {
        const data = JSON.parse(msg.toString('utf8'));
        if (data && (data.type === 'OBT_HOST_BEACON' || data.type === 'OBT_HOST_RESPONSE')) {
          // Never follow an address supplied inside a discovery packet.
          if (!data.companyCode || !Number.isInteger(data.port) || data.port < 1 || data.port > 65535) return;
          const key = `${rinfo.address}:${data.port || 3000}`;
          if (!discovered.has(key)) {
            discovered.set(key, {
              companyCode: data.companyCode,
              previousCompanyCodes: data.previousCompanyCodes || [],
              companyName: data.companyName,
              adminName: data.adminName,
              lanIp: rinfo.address,
              port: data.port || 3000,
              lanUrl: `http://${rinfo.address}:${data.port || 3000}`,
              hostIp: rinfo.address,
            });
          }
        }
      } catch {}
    });

    client.bind(0, () => {
      try {
        client.setBroadcast(true);
        const probe = Buffer.from(
          JSON.stringify({ type: 'OBT_DISCOVER', timestamp: Date.now() }),
          'utf8'
        );
        client.send(probe, 38920, '255.255.255.255', () => {});
        try {
          const os = require('os');
          const ifaces = os.networkInterfaces();
          for (const list of Object.values(ifaces)) {
            if (!list) continue;
            for (const iface of list) {
              if (iface.family === 'IPv4' && !iface.internal) {
                const parts = iface.address.split('.');
                if (parts.length === 4) {
                  const subnetBcast = `${parts[0]}.${parts[1]}.${parts[2]}.255`;
                  try { client.send(probe, 38920, subnetBcast, () => {}); } catch {}
                }
              }
            }
          }
        } catch {}
      } catch (err) {
        console.warn('[UDP Client Discovery] Broadcast send error:', err.message);
      }
    });

    setTimeout(() => {
      try { client.close(); } catch {}
      resolve(Array.from(discovered.values()));
    }, Math.max(1000, timeoutMs));
  });
});

ipcMain.handle('net:allow-firewall', async () => {
  if (process.platform !== 'win32') {
    return { success: true, message: 'Firewall rule is only applicable to Windows OS.' };
  }
  try {
    const { execSync } = require('child_process');
    execSync('netsh advfirewall firewall add rule name="Office Boy Tracker (Port 3000)" dir=in action=allow protocol=TCP localport=3000 profile=any', { stdio: 'ignore' });
    execSync('netsh advfirewall firewall add rule name="Office Boy Tracker Discovery (Port 38920)" dir=in action=allow protocol=UDP localport=38920 profile=any', { stdio: 'ignore' });
    return { success: true, message: 'Windows Firewall rules added successfully! Inbound TCP port 3000 and UDP discovery port 38920 are now allowed.' };
  } catch (err) {
    return { success: false, message: 'Permission denied or error adding firewall rule. Please launch the app once as Administrator, or manually allow port 3000 in Windows Defender Firewall.' };
  }
});

let isCapturingFrame = false;
ipcMain.handle('screen:capture-frame', async () => {
  if (isCapturingFrame) return null;
  isCapturingFrame = true;
  try {
    const { desktopCapturer } = require('electron');
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: 1024, height: 576 },
    });
    if (sources && sources.length > 0) {
      const thumb = sources[0].thumbnail;
      // Ultra-efficient JPEG compression (55% quality) drops payload size down to ~30KB
      const jpegBuf = thumb.toJPEG(55);
      return 'data:image/jpeg;base64,' + jpegBuf.toString('base64');
    }
  } catch (err) {
    console.error('[Electron] Error capturing screen thumbnail:', err);
  } finally {
    isCapturingFrame = false;
  }
  return null;
});

ipcMain.on('window:minimize', () => {
  if (mainWindow) mainWindow.minimize();
});

ipcMain.on('window:maximize', () => {
  if (mainWindow) {
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow.maximize();
    }
  }
});

ipcMain.on('window:close', () => {
  if (mainWindow) mainWindow.close();
});

ipcMain.on('window:hide-to-tray', () => {
  if (mainWindow) mainWindow.hide();
});

ipcMain.on('window:show-from-tray', () => {
  if (mainWindow) {
    mainWindow.show();
    mainWindow.focus();
  }
});

ipcMain.handle('window:set-widget-mode', (_event, isWidgetMode) => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try {
    if (isWidgetMode) {
      mainWindow.setMinimumSize(300, 150);
      mainWindow.setResizable(true);
      mainWindow.setSize(340, 180);
      mainWindow.setAlwaysOnTop(true, 'floating');
      const { screen } = require('electron');
      const primaryDisplay = screen.getPrimaryDisplay();
      const { width, height } = primaryDisplay.workAreaSize;
      mainWindow.setPosition(Math.max(20, width - 360), Math.max(20, height - 210));
    } else {
      currentTrayData = { employeeName:'Unassigned', status:'Standby' };
      updateTrayMenu();
      mainWindow.setAlwaysOnTop(false);
      mainWindow.setMinimumSize(1080, 700);
      mainWindow.setSize(1440, 900);
      mainWindow.center();
    }
  } catch (err) {
    console.warn('[Electron] set-widget-mode error:', err);
  }
});

ipcMain.handle('app:show-notification', (_event, { title, body }) => {
  try {
    if (Notification.isSupported()) {
      const iconPath = path.join(__dirname, 'tray-icon.png');
      const notif = new Notification({
        title: title || 'Office Boy Tracker',
        body: body || '',
        icon: fs.existsSync(iconPath) ? iconPath : undefined,
      });
      notif.show();
    }
    return true;
  } catch (err) {
    console.warn('[Notification Error]:', err.message);
    return false;
  }
});

ipcMain.handle('tray:update-status', (_event, statusData) => {
  if (statusData) {
    currentTrayData = statusData.sessionStartedAt && statusData.sessionStartedAt !== currentTrayData.sessionStartedAt
      ? { ...statusData } : { ...currentTrayData, ...statusData };
    updateTrayMenu();
  }
  return true;
});

ipcMain.handle('app:set-auto-start', (_event, enable) => {
  try {
    app.setLoginItemSettings({
      openAtLogin: Boolean(enable),
      openAsHidden: false, // Opens visible on boot so employee can enter PIN
      path: process.execPath,
      args: ['--autostart'],
    });
    return true;
  } catch (err) {
    console.warn('[Startup] Could not set login item settings:', err.message);
    return false;
  }
});

ipcMain.handle('app:get-auto-start', () => {
  try {
    const settings = app.getLoginItemSettings();
    return Boolean(settings.openAtLogin);
  } catch {
    return false;
  }
});

ipcMain.handle('dialog:select-exe', async () => {
  try {
    const result = await dialog.showOpenDialog(mainWindow || undefined, {
      title: 'Select Application Executable (.exe)',
      properties: ['openFile'],
      filters: [
        { name: 'Application Executables (*.exe)', extensions: ['exe'] },
        { name: 'All Files (*.*)', extensions: ['*'] }
      ]
    });
    if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
      return null;
    }
    const fullPath = result.filePaths[0];
    const fileName = path.basename(fullPath);
    const rawBase = path.basename(fullPath, path.extname(fullPath));
    const folderPath = path.dirname(fullPath);
    return {
      filePath: fullPath,
      folderPath,
      fileName,
      suggestedName: rawBase
    };
  } catch (err) {
    console.error('[Dialog] Failed to open file picker:', err);
    return null;
  }
});

function setupSystemTray() {
  const iconPath = path.join(__dirname, 'tray-icon.png');
  let icon = null;
  if (fs.existsSync(iconPath)) {
    icon = nativeImage.createFromPath(iconPath);
  } else {
    icon = nativeImage.createEmpty();
  }

  tray = new Tray(icon);
  tray.setToolTip('Office Boy Tracker — Enterprise Telemetry Agent');
  updateTrayMenu();

  tray.on('click', () => {
    if (!mainWindow) return;
    if (mainWindow.isVisible()) {
      mainWindow.hide();
    } else {
      mainWindow.show();
      mainWindow.focus();
    }
  });

  tray.on('double-click', () => {
    if (mainWindow) {
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

function updateTrayMenu() {
  if (!tray) return;

  const empLabel = currentTrayData.employeeName && currentTrayData.employeeName !== 'Unassigned'
    ? `Employee: ${currentTrayData.employeeName} (${currentTrayData.employeeCode || 'Active'})`
    : 'Employee: Standby / Unassigned';

  const statusLabel = `Status: ${currentTrayData.status || 'Active'}`;
  const prodLabel = currentTrayData.productionActive
    ? `Production: ACTIVE (${currentTrayData.activeApp || 'Productive App'})`
    : `Production: Standby (${currentTrayData.activeApp || 'Desktop'})`;

  const isEmployeeActive = currentTrayData.employeeName && currentTrayData.employeeName !== 'Unassigned';

  const contextMenu = Menu.buildFromTemplate([
    { label: 'Office Boy Tracker Enterprise', enabled: false },
    { type: 'separator' },
    { label: empLabel, enabled: false },
    { label: statusLabel, enabled: false },
    { label: prodLabel, enabled: false },
    { type: 'separator' },
    {
      label: 'Open Tracker Window',
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      },
    },
    {
      label: 'Switch User / Login (Win+@)',
      click: () => {
        triggerQuickToggle();
      },
    },
    {
      label: 'Hide to System Tray',
      click: () => {
        if (mainWindow) mainWindow.hide();
      },
    },
    { type: 'separator' },
    {
      label: currentTrayData.status === 'On Break' ? 'Resume Work' : 'Take Break',
      click: () => {
        if (mainWindow) {
          mainWindow.webContents.send('tray:action', 'toggle-break');
        }
      },
    },
    ...(isEmployeeActive
      ? [
          {
            label: 'End Shift',
            click: () => mainWindow?.webContents.send('tray:action', 'end-shift'),
          },
        ]
      : []),
    { type: 'separator' },
    {
      label: 'Quit Office Boy Tracker (Exit Application)',
      click: () => {
        isQuitting = true;
        stopTelemetryCollector();
        setTimeout(() => {
          app.quit();
        }, 300);
      },
    },
  ]);

  tray.setContextMenu(contextMenu);
  tray.setToolTip(`Office Boy Tracker\n${empLabel}\n${statusLabel}\n${prodLabel}`);
}

let hasFlushedQuit = false;

function notifyServerDisconnectSync() {
  return new Promise((resolve) => {
    const empId = currentTrayData?.employeeId || currentTrayData?.employeeCode;
    if (!empId) return resolve();

    const rawServerUrl = (currentTrayData?.serverUrl || '').trim();
    const isRemoteCloudOnly = rawServerUrl.toLowerCase().includes('firebase');
    // For LAN employees post directly to their LAN server; never POST to firebase.google.com
    const targetBase = (rawServerUrl && rawServerUrl.startsWith('http') && !isRemoteCloudOnly)
      ? rawServerUrl.replace(/\/+$/, '')
      : `http://127.0.0.1:${activePort || 3000}`;

    let settled = false;
    const done = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };

    try {
      const urlObj = new URL(`${targetBase}/api/employee/lan-disconnect`);
      const lib = urlObj.protocol === 'https:' ? require('https') : require('http');
      const bodyStr = JSON.stringify({ employeeId: empId, reason: 'disconnect', sessionStartedAt:currentTrayData.sessionStartedAt, shiftToken:currentTrayData.shiftToken });
      const req = lib.request(
        {
          hostname: urlObj.hostname,
          port: urlObj.port || (urlObj.protocol === 'https:' ? 443 : 80),
          path: urlObj.pathname,
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(bodyStr),
          },
          timeout: 800,
        },
        (res) => {
          res.resume();
          res.on('end', done);
        }
      );
      req.on('error', done);
      req.on('timeout', () => {
        try { req.destroy(); } catch {}
        done();
      });
      req.write(bodyStr);
      req.end();
      setTimeout(done, 850);
    } catch {
      done();
    }
  });
}

const pendingEnds = require('./shift-end.cjs').shutdownQueue(
  path.join(app.getPath('userData'), 'pending-shift-ends'),
  async (origin, event) => {
    const response = await fetch(origin + '/api/employee/lan-disconnect', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(event), signal: AbortSignal.timeout(3000), redirect: 'error',
    });
    if (!response.ok) throw new Error('Host returned ' + response.status);
    return response.json();
  }
);
let recordedStart;
function recordShutdown() {
  if (!currentTrayData.sessionStartedAt || recordedStart === currentTrayData.sessionStartedAt) return;
  try {
    pendingEnds.record(currentTrayData, new Date().toISOString(), true);
    recordedStart = currentTrayData.sessionStartedAt;
  } catch (error) {
    console.error('[Attendance] Could not record shutdown', error);
  }
}
setInterval(() => pendingEnds.retry().catch(console.warn), 30000).unref();
if (powerMonitor) {
  powerMonitor.on('shutdown', recordShutdown);
  powerMonitor.on('suspend', notifyServerDisconnectSync);
}

function configureAutoStartOnBoot() {
  try {
    app.setLoginItemSettings({
      openAtLogin: true,
      openAsHidden: false, // Opens visible on boot so employee can enter PIN
      path: process.execPath,
      args: ['--autostart'],
    });
    console.log('[Startup] Auto-start on Windows startup configured successfully (window visible).');
  } catch (err) {
    console.warn('[Startup] Could not configure login item settings:', err.message);
  }
}

function triggerQuickToggle() {
  console.log('[Shortcut] Quick toggle login screen triggered (Windows+@)');
  if (mainWindow && !mainWindow.isDestroyed()) {
    try {
      currentTrayData = { employeeName:'Unassigned', status:'Standby' };
      updateTrayMenu();
      mainWindow.setAlwaysOnTop(false);
      mainWindow.setMinimumSize(1080, 700);
      mainWindow.setSize(1440, 900);
      mainWindow.center();
    } catch {}
    if (!mainWindow.isVisible()) {
      mainWindow.show();
    }
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }
    mainWindow.focus();
    mainWindow.webContents.send('app:quick-toggle-login');
  }
}

function registerQuickToggleShortcuts() {
  // Global shortcut accelerators for Windows+@ across keyboard layouts
  const shortcuts = ['Super+@', 'Super+Shift+2', 'Super+2', 'CommandOrControl+Alt+@'];
  for (const sc of shortcuts) {
    try {
      const ok = globalShortcut.register(sc, () => {
        triggerQuickToggle();
      });
      if (ok) {
        console.log(`[Shortcut] Registered global shortcut: ${sc}`);
      }
    } catch (err) {
      console.warn(`[Shortcut] Could not register ${sc}:`, err.message);
    }
  }
}

ipcMain.on('app:trigger-quick-toggle-login', () => {
  triggerQuickToggle();
});

// App Lifecycle
app.whenReady().then(() => {
  app.userAgentFallback = CHROME_USER_AGENT;
  setupApplicationMenu();
  setupSystemTray();
  configureAutoStartOnBoot();
  registerQuickToggleShortcuts();
  startTelemetryCollector();
  if (!isStartHidden) {
    createSplashWindow();
  }
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('will-quit', () => {
  try {
    globalShortcut.unregisterAll();
  } catch {}
});

app.on('before-quit', (event) => {
  isQuitting = true;
  if (!hasFlushedQuit && (currentTrayData?.employeeId || currentTrayData?.employeeCode)) {
    event.preventDefault();
    hasFlushedQuit = true;
    notifyServerDisconnectSync().finally(() => {
      stopTelemetryCollector();
      killServerProcess();
      app.quit();
    });
    // Hard safety cap so quit never hangs during Windows shutdown
    setTimeout(() => {
      stopTelemetryCollector();
      killServerProcess();
      app.exit(0);
    }, 1500);
    return;
  }
  stopTelemetryCollector();
  killServerProcess();
});

app.on('window-all-closed', () => {
  stopTelemetryCollector();
  killServerProcess();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

process.on('SIGINT', () => {
  stopTelemetryCollector();
  killServerProcess();
  process.exit(0);
});

process.on('SIGTERM', () => {
  stopTelemetryCollector();
  killServerProcess();
  process.exit(0);
});

