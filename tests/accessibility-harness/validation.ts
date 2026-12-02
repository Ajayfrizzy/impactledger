// Test-only transport checks mirrored from the public validators; parity is tested against them.
type Input = Record<string, unknown>;
const object = (v: unknown): v is Input => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown, max: number) =>
  typeof v === 'string' && v.trim().length > 0 && v.trim().length <= max;
const version = (v: unknown) => Number.isInteger(v) && Number(v) >= 1 && Number(v) <= 2147483647;
const id = (v: unknown, prefix: string) =>
  typeof v === 'string' && new RegExp(`^${prefix}_[a-f0-9]{32}$`).test(v);
const request = (v: unknown) =>
  typeof v === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
export function validate(name: string, value: unknown, allowed: string[]): string | undefined {
  if (!object(value)) return 'request';
  const p = value;
  if (Object.keys(p).some((k) => !allowed.includes(k))) return 'request';
  if (
    p.limit !== undefined &&
    (!Number.isInteger(p.limit) || Number(p.limit) < 1 || Number(p.limit) > 50)
  )
    return 'limit';
  if (
    p.cursor !== undefined &&
    (typeof p.cursor !== 'string' ||
      !p.cursor.length ||
      p.cursor.length > 2048 ||
      /[\x00-\x1f\x7f]/.test(p.cursor))
  )
    return 'cursor';
  if (
    p.projectKey !== undefined &&
    p.projectKey !== '' &&
    (typeof p.projectKey !== 'string' ||
      !/^[A-Z][A-Z0-9_]{1,19}$/.test(p.projectKey.trim().toUpperCase()))
  )
    return 'projectKey';
  if (p.ownedByMe !== undefined && typeof p.ownedByMe !== 'boolean') return 'ownedByMe';
  if (
    name === 'listDecisionCommitments' &&
    p.status !== undefined &&
    !['assigned', 'open', 'submitted', 'fulfilled', 'cancelled'].includes(String(p.status))
  )
    return 'status';
  if (
    name === 'listDecisionWorkLinks' &&
    !['active', 'removed'].includes(String(p.status ?? 'active'))
  )
    return 'status';
  if (
    name === 'listDecisions' &&
    p.status &&
    !['draft', 'proposed', 'approved', 'superseded', 'archived'].includes(String(p.status))
  )
    return 'status';
  if (
    !['listDecisions', 'listMyCommitments', 'createDecision'].includes(name) &&
    !id(p.decisionId, 'decision')
  )
    return 'decisionId';
  if (
    [
      'getDecisionCommitment',
      'listCommitmentParticipants',
      'listCommitmentAudit',
      'getCommitmentJiraEvidence',
      'updateDecisionCommitment',
      'actOnDecisionCommitment',
      'manageCommitmentParticipation',
    ].includes(name) &&
    !id(p.commitmentId, 'commitment')
  )
    return 'commitmentId';
  const mutation = /^(create|update|actOn|manage|request|cancel)/.test(name);
  if (mutation && !request(p.clientRequestId)) return 'clientRequestId';
  if (mutation && name !== 'createDecision' && !version(p.expectedVersion))
    return 'expectedVersion';
  if (name.includes('Commitment') && mutation && !version(p.expectedDecisionVersion))
    return 'expectedDecisionVersion';
  if (name === 'createDecision')
    for (const [k, max] of [
      ['title', 120],
      ['description', 5000],
      ['rationale', 5000],
    ] as const)
      if (!text(p[k], max)) return k;
  if (
    name === 'createDecisionCommitment' &&
    (!text(p.title, 200) || !text(p.assigneeAccountId, 256))
  )
    return 'title';
  if (name.startsWith('update')) {
    if (!object(p.patch) || !Object.keys(p.patch).length) return 'patch';
    const options =
      name === 'updateDecision'
        ? ['title', 'description', 'rationale', 'projectKey']
        : ['title', 'description', 'dueDate', 'evidenceWorkLinkId'];
    if (Object.keys(p.patch).some((k) => !options.includes(k))) return 'patch';
    for (const [k, v] of Object.entries(p.patch)) {
      if (name !== 'updateDecision' && k !== 'title' && v === null) continue;
      if (k === 'projectKey') {
        if (v === undefined || v === '') continue;
        if (typeof v !== 'string' || !/^[A-Z][A-Z0-9_]{1,19}$/.test(v.trim().toUpperCase()))
          return k;
      } else if (k === 'dueDate') {
        if (
          typeof v !== 'string' ||
          !/^[2-9]\d{3}-\d{2}-\d{2}$/.test(v) ||
          !Number.isFinite(Date.parse(v)) ||
          new Date(v).toISOString().slice(0, 10) !== v
        )
          return k;
      } else if (k === 'evidenceWorkLinkId') {
        if (!id(v, 'worklink')) return k;
      } else if (
        v !== undefined &&
        !text(
          v,
          k === 'title'
            ? name === 'updateDecision'
              ? 120
              : 200
            : name === 'updateDecision'
              ? 5000
              : 4000,
        )
      )
        return k;
      else if (name !== 'updateDecision' && v === undefined) return k;
    }
  }
  if (name === 'actOnDecisionCommitment') {
    const actions: Record<string, string[]> = {
      accept: ['expectedParticipationVersion', 'expectedConsentCycle'],
      decline: ['expectedParticipationVersion', 'expectedConsentCycle', 'reason'],
      submit: [
        'expectedParticipationVersion',
        'expectedConsentCycle',
        'completionNote',
        'evidenceWorkLinkId',
      ],
      reassign: [
        'expectedParticipationVersion',
        'expectedConsentCycle',
        'reason',
        'assigneeAccountId',
      ],
      'accept-completion': ['expectedParticipationVersion', 'expectedConsentCycle'],
      'reject-completion': ['expectedParticipationVersion', 'expectedConsentCycle', 'reason'],
      cancel: ['reason', 'cancellationDisposition'],
      reopen: ['reason'],
    };
    const a = String(p.action);
    if (!actions[a]) return 'action';
    if (
      Object.keys(p).some(
        (k) =>
          ![
            'decisionId',
            'commitmentId',
            'expectedDecisionVersion',
            'expectedVersion',
            'clientRequestId',
            'action',
            ...actions[a],
          ].includes(k),
      )
    )
      return 'request';
    if (
      ['accept', 'decline', 'submit', 'reassign'].includes(a) &&
      (!version(p.expectedParticipationVersion) || !version(p.expectedConsentCycle))
    )
      return 'expectedConsentCycle';
    if (a === 'submit' && !text(p.completionNote, 2000)) return 'completionNote';
    if (a === 'reassign' && !text(p.assigneeAccountId, 256)) return 'assigneeAccountId';
    if (
      a === 'cancel' &&
      !['ordinary', 'unverified-closure'].includes(String(p.cancellationDisposition))
    )
      return 'cancellationDisposition';
    if (
      ['decline', 'reassign', 'reject-completion', 'cancel', 'reopen'].includes(a) &&
      !text(p.reason, 1000)
    )
      return 'reason';
  }
  if (name === 'manageCommitmentParticipation') {
    if (!['offer', 'confirm', 'accept-review', 'withdraw', 'revoke'].includes(String(p.action)))
      return 'action';
    if (!['assignee', 'reviewer'].includes(String(p.role))) return 'role';
    for (const k of ['expectedParticipationVersion', 'expectedConsentCycle'])
      if (!(p.action === 'offer' && p[k] === 0) && !version(p[k])) return k;
    if (['confirm', 'revoke'].includes(String(p.action)) && !text(p.participantAccountId, 256))
      return 'participantAccountId';
    if (['withdraw', 'revoke'].includes(String(p.action)) && !text(p.reason, 1000)) return 'reason';
  }
  if ('evidenceWorkLinkId' in p && !id(p.evidenceWorkLinkId, 'worklink'))
    return 'evidenceWorkLinkId';
  if (name === 'manageCommitmentParticipation') {
    if (!['confirm', 'revoke'].includes(String(p.action)) && 'participantAccountId' in p)
      return 'participantAccountId';
    if ('reason' in p && !text(p.reason, 1000)) return 'reason';
    if ('reason' in p && !['confirm', 'withdraw', 'revoke'].includes(String(p.action)))
      return 'reason';
  }
  for (const k of ['expectedParticipationVersion', 'expectedConsentCycle'])
    if (
      k in p &&
      !(name === 'manageCommitmentParticipation' && p.action === 'offer' && p[k] === 0) &&
      !version(p[k])
    )
      return k;
  return undefined;
}
