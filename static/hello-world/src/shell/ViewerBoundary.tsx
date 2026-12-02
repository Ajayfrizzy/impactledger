import {
  startViewerObservation,
  finishViewerObservation,
  closeViewerSession,
} from './viewer-session';
import { view } from '../bridge';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

// This identity only invalidates local state. Resolver authority always comes from Forge context.
export function ViewerBoundary({ children }: { children: ReactNode }) {
  const [observation, setObservation] = useState<{ key?: string; epoch: number; failed: boolean }>({
    epoch: 0,
    failed: false,
  });
  const [pending, setPending] = useState(true);
  const [retry, setRetry] = useState(0);
  const sequence = useRef(0);
  const subtree = useRef<HTMLDivElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!pending) {
      const target = previousFocus.current;
      previousFocus.current = null;
      if (target?.isConnected && document.hasFocus() && document.activeElement === document.body)
        target.focus({ preventScroll: true });
    }
  }, [pending, observation.epoch]);
  useEffect(() => {
    let alive = true;
    async function observe() {
      const request = ++sequence.current;
      if (subtree.current?.contains(document.activeElement))
        previousFocus.current = document.activeElement as HTMLElement;
      startViewerObservation();
      setPending(true);
      try {
        const context = (await view.getContext()) as unknown as Record<string, unknown>;
        if (!alive || request !== sequence.current) return;
        if (typeof context.accountId !== 'string' || !context.accountId.trim())
          throw new Error('No viewer');
        if (
          !['installationId', 'cloudId', 'siteUrl'].some(
            (k) => typeof context[k] === 'string' && String(context[k]).trim().length > 0,
          )
        )
          throw new Error('No installation context');
        const fields = [
          'accountId',
          'installationId',
          'cloudId',
          'siteUrl',
          'environmentId',
          'environmentType',
        ];
        if (fields.some((k) => context[k] !== undefined && typeof context[k] !== 'string'))
          throw new Error('Invalid context');
        const key = JSON.stringify(fields.map((k) => context[k] ?? null));
        finishViewerObservation(key);
        setPending(false);
        setObservation((previous) =>
          previous.key === key && !previous.failed
            ? previous
            : { key, epoch: previous.epoch + 1, failed: false },
        );
      } catch {
        if (alive && request === sequence.current) {
          finishViewerObservation();
          setPending(false);
          setObservation((previous) => ({ epoch: previous.epoch + 1, failed: true }));
        }
      }
    }
    const visible = () => {
      if (document.visibilityState === 'visible') void observe();
      else {
        sequence.current++;
        startViewerObservation();
        setPending(true);
      }
    };
    void observe();
    window.addEventListener('focus', observe);
    document.addEventListener('visibilitychange', visible);
    return () => {
      alive = false;
      closeViewerSession();
      window.removeEventListener('focus', observe);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [retry]);
  if (!observation.key)
    return (
      <main>
        <p role={observation.failed ? 'alert' : 'status'}>
          {observation.failed
            ? 'Viewer context is unavailable. Previous records and drafts have been cleared.'
            : 'Loading current viewer context…'}
        </p>
        {observation.failed && (
          <button onClick={() => setRetry((v) => v + 1)}>Retry viewer context</button>
        )}
      </main>
    );
  return (
    <>
      {pending && <p role="status">Checking current viewer context…</p>}
      <div ref={subtree} key={observation.epoch} hidden={pending} inert={pending}>
        {children}
      </div>
    </>
  );
}
