import {
  AI_OUTPUT_MAX_TOKENS,
  DEFAULT_AI_PROMPTS,
  DEFAULT_TILE_PRO_MODEL,
  getCurrentIsoWeekKey,
  PRO_WEEKLY_TOKEN_LIMIT,
  TILE_PRO_MODELS,
} from '../shared/defaults';
import type {
  AiProviderType,
  AiTone,
  DraftResult,
  EmailMessage,
  EmailReviewResult,
  ExtractedTaskItem,
  MailFolder,
  OpenRouterModelInfo,
  ScannedAccountCredentials,
  SmartReplyBundle,
  TaskPriority,
  UserSettings,
  WeeklyTokenUsage,
} from '../shared/types';
import type { CryptoManager } from './cryptoManager';
import type { TileDatabase } from './database';
import { diagnostics } from './diagnostics';
import type { FirebaseAuthService } from './firebaseAuthService';

const DEFAULT_TILE_PRO_AI_ENDPOINT =
  'https://europe-west6-gen-lang-client-0825672008.cloudfunctions.net/tileProAi';

const NO_REPLY_SENDER_PATTERNS = [
  'noreply',
  'no-reply',
  'no_reply',
  'donotreply',
  'do-not-reply',
  'mailer-daemon',
  'postmaster@',
  'bounce@',
  'notifications@',
  'newsletter@',
  'automated@',
  'system@',
];

function cleanJsonWrapper(raw: string, expectJson: boolean): string {
  // Strip DeepSeek / reasoning model <think>...</think> blocks
  const withoutThink = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  if (!expectJson) return withoutThink;

  const unfenced = withoutThink
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  // Extract outermost JSON object or array if model added prose around it
  const firstObj = unfenced.indexOf('{');
  const lastObj = unfenced.lastIndexOf('}');
  const firstArr = unfenced.indexOf('[');
  const lastArr = unfenced.lastIndexOf(']');

  if (firstObj !== -1 && lastObj > firstObj && (firstArr === -1 || firstObj < firstArr)) {
    return unfenced.slice(firstObj, lastObj + 1);
  }
  if (firstArr !== -1 && lastArr > firstArr) {
    return unfenced.slice(firstArr, lastArr + 1);
  }
  return unfenced;
}

function buildSystemInstruction(settings: UserSettings, forDigest = false): string {
  const langRule = forDigest
    ? settings.aiLanguageMode === 'AUTO_MAIL'
      ? `LANGUAGE RULE: Write this report in ${settings.appLanguage === 'de' ? 'German' : 'English'} (or the dominant language of the emails if clearly uniform).`
      : `LANGUAGE RULE: Respond in ${settings.aiLanguageMode === 'DE' ? 'German' : 'English'}.`
    : settings.aiLanguageMode === 'AUTO_MAIL'
      ? 'LANGUAGE RULE: Always write in the exact same language as the underlying email.'
      : `LANGUAGE RULE: Always write in ${settings.aiLanguageMode === 'DE' ? 'German' : 'English'}.`;

  return `${(settings.aiGlobalSystemPrompt || DEFAULT_AI_PROMPTS.GLOBAL_SYSTEM_PROMPT).trim()}\n\n${langRule}`;
}

export class AiService {
  private readonly db: TileDatabase;
  private readonly crypto: CryptoManager;
  private auth: FirebaseAuthService | null = null;

  constructor(db: TileDatabase, crypto: CryptoManager, auth?: FirebaseAuthService) {
    this.db = db;
    this.crypto = crypto;
    this.auth = auth ?? null;
  }

  setAuthService(auth: FirebaseAuthService): void {
    this.auth = auth;
  }

  private getDecryptedApiKey(overridePlain?: string): string {
    if (overridePlain?.trim()) return overridePlain.trim();
    const enc = this.db.getKv('byok_enc_api_key');
    if (!enc) return '';
    return this.crypto.unprotectLocalSecret(enc);
  }

