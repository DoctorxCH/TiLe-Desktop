import { describe, expect, it } from 'vitest';
import { decryptSyncSecret, encryptSyncSecret } from '../src/electron/cloudSyncService';

describe('CloudSync cross-platform AES-256-GCM secret crypto', () => {
  it('round-trips passwords and API keys for the same uid', () => {
    const uid = 'firebase-uid-123456';
    const secret = 'sk-or-v1-super-secret-key-€öü!';
    const enc = encryptSyncSecret(secret, uid);
    expect(enc.startsWith('v1:')).toBe(true);
    expect(enc).not.toContain(secret);
    expect(decryptSyncSecret(enc, uid)).toBe(secret);
  });

  it('refuses decryption with a different uid', () => {
    const enc = encryptSyncSecret('my-imap-password', 'uid-alice');
    expect(decryptSyncSecret(enc, 'uid-bob')).toBe('');
  });
});
