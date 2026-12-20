/**
 * Shared domain types and IPC contract definitions for TiLe Desktop.
 */

export type MailFolder =
  | 'INBOX'
  | 'OFFERS'
  | 'NEWSLETTER'
  | 'SPAM'
  | 'SENT'
  | 'DRAFTS'
  | 'ARCHIVE'
  | 'TRASH';

export const MAIL_FOLDERS: readonly MailFolder[] = [
  'INBOX',
  'OFFERS',
  'NEWSLETTER',
  'SPAM',
  'SENT',
  'DRAFTS',
  'ARCHIVE',
  'TRASH',
] as const;

export type SecurityType = 'SSL_TLS' | 'STARTTLS';

export type ThemeMode = 'SYSTEM' | 'LIGHT' | 'DARK';

export type AppLanguage = 'de' | 'en' | 'sk' | 'es' | 'fr';

export type SwipeAction = 'ARCHIVE' | 'DELETE' | 'MARK_READ' | 'SPAM' | 'STAR';

export type AiTone = 'PROFESSIONAL' | 'FRIENDLY' | 'CONCISE' | 'FORMAL';

export type AiProviderType = 'TILE_PRO_AI' | 'BYOK_OPENROUTER' | 'BYOK_GEMINI' | 'BYOK_OPENAI';

export type SubscriptionTier = 'STANDARD' | 'PLUS' | 'PRO';

export type TileSubscriptionPlanCode =
  | 'FREE'
  | 'PLUS_MONTHLY'
  | 'PLUS_YEARLY'
  | 'PRO_MONTHLY'
  | 'PRO_YEARLY';

export interface TileUserProfile {
  uid: string;
  email: string;
  displayName: string;
  plan: TileSubscriptionPlanCode;
  requestedPlan: TileSubscriptionPlanCode;
  subscriptionStatus: string;
  billingSource: string;
  planExpiresAt: number | null;
  redeemedCouponCode: string | null;
}

export interface WeeklyTokenUsage {
  usedTokens: number;
  limitTokens: number;
  weekKey: string;
}

export interface CouponRedeemResult {
  plan: TileSubscriptionPlanCode;
  message: string;
}

export interface CloudSyncStatus {
  lastSyncedAt: number;
  restoredAccounts: number;
  restoredRules: number;
  restoredCalendars: number;
  direction: 'pushed' | 'pulled' | 'merged' | 'noop';
}

export interface PricingConfig {
  currency: string;
  plusMonthlyPrice: number;
  plusYearlyPrice: number;
  proMonthlyPrice: number;
  proYearlyPrice: number;
  discountActive: boolean;
  discountPercent: number;
  discountLabel: string;
  discountCode: string;
  discountEndsAt: number | null;
  trialDays: number;
}

export type AiLanguageMode = 'AUTO_MAIL' | 'DE' | 'EN';

export type AiOutputLength = 'SHORT' | 'MEDIUM' | 'DETAILED';

export type NotificationPreviewMode = 'FULL' | 'SENDER_SUBJECT' | 'PRIVATE';

export type MailFontOption = 'SANS' | 'SERIF' | 'VERDANA' | 'TAHOMA' | 'TREBUCHET' | 'MONO';

export type ReaderTextScale = 'COMPACT' | 'NORMAL' | 'LARGE' | 'XLARGE';

export type MailTextAlignment = 'LEFT' | 'CENTER' | 'RIGHT';

export type TaskPriority = 'HIGH' | 'MEDIUM' | 'LOW';

export type TaskRecurrence = 'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY';

export type CalendarSourceType = 'CALDAV' | 'ICS_URL';

export type TileTab = 'INBOX' | 'DASHBOARD' | 'CALENDAR' | 'TASKS' | 'DIGEST' | 'CONTACTS' | 'SETTINGS';

export const ACCOUNT_ID_ALL = 'ALL';
export const ACCOUNT_ID_OUTLOOK = 'outlook';

export interface EmailAttachment {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  contentBase64?: string;
}

export interface OutgoingAttachment {
  fileName: string;
  mimeType: string;
  contentBase64: string;
  sizeBytes: number;
}

export interface SmartReplyOption {
  label: string;
  body: string;
}

export interface SmartReplyBundle {
  shouldReply: boolean;
  reason: string;
  replies: SmartReplyOption[];
}

export interface MailAccount {
  id: string;
  email: string;
  displayName: string;
  providerName: string;
  imapHost: string;
  imapPort: number;
  imapSecurity: SecurityType;
  smtpHost: string;
  smtpPort: number;
  smtpSecurity: SecurityType;
  username: string;
  hasPassword: boolean;
  customSignature: string;
  accentColorIndex: number;
  isEnabled: boolean;
  lastSyncTimestamp: number;
  lastSyncError: string | null;
}

export interface MailAccountInput {
  existingId?: string;
  email: string;
  displayName: string;
  providerName: string;
  imapHost: string;
  imapPort: number;
  imapSecurity: SecurityType;
  smtpHost: string;
  smtpPort: number;
  smtpSecurity: SecurityType;
  username: string;
  plainPassword: string;
  customSignature: string;
}