  saveByokConfig(params: {
    provider: AiProviderType;
    baseUrl: string;
    plainApiKey: string;
    modelName: string;
  }): UserSettings {
    const s = this.db.getSettings();
    if (params.plainApiKey.trim()) {
      const protectedKey = this.crypto.protectLocalSecret(params.plainApiKey.trim());
      this.db.setKv('byok_enc_api_key', protectedKey);
    }
    const defaultBase =
      params.provider === 'BYOK_OPENROUTER'
        ? 'https://openrouter.ai/api/v1'
        : params.provider === 'BYOK_GEMINI'
          ? 'https://generativelanguage.googleapis.com/v1beta'
          : 'https://api.openai.com/v1';

    const defaultModel =
      params.provider === 'BYOK_OPENROUTER'
        ? 'openrouter/auto'
        : params.provider === 'BYOK_GEMINI'
          ? 'gemini-2.5-flash'
          : 'gpt-4o-mini';

    return this.db.saveSettings({
      ...s,
      aiProvider: params.provider,
      byokBaseUrl: params.baseUrl.trim() || defaultBase,
      byokModelName: params.modelName.trim() || defaultModel,
    });
  }

  getWeeklyTokenUsage(): WeeklyTokenUsage {
    const s = this.db.getSettings();
    const weekKey = getCurrentIsoWeekKey();
    const usedTokens = s.weeklyAiTokensWeekKey === weekKey ? s.weeklyAiTokensUsed : 0;
    return {
      usedTokens,
      limitTokens: PRO_WEEKLY_TOKEN_LIMIT,
      weekKey,
    };
  }

  private recordProTokens(totalTokens: number): void {
    if (totalTokens <= 0) return;
    const s = this.db.getSettings();
    const weekKey = getCurrentIsoWeekKey();
    const prev = s.weeklyAiTokensWeekKey === weekKey ? s.weeklyAiTokensUsed : 0;
    this.db.saveSettings({
      ...s,
      weeklyAiTokensWeekKey: weekKey,
      weeklyAiTokensUsed: prev + totalTokens,
    });
  }

