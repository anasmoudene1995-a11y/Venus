const path = require('path');
const { app, BrowserWindow, shell } = require('electron');
const { startServer } = require('../server');

let mainWindow = null;
let serverHandle = null;

async function createWindow() {
  const dataDir = path.join(app.getPath('userData'), 'venus-data');

  try {
    serverHandle = await startServer({ port: 4780, host: '127.0.0.1', dataDir });
  } catch {
    serverHandle = await startServer({ port: 0, host: '127.0.0.1', dataDir });
  }

  mainWindow = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 1024,
    minHeight: 700,
    title: 'VENUS — Dr MOUDENE Anas',
    icon: path.join(__dirname, '..', 'assets', 'icon.png'),
    autoHideMenuBar: true,
    backgroundColor: '#F5F0E6',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadURL(serverHandle.url);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(createWindow);

app.on('window-all-closed', async () => {
  if (serverHandle) {
    await serverHandle.close().catch(() => {});
    serverHandle = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
