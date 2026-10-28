import { invoke } from '@forge/bridge';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import App from './App';

vi.mock('@forge/bridge', () => ({
  invoke: vi.fn(),
}));

const mockedInvoke = vi.mocked(invoke);

describe('App', () => {
  beforeEach(() => {
    mockedInvoke.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('invokes the existing resolver contract and displays its response', async () => {
    mockedInvoke.mockResolvedValue('Hello world!');

    render(<App />);

    expect(screen.getByRole('heading', { name: 'Application smoke test' })).toBeInTheDocument();
    expect(screen.getByText('Ready')).toBeInTheDocument();
    expect(screen.getByText('Checking resolver…')).toBeInTheDocument();
    expect(mockedInvoke).toHaveBeenCalledWith('getText', {
      example: 'my-invoke-variable',
    });
    expect(await screen.findByText('Connected — Hello world!')).toBeInTheDocument();
  });

  it('shows a safe message if the resolver rejects', async () => {
    mockedInvoke.mockRejectedValue(new Error('resolver unavailable'));

    render(<App />);

    expect(screen.getByText('Ready')).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Unavailable — the resolver could not be reached.',
    );
  });
});