  private async callAi(params: {
    settings?: UserSettings;
    apiKeyOverride?: string;
    systemInstruction: string;
    userPrompt: string;
    expectJson: boolean;
    imageBase64?: string;
    imageMimeType?: string;
  }): Promise<string> {
    const settings = params.settings ?? this.db.getSettings();
    const hasLocalByokKey = Boolean(this.getDecryptedApiKey(params.apiKeyOverride));
    const isProUser = Boolean(
      this.auth?.getCachedProfile()?.plan?.startsWith('PRO')
    );
    const useManagedProAi =
      settings.aiProvider === 'TILE_PRO_AI' || (!hasLocalByokKey && isProUser);

    if (useManagedProAi) {
      const usage = this.getWeeklyTokenUsage();
      if (usage.usedTokens >= usage.limitTokens) {
        throw new Error(
          `Wöchentliches TiLe Pro KI-Limit erreicht (${usage.usedTokens.toLocaleString('de-CH')} / ${usage.limitTokens.toLocaleString('de-CH')} Tokens). Nächste Woche wird es automatisch zurückgesetzt.`
        );
      }

      // Preferred & secure path: call server-side Firebase Cloud Function (`tileProAi`)
      // where the OpenRouter API key lives strictly in Firebase Secret Manager.
      if (this.auth) {
        const endpoint =
          process.env.TILE_PRO_AI_ENDPOINT?.trim() || DEFAULT_TILE_PRO_AI_ENDPOINT;
        const { idToken } = await this.auth.getAuthContext();
        const maxTokens = AI_OUTPUT_MAX_TOKENS[settings.aiOutputLength];
        const temperature = Math.max(0, Math.min(2, settings.aiTemperature));
        const requestedModel = settings.byokModelName?.trim() || '';
        const model = TILE_PRO_MODELS.some((m) => m.modelId === requestedModel)
          ? requestedModel
          : DEFAULT_TILE_PRO_MODEL;

        const resp = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            systemInstruction: params.systemInstruction,
            userPrompt: params.userPrompt,
            expectJson: params.expectJson,
            temperature,
            maxTokens,
            model,
            imageBase64: params.imageBase64 || undefined,
            imageMimeType: params.imageMimeType || undefined,
          }),
        });
        const rawBody = await resp.text();
        let parsed: {
          ok?: boolean;
          content?: string;
          error?: string;
          weeklyUsedTokens?: number;
          weekKey?: string;
          totalTokens?: number;
        } = {};
        try {
          parsed = JSON.parse(rawBody) as typeof parsed;
        } catch {
          // ignore
        }
        if (!resp.ok || !parsed.ok) {
          throw new Error(parsed.error || `TiLe Pro KI-API Fehler (HTTP ${resp.status})`);
        }
        if (typeof parsed.weeklyUsedTokens === 'number' && parsed.weekKey) {
          const cur = this.db.getSettings();
          this.db.saveSettings({
            ...cur,
            weeklyAiTokensWeekKey: parsed.weekKey,
            weeklyAiTokensUsed: parsed.weeklyUsedTokens,
          });
        } else if (typeof parsed.totalTokens === 'number') {
          this.recordProTokens(parsed.totalTokens);
        }
        return cleanJsonWrapper(parsed.content || '', params.expectJson);
      }
    }

    const apiKey = useManagedProAi
      ? process.env.TILE_PRO_AI_API_KEY?.trim() || ''
      : this.getDecryptedApiKey(params.apiKeyOverride);
    const baseUrl = useManagedProAi
      ? process.env.TILE_PRO_AI_BASE_URL?.trim() || 'https://openrouter.ai/api/v1'
      : settings.byokBaseUrl.trim();
    const isLocalOllama = !useManagedProAi && /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/i.test(baseUrl);

    if (!apiKey && !isLocalOllama) {
      throw new Error(
        useManagedProAi
          ? 'TiLe Pro KI-API ist lokal nicht konfiguriert (TILE_PRO_AI_API_KEY fehlt in .env). Nutze alternativ OpenRouter mit eigenem API-Key.'
          : 'Bitte hinterlege zuerst deinen KI API-Key unter Einstellungen → KI & Prompts.'
      );
    }

    const maxTokens = AI_OUTPUT_MAX_TOKENS[settings.aiOutputLength];
    const temperature = Math.max(0, Math.min(2, settings.aiTemperature));

    if (settings.aiProvider === 'BYOK_GEMINI') {
      const model = settings.byokModelName.trim() || 'gemini-2.5-flash';
      const base = baseUrl.startsWith('https://generativelanguage.googleapis.com')
        ? baseUrl.replace(/\/+$/, '')
        : 'https://generativelanguage.googleapis.com/v1beta';
      const url = `${base}/models/${encodeURIComponent(model)}:generateContent`;

      const parts: Array<Record<string, unknown>> = [{ text: params.userPrompt }];
      if (params.imageBase64) {
        parts.push({
          inlineData: {
            mimeType: params.imageMimeType || 'image/png',
            data: params.imageBase64,
          },
        });
      }

      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: params.systemInstruction }] },
          contents: [{ role: 'user', parts }],
          generationConfig: {
            temperature,
            maxOutputTokens: maxTokens,
            ...(params.expectJson ? { responseMimeType: 'application/json' } : {}),
          },
        }),
      });

      const rawBody = await resp.text();
      if (!resp.ok) {
        let msg = `HTTP ${resp.status}`;
        try {
          const parsedErr = JSON.parse(rawBody) as { error?: { message?: string } };
          if (parsedErr.error?.message) msg = parsedErr.error.message;
        } catch {
          // keep HTTP status
        }
        throw new Error(`Gemini API error: ${msg}`);
      }
      const root = JSON.parse(rawBody) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = (root.candidates?.[0]?.content?.parts ?? [])
        .map((p) => p.text ?? '')
        .join('');
      return cleanJsonWrapper(text, params.expectJson);
    }

    const defaultBase =
      settings.aiProvider === 'BYOK_OPENROUTER'
        ? 'https://openrouter.ai/api/v1'
        : 'https://api.openai.com/v1';
    const resolvedBase = (baseUrl || defaultBase).replace(/\/+$/, '');
    const url = resolvedBase.endsWith('/chat/completions')
      ? resolvedBase
      : `${resolvedBase}/chat/completions`;
    const model = useManagedProAi
      ? process.env.TILE_PRO_AI_MODEL?.trim() || 'google/gemini-2.5-flash'
      : settings.byokModelName.trim() ||
        (settings.aiProvider === 'BYOK_OPENROUTER' ? 'openrouter/auto' : 'gpt-4o-mini');

    const userContent: unknown = params.imageBase64
      ? [
          { type: 'text', text: params.userPrompt },
          {
            type: 'image_url',
            image_url: {
              url: `data:${params.imageMimeType || 'image/png'};base64,${params.imageBase64}`,
            },
          },
        ]
      : params.userPrompt;

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    if (settings.aiProvider === 'BYOK_OPENROUTER' || resolvedBase.includes('openrouter.ai')) {
      headers['HTTP-Referer'] = 'https://github.com/DoctorxCH/TiLe-Desktop';
      headers['X-Title'] = 'TiLe Desktop';
    }

    const resp = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: params.systemInstruction },
          { role: 'user', content: userContent },
        ],
        temperature,
        max_tokens: maxTokens,
        ...(params.expectJson ? { response_format: { type: 'json_object' } } : {}),
      }),
    });
    const rawBody = await resp.text();
    if (!resp.ok) {
      let msg = `HTTP ${resp.status}`;
      try {
        const parsedErr = JSON.parse(rawBody) as { error?: { message?: string } };
        if (parsedErr.error?.message) msg = parsedErr.error.message;
      } catch {
        // keep HTTP status
      }
      throw new Error(`AI API error: ${msg}`);
    }
    const root = JSON.parse(rawBody) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
    };
    const content = root.choices?.[0]?.message?.content ?? '';
    if (useManagedProAi) {
      const reported =
        Number(root.usage?.total_tokens ?? 0) ||
        Number(root.usage?.prompt_tokens ?? 0) + Number(root.usage?.completion_tokens ?? 0);
      const estimated =
        reported > 0
          ? reported
          : Math.ceil((params.systemInstruction.length + params.userPrompt.length + content.length) / 4);
      this.recordProTokens(estimated);
    }
    return cleanJsonWrapper(content, params.expectJson);
  }

  async testConnection(params: {
    provider: AiProviderType;
    baseUrl: string;
    plainApiKey: string;
    modelName: string;
  }): Promise<string> {
    const base = this.db.getSettings();
    const overrideSettings: UserSettings = {
      ...base,
      aiProvider: params.provider,
      byokBaseUrl: params.baseUrl,
      byokModelName: params.modelName,
      aiOutputLength: 'SHORT',
    };
    const reply = await this.callAi({
      settings: overrideSettings,
      apiKeyOverride: params.plainApiKey,
      systemInstruction: `Reply in ${base.appLanguage === 'de' ? 'German' : 'English'} in one concise sentence.`,
      userPrompt: 'Confirm briefly that the AI connection to TiLe Desktop is active.',
      expectJson: false,
    });
    diagnostics.record('AI', 'TestConnection', `Tested ${params.provider} (${params.modelName})`);
    return reply || 'Connection succeeded.';
  }

  async fetchOpenRouterModels(baseUrl: string, plainApiKey: string): Promise<OpenRouterModelInfo[]> {
    const base = (baseUrl.trim() || 'https://openrouter.ai/api/v1').replace(/\/+$/, '');
    const url = base.endsWith('/models') ? base : `${base}/models`;
    const apiKey = this.getDecryptedApiKey(plainApiKey);
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

    const resp = await fetch(url, { headers });
    if (!resp.ok) throw new Error(`Failed to fetch models (HTTP ${resp.status}).`);
    const root = (await resp.json()) as {
      data?: Array<{ id?: string; name?: string; context_length?: number }>;
    };
    return (root.data ?? [])
      .filter((m) => Boolean(m.id?.trim()))
      .map((m) => ({
        id: m.id!.trim(),
        name: m.name?.trim() || m.id!.trim(),
        contextLength: Number(m.context_length ?? 0),
      }))
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  isLikelyReplyable(email: EmailMessage): boolean {
    if (
      email.folder === 'SPAM' ||
      email.folder === 'OFFERS' ||
      email.folder === 'NEWSLETTER' ||
      email.folder === 'SENT' ||
      email.folder === 'DRAFTS' ||
      email.folder === 'TRASH'
    ) {
      return false;
    }
    const addr = email.senderEmail.toLowerCase();
    if (!addr || !addr.includes('@')) return false;
    return !NO_REPLY_SENDER_PATTERNS.some((p) => addr.includes(p));
  }

  async summarizeEmail(email: EmailMessage, bodyOverride?: string): Promise<string> {
    const settings = this.db.getSettings();
    const body = (bodyOverride ?? email.bodyText).slice(0, 3000);
    const prompt = [
      settings.aiSummaryPrompt || DEFAULT_AI_PROMPTS.SUMMARY_PROMPT,
      `From: ${email.senderName} <${email.senderEmail}>`,
      `Subject: ${email.subject}`,
      'Content:',
      body,
    ].join('\n');

    const summary = await this.callAi({
      settings,
      systemInstruction: buildSystemInstruction(settings),
      userPrompt: prompt,
      expectJson: false,
    });
    if (!summary) throw new Error('AI summary was empty.');
    this.db.updateEmailSummary(email.id, summary);
    return summary;
  }

  async generateSmartReplies(email: EmailMessage): Promise<SmartReplyBundle> {
    if (!this.isLikelyReplyable(email)) {
      return { shouldReply: false, reason: 'Automated sender', replies: [] };
    }
    const settings = this.db.getSettings();
    const prompt = [
      settings.aiReplyPrompt || DEFAULT_AI_PROMPTS.REPLY_PROMPT,
      'Evaluate if replying makes sense. Return JSON: {"shouldReply": boolean, "reason": string, "replies": [{"label": string, "body": string}]}.',
      `Sender: ${email.senderName} <${email.senderEmail}>`,
      `Subject: ${email.subject}`,
      'Content:',
      email.bodyText.slice(0, 1800),
    ].join('\n');

    const jsonText = await this.callAi({
      settings,
      systemInstruction: buildSystemInstruction(settings),
      userPrompt: prompt,
      expectJson: true,
    });
    const parsed = JSON.parse(jsonText) as Partial<SmartReplyBundle>;
    const replies = Array.isArray(parsed.replies)
      ? parsed.replies.filter((r) => r?.label?.trim() && r?.body?.trim())
      : [];
    const bundle: SmartReplyBundle = {
      shouldReply: Boolean(parsed.shouldReply) && replies.length > 0,
      reason: String(parsed.reason ?? ''),
      replies,
    };
    this.db.updateEmailSmartReplies(email.id, bundle);
    return bundle;
  }

  async draftEmail(params: {
    instruction: string;
    recipient: string;
    tone: AiTone;
    replyContext: string | null;
  }): Promise<DraftResult> {
    const settings = this.db.getSettings();
    const prompt = [
      settings.aiReplyPrompt || DEFAULT_AI_PROMPTS.REPLY_PROMPT,
      `Desired tone: ${params.tone}`,
      params.recipient ? `Recipient: ${params.recipient}` : '',
      params.replyContext ? `Original email context:\n${params.replyContext.slice(0, 1500)}` : '',
      `User instruction:\n${params.instruction}`,
      'Return JSON with fields "subject" and "body" (without closing signature).',
    ]
      .filter(Boolean)
      .join('\n');

    const jsonText = await this.callAi({
      settings,
      systemInstruction: buildSystemInstruction(settings),
      userPrompt: prompt,
      expectJson: true,
    });
    const parsed = JSON.parse(jsonText) as Partial<DraftResult>;
    return {
      subject: String(parsed.subject ?? '').trim(),
      body: String(parsed.body ?? '').trim(),
    };
  }

  async reviewEmail(subject: string, body: string): Promise<EmailReviewResult> {
    const settings = this.db.getSettings();
    const prompt = [
      'Review this email for spelling, grammar, punctuation, clarity, and tone.',
      'Return JSON with fields: correctedSubject, correctedBody, toneAssessment, clarityScore (0-100), issues ([{original, correction, explanation}]), suggestions (string[]).',
      `Subject: ${subject}`,
      `Body:\n${body}`,
    ].join('\n');

    const jsonText = await this.callAi({
      settings,
      systemInstruction: buildSystemInstruction(settings),
      userPrompt: prompt,
      expectJson: true,
    });
    const parsed = JSON.parse(jsonText) as Partial<EmailReviewResult>;
    return {
      correctedSubject: String(parsed.correctedSubject ?? subject).trim(),
      correctedBody: String(parsed.correctedBody ?? body).trim(),
      toneAssessment: String(parsed.toneAssessment ?? 'Neutral').trim(),
      clarityScore: Math.max(0, Math.min(100, Number(parsed.clarityScore ?? 85))),
      issues: Array.isArray(parsed.issues) ? parsed.issues : [],
      suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions : [],
    };
  }

  async extractTasksFromEmail(email: EmailMessage): Promise<ExtractedTaskItem[]> {
    const settings = this.db.getSettings();
    const todayIso = new Date().toISOString().slice(0, 10);
    const prompt = [
      settings.aiTaskPrompt || DEFAULT_AI_PROMPTS.TASK_PROMPT,
      `Today's date: ${todayIso}`,
      'Return JSON with array "tasks": [{title, description, dueDateIso ("YYYY-MM-DD" or ""), priority ("HIGH"|"MEDIUM"|"LOW")}].',
      `Sender: ${email.senderName} <${email.senderEmail}>`,
      `Subject: ${email.subject}`,
      `Content:\n${email.bodyText.slice(0, 2600)}`,
    ].join('\n');

    const jsonText = await this.callAi({
      settings,
      systemInstruction: buildSystemInstruction(settings),
      userPrompt: prompt,
      expectJson: true,
    });
    const root = JSON.parse(jsonText) as {
      tasks?: Array<{
        title?: string;
        description?: string;
        dueDateIso?: string;
        priority?: string;
      }>;
    };
    return (root.tasks ?? [])
      .filter((t) => Boolean(t.title?.trim()))
      .map((t) => {
        const iso = (t.dueDateIso ?? '').trim();
        const dueMs = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? Date.parse(`${iso}T09:00:00`) : null;
        const p = (t.priority ?? 'MEDIUM').toUpperCase();
        const priority: TaskPriority = p === 'HIGH' || p === 'LOW' ? p : 'MEDIUM';
        return {
          title: t.title!.trim(),
          description: (t.description ?? '').trim(),
          dueDateMillis: Number.isFinite(dueMs) ? dueMs : null,
          priority,
        };
      });
  }

  async classifyEmailWithAi(email: EmailMessage): Promise<{ folder: MailFolder; reason: string }> {
    const settings = this.db.getSettings();
    const prompt = [
      'Classify this email into exactly one folder: INBOX, SPAM, OFFERS, or NEWSLETTER.',
      'Return JSON: {"folder": "...", "reason": "max 8 words"}.',
      `Sender: ${email.senderEmail}`,
      `Subject: ${email.subject}`,
      `Preview: ${email.bodyPreview.slice(0, 400)}`,
    ].join('\n');

    const jsonText = await this.callAi({
      settings,
      systemInstruction: buildSystemInstruction(settings),
      userPrompt: prompt,
      expectJson: true,
    });
    const parsed = JSON.parse(jsonText) as { folder?: string; reason?: string };
    const candidate = (parsed.folder ?? 'INBOX').toUpperCase();
    const folder: MailFolder =
      candidate === 'SPAM' || candidate === 'OFFERS' || candidate === 'NEWSLETTER'
        ? candidate
        : 'INBOX';
    return {
      folder,
      reason: `AI: ${parsed.reason || 'Classified'}`,
    };
  }

  async generateDailyBriefing(): Promise<number> {
    const settings = this.db.getSettings();
    const all = this.db.listEmails(120);
    const since = Date.now() - 24 * 60 * 60 * 1000;
    const recent = all.filter((e) => e.timestamp >= since);
    const sample = recent.length > 0 ? recent : all.slice(0, 30);

    const spamCount = sample.filter((e) => e.folder === 'SPAM').length;
    const offersCount = sample.filter((e) => e.folder === 'OFFERS').length;
    const newsletterCount = sample.filter((e) => e.folder === 'NEWSLETTER').length;
    const inboxEmails = sample.filter((e) => e.folder === 'INBOX');
    const unreadCount = inboxEmails.filter((e) => !e.isRead).length;

    const dateLabel = new Date().toLocaleString(settings.appLanguage === 'de' ? 'de-DE' : 'en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });

    const prompt = [
      settings.aiDigestPrompt || DEFAULT_AI_PROMPTS.DIGEST_PROMPT,
      `Create the daily TiLe report for ${dateLabel}.`,
      'Return JSON with fields: executiveSummary (string), actionItems (string[]), highlights (string[]).',
      `Stats: ${sample.length} emails, ${unreadCount} unread in inbox, ${spamCount} spam, ${offersCount} offers, ${newsletterCount} newsletters.`,
      inboxEmails.length === 0
        ? 'No new messages in inbox.'
        : inboxEmails
            .slice(0, 25)
            .map(
              (m, i) =>
                `${i + 1}. [${m.isRead ? 'Read' : 'UNREAD'}] From: ${m.senderName} <${m.senderEmail}> | Subject: ${m.subject} | Preview: ${m.bodyPreview.slice(0, 160)}`
            )
            .join('\n'),
    ].join('\n');

    const jsonText = await this.callAi({
      settings,
      systemInstruction: buildSystemInstruction(settings, true),
      userPrompt: prompt,
      expectJson: true,
    });
    const parsed = JSON.parse(jsonText) as {
      executiveSummary?: string;
      actionItems?: string[];
      highlights?: string[];
    };

    const reportId = this.db.insertDailyReport({
      dateLabel,
      generatedAt: Date.now(),
      totalEmailsCount: sample.length,
      unreadCount,
      spamMovedCount: spamCount,
      offersMovedCount: offersCount,
      newsletterMovedCount: newsletterCount,
      executiveSummary: String(parsed.executiveSummary ?? '').trim() || 'Summary generated.',
      actionItems: Array.isArray(parsed.actionItems) ? parsed.actionItems : [],
      highlights: Array.isArray(parsed.highlights) ? parsed.highlights : [],
    });

    if (settings.aiAutoExtractTasks) {
      const candidates = inboxEmails.filter((e) => !e.isRead).slice(0, 3);
      for (const mail of candidates) {
        try {
          const tasks = await this.extractTasksFromEmail(mail);
          for (const t of tasks) {
            this.db.upsertTask({
              title: t.title,
              description: t.description || `From ${mail.senderName}`,
              dueDate: t.dueDateMillis,
              priority: t.priority,
              isCompleted: false,
              linkedEmailId: mail.id,
              accountId: mail.accountId,
              createdAt: Date.now(),
              isAiExtracted: true,
              isMyDay: false,
              isImportant: t.priority === 'HIGH',
              listName: 'Tasks',
              subtasks: [],
              reminderAt: t.dueDateMillis,
              recurrence: 'NONE',
              linkedEventId: null,
            });
          }
        } catch {
          // Skip failed single-mail task extraction
        }
      }
    }

    return reportId;
  }

  async scanCredentialsFromImage(
    imageBase64: string,
    mimeType: string
  ): Promise<ScannedAccountCredentials> {
    const settings = this.db.getSettings();
    const prompt =
      'Extract any visible email account credentials (email, displayName, username, password, imapHost, imapPort, smtpHost, smtpPort, notes) from this image. Return JSON only. Never invent passwords; use empty string or 0 if not visible.';

    const jsonText = await this.callAi({
      settings,
      systemInstruction: buildSystemInstruction(settings),
      userPrompt: prompt,
      expectJson: true,
      imageBase64,
      imageMimeType: mimeType,
    });
    const parsed = JSON.parse(jsonText) as Partial<ScannedAccountCredentials>;
    const imapPort = Number(parsed.imapPort ?? 993);
    const smtpPort = Number(parsed.smtpPort ?? 465);
    return {
      email: String(parsed.email ?? '').trim(),
      displayName: String(parsed.displayName ?? '').trim(),
      username: String(parsed.username ?? '').trim(),
      password: String(parsed.password ?? '').trim(),
      imapHost: String(parsed.imapHost ?? '').trim(),
      imapPort: imapPort >= 1 && imapPort <= 65535 ? imapPort : 993,
      smtpHost: String(parsed.smtpHost ?? '').trim(),
      smtpPort: smtpPort >= 1 && smtpPort <= 65535 ? smtpPort : 465,
      notes: String(parsed.notes ?? '').trim(),
    };
  }
}
