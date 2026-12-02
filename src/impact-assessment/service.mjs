import { protectService, protectDependencies } from '../admission/boundary.mjs';
import { DecisionError, toResolverResult } from '../decisions/errors.mjs';
import { payload, trustedContext } from '../decisions/service.mjs';
import { decisionId, rejectUnknownFields } from '../decisions/validation.mjs';
import { explicitLinkEvidence, observedJiraRelationshipEvidence } from '../work-links/evidence.mjs';
import { evidenceCoverage } from '../work-links/evidence-coverage.mjs';
import { MAX_CONCURRENT_TARGET_READS } from '../work-links/jira-work-item-provider.mjs';

export const IMPACT_ASSESSMENT_LIMITS = Object.freeze({
  explicitWorkLinks: 5,
  relationshipPagesPerLink: 1,
  relationshipsPerLink: 10,
  concurrentSources: 2,
  targetHydrationConcurrencyPerSource: MAX_CONCURRENT_TARGET_READS,
  maximumConcurrentJiraRequests: 6,
  relatedWorkItems: 40,
  maximumJiraCalls: 55,
});

const CAUSATION_LIMITATION =
  'Jira relationships provide context for review. They do not establish that this decision caused a change to related work.';
const INCOMPLETE_RELATIONSHIPS_LIMITATION =
  'One or more Jira relationships were unavailable or omitted by a safety limit.';

function availabilityFrom(error) {
  if (error instanceof DecisionError && error.code === 'WORK_ITEM_UNAVAILABLE') {
    return 'unavailable';
  }
  return 'provider-unavailable';
}

function publicDecision(decision) {
  return {
    id: decision.id,
    title: decision.title,
    status: decision.status,
    ...(decision.projectKey ? { projectKey: decision.projectKey } : {}),
    version: decision.version,
  };
}

function publicLink(link) {
  return {
    id: link.id,
    relationshipIntent: link.relationshipIntent,
    creatorAccountId: link.creatorAccountId,
    createdAt: link.createdAt,
    updatedAt: link.updatedAt,
    version: link.version,
  };
}

function explicitExplanation(link, workItem) {
  return `This decision is explicitly associated with ${workItem.key} using the “${link.relationshipIntent}” intent.`;
}

function candidateExplanation(source, relationship) {
  return `This decision is explicitly associated with ${source.key}. Jira reports that ${source.key} ${relationship.label} ${relationship.target.key}. ${relationship.target.key} may warrant review. This relationship does not establish that the decision caused a change to ${relationship.target.key}.`;
}

async function mapConcurrent(values, concurrency, operation) {
  const results = new Array(values.length);
  let nextIndex = 0;
  async function worker() {
    while (nextIndex < values.length) {
      const index = nextIndex++;
      results[index] = await operation(values[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, values.length) }, () => worker()));
  return results;
}

function groupProjects(explicitAssociations, relatedWorkItems) {
  const projects = new Map();
  function add(projectKey, item) {
    const project = projects.get(projectKey) ?? { key: projectKey, items: new Map() };
    const existing = project.items.get(item.workItem.id);
    if (existing) {
      existing.appearanceTypes = [
        ...new Set([...existing.appearanceTypes, ...item.appearanceTypes]),
      ];
    } else {
      project.items.set(item.workItem.id, item);
    }
    projects.set(projectKey, project);
  }

  for (const association of explicitAssociations) {
    if (association.workItem.availability === 'available') {
      add(association.workItem.projectKey, {
        workItem: association.workItem,
        appearanceTypes: ['explicit-association'],
      });
    }
  }
  for (const finding of relatedWorkItems) {
    add(finding.workItem.projectKey, {
      workItem: finding.workItem,
      appearanceTypes: ['potential-review-candidate'],
    });
  }

  return [...projects.values()]
    .sort((left, right) => left.key.localeCompare(right.key))
    .map((project) => ({
      key: project.key,
      items: [...project.items.values()].sort((left, right) =>
        left.workItem.key.localeCompare(right.workItem.key),
      ),
    }));
}

