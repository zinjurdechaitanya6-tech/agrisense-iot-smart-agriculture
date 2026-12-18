import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AppShell } from '@/components/AppShell';
import LoginPage from '@/app/login/page';
import RegisterPage from '@/app/register/page';

const mockPush = vi.fn();
const mockReplace = vi.fn();
const mockLogin = vi.fn();
const mockRegister = vi.fn();
const mockUseAuth = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
  usePathname: () => '/dashboard',
}));

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

describe('Authentication & Protected Routes', () => {
  it('submits login form and redirects to /dashboard', async () => {
    mockLogin.mockResolvedValueOnce(undefined);
    mockUseAuth.mockReturnValue({ login: mockLogin, user: null, loading: false });

    render(<LoginPage />);
    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'operator@agrisense.local' },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'StrongPass123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));

    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalledWith('operator@agrisense.local', 'StrongPass123!');
      expect(mockPush).toHaveBeenCalledWith('/dashboard');
    });
  });

  it('validates registration password length and submits valid registration', async () => {
    mockRegister.mockResolvedValueOnce(undefined);
    mockUseAuth.mockReturnValue({ register: mockRegister, user: null, loading: false });

    render(<RegisterPage />);
    fireEvent.change(screen.getByLabelText('Full Name'), { target: { value: 'Test User' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'new@agrisense.local' } });
    fireEvent.change(screen.getByLabelText('Password (min 8 chars)'), { target: { value: 'short' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Account' }));

    expect(await screen.findByText(/at least 8 characters/i)).toBeInTheDocument();
    expect(mockRegister).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Password (min 8 chars)'), {
      target: { value: 'ValidPass123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create Account' }));

    await waitFor(() => {
      expect(mockRegister).toHaveBeenCalledWith(
        'Test User',
        'new@agrisense.local',
        'ValidPass123!',
        'OPERATOR',
      );
    });
  });

  it('redirects unauthenticated users from protected AppShell to /login', async () => {
    mockReplace.mockClear();
    mockUseAuth.mockReturnValue({ user: null, loading: false, logout: vi.fn() });

    render(
      <AppShell>
        <div>Secret Dashboard</div>
      </AppShell>,
    );

    expect(screen.queryByText('Secret Dashboard')).not.toBeInTheDocument();
    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/login');
    });
  });
});