export interface EmailMessage {
  id: string;
  remoteId: string | null;
  accountId: string;
  accountEmail: string;
  imapUid: number | null;
  folder: MailFolder;
  senderName: string;
  senderEmail: string;
  recipients: string;
  cc: string;
  subject: string;
  bodyPreview: string;
  bodyText: string;
  bodyHtml: string | null;
  attachments: EmailAttachment[];
  aiReplySuggestions: SmartReplyBundle | null;
  timestamp: number;
  isRead: boolean;
  isStarred: boolean;
  isEncrypted: boolean;
  hasAttachments: boolean;
  importance: string;
  aiSummary: string | null;
  classificationReason: string | null;
  outlookFolderId: string | null;
  messageId: string | null;
  inReplyTo: string | null;
  referencesHeader: string | null;
  threadId: string;
  listUnsubscribe: string | null;
}

export interface TaskSubtask {
  id: string;
  title: string;
  isDone: boolean;
}

export interface TaskItem {
  id: number;
  title: string;
  description: string;
  dueDate: number | null;
  priority: TaskPriority;
  isCompleted: boolean;
  linkedEmailId: string | null;
  accountId: string | null;
  createdAt: number;
  isAiExtracted: boolean;
  isMyDay: boolean;
  isImportant: boolean;
  listName: string;
  subtasks: TaskSubtask[];
  reminderAt: number | null;
  recurrence: TaskRecurrence;
  linkedEventId: number | null;
}

export interface CalendarEvent {
  id: number;
  remoteId: string | null;
  accountId: string;
  accountEmail: string;
  title: string;
  description: string;
  location: string;
  startMillis: number;
  endMillis: number;
  isAllDay: boolean;
  organizer: string;
  attendeesCsv: string;
  rsvpStatus: string;
  recurrence: TaskRecurrence;
  reminderMinutes: number;
  colorIndex: number;
  linkedEmailId: string | null;
  linkedTaskId: number | null;
  source: 'LOCAL' | 'OUTLOOK' | 'CALDAV' | 'ICS_EMAIL' | 'TASK';
}

export interface CalendarSource {
  id: number;
  name: string;
  type: CalendarSourceType;
  url: string;
  username: string;
  hasPassword: boolean;
  accountEmail: string;
  colorIndex: number;
  isEnabled: boolean;
  lastSyncTimestamp: number;
  lastSyncCount: number;
  lastSyncError: string | null;
}

export interface CalendarSourceInput {
  name: string;
  type: CalendarSourceType;
  url: string;
  username: string;
  password: string;
  accountEmail: string;
  colorIndex: number;
}

export interface CalendarSourceTestResult {
  success: boolean;
  summary: string;
  collectionsFound: number;
  eventsFound: number;
}

export interface AppContact {
  id: number;
  name: string;
  email: string;
  phone: string;
  company: string;
  notes: string;
  isVip: boolean;
  avatarColorIndex: number;
  createdAt: number;
  lastContactedAt: number;
}

export interface EncryptionKey {
  email: string;
  displayName: string;
  publicKeyBase64: string;
  fingerprint: string;
  addedAt: number;
  isVerified: boolean;
}

export interface OwnKeyInfo {
  publicKeyBase64: string;
  fingerprint: string;
}

export interface DailyReport {
  id: number;
  dateLabel: string;
  generatedAt: number;
  totalEmailsCount: number;
  unreadCount: number;
  spamMovedCount: number;
  offersMovedCount: number;
  newsletterMovedCount: number;
  executiveSummary: string;
  actionItems: string[];
  highlights: string[];
}

export interface FilterRule {
  id: number;
  name: string;
  keywordOrDomain: string;
  targetFolder: MailFolder;
  isEnabled: boolean;
  matchCount: number;
  markAsRead: boolean;
  starEmail: boolean;
  mutePush: boolean;
  isBlacklist: boolean;
}

export interface UserSettings {
  onboardingCompleted: boolean;
  isOutlookConnected: boolean;
  outlookEmail: string;
  outlookDisplayName: string;
  outlookSignature: string;
  outlookAccentColorIndex: number;
  outlookClientId: string;
  lastSyncTimestamp: number;

  signatureEnabled: boolean;
  signatureText: string;
  includeSignatureOnReplies: boolean;

  sendAsHtml: boolean;
  defaultFont: MailFontOption;
  defaultFontSizePx: number;
  defaultTextColorHex: string;
  defaultHighlightColorHex: string;
  defaultLineHeight: string;

  autoSortEnabled: boolean;
  autoMoveSpam: boolean;
  autoMoveOffers: boolean;
  autoMoveNewsletter: boolean;
  useAiClassification: boolean;

  encryptByDefault: boolean;
  autoDecryptIncoming: boolean;
  blockRemoteImages: boolean;

  mailPushEnabled: boolean;
  imapIdleEnabled: boolean;
  notificationSoundEnabled: boolean;
  notificationPreviewMode: NotificationPreviewMode;
  notificationInboxOnly: boolean;
  quietHoursEnabled: boolean;
  quietHoursStartHour: number;
  quietHoursEndHour: number;
  vipSendersCsv: string;
  vipBypassQuietHours: boolean;

