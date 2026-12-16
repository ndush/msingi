import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { SearchPalette } from './SearchPalette';

afterEach(() => vi.restoreAllMocks());

it('Ctrl+K opens search; it finds pages and workers, and Enter goes there', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    const body = url.includes('/workers') ? [{ id: 'w1', name: 'Amani Otieno', trade: 'mason', status: 'active' }] : { items: [] };
    return new Response(JSON.stringify(body), { status: 200 });
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <SearchPalette />
        <Routes><Route path="/" element={null} /><Route path="/labour" element={<p>Labour page</p>} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const user = userEvent.setup();
  await user.keyboard('{Control>}k{/Control}');
  const box = screen.getByRole('combobox');
  await user.type(box, 'weath');
  expect(screen.getByRole('option', { name: /Weather/ })).toBeInTheDocument();

  await user.clear(box);
  await user.type(box, 'amani');
  expect(await screen.findByRole('option', { name: /Amani Otieno/ })).toHaveAttribute('aria-selected', 'true');
  await user.keyboard('{Enter}');
  expect(await screen.findByText('Labour page')).toBeInTheDocument();
});
