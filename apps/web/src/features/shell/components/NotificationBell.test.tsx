import { describe, expect, it } from 'vitest';
import { toNote } from './NotificationBell';

const base = { id: 'n1', notificationType: 'LOG_RETURNED', createdAt: '2026-12-15T08:00:00Z' };

describe('toNote', () => {
  it('reads a JSON payload and keeps in-app links only', () => {
    expect(toNote({ ...base, payload: '{"title":"Log returned","message":"Fix cement","link":"/logs/L1"}' })).toMatchObject({ title: 'Log returned', body: 'Fix cement', link: '/logs/L1', readAt: null });
    expect(toNote({ ...base, payload: '{"link":"//evil.example"}' }).link).toBeNull();
    expect(toNote({ ...base, payload: '{"link":"https://evil.example"}' }).link).toBeNull();
  });
  it('falls back to the type and a plain-text payload', () => {
    expect(toNote({ ...base, payload: 'Cement is low' })).toMatchObject({ title: 'Log returned', body: 'Cement is low', link: null });
  });
});
