import { DecisionError } from '../decisions/errors.mjs';
import { stableId } from '../decisions/service.mjs';

export const EVIDENCE_CLASSES = Object.freeze([
  'explicit-link',
  'observed-product-relationship',
  'derived-candidate',
]);

export const EVIDENCE_AVAILABILITY = Object.freeze([
  'available',
  'permission-filtered',
  'missing',
  'provider-unavailable',
  'stale',
]);

function evidence({
  decisionId,
  subjectRef,
  predicate,
  objectRef,
  evidenceClass,
  source,
  sourceRelationshipType,
  observedAt,
  availability,
  requiresConfirmation,
  provenance,
}) {
  if (!EVIDENCE_CLASSES.includes(evidenceClass)) {
    throw new DecisionError('INVALID_EVIDENCE', 'The evidence class is not supported.');
  }
  if (!EVIDENCE_AVAILABILITY.includes(availability)) {
    throw new DecisionError('INVALID_EVIDENCE', 'The evidence availability is not supported.');
  }
  if (evidenceClass === 'derived-candidate' && requiresConfirmation !== true) {
    throw new DecisionError(
      'INVALID_EVIDENCE',
      'Inferred candidates must remain explicitly unconfirmed.',
    );
  }

  return {
    id: stableId(
      'evidence',
      evidenceClass,
      decisionId,
      predicate,
      objectRef.id ?? 'redacted',
      provenance.reference,
    ),
    decisionId,
    subjectRef,
    predicate,
    objectRef,
    evidenceClass,
    source,
    ...(sourceRelationshipType ? { sourceRelationshipType } : {}),
    observedAt,
    availability,
    requiresConfirmation,
    provenance,
  };
}

export function explicitLinkEvidence(link, availability, visibleWorkItem) {
  return evidence({
    decisionId: link.decisionId,
    subjectRef: { type: 'impactledger-decision', id: link.decisionId },
    predicate: link.relationshipIntent,
    objectRef:
      availability === 'available'
        ? { type: 'jira-work-item', id: visibleWorkItem.id, key: visibleWorkItem.key }
        : { type: 'jira-work-item' },
    evidenceClass: 'explicit-link',
    source: 'impactledger',
    observedAt: link.updatedAt,
    availability,
    requiresConfirmation: false,
    provenance: { reference: link.id, actorAccountId: link.creatorAccountId },
  });
}

export function observedJiraEvidence(input) {
  return evidence({
    ...input,
    evidenceClass: 'observed-product-relationship',
    source: 'jira-rest',
    requiresConfirmation: false,
  });
}

export function inferredCandidateEvidence(input) {
  return evidence({
    ...input,
    evidenceClass: 'derived-candidate',
    requiresConfirmation: true,
  });
}
