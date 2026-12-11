export interface PendingCommand {
  method: string;
  payload: Record<string, unknown> & { clientRequestId: string };
  workspaceId?: string;
}

// The backend supplies an opaque installation/actor scope. The browser journal survives
// reloads and closed tabs. The backend still checks the actor and request fingerprint.
export function recoveryJournal(scope: string | undefined, decisionId: string) {
  const key = 'impactledger.workspace.' + scope + '.' + decisionId;
  function read(): PendingCommand | undefined {
    if (!scope || !/^[a-f0-9]{64}$/.test(scope)) throw Error('Unavailable recovery scope');
    const raw = localStorage.getItem(key);
    if (raw === null) return;
    const entry = JSON.parse(raw);
    if (
      !['createDependencyWorkspace', 'enrollDependencyCommitment', 'mutateDependencyEdge'].includes(
        entry.method,
      ) ||
      entry.payload?.decisionId !== decisionId ||
      typeof entry.payload.clientRequestId !== 'string' ||
      entry.fingerprint !== JSON.stringify([entry.method, entry.payload]) ||
      (entry.workspaceId !== undefined &&
        !/^dependencyworkspace_[a-f0-9]{32}$/.test(entry.workspaceId))
    )
      throw Error('Invalid workspace journal');
    return entry;
  }
  function matches(entry: PendingCommand) {
    const current = read();
    return (
      current &&
      JSON.stringify([current.method, current.payload]) ===
        JSON.stringify([entry.method, entry.payload])
    );
  }
  return {
    async exclusively(run: () => Promise<void>) {
      if (!navigator.locks) throw Error('Exclusive recovery storage unavailable');
      await navigator.locks.request(key, { ifAvailable: true }, async (lock) => {
        if (!lock) throw Error('Workspace command in progress in another tab');
        await run();
      });
    },
    peek() {
      try {
        return read();
      } catch {
        return undefined;
      }
    },
    begin(method: string, fields: Record<string, unknown>) {
      if (read()) throw Error('Workspace command pending');
      const payload = JSON.parse(
        JSON.stringify({ ...fields, clientRequestId: crypto.randomUUID() }, (_key, value) =>
          value && typeof value === 'object' && !Array.isArray(value)
            ? Object.fromEntries(
                Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
              )
            : value,
        ),
      ) as PendingCommand['payload'];
      // Preallocate the acknowledgement slot before dispatch so recording the returned ID
      // never needs more quota than the already durable uncertain journal.
      const entry = {
        method,
        payload,
        fingerprint: JSON.stringify([method, payload]),
        acknowledgementRoom: ' '.repeat(80),
      };
      localStorage.setItem(key, JSON.stringify(entry));
      return entry;
    },
    acknowledge(entry: PendingCommand, workspaceId: string) {
      if (!matches(entry)) throw Error('Workspace journal changed');
      localStorage.setItem(
        key,
        JSON.stringify({
          method: entry.method,
          payload: entry.payload,
          fingerprint: JSON.stringify([entry.method, entry.payload]),
          workspaceId,
        }),
      );
    },
    clear(entry: PendingCommand) {
      if (matches(entry)) localStorage.removeItem(key);
    },
  };
}
