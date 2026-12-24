export function TestDomainBadge({ url }: { url: string }) {
  try {
    if (!new URL(url).hostname.toLowerCase().includes('test')) return null;
  } catch {
    return null;
  }

  return (
    <span className="test-domain-badge">
      <span>TEST</span>
    </span>
  );
}
