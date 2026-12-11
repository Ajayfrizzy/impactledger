import { useEffect, useState, type ReactNode } from 'react';
import { invoke } from '../bridge';

type Status =
  | 'WAITING_FOR_INSTALLATION'
  | 'SETUP_REQUIRED'
  | 'INITIALIZING'
  | 'READY'
  | 'CLOSED'
  | 'RECOVERY_REQUIRED';
type SetupState = { status: Status; canAdvance: boolean; canClose: boolean };
type Action = 'native-status' | 'native-advance' | 'native-close';
const messages: Record<Status, string> = {
  WAITING_FOR_INSTALLATION:
    'Waiting for trusted installation evidence. Refresh after installation completes.',
  SETUP_REQUIRED:
    'A Jira administrator must initialize this installation before product access is available.',
  INITIALIZING:
    'Setup is incomplete. Continue each verified initialization step; no product writes are allowed yet.',
  READY: 'ImpactLedger is ready.',
  CLOSED: 'Access is closed. Contact the application owner for reviewed recovery.',
  RECOVERY_REQUIRED:
    'Installation state is incomplete or inconsistent. Do not reinstall or reset records. Contact the application owner.',
};

async function request(action: Action): Promise<SetupState> {
  const raw = await invoke<{ ok: boolean; data?: SetupState }>('admissionOperator', {
    action,
    requestId: globalThis.crypto.randomUUID(),
    ...(action === 'native-advance' ? { acknowledgeVisibility: true } : {}),
  });
  const response = 'body' in raw ? raw.body : raw;
  const data = response?.data;
  if (
    response?.ok !== true ||
    !data ||
    !Object.hasOwn(messages, data.status) ||
    typeof data.canAdvance !== 'boolean' ||
    typeof data.canClose !== 'boolean'
  ) {
    throw new Error('The setup request was not confirmed. Refresh status before retrying.');
  }
  return data;
}

// Only the reviewed native-production build selects this component. Client state is never a grant.
export function NativeOnboarding({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SetupState>();
  const [pending, setPending] = useState(true);
  const [error, setError] = useState('');
  const [confirmClose, setConfirmClose] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  useEffect(() => {
    let alive = true;
    void request('native-status')
      .then(
        (data) => {
          if (alive) setState(data);
        },
        () => {
          if (alive) setError('Setup status is unavailable. Refresh to try again.');
        },
      )
      .finally(() => {
        if (alive) setPending(false);
      });
    return () => {
      alive = false;
    };
  }, []);
  async function run(action: Action) {
    if (pending) return;
    setPending(true);
    setError('');
    setConfirmClose(false);
    // Remove the previously ready presentation on an uncertain response; backend remains decisive.
    setState(undefined);
    try {
      setState(await request(action));
    } catch {
      setError('The setup request was not confirmed. Refresh status before retrying.');
    } finally {
      setPending(false);
    }
  }
  return (
    <>
      {(state?.status !== 'READY' || state.canClose) && (
        <section className="decision-form" aria-label="ImpactLedger installation setup">
          <h2>Installation setup</h2>
          {error && <p role="alert">{error}</p>}
          <p role="status">
            {pending
              ? 'Checking installation…'
              : state
                ? messages[state.status]
                : 'Setup status unavailable.'}
          </p>
          {state?.status === 'SETUP_REQUIRED' && state.canAdvance && (
            <div>
              <p>
                ImpactLedger-authored records are shared with authenticated users of this
                installation. Jira and Teamwork Graph protected information remains subject to each
                user's provider permissions. Changes remain subject to existing ownership,
                participation and authorization rules.
              </p>
              <label>
                <input
                  type="checkbox"
                  checked={acknowledged}
                  onChange={(event) => setAcknowledged(event.target.checked)}
                />{' '}
                I acknowledge this visibility and authorization policy.
              </label>
            </div>
          )}
          <div className="button-row">
            <button
              type="button"
              className="button button--secondary"
              disabled={pending}
              onClick={() => void run('native-status')}
            >
              Refresh status
            </button>
            {state?.canAdvance && (
              <button
                type="button"
                className="button button--primary"
                disabled={pending || (state.status === 'SETUP_REQUIRED' && !acknowledged)}
                onClick={() => void run('native-advance')}
              >
                Continue setup
              </button>
            )}
            {state?.canClose && !confirmClose && (
              <button
                type="button"
                className="button button--secondary"
                disabled={pending}
                onClick={() => setConfirmClose(true)}
              >
                Close access
              </button>
            )}
            {state?.canClose && confirmClose && (
              <button
                type="button"
                className="button button--secondary"
                disabled={pending}
                onClick={() => void run('native-close')}
              >
                Confirm closure (reviewed recovery required)
              </button>
            )}
          </div>
        </section>
      )}
      {state?.status === 'READY' && children}
    </>
  );
}
