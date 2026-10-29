import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  inferredCandidateEvidence,
  observedJiraEvidence,
  observedJiraRelationshipEvidence,
} from '../src/work-links/evidence.mjs';

const base = {
  decisionId: 'decision_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  subjectRef: { type: 'jira-work-item', id: '10001', key: 'IMP-1' },
  predicate: 'blocks',
  objectRef: { type: 'jira-work-item', id: '10002', key: 'IMP-2' },
  sourceRelationshipType: 'jira-issue-link-blocks',
  observedAt: '2026-10-29T12:00:00.000Z',
  availability: 'available',
  provenance: { reference: 'jira-link-100' },
};

describe('Impact evidence contract', () => {
  test('classifies observed Jira relationships without claiming confirmed impact', () => {
    const evidence = observedJiraEvidence(base);
    assert.equal(evidence.evidenceClass, 'observed-product-relationship');
    assert.equal(evidence.source, 'jira-rest');
    assert.equal(evidence.requiresConfirmation, false);
    assert.equal(evidence.sourceRelationshipType, 'jira-issue-link-blocks');
  });

  test('always marks inferred candidates as requiring confirmation', () => {
    const evidence = inferredCandidateEvidence({ ...base, source: 'impactledger' });
    assert.equal(evidence.evidenceClass, 'derived-candidate');
    assert.equal(evidence.requiresConfirmation, true);
  });

  test('refuses to create observed evidence for an unavailable relationship target', () => {
    assert.throws(
      () =>
        observedJiraRelationshipEvidence({
          decisionId: base.decisionId,
          workLink: { id: 'worklink_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' },
          sourceWorkItem: { id: '10001', key: 'IMP-1' },
          relationship: {
            availability: 'permission-filtered',
            id: 'protected-relationship',
            typeName: 'Privileged dependency',
            label: 'privately blocks',
            end: 'outward',
          },
          observedAt: base.observedAt,
        }),
      (error) => error.code === 'INVALID_EVIDENCE',
    );
  });
});
