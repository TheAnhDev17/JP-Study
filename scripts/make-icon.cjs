// electron scripts/make-icon.cjs → build-res/icon.png (256×256, needed by electron-builder for the .ico)
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 256, height: 256, show: false, frame: false, transparent: true, webPreferences: { offscreen: true } });
  const html = `<html style="overflow:hidden"><body style="margin:0;background:transparent;overflow:hidden"><div style="width:256px;height:256px;border-radius:56px;background:#1f5fbf;display:flex;align-items:center;justify-content:center;color:#fff;font:700 170px 'Yu Gothic','Meiryo',sans-serif">日</div></body>`;
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  await new Promise((r) => setTimeout(r, 600));
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: 256, height: 256 });
  fs.writeFileSync(path.resolve('build-res/icon.png'), img.resize({ width: 256, height: 256 }).toPNG());
  console.log('build-res/icon.png', img.getSize());
  app.quit();
});
