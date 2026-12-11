import { screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

vi.mock('./App', () => {
  throw new Error('synthetic private startup failure');
});

it('shows a safe error if application modules cannot initialize', async () => {
  document.body.innerHTML = '<div id="root"></div>';
  await import('./main');
  expect(await screen.findByRole('alert')).toHaveTextContent('ImpactLedger could not start');
  expect(document.body).not.toHaveTextContent('synthetic private startup failure');
});
