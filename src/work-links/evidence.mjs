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
  direction,
  explanation,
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
    ...(direction ? { direction } : {}),
    ...(explanation ? { explanation } : {}),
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

export function observedJiraRelationshipEvidence({
  decisionId,
  workLink,
  sourceWorkItem,
  relationship,
  observedAt,
}) {
  const targetAvailable = relationship.availability === 'available';
  const sourceReference = {
    type: 'jira-work-item',
    id: sourceWorkItem.id,
    key: sourceWorkItem.key,
  };
  const targetReference = targetAvailable
    ? {
        type: 'jira-work-item',
        id: relationship.target.id,
        key: relationship.target.key,
      }
    : { type: 'jira-work-item' };
  const explanation = targetAvailable
    ? `This decision is explicitly linked to ${sourceWorkItem.key}. Jira labels the relationship as “${sourceWorkItem.key} ${relationship.label} ${relationship.target.key}”. This relationship may warrant review. The available evidence does not establish that the decision caused the observed work.`
    : 'This decision has an explicit Jira link, but a related item is unavailable to the current viewer. No hidden Jira identifiers or metadata are included. The available evidence does not establish causation.';

  return observedJiraEvidence({
    decisionId,
    subjectRef: sourceReference,
    predicate: relationship.label,
    objectRef: targetReference,
    sourceRelationshipType: relationship.typeName,
    direction: relationship.end,
    observedAt,
    availability: relationship.availability,
    provenance: {
      reference: stableId('jira-relationship', workLink.id, relationship.id),
      explicitWorkLinkId: workLink.id,
      provider: 'jira-rest-v3-issue-links',
    },
    explanation,
  });
}

export function inferredCandidateEvidence(input) {
  return evidence({
    ...input,
    evidenceClass: 'derived-candidate',
    requiresConfirmation: true,
  });
}
