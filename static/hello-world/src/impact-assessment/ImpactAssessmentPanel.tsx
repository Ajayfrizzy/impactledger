import type { ResolutionCandidate } from './map-contract';
import { OrganizationalContext } from './OrganizationalContext';
import { useEffect, useRef, useState } from 'react';

import { generateImpactAssessment } from './api';
import type { ImpactAssessment } from './types';

type AssessmentState =
  | { state: 'idle' }
  | { state: 'loading'; decisionId: string }
  | { state: 'error'; decisionId: string; message: string }
  | { state: 'ready'; decisionId: string; assessment: ImpactAssessment };

function messageFrom(error: unknown) {
  return error instanceof Error ? error.message : 'The impact assessment is unavailable.';
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

function SelectedImpactAssessmentPanel({
  decisionId,
  decisionVersion,
  sourceRevision,
  changeId,
  onOpenDecision,
  onOpenCommitment,
  onCandidate,
  onOpenCase,
}: {
  decisionId: string;
  decisionVersion?: number;
  sourceRevision?: number;
  changeId?: string;
  onOpenDecision?: (id: string) => void;
  onOpenCommitment?: (id: string) => void;
  onCandidate?: (value: ResolutionCandidate) => void;
  onOpenCase?: (id: string) => void;
}) {
  const [state, setState] = useState<AssessmentState>({ state: 'idle' });
  const requestSequence = useRef(0);

  useEffect(() => {
    requestSequence.current += 1;
  }, [decisionId]);

  const currentState =
    'decisionId' in state && state.decisionId !== decisionId ? { state: 'idle' as const } : state;

  async function generate() {
    const request = ++requestSequence.current;
    setState({ state: 'loading', decisionId });
    try {
      const assessment = await generateImpactAssessment(decisionId);
      if (request === requestSequence.current) {
        setState({ state: 'ready', decisionId, assessment });
      }
    } catch (error) {
      if (request === requestSequence.current) {
        setState({ state: 'error', decisionId, message: messageFrom(error) });
      }
    }
  }

  return (
    <section className="impact-assessment" aria-labelledby="impact-assessment-heading">
      {decisionVersion !== undefined && (
        <OrganizationalContext
          decisionId={decisionId}
          version={decisionVersion}
          sourceRevision={sourceRevision}
          changeId={changeId}
          onOpenDecision={onOpenDecision}
          onOpenCommitment={onOpenCommitment}
          onCandidate={onCandidate}
          onOpenCase={onOpenCase}
        />
      )}
      <div className="section-heading">
        <div>
          <h3 id="impact-assessment-heading">Impact assessment</h3>
          <p>Review bounded, permission-checked Jira evidence without assuming causation.</p>
        </div>
        <button
          className="button button--secondary"
          type="button"
          disabled={currentState.state === 'loading'}
          onClick={() => void generate()}
        >
          {currentState.state === 'loading'
            ? 'Assessing…'
            : currentState.state === 'ready'
              ? 'Refresh assessment'
              : 'Generate assessment'}
        </button>
      </div>

      {currentState.state === 'idle' && (
        <p className="inline-state">
          Generate an assessment to find visible first-degree Jira relationships that may warrant
          review.
        </p>
      )}
      {currentState.state === 'loading' && (
        <p className="inline-state" role="status">
          Generating a bounded impact assessment…
        </p>
      )}
      {currentState.state === 'error' && (
        <div className="inline-state inline-state--error" role="alert">
          <p>{currentState.message}</p>
          <button
            className="button button--secondary"
            type="button"
            onClick={() => void generate()}
          >
            Retry assessment
          </button>
        </div>
      )}
      {currentState.state === 'ready' && <AssessmentResult assessment={currentState.assessment} />}
    </section>
  );
}

function AssessmentResult({ assessment }: { assessment: ImpactAssessment }) {
  return (
    <div className="assessment-result">
      <p className="assessment-timestamp">Generated {formatDate(assessment.generatedAt)}</p>
      <div className="assessment-limitation" role="note">
        Results reflect the Jira relationships available to your current account. Jira permissions
        may limit what appears, so the absence of a relationship does not guarantee that none
        exists.
      </div>
      {assessment.completeness.processingState === 'partial' && (
        <div className="banner banner--warning" role="status">
          <strong>Partial assessment.</strong> Some available relationship evidence could not be
          fully processed. Results may be incomplete.
        </div>
      )}

      <div className="assessment-limitation" role="note">
        Jira relationships may identify work to review. They do not establish that this decision
        caused a downstream change.
      </div>

      <section aria-labelledby="explicit-associations-heading">
        <h4 id="explicit-associations-heading">Explicit associations</h4>
        {assessment.explicitAssociations.length === 0 ? (
          <p className="inline-state">No active Jira work links are available for assessment.</p>
        ) : (
          <ul className="assessment-list">
            {assessment.explicitAssociations.map((association) => (
              <li key={association.link.id}>
                <span className="relationship-label">Explicit association</span>
                {association.workItem.availability === 'available' ? (
                  <>
                    <strong>{association.workItem.key}</strong>
                    <p>{association.workItem.summary}</p>
                    <p>{association.explanation}</p>
                    <span className="evidence-provenance">
                      Source: ImpactLedger work link · {association.link.relationshipIntent}
                    </span>
                  </>
                ) : (
                  <p>Association details are unavailable to the current viewer.</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="review-candidates-heading">
        <h4 id="review-candidates-heading">Work that may warrant review</h4>
        {assessment.relatedWorkItems.length === 0 ? (
          <p className="inline-state">No visible first-degree Jira relationships were found.</p>
        ) : (
          <ul className="assessment-list">
            {assessment.relatedWorkItems.map((finding) => (
              <li key={finding.workItem.id}>
                <span className="relationship-label">Potential review candidate</span>
                <strong>{finding.workItem.key}</strong>
                <p>{finding.workItem.summary}</p>
                <span>
                  {finding.workItem.projectKey} · {finding.workItem.statusName}
                </span>
                <ul className="evidence-path-list">
                  {finding.evidencePaths.map((path) => (
                    <li key={path.evidence.id}>
                      <p>{path.explanation}</p>
                      <span className="evidence-provenance">
                        Jira REST · {path.relationship.typeName} · {path.relationship.direction} end
                      </span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </section>

      {assessment.projects.length > 0 && (
        <section aria-labelledby="project-groups-heading">
          <h4 id="project-groups-heading">Visible Jira projects</h4>
          <p>Project keys group visible work; they do not identify a team or imply ownership.</p>
          <div className="project-groups">
            {assessment.projects.map((project) => (
              <section key={project.key} aria-labelledby={`assessment-project-${project.key}`}>
                <h5 id={`assessment-project-${project.key}`}>{project.key}</h5>
                <ul>
                  {project.items.map((item) => (
                    <li key={item.workItem.id}>
                      <strong>{item.workItem.key}</strong> — {item.workItem.summary}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </section>
      )}

      {assessment.completeness.limitations.length > 1 && (
        <details>
          <summary>Assessment limitations</summary>
          <ul>
            {assessment.completeness.limitations.map((limitation) => (
              <li key={limitation}>{limitation}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

export function ImpactAssessmentPanel(props: Parameters<typeof SelectedImpactAssessmentPanel>[0]) {
  return (
    <SelectedImpactAssessmentPanel
      key={`${props.decisionId}:${props.decisionVersion ?? ''}:${props.sourceRevision ?? 0}:${props.changeId ?? ''}`}
      {...props}
    />
  );
}