export function createImpactAssessmentService({
  admission,
  repository,
  workItemProvider,
  now = () => new Date().toISOString(),
}) {
  [repository, workItemProvider] = protectDependencies('impact', admission, [
    repository,
    workItemProvider,
  ]);
  if (!workItemProvider) throw new Error('A server-side Jira work-item provider is required.');

  const service = {
    generateImpactAssessment(request) {
      return toResolverResult(async () => {
        const { installationKey } = trustedContext(request);
        const input = payload(request);
        rejectUnknownFields(input, ['decisionId']);
        const id = decisionId(input.decisionId);
        const decision = await repository.getDecision(installationKey, id);
        if (!decision) throw new DecisionError('NOT_FOUND', 'Decision not found.');

        const linkPage = await repository.listWorkLinks(installationKey, {
          decisionId: id,
          status: 'active',
          limit: IMPACT_ASSESSMENT_LIMITS.explicitWorkLinks + 1,
        });
        const links = linkPage.values.slice(0, IMPACT_ASSESSMENT_LIMITS.explicitWorkLinks);
        const limitations = new Set([CAUSATION_LIMITATION]);
        if (linkPage.values.length > links.length || linkPage.nextCursor) {
          limitations.add(
            'Explicit-link processing limit reached; additional links were not assessed.',
          );
        }

        const discoveries = await mapConcurrent(
          links,
          IMPACT_ASSESSMENT_LIMITS.concurrentSources,
          async (link) => {
            try {
              const page = await workItemProvider.listVisibleRelationships(link.jiraIssueId, {
                limit: IMPACT_ASSESSMENT_LIMITS.relationshipsPerLink,
              });
              if (page.nextCursor) {
                limitations.add(
                  'Relationship-page limit reached; additional Jira relationships were not assessed.',
                );
              }
              if (page.partial) {
                limitations.add(INCOMPLETE_RELATIONSHIPS_LIMITATION);
              }
              return { link, source: page.source, page };
            } catch (error) {
              limitations.add(
                'One or more explicitly linked Jira items could not be assessed for this viewer.',
              );
              return { link, availability: availabilityFrom(error) };
            }
          },
        );

        const generatedAt = now();
        const explicitAssociations = [];
        const related = new Map();
        for (const discovery of discoveries) {
          if (!discovery.source) {
            explicitAssociations.push({
              link: publicLink(discovery.link),
              workItem: { availability: discovery.availability },
              evidence: explicitLinkEvidence(discovery.link, discovery.availability),
              explanation: 'This explicit association is unavailable to the current viewer.',
            });
            continue;
          }

          explicitAssociations.push({
            link: publicLink(discovery.link),
            workItem: { availability: 'available', ...discovery.source },
            evidence: explicitLinkEvidence(discovery.link, 'available', discovery.source),
            explanation: explicitExplanation(discovery.link, discovery.source),
          });

          for (const relationship of discovery.page.values) {
            if (relationship.availability !== 'available' || !relationship.target) {
              // Keep the limitation viewer-neutral. The response must not say
              // whether Jira denied the target, could not find it, or failed
              // while reading it.
              limitations.add(INCOMPLETE_RELATIONSHIPS_LIMITATION);
              continue;
            }
            const evidence = observedJiraRelationshipEvidence({
              decisionId: id,
              workLink: discovery.link,
              sourceWorkItem: discovery.source,
              relationship,
              observedAt: generatedAt,
            });
            const path = {
              sourceWorkItem: discovery.source,
              relationship: {
                direction: relationship.end,
                label: relationship.label,
                typeName: relationship.typeName,
              },
              evidence,
              explanation: candidateExplanation(discovery.source, relationship),
            };
            const finding = related.get(relationship.target.id) ?? {
              classification: 'potential-review-candidate',
              workItem: relationship.target,
              evidencePaths: [],
            };
            if (!finding.evidencePaths.some((existing) => existing.evidence.id === evidence.id)) {
              finding.evidencePaths.push(path);
            }
            related.set(relationship.target.id, finding);
          }
        }

        const relatedWorkItems = [...related.values()]
          .sort((left, right) => left.workItem.key.localeCompare(right.workItem.key))
          .slice(0, IMPACT_ASSESSMENT_LIMITS.relatedWorkItems);
        if (related.size > relatedWorkItems.length) {
          limitations.add(
            'Assessment response-size limit reached; additional findings were omitted.',
          );
        }
        const explanatoryLimitations = [
          CAUSATION_LIMITATION,
          ...[...limitations]
            .filter((limitation) => limitation !== CAUSATION_LIMITATION)
            .sort((left, right) => left.localeCompare(right)),
        ];
        const partial = explanatoryLimitations.length > 1;
        const coverage = evidenceCoverage(partial);

        return {
          decision: publicDecision(decision),
          generatedAt,
          explicitAssociations,
          relatedWorkItems,
          projects: groupProjects(explicitAssociations, relatedWorkItems),
          completeness: {
            ...coverage,
            // Backward-compatible alias: state continues to describe processing completeness.
            state: partial ? 'partial' : 'complete',
            limitations: explanatoryLimitations,
            processedExplicitLinks: links.length,
            limits: IMPACT_ASSESSMENT_LIMITS,
          },
        };
      });
    },
  };
  return protectService('impact', service, admission);
}
