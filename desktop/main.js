// The desktop app: one window around the same server and page that the Docker image uses.
import { app, BrowserWindow, dialog, Menu, protocol, session, shell } from 'electron';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';

const HOME = 'flowcharted://app', data = path.join(app.getPath('userData'), 'data');
let win, quitting = false;

// The server listens on a private pipe instead of a network port, so nothing else on the network can reach the charts.
let pipe;
function makePipe() {
  if (process.platform === 'win32') return `\\\\.\\pipe\\flowcharted-${crypto.randomUUID()}`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flowcharted-')); app.on('quit', () => fs.rmSync(dir, { recursive: true, force: true })); return path.join(dir, 'app');
}
async function answer(request) {
  const { pathname, search } = new URL(request.url), type = request.headers.get('content-type'), body = Buffer.from(await request.arrayBuffer());
  return new Promise((ok, no) => {
    http.request({ socketPath: pipe, method: request.method, path: pathname + search, headers: { 'Content-Length': body.length, ...(type && { 'Content-Type': type }) } }, res =>
      ok(new Response(res.statusCode === 204 ? null : Readable.toWeb(res), { status: res.statusCode, headers: res.headers }))).on('error', no).end(body);
  });
}
protocol.registerSchemesAsPrivileged([{ scheme: 'flowcharted', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

function show() {
  // The spelling checker would download word lists, and this app makes no outside connections.
  win = new BrowserWindow({ width: 1280, height: 800, minWidth: 480, minHeight: 400, autoHideMenuBar: true, icon: path.join(import.meta.dirname, 'icon.png'), webPreferences: { spellcheck: false } });
  const page = win.webContents, ours = url => url.startsWith(HOME + '/');
  page.on('will-navigate', e => { if (!ours(e.url)) e.preventDefault() }); // such as a file dropped on the window
  page.setWindowOpenHandler(({ url }) => { if (ours(url)) return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true } }; if (url.startsWith('https://')) shell.openExternal(url); return { action: 'deny' } });
  // The page asks to stay open while a change is being saved. Give it a moment, then try again.
  let tries = 0;
  page.on('will-prevent-unload', e => {
    const again = quitting; quitting = false;
    if (tries++ < 10) return void setTimeout(() => { if (win) again ? app.quit() : win.close() }, 200);
    tries = 0; if (dialog.showMessageBoxSync(win, { type: 'warning', message: 'The last changes are not saved yet.', detail: 'Check the disk space and the permissions of the charts folder.', buttons: ['Keep open', 'Close anyway'], defaultId: 0, cancelId: 0 })) e.preventDefault(); // here, this lets the window close
  });
  win.on('closed', () => { win = null });
  win.loadURL(HOME + '/');
}

const mac = process.platform === 'darwin', folder = { label: 'Show Charts Folder', click: () => shell.openPath(data) };
const menu = [
  ...(mac ? [{ role: 'appMenu' }] : []),
  { label: 'File', submenu: [folder, { type: 'separator' }, mac ? { role: 'close' } : { role: 'quit' }] },
  { role: 'editMenu' },
  { label: 'View', submenu: [{ role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
  ...(mac ? [{ role: 'windowMenu' }] : [])
];

// Two copies of the app would overwrite each other's changes, so a second one only brings the first to the front.
if (!app.requestSingleInstanceLock()) app.exit();
else {
  app.on('second-instance', () => { if (win?.isMinimized()) win.restore(); win?.focus() });
  app.on('before-quit', () => { quitting = true });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(async () => {
    pipe = makePipe(); Object.assign(process.env, { PORT: pipe, DATA_DIR: data }); await import('../server.js');
    session.defaultSession.setSpellCheckerLanguages([]); // else Electron downloads a word list at startup, even with the spelling checker off
    protocol.handle('flowcharted', answer); Menu.setApplicationMenu(Menu.buildFromTemplate(menu));
    session.defaultSession.setPermissionRequestHandler((page, what, reply) => reply(false));
    // Without a set path, Electron asks where to save. Start in Downloads, then in the folder used last.
    let last = app.getPath('downloads');
    session.defaultSession.on('will-download', (e, item) => {
      const name = item.getFilename(), ext = path.extname(name).slice(1);
      item.setSaveDialogOptions({ defaultPath: path.join(last, name), filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
      item.once('done', (e, state) => { if (state === 'completed') last = path.dirname(item.getSavePath()); else if (state === 'interrupted') dialog.showErrorBox('The file was not saved', 'Check the disk space and the folder’s permissions, then try again.') });
    });
    show();
  }).catch(e => { dialog.showErrorBox('Flowcharted could not start', `The charts folder could not be opened:\n${data}\n\n${e.message}`); app.exit(1) });
}
