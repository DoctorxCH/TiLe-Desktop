import { contextBridge, ipcRenderer } from 'electron';
import type { TileDesktopApi } from '../shared/ipc';
import type { AppBootstrapData } from '../shared/types';

const api: TileDesktopApi = {
  bootstrap: () => ipcRenderer.invoke('tile:bootstrap'),
  getAssetUrl: (rel) => ipcRenderer.invoke('tile:getAssetUrl', rel),
  getLocales: () => ipcRenderer.invoke('tile:getLocales'),
  updateSettings: (partial) => ipcRenderer.invoke('tile:updateSettings', partial),
  openExternal: (url) => ipcRenderer.invoke('tile:openExternal', url),
  copyText: (text) => ipcRenderer.invoke('tile:copyText', text),

  testImapConnection: (p) => ipcRenderer.invoke('tile:testImapConnection', p),
  saveImapAccount: (input) => ipcRenderer.invoke('tile:saveImapAccount', input),
  toggleImapAccount: (id, enabled) => ipcRenderer.invoke('tile:toggleImapAccount', id, enabled),
  updateAccountColor: (id, idx) => ipcRenderer.invoke('tile:updateAccountColor', id, idx),
  updateAccountSignature: (id, sig) => ipcRenderer.invoke('tile:updateAccountSignature', id, sig),
  deleteImapAccount: (id) => ipcRenderer.invoke('tile:deleteImapAccount', id),

  connectOutlook: (cid) => ipcRenderer.invoke('tile:connectOutlook', cid),
  disconnectOutlook: () => ipcRenderer.invoke('tile:disconnectOutlook'),

  syncAllAccounts: (offset) => ipcRenderer.invoke('tile:syncAllAccounts', offset),
  syncSingleAccount: (id) => ipcRenderer.invoke('tile:syncSingleAccount', id),
  runAutoSort: () => ipcRenderer.invoke('tile:runAutoSort'),

  markEmailRead: (ids, isRead) => ipcRenderer.invoke('tile:markEmailRead', ids, isRead),
  toggleEmailStar: (id) => ipcRenderer.invoke('tile:toggleEmailStar', id),
  moveEmailsToFolder: (ids, folder) => ipcRenderer.invoke('tile:moveEmailsToFolder', ids, folder),
  deleteEmails: (ids) => ipcRenderer.invoke('tile:deleteEmails', ids),
  blockSender: (email) => ipcRenderer.invoke('tile:blockSender', email),
  fetchOutlookAttachments: (id) => ipcRenderer.invoke('tile:fetchOutlookAttachments', id),
  saveAttachmentDialog: (att) => ipcRenderer.invoke('tile:saveAttachmentDialog', att),
  pickAttachmentsDialog: () => ipcRenderer.invoke('tile:pickAttachmentsDialog'),
  saveDraft: (d) => ipcRenderer.invoke('tile:saveDraft', d),
  sendEmail: (p) => ipcRenderer.invoke('tile:sendEmail', p),

  upsertTask: (t) => ipcRenderer.invoke('tile:upsertTask', t),
  deleteTask: (id) => ipcRenderer.invoke('tile:deleteTask', id),

  upsertCalendarEvent: (ev, push) => ipcRenderer.invoke('tile:upsertCalendarEvent', ev, push),
  deleteCalendarEvent: (id) => ipcRenderer.invoke('tile:deleteCalendarEvent', id),
  testCalendarSource: (p) => ipcRenderer.invoke('tile:testCalendarSource', p),
  addCalendarSource: (input) => ipcRenderer.invoke('tile:addCalendarSource', input),
  toggleCalendarSource: (id, enabled) => ipcRenderer.invoke('tile:toggleCalendarSource', id, enabled),
  syncCalendarAll: () => ipcRenderer.invoke('tile:syncCalendarAll'),
  deleteCalendarSource: (id) => ipcRenderer.invoke('tile:deleteCalendarSource', id),

  upsertContact: (c) => ipcRenderer.invoke('tile:upsertContact', c),
  toggleContactVip: (id) => ipcRenderer.invoke('tile:toggleContactVip', id),
  deleteContact: (id) => ipcRenderer.invoke('tile:deleteContact', id),
  importVCardDialog: () => ipcRenderer.invoke('tile:importVCardDialog'),
  exportVCardDialog: () => ipcRenderer.invoke('tile:exportVCardDialog'),

  decryptEmail: (id) => ipcRenderer.invoke('tile:decryptEmail', id),
  addTrustedKey: (p) => ipcRenderer.invoke('tile:addTrustedKey', p),
  saveOwnKeyAsSelfRecipient: () => ipcRenderer.invoke('tile:saveOwnKeyAsSelfRecipient'),
  deleteTrustedKey: (email) => ipcRenderer.invoke('tile:deleteTrustedKey', email),
  addFilterRule: (p) => ipcRenderer.invoke('tile:addFilterRule', p),
  toggleFilterRule: (id, enabled) => ipcRenderer.invoke('tile:toggleFilterRule', id, enabled),
  deleteFilterRule: (id) => ipcRenderer.invoke('tile:deleteFilterRule', id),

  saveByokConfig: (p) => ipcRenderer.invoke('tile:saveByokConfig', p),
  testByokConnection: (p) => ipcRenderer.invoke('tile:testByokConnection', p),
  fetchOpenRouterModels: (url, key) => ipcRenderer.invoke('tile:fetchOpenRouterModels', url, key),
  aiSummarizeEmail: (id, body) => ipcRenderer.invoke('tile:aiSummarizeEmail', id, body),
  aiSmartReplies: (id) => ipcRenderer.invoke('tile:aiSmartReplies', id),
  aiDraftEmail: (p) => ipcRenderer.invoke('tile:aiDraftEmail', p),
  aiReviewEmail: (s, b) => ipcRenderer.invoke('tile:aiReviewEmail', s, b),
  aiExtractTasks: (id) => ipcRenderer.invoke('tile:aiExtractTasks', id),
  aiScanCredentialsImage: () => ipcRenderer.invoke('tile:aiScanCredentialsImage'),
  aiScanCredentialsFromDataUrl: (url) => ipcRenderer.invoke('tile:aiScanCredentialsFromDataUrl', url),
  generateDailyReport: () => ipcRenderer.invoke('tile:generateDailyReport'),
  deleteDailyReport: (id) => ipcRenderer.invoke('tile:deleteDailyReport', id),

  sendTestNotification: () => ipcRenderer.invoke('tile:sendTestNotification'),
  buildDiagnosticsReport: () => ipcRenderer.invoke('tile:buildDiagnosticsReport'),
  clearDiagnostics: () => ipcRenderer.invoke('tile:clearDiagnostics'),

  authSignInEmail: (email, password) =>
    ipcRenderer.invoke('tile:authSignInEmail', email, password),
  authSignUpEmail: (email, password, displayName) =>
    ipcRenderer.invoke('tile:authSignUpEmail', email, password, displayName),
  authSignInGoogle: () => ipcRenderer.invoke('tile:authSignInGoogle'),
  authSignOut: () => ipcRenderer.invoke('tile:authSignOut'),
  authRefreshProfile: () => ipcRenderer.invoke('tile:authRefreshProfile'),
  redeemCoupon: (code) => ipcRenderer.invoke('tile:redeemCoupon', code),
  requestPlanChange: (planCode) => ipcRenderer.invoke('tile:requestPlanChange', planCode),
  cloudSyncNow: () => ipcRenderer.invoke('tile:cloudSyncNow'),

  onDataUpdated: (cb) => {
    const listener = (_evt: Electron.IpcRendererEvent, data: AppBootstrapData) => cb(data);
    ipcRenderer.on('tile:data-updated', listener);
    return () => ipcRenderer.removeListener('tile:data-updated', listener);
  },
  onOpenEmailRequested: (cb) => {
    const listener = (_evt: Electron.IpcRendererEvent, emailId: string) => cb(emailId);
    ipcRenderer.on('tile:open-email', listener);
    return () => ipcRenderer.removeListener('tile:open-email', listener);
  },
  onComposeMailtoRequested: (cb) => {
    const listener = (
      _evt: Electron.IpcRendererEvent,
      payload: { to: string; cc?: string; subject?: string; body?: string }
    ) => cb(payload);
    ipcRenderer.on('tile:compose-mailto', listener);
    return () => ipcRenderer.removeListener('tile:compose-mailto', listener);
  },
  onQuickActionRequested: (cb) => {
    const listener = (
      _evt: Electron.IpcRendererEvent,
      action: 'compose' | 'sync' | 'settings' | 'command_palette'
    ) => cb(action);
    ipcRenderer.on('tile:quick-action', listener);
    return () => ipcRenderer.removeListener('tile:quick-action', listener);
  },
};

contextBridge.exposeInMainWorld('tileApi', api);
