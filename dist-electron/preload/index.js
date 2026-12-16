"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
electron_1.contextBridge.exposeInMainWorld("electronAPI", {
    // Google Sheets
    getSheet: (range) => electron_1.ipcRenderer.invoke("google:getSheet", range),
    getSheetValuesById: (id) => electron_1.ipcRenderer.invoke("google:getSheetValuesById", id),
    getSheetsGID: () => electron_1.ipcRenderer.invoke("google:getSheetsGID"),
    appendToGoogleSheet: (sheetId, data, requiredColumn, spreadsheetId) => electron_1.ipcRenderer.invoke("google:appendToGoogleSheet", sheetId, data, requiredColumn, spreadsheetId),
    // Backup
    hasDailyBackup: () => electron_1.ipcRenderer.invoke("backup:has-daily"),
    saveDailyBackup: (content) => electron_1.ipcRenderer.invoke("backup:save-daily", content),
    getSalesCache: () => electron_1.ipcRenderer.invoke("sales-cache:get"),
    saveSalesCache: (content) => electron_1.ipcRenderer.invoke("sales-cache:save", content),
});
