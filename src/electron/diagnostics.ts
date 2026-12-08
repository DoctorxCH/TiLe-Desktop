import os from 'node:os';
import { app } from 'electron';
import { APP_ID, APP_NAME, APP_VERSION } from '../shared/defaults';
import type { DebugEventEntry, SystemInfoSnapshot } from '../shared/types';

const MAX_EVENTS = 300;

const BEARER_REGEX = /Bearer\s+[A-Za-z0-9._-]+/gi;
const API_KEY_REGEX = /\b(?:sk-[A-Za-z0-9_-]{12,}|AIza[0-9A-Za-z_-]{20,}|ghp_[A-Za-z0-9]{20,})\b/g;
const PASSWORD_KV_REGEX = /\b(password|passwd|pwd|secret|token|apikey|api_key)\s*[=:]\s*\S+/gi;

/**
 * Redacts credentials, tokens, and API keys from diagnostic logs before persistence or export.
 */
export function redactSensitiveText(input: string): string {
  return input
    .replace(BEARER_REGEX, 'Bearer [REDACTED]')
    .replace(API_KEY_REGEX, '[REDACTED_KEY]')
    .replace(PASSWORD_KV_REGEX, '$1=[REDACTED]');
}

class DiagnosticsService {
  private events: DebugEventEntry[] = [];
  private verbose = false;
  private counter = 0;

  setVerbose(enabled: boolean): void {
    this.verbose = enabled;
  }

  record(
    category: DebugEventEntry['category'],
    tag: string,
    message: string,
    err?: unknown
  ): void {
    if (!this.verbose && category === 'INFO') return;
    const errSuffix =
      err instanceof Error
        ? ` | ${err.name}: ${err.message}`
        : err
          ? ` | ${String(err)}`
          : '';
    const entry: DebugEventEntry = {
      id: `evt_${Date.now()}_${++this.counter}`,
      timestamp: Date.now(),
      category,
      tag,
      message: redactSensitiveText(`${message}${errSuffix}`),
    };
    this.events.push(entry);
    if (this.events.length > MAX_EVENTS) {
      this.events.splice(0, this.events.length - MAX_EVENTS);
    }
  }

  getEvents(): DebugEventEntry[] {
    return [...this.events];
  }

  clear(): void {
    this.events = [];
  }

  collectSystemInfo(counts: {
    safeStorageAvailable: boolean;
    accountCount: number;
    emailCount: number;
    calendarEventCount: number;
    taskCount: number;
  }): SystemInfoSnapshot {
    return {
      appName: APP_NAME,
      appId: APP_ID,
      version: APP_VERSION,
      platform: process.platform,
      arch: process.arch,
      osRelease: os.release(),
      desktopEnv: process.env.XDG_CURRENT_DESKTOP || process.env.DESKTOP_SESSION || 'N/A',
      sessionType: process.env.XDG_SESSION_TYPE || (process.platform === 'win32' ? 'Windows' : 'N/A'),
      electronVersion: process.versions.electron || 'N/A',
      nodeVersion: process.versions.node || 'N/A',
      safeStorageAvailable: counts.safeStorageAvailable,
      accountCount: counts.accountCount,
      emailCount: counts.emailCount,
      calendarEventCount: counts.calendarEventCount,
      taskCount: counts.taskCount,
    };
  }

  buildShareableReport(info: SystemInfoSnapshot): string {
    const lines = [
      `=== ${info.appName} Diagnostics ===`,
      `Version: ${info.version} (${info.appId})`,
      `OS: ${info.platform} ${info.arch} (${info.osRelease})`,
      `Desktop: ${info.desktopEnv} · Session: ${info.sessionType}`,
      `Runtime: Electron ${info.electronVersion} · Node ${info.nodeVersion}`,
      `Keychain Available: ${info.safeStorageAvailable}`,
      `Counts: ${info.accountCount} accounts, ${info.emailCount} emails, ${info.calendarEventCount} events, ${info.taskCount} tasks`,
      `UserData: ${redactSensitiveText(app.getPath('userData'))}`,
      '',
      '--- Recent Events ---',
      ...this.events.slice(-60).map((e) => {
        const ts = new Date(e.timestamp).toISOString();
        return `[${ts}] [${e.category}] ${e.tag}: ${e.message}`;
      }),
    ];
    return lines.join('\n');
  }
}

export const diagnostics = new DiagnosticsService();
