const { BrowserWindow, desktopCapturer, ipcMain, screen } = require('electron');
const path = require('node:path');

function registerScreenColorPicker(canOpen) {
  let active = null;

  ipcMain.handle('screen-color:open', async event => {
    if (!canOpen(event.sender) || active) return null;
    const windows = new Map();
    const session = { windows, finish: null };
    let finish;
    const result = new Promise(resolve => {
      finish = color => {
        if (active !== session) return;
        active = null;
        windows.forEach(({ win }) => { if (!win.isDestroyed()) win.destroy(); });
        windows.clear();
        resolve(color);
      };
    });
    active = session;
    session.finish = finish;
    const requester = event.sender;
    const cancel = () => finish(null);
    requester.once('destroyed', cancel);

    try {
      const displays = screen.getAllDisplays();
      const size = {
        width: Math.ceil(Math.max(...displays.map(display => display.size.width * display.scaleFactor))),
        height: Math.ceil(Math.max(...displays.map(display => display.size.height * display.scaleFactor))),
      };
      const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size });
      if (active !== session) return await result;
      const cursorDisplay = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
      const overlays = [];
      for (const display of displays) {
        const source = sources.find(item => item.display_id === String(display.id)) ??
          (displays.length === 1 ? sources[0] : undefined);
        if (!source || source.thumbnail.isEmpty()) continue;
        const win = new BrowserWindow({
          ...display.bounds, show: false, frame: false, alwaysOnTop: true, skipTaskbar: true,
          resizable: false, movable: false, fullscreenable: false, hasShadow: false,
          backgroundColor: '#1d252a',
          webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true },
        });
        windows.set(win.webContents.id, { win, image: source.thumbnail.toDataURL() });
        win.once('closed', cancel);
        const ready = new Promise(resolve => win.once('ready-to-show', resolve).once('closed', resolve));
        const url = process.env.VITE_DEV_SERVER_URL;
        const loaded = url
          ? win.loadURL(new URL('?view=screen-color', url).toString())
          : win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'), { query: { view: 'screen-color' } });
        overlays.push({ win, display, ready: Promise.all([ready, loaded]) });
      }
      if (!overlays.length) cancel();
      else {
        await Promise.all(overlays.map(overlay => overlay.ready));
        if (active === session) {
          overlays.forEach(({ win }) => win.showInactive());
          (overlays.find(overlay => overlay.display.id === cursorDisplay.id) ?? overlays[0]).win.focus();
        }
      }
      return await result;
    } catch (error) {
      cancel();
      throw error;
    } finally {
      if (!requester.isDestroyed()) requester.removeListener('destroyed', cancel);
    }
  });

  ipcMain.handle('screen-color:image', event => active?.windows.get(event.sender.id)?.image ?? null);
  ipcMain.on('screen-color:finish', (event, color) => {
    if (!active?.windows.has(event.sender.id) || (color !== null && (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)))) return;
    active.finish(color);
  });
}

module.exports = { registerScreenColorPicker };
