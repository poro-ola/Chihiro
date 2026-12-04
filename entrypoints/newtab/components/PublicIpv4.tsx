import { useEffect, useState } from 'react';
import { Copy, RefreshCw } from 'lucide-react';
import { getPublicIpv4 } from '../../../lib/public-ipv4';

export function PublicIpv4({ onNotify }: {
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}) {
  const [address, setAddress] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshCount, setRefreshCount] = useState(0);

  useEffect(() => {
    let active = true;
    let timer: number;
    async function load(force: boolean) {
      setLoading(true);
      try {
        const result = await getPublicIpv4(force);
        if (!active) return;
        setAddress(result.address);
        timer = window.setTimeout(() => void load(false), result.expiresAt - Date.now());
        if (force) onNotify('公网 IPv4 已刷新');
      } catch {
        if (!active) return;
        setAddress('');
        if (force) onNotify('公网 IPv4 查询失败，请稍后重试', 'error');
      } finally {
        if (active) setLoading(false);
      }
    }
    void load(refreshCount > 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [refreshCount, onNotify]);

  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(address);
      onNotify('IPv4 地址已复制');
    } catch {
      onNotify('复制失败，请选中地址后手动复制', 'error');
    }
  }

  return (
    <div className="public-ipv4" role="group" aria-label="公网 IPv4">
      <span>IPv4</span>
      <span className="public-ipv4__address" role="status">{loading ? '查询中…' : address || '查询失败'}</span>
      <button type="button" className="icon-button" title="复制 IPv4 地址" aria-label="复制 IPv4 地址"
        disabled={!address || loading} onClick={copyAddress}>
        <Copy size={14} />
      </button>
      <button type="button" className="icon-button" title="刷新公网 IPv4" aria-label="刷新公网 IPv4"
        disabled={loading} onClick={() => setRefreshCount((count) => count + 1)}>
        <RefreshCw size={14} />
      </button>
    </div>
  );
}
