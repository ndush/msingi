/** Offline sync decisions (blueprint 17.2). Shared by the API (authoritative) and the phone. */
export type PushDecision = { kind: 'accept' } | { kind: 'reject'; code: 'record_locked' | 'forbidden' } | { kind: 'conflict' };

export interface ServerRow {
  rowVersion: number;
  status?: string | null;
  authorId?: string | null;
}

/**
 * A pushed record is accepted when it is new or the phone edited the latest server version.
 * Approved records are never overwritten by a sync. A stale base version is a conflict:
 * the server keeps both and asks the later editor to choose.
 */
export function decidePush(server: ServerRow | null, clientBaseVersion: number | null, pusherId: string): PushDecision {
  if (!server) return { kind: 'accept' };
  if (server.status === 'approved') return { kind: 'reject', code: 'record_locked' };
  if (server.authorId && server.authorId !== pusherId) return { kind: 'reject', code: 'forbidden' };
  if (clientBaseVersion === null || clientBaseVersion !== server.rowVersion) return { kind: 'conflict' };
  return { kind: 'accept' };
}

/** Phone-side record state machine (see docs/ARCHITECTURE.md §6). */
export type SyncState = 'queued' | 'pushing' | 'synced' | 'rejected' | 'conflict';
export type SyncEvent = 'push_started' | 'accepted' | 'rejected' | 'conflict' | 'network_error' | 'edited' | 'resolved';

const TRANSITIONS: Record<SyncState, Partial<Record<SyncEvent, SyncState>>> = {
  queued: { push_started: 'pushing', edited: 'queued' },
  pushing: { accepted: 'synced', rejected: 'rejected', conflict: 'conflict', network_error: 'queued' },
  synced: { edited: 'queued' },
  rejected: { edited: 'queued' },
  conflict: { resolved: 'queued' },
};

export function nextSyncState(state: SyncState, event: SyncEvent): SyncState {
  const next = TRANSITIONS[state][event];
  if (!next) throw new Error(`Invalid sync transition ${state} --${event}-->`);
  return next;
}

/** Retry delay with exponential backoff, capped at 15 minutes. */
export const backoffMs = (attempt: number): number => Math.min(15 * 60_000, 5_000 * 2 ** Math.max(0, attempt));

/** Banner after 24 hours without a successful sync (blueprint 18.2). */
export const syncIsStale = (lastSyncAt: number | null, now: number): boolean => lastSyncAt === null || now - lastSyncAt > 24 * 3600_000;
