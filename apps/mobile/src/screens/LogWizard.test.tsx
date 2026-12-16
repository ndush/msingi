import { render, screen, userEvent } from '@testing-library/react-native';
import { Ctx, type SyncStatus } from '../data';
import type { LogInput } from '../local';
import { LogWizard } from './LogWizard';

jest.mock('@react-native-community/netinfo', () => ({ addEventListener: () => () => undefined }));
jest.mock('../sync/sqlite', () => ({ SqliteStore: {} }));
jest.mock('../photos', () => ({ capturePhoto: jest.fn() }));

const rows: Record<string, unknown[]> = {
  sites: [{ id: 's1', projectId: 'p1', name: 'Mombasa', timezone: 'Africa/Nairobi' }],
  workers: [
    { id: 'w1', name: 'Amani Otieno', trade: 'mason', status: 'active' },
    { id: 'w2', name: 'Bea Wanjiru', trade: 'general_labourer', status: 'active' },
    { id: 'w3', name: 'Left Site', trade: 'mason', status: 'inactive' },
  ],
};
const store = { list: async (entity: string) => rows[entity] ?? [], localLog: async () => null, stock: async () => [], outboxIn: async () => [], db: { getFirstAsync: async () => ({ n: 0 }) } };
const status: SyncStatus = { running: false, lastSyncAt: 1, stale: false, queued: 0, rejected: 0, conflicts: 0, photos: 0, last: null, error: null };

function renderWizard() {
  const save = jest.fn(async () => undefined);
  render(
    <Ctx.Provider value={{ store: store as never, rev: 0, status, syncNow: jest.fn(), save, refresh: jest.fn() }}>
      <LogWizard siteId="s1" onDone={jest.fn()} />
    </Ctx.Provider>,
  );
  const lastLog = () => (save.mock.calls.at(-1) as unknown as [string, LogInput])[1];
  return { save, lastLog };
}

async function toAttendance(user: ReturnType<typeof userEvent.setup>) {
  await user.press(await screen.findByRole('button', { name: /Next/ }));
  expect(await screen.findByText(/Attendance/)).toBeOnTheScreen();
}

test('saves the draft on the phone at every step', async () => {
  const user = userEvent.setup();
  const { save, lastLog } = renderWizard();
  await toAttendance(user);
  expect(save).toHaveBeenCalledWith('daily_log', expect.objectContaining({ siteId: 's1', submit: false }), null);
  expect(lastLog().attendance).toEqual([]);
});

test('lists only active workers, and "everyone present" marks each one for 8 hours', async () => {
  const user = userEvent.setup();
  const { lastLog } = renderWizard();
  await toAttendance(user);
  expect(screen.queryByText('Left Site')).not.toBeOnTheScreen();

  await user.press(screen.getByRole('button', { name: /Mark everyone present \(2\)/ }));
  await user.press(screen.getByRole('button', { name: /Next/ }));
  expect(lastLog().attendance.map((a) => [a.workerId, a.status, a.hours])).toEqual([['w1', 'present', 8], ['w2', 'present', 8]]);
});

test('tapping a worker moves them on: present, half day, absent', async () => {
  const user = userEvent.setup();
  const { lastLog } = renderWizard();
  await toAttendance(user);

  const tap = (name: RegExp) => user.press(screen.getByRole('button', { name }));
  await tap(/^Amani Otieno/); // present
  await tap(/^Amani Otieno/); // half day
  for (let i = 0; i < 3; i++) await tap(/^Bea Wanjiru/); // present, half day, absent
  expect(screen.getByRole('button', { name: 'Bea Wanjiru: Absent' })).toBeOnTheScreen();
  expect(screen.getByText('Present: 1 / 2')).toBeOnTheScreen();

  await user.press(screen.getByRole('button', { name: /Next/ }));
  const byWorker = Object.fromEntries(lastLog().attendance.map((a) => [a.workerId, [a.status, a.hours]]));
  expect(byWorker).toEqual({ w1: ['half_day', 4], w2: ['absent', 0] });
});

test('review blocks sending an empty log until a reason is given, then asks to confirm', async () => {
  const user = userEvent.setup();
  const { lastLog } = renderWizard();
  for (let i = 0; i < 7; i++) await user.press(await screen.findByRole('button', { name: /Next/ }));
  expect(await screen.findByText('Nobody is marked present and no reason is given')).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: /Send for approval/ })).toBeDisabled();

  await user.type(screen.getByLabelText('No work today? Give the reason'), 'Public holiday');
  await user.press(screen.getByRole('button', { name: /Send for approval/ }));
  expect(await screen.findByText('Send this log for approval?')).toBeOnTheScreen();
  const send = screen.getAllByRole('button', { name: /Send for approval/ })[0]; // the sheet's button comes before the footer's
  if (send) await user.press(send);
  expect(lastLog()).toMatchObject({ submit: true, noWorkReason: 'Public holiday' });
});