  syncMaxMessages: number;
  syncAllFolders: boolean;

  dailyReportEnabled: boolean;
  dailyReportHour: number;
  dailyReportMinute: number;
  dailyReportPushNotification: boolean;

  defaultAiTone: AiTone;
  aiAutoProofreadHint: boolean;
  aiProvider: AiProviderType;
  byokBaseUrl: string;
  hasByokApiKey: boolean;
  byokModelName: string;
  aiTemperature: number;
  aiOutputLength: AiOutputLength;
  aiGlobalSystemPrompt: string;
  aiSummaryPrompt: string;
  aiReplyPrompt: string;
  aiTaskPrompt: string;
  aiDigestPrompt: string;
  aiAutoExtractTasks: boolean;
  aiLanguageMode: AiLanguageMode;
  weeklyAiTokensUsed: number;
  weeklyAiTokensWeekKey: string;

  appLanguage: AppLanguage;
  themeMode: ThemeMode;
  syncIntervalMinutes: number;
  readerTextScale: ReaderTextScale;
  compactListDensity: boolean;
  showSenderAvatars: boolean;
  conversationThreadsEnabled: boolean;
  undoSendDelaySeconds: number;
  markAsReadOnOpen: boolean;
  confirmBeforeDelete: boolean;
  confirmBeforeSend: boolean;
  swipeLeftAction: SwipeAction;
  swipeRightAction: SwipeAction;
  debugModeEnabled: boolean;
}

export interface ComposeDraftState {
  fromAccountId: string;
  to: string;
  cc: string;
  subject: string;
  body: string;
  encryptEnabled: boolean;
  includeSignature: boolean;
  activeSignatureText: string;
  selectedSignatureKey: string;
  isHtmlMode: boolean;
  fontOption: MailFontOption;
  fontSizePx: number;
  textColorHex: string;
  highlightColorHex: string;
  alignment: MailTextAlignment;
  lineHeight: string;
  attachments: OutgoingAttachment[];
  replyContext: string | null;
  existingDraftId: string | null;
}

export interface SenderAccountOption {
  id: string;
  email: string;
  displayName: string;
  providerLabel: string;
  customSignature: string;
}

export interface ImapTestResult {
  success: boolean;
  folderCount: number;
  inboxCount: number;
  summary: string;
}

export interface DraftResult {
  subject: string;
  body: string;
}

export interface ProofreadIssue {
  original: string;
  correction: string;
  explanation: string;
}

export interface EmailReviewResult {
  correctedSubject: string;
  correctedBody: string;
  toneAssessment: string;
  clarityScore: number;
  issues: ProofreadIssue[];
  suggestions: string[];
}

export interface ExtractedTaskItem {
  title: string;
  description: string;
  dueDateMillis: number | null;
  priority: TaskPriority;
}

export interface ScannedAccountCredentials {
  email: string;
  displayName: string;
  username: string;
  password: string;
  imapHost: string;
  imapPort: number;
  smtpHost: string;
  smtpPort: number;
  notes: string;
}

export interface OpenRouterModelInfo {
  id: string;
  name: string;
  contextLength: number;
}

export interface DebugEventEntry {
  id: string;
  timestamp: number;
  category: 'INFO' | 'MAIL' | 'SYNC' | 'CALENDAR' | 'AI' | 'CRYPTO' | 'ERROR';
  tag: string;
  message: string;
}

export interface SystemInfoSnapshot {
  appName: string;
  appId: string;
  version: string;
  platform: string;
  arch: string;
  osRelease: string;
  desktopEnv: string;
  sessionType: string;
  electronVersion: string;
  nodeVersion: string;
  safeStorageAvailable: boolean;
  accountCount: number;
  emailCount: number;
  calendarEventCount: number;
  taskCount: number;
}

export interface SyncOutcome {
  syncedAccounts: number;
  failedAccounts: number;
  fetchedMessages: number;
  autoSortedCount: number;
  newlyArrivedUnreadCount: number;
  errors: string[];
}

export interface AppBootstrapData {
  settings: UserSettings;
  accounts: MailAccount[];
  emails: EmailMessage[];
  tasks: TaskItem[];
  calendarEvents: CalendarEvent[];
  calendarSources: CalendarSource[];
  contacts: AppContact[];
  trustedKeys: EncryptionKey[];
  ownKeyInfo: OwnKeyInfo;
  dailyReports: DailyReport[];
  filterRules: FilterRule[];
  debugEvents: DebugEventEntry[];
  systemInfo: SystemInfoSnapshot;
  systemDarkMode: boolean;
  userProfile: TileUserProfile | null;
  subscriptionTier: SubscriptionTier;
  hasPlusAccess: boolean;
  hasProAccess: boolean;
  firebaseConfigured: boolean;
  googleAuthConfigured: boolean;
  weeklyTokenUsage: WeeklyTokenUsage;
  cloudSyncLastAt: number;
  pricingConfig: PricingConfig;
}
