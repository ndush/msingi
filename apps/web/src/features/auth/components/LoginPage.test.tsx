import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useLocale } from '../../../lib/i18n';
import { LoginPage } from './LoginPage';

afterEach(() => {
  vi.restoreAllMocks();
  useLocale.setState({ locale: 'en' });
});

describe('LoginPage', () => {
  it('shows a plain-language message, not an error code, on bad credentials', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ code: 'invalid_credentials', message: 'invalid_credentials' }), { status: 401 }),
    );
    render(<LoginPage />);
    await userEvent.type(screen.getByLabelText('Email or phone'), 'pm@demo.msingi.co.ke');
    await userEvent.type(screen.getByLabelText('Password or PIN'), 'wrong-password-123');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Phone, email, PIN or password is not correct.')).toBeInTheDocument();
  });

  it('switches to Swahili', async () => {
    render(<LoginPage />);
    await userEvent.selectOptions(screen.getByLabelText('Language'), 'sw');
    expect(screen.getByRole('heading', { name: 'Ingia' })).toBeInTheDocument();
  });

  it('one form takes an email or a phone, and a password or PIN', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ code: 'invalid_credentials' }), { status: 401 }));
    render(<LoginPage />);
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Email or phone')).toHaveAttribute('placeholder', 'you@firm.co.ke or 0712 345 678');
    await userEvent.type(screen.getByLabelText('Email or phone'), '0710 560 197');
    await userEvent.type(screen.getByLabelText('Password or PIN'), '2580');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))).toEqual({ login: '+254710560197', secret: '2580' });
  });
});
