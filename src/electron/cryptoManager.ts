import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { safeStorage } from 'electron';
import type { OwnKeyInfo } from '../shared/types';
import { diagnostics } from './diagnostics';

export const ENVELOPE_HEADER = '-----BEGIN TILE ENCRYPTED MESSAGE-----';
export const ENVELOPE_FOOTER = '-----END TILE ENCRYPTED MESSAGE-----';
const LEGACY_ENVELOPE_HEADER = '-----BEGIN KLARAMAIL ENCRYPTED MESSAGE-----';
const LEGACY_ENVELOPE_FOOTER = '-----END KLARAMAIL ENCRYPTED MESSAGE-----';

interface StoredKeyPair {
  publicKeyBase64: string;
  protectedPrivateKey: string;
  fingerprint: string;
}

/**
 * Manages OS-keychain secret protection and RSA-2048 + AES-256-GCM end-to-end email encryption.
 */
export class CryptoManager {
  private readonly userDataDir: string;
  private readonly fallbackKeyPath: string;
  private readonly e2eeKeysPath: string;

  constructor(userDataDir: string) {
    this.userDataDir = userDataDir;
    this.fallbackKeyPath = path.join(userDataDir, 'tile_vault.key');
    this.e2eeKeysPath = path.join(userDataDir, 'e2ee_keys.json');
  }

  isOsKeychainAvailable(): boolean {
    try {
      return safeStorage.isEncryptionAvailable();
    } catch {
      return false;
    }
  }

  private getOrCreateFallbackMasterKey(): Buffer {
    if (fs.existsSync(this.fallbackKeyPath)) {
      const hex = fs.readFileSync(this.fallbackKeyPath, 'utf8').trim();
      const buf = Buffer.from(hex, 'hex');
      if (buf.length === 32) return buf;
    }
    fs.mkdirSync(this.userDataDir, { recursive: true });
    const key = crypto.randomBytes(32);
    fs.writeFileSync(this.fallbackKeyPath, key.toString('hex'), { mode: 0o600 });
    return key;
  }

  protectLocalSecret(raw: string): string {
    if (!raw) return '';
    try {
      if (this.isOsKeychainAvailable()) {
        const encrypted = safeStorage.encryptString(raw);
        return `safe:${encrypted.toString('base64')}`;
      }
      const key = this.getOrCreateFallbackMasterKey();
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
      const enc = Buffer.concat([cipher.update(raw, 'utf8'), cipher.final()]);
      const tag = cipher.getAuthTag();
      return `aes:${Buffer.concat([iv, tag, enc]).toString('base64')}`;
    } catch (err) {
      diagnostics.record('ERROR', 'CryptoManager', 'Failed to protect local secret', err);
      return '';
    }
  }

  unprotectLocalSecret(protectedVal: string): string {
    if (!protectedVal) return '';
    try {
      if (protectedVal.startsWith('safe:')) {
        const buf = Buffer.from(protectedVal.slice(5), 'base64');
        return safeStorage.decryptString(buf);
      }
      if (protectedVal.startsWith('aes:')) {
        const combined = Buffer.from(protectedVal.slice(4), 'base64');
        if (combined.length <= 28) return '';
        const iv = combined.subarray(0, 12);
        const tag = combined.subarray(12, 28);
        const ciphertext = combined.subarray(28);
        const key = this.getOrCreateFallbackMasterKey();
        const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
        decipher.setAuthTag(tag);
        return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
      }
      return '';
    } catch (err) {
      diagnostics.record('ERROR', 'CryptoManager', 'Failed to decrypt local secret', err);
      return '';
    }
  }

  normalizePublicKey(publicKeyBase64: string): string {
    return publicKeyBase64
      .replace(/-----BEGIN PUBLIC KEY-----/g, '')
      .replace(/-----END PUBLIC KEY-----/g, '')
      .replace(/\s+/g, '');
  }

  computeFingerprint(spkiDer: Buffer): string {
    const digest = crypto.createHash('sha256').update(spkiDer).digest();
    const hex = digest.subarray(0, 8).toString('hex').toUpperCase();
    return hex.match(/.{1,4}/g)?.join(' ') ?? hex;
  }

  validatePublicKey(rawKey: string): string {
    const cleaned = this.normalizePublicKey(rawKey);
    if (!cleaned) {
      throw new Error('Public key cannot be empty.');
    }
    const der = Buffer.from(cleaned, 'base64');
    const pubKey = crypto.createPublicKey({ key: der, format: 'der', type: 'spki' });
    if (pubKey.asymmetricKeyType !== 'rsa') {
      throw new Error('Expected an RSA public key.');
    }
    const exported = pubKey.export({ format: 'der', type: 'spki' }) as Buffer;
    return this.computeFingerprint(exported);
  }

  ensureRsaKeyPair(): OwnKeyInfo {
    try {
      const stored = this.loadStoredKeyPair();
      if (stored) {
        return {
          publicKeyBase64: stored.publicKeyBase64,
          fingerprint: stored.fingerprint,
        };
      }

      const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
        modulusLength: 2048,
        publicKeyEncoding: { type: 'spki', format: 'der' },
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      });

