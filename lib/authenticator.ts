import Dexie, { type Table } from 'dexie';
import { Secret, TOTP, URI } from 'otpauth';

interface StoredAccount {
  id: string;
  key: CryptoKey;
  iv: Uint8Array<ArrayBuffer>;
  encryptedSecret: ArrayBuffer;
  label: string;
  issuer: string;
  algorithm: string;
  digits: number;
  period: number;
}

// Workspace backup and cloud sync export the entire workspace database.
const vault = new Dexie('chihiro-authenticator');
vault.version(1).stores({ accounts: 'id' });
const accounts: Table<StoredAccount, string> = vault.table('accounts');

export function parseAccount(input: string, name: string) {
  const value = input.trim();
  if (/^otpauth:\/\//i.test(value)) {
    try {
      const otp = URI.parse(value);
      if (otp instanceof TOTP) return otp;
    } catch {
      throw new Error('验证器链接无效，请重新复制完整链接。');
    }
    throw new Error('请选择基于时间（TOTP）的验证器账号。');
  }

  const normalized = value.toUpperCase().replace(/\s/g, '');
  const unpadded = normalized.replace(/=+$/, '');
  if (!/^[A-Z2-7]+={0,6}$/.test(normalized) ||
      (normalized.includes('=') && normalized.length % 8 !== 0) ||
      Secret.fromBase32(unpadded).base32 !== unpadded) {
    throw new Error('设置密钥无效，请检查是否完整复制了 Base32 密钥。');
  }
  if (!name.trim()) throw new Error('请输入账号名称，方便识别验证码。');
  return new TOTP({ label: name.trim(), secret: unpadded });
}

async function encryptAccount(otp: TOTP): Promise<StoredAccount> {
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encryptedSecret = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new Uint8Array(otp.secret.bytes));
  const { label, issuer, algorithm, digits, period } = otp;
  return { id: crypto.randomUUID(), key, iv, encryptedSecret, label, issuer, algorithm, digits, period };
}

async function decryptAccount({ id, key, iv, encryptedSecret, ...options }: StoredAccount) {
  const buffer = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, encryptedSecret);
  return { id, otp: new TOTP({ ...options, secret: new Secret({ buffer }) }) };
}

export async function addAccount(otp: TOTP) {
  await accounts.add(await encryptAccount(otp));
}

export async function listAccounts() {
  return Promise.all((await accounts.toArray()).map(decryptAccount));
}

export function parseAccountFile(text: string) {
  const parsed: TOTP[] = [];
  const invalidLines: number[] = [];
  for (const [index, line] of text.split(/\r\n|[\r\n]/).entries()) {
    if (!line.trim()) continue;
    const uri = line.trim().replace(/\\$/, '').trimEnd();
    try {
      if (!/^otpauth:\/\/totp\//i.test(uri)) throw new Error();
      parsed.push(parseAccount(uri, ''));
    } catch {
      invalidLines.push(index + 1);
    }
  }
  if (invalidLines.length) throw new Error(`第 ${invalidLines.join('、')} 行的验证器链接无效，未导入任何账号。`);
  if (!parsed.length) throw new Error('文件为空，请选择包含验证器链接的 TXT 文件。');
  return parsed;
}

function accountIdentity(otp: TOTP) {
  return JSON.stringify([otp.issuer, otp.label, otp.algorithm, otp.digits, otp.period, otp.secret.base32]);
}

export async function importAccounts(parsed: TOTP[], mode: 'merge' | 'replace' = 'merge') {
  if (mode === 'replace') {
    const records = await Promise.all(parsed.map(encryptAccount));
    return vault.transaction('rw', accounts, async () => {
      await accounts.clear();
      await accounts.bulkAdd(records);
      return { added: records.length, skipped: 0 };
    });
  }
  const unique = new Map(parsed.map(otp => [accountIdentity(otp), otp]));
  const candidates = await Promise.all(Array.from(unique, async ([identity, otp]) => ({
    identity, record: await encryptAccount(otp),
  })));
  return vault.transaction('rw', accounts, async () => {
    const records = await accounts.toArray();
    const existing = await Dexie.waitFor(Promise.all(records.map(decryptAccount)));
    const saved = new Set(existing.map(({ otp }) => accountIdentity(otp)));
    const additions = candidates.filter(({ identity }) => !saved.has(identity)).map(({ record }) => record);
    await accounts.bulkAdd(additions);
    return { added: additions.length, skipped: parsed.length - additions.length };
  });
}

export function removeAccount(id: string) {
  return accounts.delete(id);
}
