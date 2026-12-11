class SafeExportError extends Error {}
const parentFields =
  'id title description rationale projectKey status ownerAccountId createdByAccountId version createdAt updatedAt supersededByDecisionId deletionState deletionRequestedAt deletionRequestedByAccountId'.split(
    ' ',
  );
const childFields =
  'id decisionId title description assigneeAccountId createdByAccountId reviewerAccountId status cancellationDisposition dueDate createdAt updatedAt completionNote submittedByAccountId submittedAt reviewedByAccountId reviewedAt lastReason version assigneeConsentCycle reviewerConsentCycle'.split(
    ' ',
  );
const participantFields =
  'id decisionId commitmentId accountId role state confirmedByAccountId createdAt updatedAt version consentCycle'.split(
    ' ',
  );
const auditFields =
  'id decisionId commitmentId action actorAccountId occurredAt commitmentVersion parentDecisionVersion changes'.split(
    ' ',
  );
const effects =
  'participantAccountId role fromState toState fromVersion toVersion fromConsentCycle toConsentCycle cause'.split(
    ' ',
  );
const limitations =
  'eventually-consistent-indexes sampled-children maximum-three-commitments maximum-one-participant-per-commitment historical-consent-not-complete audit-observation-only no-global-completeness page-remains payload-limit'.split(
    ' ',
  );
