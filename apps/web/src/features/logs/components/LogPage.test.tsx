import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { LogPage } from './LogPage';

// Spring shapes: the page joins the log view with its site, users and activities.
const ROWS: Record<string, unknown> = {
  '/logs/l1': {
    id: 'l1', siteId: 's1', logDate: '2026-12-10', status: 'SUBMITTED', authorId: 'u-juma',
    weather: { morning: 'sunny', midday: 'light_rain', afternoon: 'sunny', rainHours: 1, workStopped: 'none', hoursLost: 0 },
    progress: [{ activityId: 'a1' }],
  },
  '/sites/s1': { id: 's1', name: 'Mombasa', projectId: 'p1' },
  '/users': [{ id: 'u-juma', name: 'Juma' }],
  '/projects/p1/activities': [{ id: 'a1', name: 'Blockwork', plannedQty: 18 }],
};

afterEach(() => {
  vi.restoreAllMocks();
  delete ROWS['/auth/me'];
});

function renderLog() {
  const calls: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    calls.push(`${init?.method ?? 'GET'} ${String(input)}`);
    const path = String(input).replace('/api/v1', '').split('?')[0] ?? '';
    return new Response(JSON.stringify(ROWS[path] ?? []), { status: 200 });
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/logs/l1']}>
        <Routes><Route path="/logs/:id" element={<LogPage />} /><Route path="/logs" element={<p>Queue</p>} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { approvals: () => calls.filter((c) => c.startsWith('POST') && c.includes('/approve')).length };
}

it('Cmd+A and Ctrl+A select text; they never approve the log', async () => {
  const { approvals } = renderLog();
  await screen.findByText('Blockwork');
  await userEvent.keyboard('{Meta>}a{/Meta}{Control>}a{/Control}');
  expect(approvals()).toBe(0);
});

it('plain A approves once and goes back to the queue', async () => {
  const { approvals } = renderLog();
  await screen.findByText('Blockwork');
  await userEvent.keyboard('a');
  expect(await screen.findByText('Queue')).toBeInTheDocument();
  expect(approvals()).toBe(1);
});

it('shows weather in words and a dash for missing progress, never "null%"', async () => {
  renderLog();
  expect(await screen.findByText(/midday Light rain/)).toBeInTheDocument();
  expect(screen.queryByText(/null%/)).not.toBeInTheDocument();
});

it('the log\'s own author sees no Approve or Return', async () => {
  ROWS['/auth/me'] = { id: 'u-juma' };
  renderLog();
  await screen.findByText('Blockwork');
  expect(screen.queryByRole('button', { name: /approve/i })).toBeNull();
  expect(screen.queryByRole('button', { name: /return/i })).toBeNull();
});
