'use client';

import { Viewer } from '@/lib/realtime';

/** Stable colour per user so an avatar keeps its colour across renders. */
function colorFor(id: string): string {
  let hash = 0;
  for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${hash}, 55%, 45%)`;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?';
}

/** Avatars of everyone currently viewing the board (SRS: FR-RT-3). */
export function PresenceBar({ viewers }: { viewers: Viewer[] }) {
  if (viewers.length === 0) return null;
  return (
    <div className="presence" data-testid="presence" title={viewers.map((v) => v.name).join(', ')}>
      {viewers.map((v) => (
        <span
          key={v.userId}
          className="avatar"
          style={{ background: colorFor(v.userId) }}
          title={v.name}
        >
          {initials(v.name)}
        </span>
      ))}
      <span className="presence-count">
        {viewers.length} viewing
      </span>
    </div>
  );
}
