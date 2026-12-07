import { useEffect, useState } from 'react';
import type { LimitRow, Limits } from '../../lib/syncbot/cloud';
import { Icon } from '../Icon/Icon';

/**
 * The live limits panel: every free model and search source SyncBot can use,
 * how much of today's (or this month's) allowance is used and left, which are
 * cooling down, and when each resets. Fed by the ledger in the Worker — every
 * answer brings a fresh copy, and the page polls while this is open.
 */

function duration(ms: number): string {
  if (ms <= 0) return 'now';
  const minutes = Math.ceil(ms / 60_000);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours}h ${minutes % 60}m`;
  return `${Math.round(hours / 24)}d`;
}

const STATE_TEXT: Record<LimitRow['state'], string> = {
  ready: 'ready',
  cooling: 'cooling down',
  resting: 'used up',
  off: 'off',
};

function Row({ row, now }: { row: LimitRow; now: number }) {
  const known = row.limit !== undefined;
  const fraction = known && row.limit! > 0 ? Math.min(row.used / row.limit!, 1) : row.left === 0 ? 1 : 0;
  // A provider-reported "left" wins over our own count: other apps on the same key use it too.
  const leftFraction =
    row.live && row.limit ? Math.max(0, Math.min(1, 1 - (row.left ?? 0) / row.limit)) : fraction;

  let detail: string;
  if (row.state === 'off') detail = row.reason ?? 'not configured';
  else if (row.left !== undefined) detail = `${row.used} used · ${row.left} left${known ? ` of ${row.limit}` : ''}`;
  else detail = `${row.used} used · no fixed limit`;

  const timing =
    row.state === 'cooling' && row.until
      ? `back in ${duration(row.until - now)}`
      : row.state === 'off'
        ? ''
        : `resets in ${duration(row.resetsAt - now)}`;

  return (
    <li className={`syncbot-limit syncbot-limit-${row.state}`}>
      <div className="syncbot-limit-head">
        <span className="syncbot-limit-dot" aria-hidden="true"></span>
        <span className="syncbot-limit-name">{row.label}</span>
        <span className="syncbot-limit-state">
          {STATE_TEXT[row.state]}
          {row.live && <em title="Reported by the provider itself">live</em>}
        </span>
      </div>
      {row.state !== 'off' && (
        <div className="syncbot-limit-bar" aria-hidden="true">
          <span style={{ width: `${Math.round(leftFraction * 100)}%` }}></span>
        </div>
      )}
      <div className="syncbot-limit-detail">
        <span>{detail}</span>
        {timing && <span>{row.reason && row.state !== 'ready' ? `${row.reason} · ` : ''}{timing}</span>}
      </div>
    </li>
  );
}

export function LimitsPanel({ limits, onClose }: { limits: Limits | null; onClose: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  const cores = limits?.rows.filter((row) => row.group === 'core') ?? [];
  const searches = limits?.rows.filter((row) => row.group === 'search') ?? [];
  const readyCores = cores.filter((row) => row.state === 'ready').length;
  const totalLeft = cores.reduce((sum, row) => sum + (row.state === 'ready' || row.state === 'cooling' ? row.left ?? 0 : 0), 0);

  return (
    <aside className="syncbot-limits" aria-label="Live usage limits">
      <header>
        <div>
          <h2>
            <Icon name="gauge" size={18} />
            Live limits
          </h2>
          <p>
            {limits
              ? `Updated ${new Date(limits.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`
              : 'Loading…'}
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close limits">
          <Icon name="close" size={18} />
        </button>
      </header>

      {limits && (
        <>
          <div className="syncbot-limits-summary">
            <div>
              <strong>
                {limits.you.used}
                <small> / {limits.you.limit}</small>
              </strong>
              <span>your questions today · resets in {duration(limits.you.resetsAt - now)}</span>
            </div>
            <div>
              <strong>
                {readyCores}
                <small> / {cores.length}</small>
              </strong>
              <span>models ready{totalLeft ? ` · ~${totalLeft} answers left` : ''}</span>
            </div>
          </div>

          <h3>Models — tried top to bottom</h3>
          <ul>
            {cores.map((row) => (
              <Row key={row.key} row={row} now={now} />
            ))}
          </ul>

          <h3>Web search</h3>
          <ul>
            {searches.map((row) => (
              <Row key={row.key} row={row} now={now} />
            ))}
          </ul>

          <p className="syncbot-limits-note">
            All free tiers. When every model is used up, SyncBot moves into your browser and runs on your own GPU.
          </p>
        </>
      )}
    </aside>
  );
}
