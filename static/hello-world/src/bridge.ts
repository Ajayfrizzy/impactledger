import { invoke as nativeInvoke } from '@forge/bridge';
import {
  guardViewerInvocation,
  captureViewerInvocation,
  viewerInvocationEpoch,
} from './shell/viewer-session';
export { view, router } from '@forge/bridge';
// Serialize ordinary foreground work inside the viewer boundary. Selection and export operations
// stay independent so a stalled prior selection cannot prevent a newer one. New viewer epochs
// get a fresh queue; interactive selection/export/closure never waits behind this auxiliary queue. Backend authority remains decisive.
let queue: { epoch: number; tail?: Promise<unknown>; size: number } | undefined;
export const invoke: typeof nativeInvoke = ((...args: Parameters<typeof nativeInvoke>) => {
  const epoch = viewerInvocationEpoch();
  if (
    epoch === undefined ||
    [
      'getDecision',
      'exportDecisionData',
      'exportDecisionFollowThrough',
      'exportDecisionConsequences',
    ].includes(args[0]) ||
    (args[0] === 'admissionOperator' && (args[1] as { action?: unknown })?.action === 'close')
  )
    return guardViewerInvocation(() => nativeInvoke(...args));
  const currentViewer = captureViewerInvocation();
  if (!queue || queue.epoch !== epoch) queue = { epoch, size: 0 };
  const owner = queue;
  if (owner.size >= 16)
    return Promise.reject(Error('Foreground request queue is full. Retry explicitly.'));
  owner.size++;
  const dispatch = () => {
    currentViewer();
    return nativeInvoke(...args);
  };
  const request = guardViewerInvocation(() =>
    owner.tail ? owner.tail.then(dispatch) : dispatch(),
  );
  const tail = request.then(
    () => undefined,
    () => undefined,
  );
  owner.tail = tail;
  void tail.then(() => {
    owner.size--;
    if (owner.tail === tail) owner.tail = undefined;
  });
  return request;
}) as typeof nativeInvoke;
