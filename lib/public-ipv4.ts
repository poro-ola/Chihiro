const CACHE_KEY = 'chihiro.public-ipv4';
const CACHE_TTL = 24 * 60 * 60 * 1000;
const PROVIDERS = ['https://api.ipify.org', 'https://ipv4.icanhazip.com'];

interface IpResult {
  address: string;
  expiresAt: number;
}

function isIpv4(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const octets = value.split('.');
  return octets.length === 4 && octets.every(
    (octet) => /^(0|[1-9]\d{0,2})$/.test(octet) && Number(octet) <= 255,
  );
}

function readCache(): IpResult | undefined {
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    const remaining = cached?.expiresAt - Date.now();
    if (isIpv4(cached?.address) && Number.isFinite(cached.expiresAt) && remaining > 0 && remaining <= CACHE_TTL) {
      return cached;
    }
  } catch {
    // A missing or unreadable cache should not prevent a live lookup.
  }
}

async function queryProviders(): Promise<IpResult> {
  for (const url of PROVIDERS) {
    let address: string;
    try {
      const response = await fetch(url, {
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) continue;
      address = (await response.text()).trim();
      if (!isIpv4(address)) continue;
    } catch {
      continue;
    }
    const result = { address, expiresAt: Date.now() + CACHE_TTL };
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(result));
    } catch {
      // The current tab can still use the address when storage is unavailable.
    }
    return result;
  }
  throw new Error('公网 IPv4 查询失败，请点击刷新重试');
}

let pending: Promise<IpResult> | undefined;

export async function getPublicIpv4(forceRefresh = false): Promise<IpResult> {
  if (pending) return pending;
  if (!forceRefresh) {
    const cached = readCache();
    if (cached) return cached;
  }
  pending = queryProviders().finally(() => { pending = undefined; });
  return pending;
}
