const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('cineSpartanDesktop', {
  isDesktop: true,
  platform: process.platform,
});
