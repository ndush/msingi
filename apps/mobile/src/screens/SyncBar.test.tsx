import { render, screen, userEvent } from '@testing-library/react-native';
import { Ctx, type SyncStatus } from '../data';
import { SyncBar } from './SyncBar';

jest.mock('@react-native-community/netinfo', () => ({ addEventListener: () => () => undefined }));
jest.mock('../sync/sqlite', () => ({ SqliteStore: {} }));

const idle: SyncStatus = { running: false, lastSyncAt: 1, stale: false, queued: 0, rejected: 0, conflicts: 0, photos: 0, last: null, error: null };

function renderBar(patch: Partial<SyncStatus>, syncNow = jest.fn(async () => undefined)) {
  const value = { store: {} as never, rev: 0, status: { ...idle, ...patch }, syncNow, save: jest.fn(), refresh: jest.fn() };
  render(<Ctx.Provider value={value}><SyncBar /></Ctx.Provider>);
  return syncNow;
}

test.each([
  ['everything sent', {}, 'Everything is sent'],
  ['work waiting', { queued: 2, photos: 1 }, '3 · Waiting to send'],
  ['offline over a day with work waiting', { queued: 1, stale: true }, 'Not synced for over 24 hours'],
  ['records the office refused', { queued: 1, conflicts: 1, rejected: 1 }, '2 · Needs your choice'],
])('shows %s', (_name, patch, text) => {
  renderBar(patch);
  expect(screen.getByText(text, { exact: false })).toBeOnTheScreen();
});

test('sync now runs a sync, and is disabled while one runs', async () => {
  const user = userEvent.setup();
  const syncNow = renderBar({ queued: 1 });
  await user.press(screen.getByRole('button', { name: /Send now/ }));
  expect(syncNow).toHaveBeenCalledTimes(1);

  screen.unmount();
  renderBar({ running: true });
  expect(screen.getByRole('button', { name: /Send now/ })).toBeDisabled();
});
