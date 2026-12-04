import { afterEach, beforeEach, expect, mock, spyOn, test } from 'bun:test';
import { getPublicIpv4 } from '../lib/public-ipv4';

const day = 24 * 60 * 60 * 1000;
let values;
let fetchIp;
let originalStorage;

beforeEach(() => {
  values = new Map();
  originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  } });
  fetchIp = spyOn(globalThis, 'fetch');
});

afterEach(() => {
  mock.restore();
  if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage);
  else delete globalThis.localStorage;
});

test('reuses a result for 24 hours and renews the TTL on manual refresh', async () => {
  const clock = spyOn(Date, 'now').mockReturnValue(1000);
  fetchIp.mockResolvedValueOnce(new Response('192.0.2.1'))
    .mockResolvedValueOnce(new Response('192.0.2.2'))
    .mockResolvedValueOnce(new Response('192.0.2.3'));
  await getPublicIpv4();
  clock.mockReturnValue(1000 + day - 1);
  expect((await getPublicIpv4()).address).toBe('192.0.2.1');
  expect((await getPublicIpv4(true)).address).toBe('192.0.2.2');
  clock.mockReturnValue(1000 + 2 * day - 2);
  expect((await getPublicIpv4()).address).toBe('192.0.2.2');
  clock.mockReturnValue(1000 + 2 * day - 1);
  expect((await getPublicIpv4()).address).toBe('192.0.2.3');
  expect(fetchIp).toHaveBeenCalledTimes(3);
});

test.each(['timeout', 'http', '2001:db8::1', '256.1.2.3'])('uses the fallback for %s', async (failure) => {
  if (failure === 'timeout') fetchIp.mockRejectedValueOnce(new DOMException('timeout', 'TimeoutError'));
  else fetchIp.mockResolvedValueOnce(new Response(failure, { status: failure === 'http' ? 503 : 200 }));
  fetchIp.mockResolvedValueOnce(new Response('198.51.100.1\n'));
  const [first, second] = await Promise.all([getPublicIpv4(), getPublicIpv4()]);
  expect(first.address).toBe('198.51.100.1');
  expect(await getPublicIpv4()).toEqual(second);
  expect(fetchIp.mock.calls.map(([url]) => url)).toEqual(['https://api.ipify.org', 'https://ipv4.icanhazip.com']);
});

test('a failed refresh preserves the last successful cache and allows retry', async () => {
  fetchIp.mockResolvedValueOnce(new Response('192.0.2.4'))
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(new Response('invalid'))
    .mockResolvedValueOnce(new Response('192.0.2.5'));
  const previous = await getPublicIpv4();
  await expect(getPublicIpv4(true)).rejects.toThrow();
  expect(await getPublicIpv4()).toEqual(previous);
  expect((await getPublicIpv4(true)).address).toBe('192.0.2.5');
});
