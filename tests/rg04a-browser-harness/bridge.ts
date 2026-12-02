// Test-only loopback transport. Never part of production Vite configuration or Forge registrations.
export const view = {
  getContext: async () => {
    const r = await fetch('/context');
    return r.json();
  },
  theme: { enable: async () => {} },
};
export async function invoke<T>(name: string, payload: unknown = {}): Promise<T> {
  const r = await fetch('/invoke', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name, payload }),
  });
  return r.json();
}
export const router = {
  open: async () => {
    throw new Error('External product navigation is not available in this loopback-only fixture.');
  },
};
