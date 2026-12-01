// Cache lifecycle only. Server authorization always uses trusted Forge invocation context.
let active = false;
let pending = false;
let epoch = 0;
let identity: string | undefined;
let release: Array<() => void> = [];
const wake = () => {
  const waiting = release;
  release = [];
  waiting.forEach((resolve) => resolve());
};
export function startViewerObservation() {
  active = true;
  pending = true;
}
export function finishViewerObservation(key?: string) {
  if (!key || identity !== key) epoch++;
  identity = key;
  pending = false;
  wake();
}
export function closeViewerSession() {
  active = false;
  pending = false;
  identity = undefined;
  epoch++;
  wake();
}
export async function guardViewerInvocation<T>(run: () => Promise<T>): Promise<T> {
  if (!active) return run(); // Independently embedded component tests have no application boundary.
  if (pending || !identity) throw new Error('Viewer context must be verified before this action.');
  const started = epoch;
  let value: T | undefined;
  let failed = false;
  let error: unknown;
  try {
    value = await run();
  } catch (reason) {
    failed = true;
    error = reason;
  }
  while (active && pending && started === epoch)
    await new Promise<void>((resolve) => release.push(resolve));
  if (!active || started !== epoch || !identity) throw new Error('Viewer context changed.');
  if (failed) throw error;
  return value as T;
}

// Queue ownership is a local lifecycle epoch, never backend authorization.
export const viewerInvocationEpoch = () => (active ? epoch : undefined);
export function captureViewerInvocation() {
  if (!active) return () => {};
  if (pending || !identity) throw Error('Viewer context must be verified before this action.');
  const started = epoch;
  return () => {
    if (!active || pending || started !== epoch || !identity)
      throw Error('Viewer context changed.');
  };
}
