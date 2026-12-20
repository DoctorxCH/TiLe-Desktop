import type {
  AiProviderType,
  AiTone,
  AppBootstrapData,
  AppContact,
  CalendarEvent,
  CalendarSourceInput,
  CalendarSourceTestResult,
  CalendarSourceType,
  CloudSyncStatus,
  CouponRedeemResult,
  DraftResult,
  EmailAttachment,
  EmailMessage,
  EmailReviewResult,
  ExtractedTaskItem,
  ImapTestResult,
  MailAccountInput,
  MailFolder,
  OpenRouterModelInfo,
  OutgoingAttachment,
  ScannedAccountCredentials,
  SecurityType,
  SmartReplyBundle,
  SyncOutcome,
  TaskItem,
  TileSubscriptionPlanCode,
  UserSettings,
} from './types';

export interface TileDesktopApi {
  bootstrap: () => Promise<AppBootstrapData>;
  getAssetUrl: (relativeAssetPath: string) => Promise<string>;
  getLocales: () => Promise<Record<string, Record<string, string>>>;
  updateSettings: (partial: Partial<UserSettings>) => Promise<UserSettings>;
  openExternal: (url: string) => Promise<void>;
  copyText: (text: string) => Promise<void>;

  // Mail accounts & sync
  testImapConnection: (params: {
    existingAccountId?: string;
    host: string;
    port: number;
    security: SecurityType;
    username: string;
    password: string;
  }) => Promise<ImapTestResult>;
  saveImapAccount: (input: MailAccountInput) => Promise<AppBootstrapData>;
  toggleImapAccount: (accountId: string, enabled: boolean) => Promise<AppBootstrapData>;
  updateAccountColor: (accountId: string, colorIndex: number) => Promise<AppBootstrapData>;
  updateAccountSignature: (accountId: string, signature: string) => Promise<AppBootstrapData>;
  deleteImapAccount: (accountId: string) => Promise<AppBootstrapData>;

  connectOutlook: (clientIdOverride?: string) => Promise<AppBootstrapData>;
  disconnectOutlook: () => Promise<AppBootstrapData>;

  syncAllAccounts: (olderOffset?: number) => Promise<{ outcome: SyncOutcome; data: AppBootstrapData }>;
  syncSingleAccount: (accountId: string) => Promise<{ outcome: SyncOutcome; data: AppBootstrapData }>;
  runAutoSort: () => Promise<{ movedCount: number; data: AppBootstrapData }>;

  // Emails & Compose
  markEmailRead: (ids: string[], isRead: boolean) => Promise<AppBootstrapData>;
  toggleEmailStar: (id: string) => Promise<AppBootstrapData>;
  moveEmailsToFolder: (ids: string[], folder: MailFolder) => Promise<AppBootstrapData>;
  deleteEmails: (ids: string[]) => Promise<AppBootstrapData>;
  blockSender: (email: EmailMessage) => Promise<AppBootstrapData>;
  fetchOutlookAttachments: (emailId: string) => Promise<EmailAttachment[]>;
  saveAttachmentDialog: (att: EmailAttachment) => Promise<boolean>;
  pickAttachmentsDialog: () => Promise<OutgoingAttachment[]>;
  saveDraft: (draft: {
    existingDraftId: string | null;
    accountId: string;
    to: string;
    cc: string;
    subject: string;
    body: string;
    isEncrypted: boolean;
  }) => Promise<AppBootstrapData>;
  sendEmail: (params: {
    existingDraftId: string | null;
    accountId: string;
    toList: string[];
    ccList: string[];
    subject: string;
    plainBody: string;
    htmlBody: string | null;
    encryptEnabled: boolean;
    attachments: OutgoingAttachment[];
  }) => Promise<{ sentVia: string; data: AppBootstrapData }>;

  // Tasks
  upsertTask: (task: Omit<TaskItem, 'id'> & { id?: number }) => Promise<AppBootstrapData>;
  deleteTask: (id: number) => Promise<AppBootstrapData>;

  // Calendar
  upsertCalendarEvent: (
    event: Omit<CalendarEvent, 'id'> & { id?: number },
    pushToOutlook: boolean
  ) => Promise<AppBootstrapData>;
  deleteCalendarEvent: (id: number) => Promise<AppBootstrapData>;
  testCalendarSource: (params: {
    type: CalendarSourceType;
    url: string;
    username: string;
    password: string;
  }) => Promise<CalendarSourceTestResult>;
  addCalendarSource: (input: CalendarSourceInput) => Promise<AppBootstrapData>;
  toggleCalendarSource: (id: number, enabled: boolean) => Promise<AppBootstrapData>;
  syncCalendarAll: () => Promise<{ importedCount: number; errors: string[]; data: AppBootstrapData }>;
  deleteCalendarSource: (id: number) => Promise<AppBootstrapData>;

