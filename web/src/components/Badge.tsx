export type BadgeRoute = 'on_device' | 'in_cloud' | 'code' | 'pending' | 'error' | 'consent';

const LABEL: Record<BadgeRoute, string> = {
  on_device: 'on-device',
  in_cloud: 'cloud',
  code: 'code only',
  pending: 'checking',
  error: 'failed',
  consent: 'waiting for consent',
};

export function RouteBadge({ route, ms, title }: { route: BadgeRoute; ms?: number; title?: string }) {
  return (
    <span className={`badge badge-${route}`} title={title}>
      <span className="badge-dot" aria-hidden="true" />
      {LABEL[route]}
      {ms !== undefined ? <span className="badge-ms">{ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`}</span> : null}
    </span>
  );
}
