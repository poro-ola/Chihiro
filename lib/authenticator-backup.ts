import { TOTP } from 'otpauth';
import { listAccounts, parseAccount } from './authenticator';
import { base64ToBytes, bytesToBase64, deriveEncryptionKey } from './encryption';
import type { ChihiroBackup } from './types';

// Backup format v2 uses PBKDF2-SHA256 and AES-256-GCM.
const iterations = 600_000;

export async function exportAuthenticator(passphrase: string) {
  const accounts = await listAccounts();
  if (!accounts.length) return null;
  if (!passphrase.trim()) throw new Error('请设置备份密码，用于加密身份验证器账号。');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveEncryptionKey(passphrase, salt, iterations);
  const entries = accounts.map(({ otp }) => ({
    // Store the display fields separately since manual labels can contain colons.
    label: otp.label, issuer: otp.issuer, uri: new TOTP({
      label: 'account', secret: otp.secret, algorithm: otp.algorithm, digits: otp.digits, period: otp.period,
    }).toString(),
  }));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key,
    new TextEncoder().encode(JSON.stringify(entries)));
  return { salt: bytesToBase64(salt), iv: bytesToBase64(iv), ciphertext: bytesToBase64(new Uint8Array(ciphertext)) };
}

export async function readAuthenticator(backup: ChihiroBackup, passphrase: string) {
  if (backup.formatVersion === 1) return undefined;
  const section = backup.authenticator;
  if (section === null) return [];
  if (!section || typeof section.salt !== 'string' || typeof section.iv !== 'string' ||
      typeof section.ciphertext !== 'string') throw new Error('备份中的身份验证器数据不完整。');
  if (!passphrase.trim()) throw new Error('请输入导出时设置的备份密码。');
  try {
    const salt = base64ToBytes(section.salt);
    const iv = base64ToBytes(section.iv);
    if (salt.length !== 16 || iv.length !== 12) throw new Error();
    const key = await deriveEncryptionKey(passphrase, salt, iterations);
    const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, base64ToBytes(section.ciphertext));
    const entries: unknown = JSON.parse(new TextDecoder().decode(plaintext));
    if (!Array.isArray(entries)) throw new Error();
    return entries.map(entry => {
      if (!entry || typeof entry.label !== 'string' || typeof entry.issuer !== 'string' ||
          typeof entry.uri !== 'string' || !entry.uri.startsWith('otpauth://totp/')) throw new Error();
      const otp = parseAccount(entry.uri, '');
      otp.label = entry.label;
      otp.issuer = entry.issuer;
      return otp;
    });
  } catch {
    throw new Error('无法读取身份验证器，请检查备份密码和文件是否完整。');
  }
}