      const publicKeyBase64 = publicKey.toString('base64');
      const fingerprint = this.computeFingerprint(publicKey);
      const payload: StoredKeyPair = {
        publicKeyBase64,
        protectedPrivateKey: this.protectLocalSecret(privateKey),
        fingerprint,
      };
      fs.mkdirSync(this.userDataDir, { recursive: true });
      fs.writeFileSync(this.e2eeKeysPath, JSON.stringify(payload, null, 2), { mode: 0o600 });
      return { publicKeyBase64, fingerprint };
    } catch (err) {
      diagnostics.record('ERROR', 'CryptoManager', 'RSA key pair initialization failed', err);
      return { publicKeyBase64: '', fingerprint: 'KEYSTORE-UNAVAILABLE' };
    }
  }

  private loadStoredKeyPair(): StoredKeyPair | null {
    if (!fs.existsSync(this.e2eeKeysPath)) return null;
    try {
      const raw = JSON.parse(fs.readFileSync(this.e2eeKeysPath, 'utf8')) as StoredKeyPair;
      if (raw.publicKeyBase64 && raw.protectedPrivateKey && raw.fingerprint) {
        return raw;
      }
      return null;
    } catch {
      return null;
    }
  }

  isEncryptedEnvelope(text: string): boolean {
    return (
      (text.includes(ENVELOPE_HEADER) && text.includes(ENVELOPE_FOOTER)) ||
      (text.includes(LEGACY_ENVELOPE_HEADER) && text.includes(LEGACY_ENVELOPE_FOOTER))
    );
  }

  encryptMessage(plaintext: string, recipientPublicKeyBase64: string): string {
    const cleanedKey = this.normalizePublicKey(recipientPublicKeyBase64);
    const pubDer = Buffer.from(cleanedKey, 'base64');
    const recipientPubKey = crypto.createPublicKey({ key: pubDer, format: 'der', type: 'spki' });

    const aesKey = crypto.randomBytes(32);
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', aesKey, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    const combinedCiphertext = Buffer.concat([encrypted, authTag]);

    const wrappedKey = crypto.publicEncrypt(
      {
        key: recipientPubKey,
        padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
        oaepHash: 'sha256',
      },
      aesKey
    );

    return [
      ENVELOPE_HEADER,
      'Version: TiLe-E2EE-1.0',
      `Key: ${wrappedKey.toString('base64')}`,
      `IV: ${iv.toString('base64')}`,
      `Data: ${combinedCiphertext.toString('base64')}`,
      ENVELOPE_FOOTER,
    ].join('\n');
  }

  decryptMessage(armoredText: string): string {
    let header = '';
    let footer = '';
    if (armoredText.includes(ENVELOPE_HEADER) && armoredText.includes(ENVELOPE_FOOTER)) {
      header = ENVELOPE_HEADER;
      footer = ENVELOPE_FOOTER;
    } else if (
      armoredText.includes(LEGACY_ENVELOPE_HEADER) &&
      armoredText.includes(LEGACY_ENVELOPE_FOOTER)
    ) {
      header = LEGACY_ENVELOPE_HEADER;
      footer = LEGACY_ENVELOPE_FOOTER;
    } else {
      throw new Error('No valid TiLe encrypted envelope found.');
    }

    const startIdx = armoredText.indexOf(header);
    const endIdx = armoredText.indexOf(footer);
    if (startIdx < 0 || endIdx <= startIdx) {
      throw new Error('Malformed encrypted message envelope.');
    }

    const lines = armoredText
      .slice(startIdx + header.length, endIdx)
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const keyB64 = lines.find((l) => l.startsWith('Key:'))?.slice(4).trim();
    const ivB64 = lines.find((l) => l.startsWith('IV:'))?.slice(3).trim();
    const dataB64 = lines.find((l) => l.startsWith('Data:'))?.slice(5).trim();
    if (!keyB64 || !ivB64 || !dataB64) {
      throw new Error('Missing Key, IV, or Data field in encrypted message.');
    }

    this.ensureRsaKeyPair();
    const stored = this.loadStoredKeyPair();
    if (!stored) throw new Error('Private RSA key not found.');
    const privatePem = this.unprotectLocalSecret(stored.protectedPrivateKey);
    if (!privatePem) throw new Error('Unable to unlock private RSA key.');

    const privateKey = crypto.createPrivateKey(privatePem);
    const wrappedKeyBuf = Buffer.from(keyB64, 'base64');

    let aesKey: Buffer;
    try {
      aesKey = crypto.privateDecrypt(
        {
          key: privateKey,
          padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
          oaepHash: 'sha256',
        },
        wrappedKeyBuf
      );
    } catch {
      aesKey = crypto.privateDecrypt(
        {
          key: privateKey,
          padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
          oaepHash: 'sha1',
        },
        wrappedKeyBuf
      );
    }

    const iv = Buffer.from(ivB64, 'base64');
    const rawData = Buffer.from(dataB64, 'base64');
    if (rawData.length <= 16) throw new Error('Encrypted payload too short.');
    const ciphertext = rawData.subarray(0, rawData.length - 16);
    const authTag = rawData.subarray(rawData.length - 16);

    const decipher = crypto.createDecipheriv('aes-256-gcm', aesKey, iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  }
}
