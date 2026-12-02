const id = 'decision_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
export function validResponse() {
  return {
    ok: true,
    data: {
      schemaVersion: 'impactledger.follow-through-export.v1',
      generatedAt: '2026-11-28T12:00:00.000Z',
      decision: {
        id,
        title: 'A',
        status: 'draft',
        ownerAccountId: 'owner',
        createdByAccountId: 'creator',
        version: 1,
      },
      commitments: [],
      participants: [],
      auditHistory: [],
      completeness: {
        complete: false,
        coverage: 'bounded-observation',
        snapshotConsistency: 'non-transactional',
        categories: Object.fromEntries(
          [
            'decision',
            'commitments',
            'participants',
            'auditHistory',
            'historicalOutcomes',
            'evidenceReferences',
          ].map((k) => [
            k,
            {
              coverage:
                k === 'decision'
                  ? 'observed'
                  : ['historicalOutcomes', 'evidenceReferences'].includes(k)
                    ? 'excluded'
                    : 'bounded-partial',
              reason:
                k === 'decision'
                  ? 'direct-revalidated'
                  : ['historicalOutcomes', 'evidenceReferences'].includes(k)
                    ? 'not-supported'
                    : 'bounded-sample',
            },
          ]),
        ),
        limitations: [
          'eventually-consistent-indexes',
          'sampled-children',
          'maximum-three-commitments',
          'maximum-one-participant-per-commitment',
          'historical-consent-not-complete',
          'audit-observation-only',
          'no-global-completeness',
        ],
        payloadTruncated: false,
        returned: { commitments: 0, participants: 0, auditHistory: 0 },
      },
    },
  };
}