type RecordValue = Record<string, unknown>;
function object(value: unknown): asserts value is RecordValue {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid response');
}
function keys(value: RecordValue, allowed: string[], required: string[] = []) {
  if (
    Object.keys(value).some((k) => !allowed.includes(k)) ||
    required.some((k) => !Object.hasOwn(value, k))
  )
    throw new Error('Invalid response');
}
function scalar(value: unknown, key: string) {
  if (
    [
      'version',
      'consentCycle',
      'assigneeConsentCycle',
      'reviewerConsentCycle',
      'commitmentVersion',
      'parentDecisionVersion',
    ].includes(key)
  ) {
    if (!Number.isSafeInteger(value) || (value as number) < 1 || (value as number) > 2147483647)
      throw new Error('Invalid version');
  } else if (typeof value !== 'string') throw new Error('Invalid scalar');
}
const decisionStatuses = ['draft', 'proposed', 'approved', 'archived', 'superseded'];
const childStatuses = ['assigned', 'open', 'submitted', 'fulfilled', 'cancelled'];
const roles = ['assignee', 'reviewer'];
const states = ['offered', 'confirmed', 'accepted', 'revoked', 'withdrawn'];
const actions = [
  'created',
  'updated',
  'reassigned',
  'submitted',
  'completion-accepted',
  'completion-rejected',
  'cancelled',
  'reopened',
  ...[
    'offered',
    'confirmed',
    'accepted',
    'declined',
    'withdrawn',
    'revoked',
    'reviewer-replaced',
  ].map((v) => `participation.${v}`),
].map((v) => `commitment.${v}`);
const causes = [
  'offer',
  'confirm',
  'accept',
  'decline',
  'withdraw',
  'revoke',
  'reviewer-replacement',
  'reassign',
  'reopen',
  'initial-self-offer',
];
function member(value: unknown, values: string[]) {
  if (typeof value !== 'string' || !values.includes(value)) throw new Error('Invalid enum');
}
function timestamp(value: unknown) {
  if (
    typeof value !== 'string' ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString() !== value
  )
    throw new Error('Invalid timestamp');
}
function identifier(value: unknown, prefix: string) {
  if (typeof value !== 'string' || !new RegExp(`^${prefix}_[a-f0-9]{32}$`).test(value))
    throw new Error('Invalid identifier');
}
function domain(value: unknown, key: string, kind: string) {
  scalar(value, key);
  if (key === 'status') member(value, kind === 'decision' ? decisionStatuses : childStatuses);
  if (key === 'role') member(value, roles);
  if (key === 'state') member(value, states);
  if (key === 'action') member(value, actions);
  if (key === 'cancellationDisposition') member(value, ['ordinary', 'unverified-closure']);
  if (key === 'deletionState') member(value, ['requested']);
  if (key.endsWith('At') || key === 'occurredAt') timestamp(value);
  if (key === 'decisionId' || key === 'supersededByDecisionId') identifier(value, 'decision');
  if (key === 'commitmentId') identifier(value, 'commitment');
}
export interface FollowThroughDocument {
  schemaVersion: string;
  generatedAt: string;
  decision: RecordValue;
  commitments: RecordValue[];
  participants: RecordValue[];
  auditHistory: RecordValue[];
  completeness: RecordValue;
}
export function validateFollowThrough(response: unknown, selected: string): FollowThroughDocument {
  object(response);
  if (typeof response.ok !== 'boolean') throw new Error('Invalid envelope');
  if (!response.ok) {
    keys(response, ['ok', 'error'], ['ok', 'error']);
    object(response.error);
    keys(response.error, ['code', 'message', 'fieldErrors'], ['code', 'message']);
    if (typeof response.error.code !== 'string' || typeof response.error.message !== 'string')
      throw new Error('Invalid failure');
    if (Object.hasOwn(response.error, 'fieldErrors')) {
      object(response.error.fieldErrors);
      if (Object.values(response.error.fieldErrors).some((v) => typeof v !== 'string'))
        throw new Error('Invalid fields');
    }
    const messages: Record<string, string> = {
      FORBIDDEN: 'You no longer have permission to export this decision.',
      NOT_FOUND: 'This decision is no longer available.',
      EXPORT_CHANGED: 'Decision data changed. Start a new export.',
      EXPORT_TOO_LARGE: 'This decision is too large to export safely.',
      VALIDATION_ERROR: 'The export request was invalid. Select the decision again.',
      RATE_LIMITED:
        'The reviewed request rate is exhausted. Retry only after the rate window clears.',
      ALLOCATION_EXHAUSTED:
        'The reviewed export allocation is exhausted. Ask the owner to review capacity.',
      INTERNAL_ERROR: 'The server could not prepare the follow-through export. (INTERNAL_ERROR)',
      CONFLICT: 'The server could not verify stable export records. (CONFLICT)',
    };
    throw new SafeExportError(
      (Object.hasOwn(messages, response.error.code)
        ? messages[response.error.code]
        : 'The server could not prepare the follow-through export.') +
        (response.error.message.match(/ Reference [a-f0-9-]{36}\.$/)?.[0] ?? ''),
    );
  }
  keys(response, ['ok', 'data'], ['ok', 'data']);
  if (new TextEncoder().encode(JSON.stringify(response)).length > 524288)
    throw new Error('Oversized response');
  const d = response.data;
  object(d);
  keys(
    d,
    [
      'schemaVersion',
      'generatedAt',
      'decision',
      'commitments',
      'participants',
      'auditHistory',
      'completeness',
    ],
    [
      'schemaVersion',
      'generatedAt',
      'decision',
      'commitments',
      'participants',
      'auditHistory',
      'completeness',
    ],
  );
  if (
    d.schemaVersion !== 'impactledger.follow-through-export.v1' ||
    typeof d.generatedAt !== 'string' ||
    !Number.isFinite(Date.parse(d.generatedAt)) ||
    new Date(d.generatedAt).toISOString() !== d.generatedAt
  )
    throw new Error('Invalid schema');
  object(d.decision);
  keys(d.decision, parentFields, [
    'id',
    'title',
    'status',
    'ownerAccountId',
    'createdByAccountId',
    'version',
  ]);
  if (d.decision.id !== selected) throw new Error('Wrong decision');
  identifier(d.decision.id, 'decision');
  Object.entries(d.decision).forEach(([k, v]) => domain(v, k, 'decision'));
  const childIds = new Set<string>();
  const ids = new Set<string>();
  for (const [name, allowed, max] of [
    ['commitments', childFields, 3],
    ['participants', participantFields, 3],
    ['auditHistory', auditFields, 150],
  ] as const) {
    const rows = d[name];
    if (!Array.isArray(rows) || rows.length > max) throw new Error('Invalid array');
    for (const row of rows) {
      object(row);
      keys(
        row,
        [...allowed],
        [
          'id',
          'decisionId',
          ...(name === 'commitments'
            ? ['version', 'title', 'status']
            : [
                'commitmentId',
                ...(name === 'participants'
                  ? ['accountId', 'role', 'state', 'version', 'consentCycle']
                  : [
                      'action',
                      'actorAccountId',
                      'occurredAt',
                      'commitmentVersion',
                      'parentDecisionVersion',
                      'changes',
                    ]),
              ]),
        ],
      );
      if (typeof row.id !== 'string' || ids.has(row.id) || row.decisionId !== selected)
        throw new Error('Invalid identity');
      ids.add(row.id);
      identifier(
        row.id,
        name === 'commitments'
          ? 'commitment'
          : name === 'participants'
            ? 'commitmentparticipant'
            : 'commitmentaudit',
      );
      if (name === 'commitments') childIds.add(row.id);
      else if (typeof row.commitmentId !== 'string' || !childIds.has(row.commitmentId))
        throw new Error('Invalid relationship');
      for (const [k, v] of Object.entries(row)) {
        if (k !== 'changes') domain(v, k, name);
      }
      if (name === 'auditHistory') {
        object(row.changes);
        for (const [k, v] of Object.entries(row.changes)) {
          if (k === 'evidenceChanged') {
            if (v !== true) throw new Error('Invalid activity');
          } else if (k === 'participantEffects') {
            if (!Array.isArray(v) || v.length > 2) throw new Error('Invalid effects');
            for (const e of v) {
              object(e);
              keys(e, effects, effects);
              member(e.role, roles);
              member(e.fromState, ['unset', ...states]);
              member(e.toState, states);
              member(e.cause, causes);
              scalar(e.participantAccountId, 'participantAccountId');
              for (const key of [
                'fromVersion',
                'toVersion',
                'fromConsentCycle',
                'toConsentCycle',
              ]) {
                const n = e[key];
                if (
                  !Number.isInteger(n) ||
                  (n as number) < (key.startsWith('from') ? 0 : 1) ||
                  (n as number) > 2147483647
                )
                  throw new Error('Invalid effect');
              }
            }
          } else {
            if (!childFields.includes(k) || k === 'id') throw new Error('Invalid changes');
            object(v);
            keys(v, ['from', 'to'], ['from', 'to']);
            for (const x of Object.values(v)) {
              if (x === 'unset') {
                if (['id', 'version', 'updatedAt'].includes(k)) throw new Error('Invalid sentinel');
              } else domain(x, k, 'audit');
            }
          }
        }
      }
    }
  }
  const c = d.completeness;
  object(c);
  keys(
    c,
    [
      'complete',
      'coverage',
      'snapshotConsistency',
      'categories',
      'limitations',
      'payloadTruncated',
      'returned',
    ],
    [
      'complete',
      'coverage',
      'snapshotConsistency',
      'categories',
      'limitations',
      'payloadTruncated',
      'returned',
    ],
  );
  if (
    c.complete !== false ||
    c.coverage !== 'bounded-observation' ||
    c.snapshotConsistency !== 'non-transactional' ||
    typeof c.payloadTruncated !== 'boolean' ||
    !Array.isArray(c.limitations) ||
    c.limitations.some((v) => typeof v !== 'string' || !limitations.includes(v))
  )
    throw new Error('Invalid completeness');
  if (
    limitations.slice(0, 7).some((v) => !(c.limitations as unknown[]).includes(v)) ||
    new Set(c.limitations).size !== c.limitations.length ||
    c.payloadTruncated !== c.limitations.includes('payload-limit')
  )
    throw new Error('Invalid limitations');
  for (const child of d.commitments as RecordValue[]) {
    if (
      (d.participants as RecordValue[]).filter((v) => v.commitmentId === child.id).length > 1 ||
      (d.auditHistory as RecordValue[]).filter((v) => v.commitmentId === child.id).length > 50
    )
      throw new Error('Invalid per-child allocation');
  }
  object(c.returned);
  keys(
    c.returned,
    ['commitments', 'participants', 'auditHistory'],
    ['commitments', 'participants', 'auditHistory'],
  );
  for (const k of ['commitments', 'participants', 'auditHistory'])
    if (c.returned[k] !== (d[k] as unknown[]).length) throw new Error('Invalid counts');
  object(c.categories);
  const categories = [
    'decision',
    'commitments',
    'participants',
    'auditHistory',
    'historicalOutcomes',
    'evidenceReferences',
  ];
  keys(c.categories, categories, categories);
  for (const k of categories) {
    const v = c.categories[k];
    object(v);
    keys(v, ['coverage', 'reason'], ['coverage', 'reason']);
    const excluded = ['historicalOutcomes', 'evidenceReferences'].includes(k);
    if (
      v.coverage !== (excluded ? 'excluded' : k === 'decision' ? 'observed' : 'bounded-partial') ||
      v.reason !==
        (excluded
          ? 'not-supported'
          : k === 'decision'
            ? 'direct-revalidated'
            : c.payloadTruncated
              ? 'payload-limit'
              : 'bounded-sample')
    )
      throw new Error('Invalid category');
  }
  return d as unknown as FollowThroughDocument;
}
export async function requestFollowThrough(
  selected: string,
  invoke: (name: string, payload: { decisionId: string }) => Promise<unknown>,
) {
  let response: unknown;
  try {
    response = await invoke('exportDecisionFollowThrough', { decisionId: selected });
  } catch (error) {
    throw new Error(
      'ImpactLedger could not prepare the follow-through export: no usable server response.',
      {
        cause: error,
      },
    );
  }
  try {
    return validateFollowThrough(response, selected);
  } catch (error) {
    if (error instanceof SafeExportError) throw error;
    throw new Error(
      'The follow-through export response failed validation. No file was downloaded.',
      {
        cause: error,
      },
    );
  }
}
