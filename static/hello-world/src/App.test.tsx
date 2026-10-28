import { invoke } from '@forge/bridge';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import App from './App';

vi.mock('@forge/bridge', () => ({
  invoke: vi.fn(),
}));

const mockedInvoke = vi.mocked(invoke);

describe('App', () => {
  beforeEach(() => {
    mockedInvoke.mockReset();
  });

  it('invokes the existing resolver contract and displays its response', async () => {
    mockedInvoke.mockResolvedValue('Hello world!');

    render(<App />);

    expect(screen.getByText('Loading…')).toBeInTheDocument();
    expect(mockedInvoke).toHaveBeenCalledWith('getText', {
      example: 'my-invoke-variable',
    });
    expect(await screen.findByText('Hello world!')).toBeInTheDocument();
  });

  it('shows a safe message if the resolver rejects', async () => {
    mockedInvoke.mockRejectedValue(new Error('resolver unavailable'));

    render(<App />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'ImpactLedger could not load. Please try again.',
    );
  });
});
