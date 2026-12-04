import { expect, test } from 'bun:test';
import { parseAccount, parseAccountFile } from '../lib/authenticator';

const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

test('manual setup uses Google Authenticator defaults and accepts grouped lowercase keys', () => {
  const otp = parseAccount(secret.toLowerCase().match(/.{4}/g).join(' '), '  Personal  ');
  expect(otp.label).toBe('Personal');
  expect(otp.generate({ timestamp: 59000 })).toBe('287082');
  expect(otp.remaining({ timestamp: 59999 })).toBe(1);
  expect(otp.remaining({ timestamp: 60000 })).toBe(30000);
  expect(otp.generate({ timestamp: 60000 })).not.toBe('287082');
});

test('an otpauth URI preserves account information and RFC 6238 parameters', () => {
  const otp = parseAccount(`otpauth://totp/Example:user%40example.com?secret=${secret}&digits=8&period=30&issuer=Example`, '');
  expect([otp.issuer, otp.label]).toEqual(['Example', 'user@example.com']);
  expect(otp.generate({ timestamp: 59000 })).toBe('94287082');
  const custom = parseAccount(`otpauth://totp/Test?secret=${secret}&algorithm=SHA256&period=60`, '');
  expect([custom.algorithm, custom.period]).toEqual(['SHA256', 60]);
});

test('invalid setup is rejected without echoing the secret', () => {
  for (const input of ['', 'A', 'M0ZXW6YT', 'MZXW6==', 'MZ======']) {
    expect(() => parseAccount(input, 'Test')).toThrow('设置密钥无效');
  }
  expect(() => parseAccount(secret, ' ')).toThrow('账号名称');
  expect(() => parseAccount('otpauth://totp/Test?secret=invalid!', '')).toThrow('链接无效');
  expect(() => parseAccount(`otpauth://hotp/Test?secret=${secret}&counter=1`, '')).toThrow('TOTP');
});

test('TXT import handles BOM, blank lines, Windows line endings and trailing backslashes', () => {
  const uri = `otpauth://totp/Example%20Team:qa%40example.test?secret=${secret}&issuer=Example%20Team`;
  const parsed = parseAccountFile(['\uFEFF' + uri + '\\ ', '', uri + '\\', uri].join('\r\n'));
  expect(parsed.map(otp => [otp.issuer, otp.label])).toEqual(Array(3).fill(['Example Team', 'qa@example.test']));
});

test('TXT import reports original line numbers without including link contents', () => {
  const valid = `otpauth://totp/Test?secret=${secret}`;
  expect(() => parseAccountFile([valid, '', 'invalid', valid.replace('/totp/', '/hotp/')].join('\n')))
    .toThrow('第 3、4 行的验证器链接无效，未导入任何账号。');
  expect(() => parseAccountFile('\uFEFF\n \r\n')).toThrow('文件为空');
});
