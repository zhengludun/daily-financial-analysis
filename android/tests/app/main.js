const { app, BrowserWindow } = require('electron');
app.commandLine.appendSwitch('disable-gpu');
app.whenReady().then(() => {
  const w = new BrowserWindow({ width: 1000, height: 820, show: false });
  w.loadURL('file://' + process.env.DF_HTML);
});
