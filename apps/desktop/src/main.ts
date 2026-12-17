import { app, BrowserWindow, dialog, Menu, screen, shell } from 'electron';
import path from 'node:path';
import { closeDatabase, openDatabase } from './database';
import { registerSessionStore } from './session';
import { startUpdater } from './updater';

const DEV_URL = app.isPackaged ? undefined : process.env.KELID_DEV_URL;

// شناسه داخلی Keychain مک و مسیر داده نصب‌های قبلی باید ثابت بمانند.
app.setName('Kelid');
app.setPath('userData', path.join(app.getPath('appData'), 'Kelid'));

function setupMenu() {
  if (process.platform !== 'darwin') {
    if (!DEV_URL) Menu.setApplicationMenu(null);
    return;
  }
  // عنوان‌های پیش‌فرض «درباره» و «خروج» از شناسه داخلی Electron ساخته می‌شوند.
  app.setAboutPanelOptions({ applicationName: 'بوملک' });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {
      label: 'بوملک',
      submenu: [
        { role: 'about', label: 'درباره بوملک' },
        { type: 'separator' },
        { role: 'services', label: 'خدمات' },
        { type: 'separator' },
        { role: 'hide', label: 'پنهان کردن بوملک' },
        { role: 'hideOthers', label: 'پنهان کردن سایر برنامه‌ها' },
        { role: 'unhide', label: 'نمایش همه' },
        { type: 'separator' },
        { role: 'quit', label: 'خروج از بوملک' },
      ],
    },
    { role: 'fileMenu', label: 'فایل' },
    { role: 'editMenu', label: 'ویرایش' },
    DEV_URL ? { role: 'viewMenu', label: 'نما' } : { label: 'نما', submenu: [{ role: 'togglefullscreen', label: 'تمام‌صفحه' }] },
    { role: 'windowMenu', label: 'پنجره' },
  ]));
}

function webEntry(): string {
  // در نسخهٔ نصب‌شده، رابط کاربری کنار برنامه در پوشهٔ resources/web است؛
  // در اجرای بدون نصب، خروجی ساخته‌شدهٔ apps/web.
  return app.isPackaged
    ? path.join(process.resourcesPath, 'web', 'index.html')
    : path.join(__dirname, '..', '..', 'web', 'dist-electron', 'index.html');
}

function createWindow() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  const win = new BrowserWindow({
    width: Math.min(1440, width),
    height: Math.min(940, height),
    minWidth: 1024,
    minHeight: 680,
    title: 'بوملک',
    backgroundColor: '#EFEEEA',
    // در نسخهٔ نصب‌شده آیکون داخل خود exe است؛ این فقط برای اجرای توسعه است تا نوار وظیفه آیکون Electron نشان ندهد.
    icon: app.isPackaged ? undefined : path.join(__dirname, '..', 'build', 'icon.ico'),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });

  win.once('ready-to-show', () => win.show());

  // لینک‌های بیرونی (مثل درگاه پرداخت) در مرورگر سیستم باز شوند، نه داخل برنامه.
  // نسخهٔ توسعه سرور محلی http دارد؛ نسخهٔ نصبی فقط https.
  win.webContents.setWindowOpenHandler(({ url }) => {
    const local = !app.isPackaged && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(url);
    if (url.startsWith('https://') || local) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    const allowed = DEV_URL ? url.startsWith(DEV_URL) : url.startsWith('file://');
    if (allowed) return;
    e.preventDefault();
    // دکمهٔ «تماس»: ویندوز آن را به برنامهٔ تماس (Phone Link) می‌دهد.
    if (/^tel:\+?\d{3,15}$/.test(url)) void shell.openExternal(url);
  });

  if (DEV_URL) void win.loadURL(DEV_URL);
  else void win.loadFile(webEntry());
}

// یک نسخه از برنامه کافی است؛ اجرای دوباره همان پنجره را جلو می‌آورد.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const [win] = BrowserWindow.getAllWindows();
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(() => {
    setupMenu();
    try {
      openDatabase();
    } catch {
      dialog.showErrorBox('بوملک', 'باز کردن اطلاعات محلی ممکن نشد. دسترسی به کلید امن سیستم را بررسی کنید و دوباره برنامه را باز کنید.');
      app.quit();
      return;
    }
    registerSessionStore();
    startUpdater();
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('before-quit', closeDatabase);

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