  // Contacts
  upsertContact: (contact: Omit<AppContact, 'id'> & { id?: number }) => Promise<AppBootstrapData>;
  toggleContactVip: (id: number) => Promise<AppBootstrapData>;
  deleteContact: (id: number) => Promise<AppBootstrapData>;
  importVCardDialog: () => Promise<{ imported: number; data: AppBootstrapData }>;
  exportVCardDialog: () => Promise<boolean>;

  // Encryption & Filter Rules
  decryptEmail: (emailId: string) => Promise<string>;
  addTrustedKey: (params: {
    email: string;
    displayName: string;
    publicKeyBase64: string;
  }) => Promise<AppBootstrapData>;
  saveOwnKeyAsSelfRecipient: () => Promise<AppBootstrapData>;
  deleteTrustedKey: (email: string) => Promise<AppBootstrapData>;
  addFilterRule: (params: {
    name: string;
    keywordOrDomain: string;
    targetFolder: MailFolder;
    markAsRead: boolean;
    starEmail: boolean;
    mutePush: boolean;
  }) => Promise<AppBootstrapData>;
  toggleFilterRule: (id: number, enabled: boolean) => Promise<AppBootstrapData>;
  deleteFilterRule: (id: number) => Promise<AppBootstrapData>;

  // AI & Digest
  saveByokConfig: (params: {
    provider: AiProviderType;
    baseUrl: string;
    plainApiKey: string;
    modelName: string;
  }) => Promise<AppBootstrapData>;
  testByokConnection: (params: {
    provider: AiProviderType;
    baseUrl: string;
    plainApiKey: string;
    modelName: string;
  }) => Promise<string>;
  fetchOpenRouterModels: (baseUrl: string, plainApiKey: string) => Promise<OpenRouterModelInfo[]>;
  aiSummarizeEmail: (emailId: string, bodyOverride?: string) => Promise<{ summary: string; data: AppBootstrapData }>;
  aiSmartReplies: (emailId: string) => Promise<{ bundle: SmartReplyBundle; data: AppBootstrapData }>;
  aiDraftEmail: (params: {
    instruction: string;
    recipient: string;
    tone: AiTone;
    replyContext: string | null;
  }) => Promise<DraftResult>;
  aiReviewEmail: (subject: string, body: string) => Promise<EmailReviewResult>;
  aiExtractTasks: (emailId: string) => Promise<{ tasks: ExtractedTaskItem[]; data: AppBootstrapData }>;
  aiScanCredentialsImage: () => Promise<ScannedAccountCredentials | null>;
  aiScanCredentialsFromDataUrl: (dataUrl: string) => Promise<ScannedAccountCredentials>;
  generateDailyReport: () => Promise<AppBootstrapData>;
  deleteDailyReport: (id: number) => Promise<AppBootstrapData>;

  // Notifications & Diagnostics
  sendTestNotification: () => Promise<boolean>;
  buildDiagnosticsReport: () => Promise<string>;
  clearDiagnostics: () => Promise<AppBootstrapData>;

  // TiLe Account, Auth, Subscriptions & Coupons
  authSignInEmail: (email: string, password: string) => Promise<AppBootstrapData>;
  authSignUpEmail: (email: string, password: string, displayName: string) => Promise<AppBootstrapData>;
  authSignInGoogle: () => Promise<AppBootstrapData>;
  authSignOut: () => Promise<AppBootstrapData>;
  authRefreshProfile: () => Promise<AppBootstrapData>;
  redeemCoupon: (code: string) => Promise<{ result: CouponRedeemResult; data: AppBootstrapData }>;
  requestPlanChange: (planCode: TileSubscriptionPlanCode) => Promise<AppBootstrapData>;
  cloudSyncNow: () => Promise<{ status: CloudSyncStatus; data: AppBootstrapData }>;

  // Main -> Renderer push events
  onDataUpdated: (cb: (data: AppBootstrapData) => void) => () => void;
  onOpenEmailRequested: (cb: (emailId: string) => void) => () => void;
  onComposeMailtoRequested: (
    cb: (payload: { to: string; cc?: string; subject?: string; body?: string }) => void
  ) => () => void;
  onQuickActionRequested: (cb: (action: 'compose' | 'sync' | 'settings' | 'command_palette') => void) => () => void;
}
