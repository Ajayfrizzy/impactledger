import { CASE } from '../cases/schema.mjs';
import { buildMap } from './map.mjs';
import { publicCommitment } from '../commitments/service.mjs';
import { validCommitted } from '../changes/records.mjs';
import { protectService, protectDependencies } from '../admission/boundary.mjs';
import { trustedContext, payload } from '../decisions/service.mjs';
import { decisionId, expectedVersion, rejectUnknownFields } from '../decisions/validation.mjs';
import { toResolverResult, DecisionError } from '../decisions/errors.mjs';
import { bytes, digest } from '../changes/records.mjs';
export function createGraphContextService({
  admission,
  repository,
  provider,
  commitmentsRepository,
  changesRepository,
  caseRepository,
  now = () => new Date().toISOString(),
  onLedger = () => {},
}) {
  [repository, provider, commitmentsRepository, changesRepository, caseRepository] =
    protectDependencies('graphContext', admission, [
      repository,
      provider,
      commitmentsRepository,
      changesRepository,
      caseRepository,
    ]);
  return protectService(
    'graphContext',
    {
      getDecisionGraphContext(request) {
        return toResolverResult(
          async () => {
            const { installationKey: tenant, actorAccountId: actor } = trustedContext(request);
            const input = payload(request);
            rejectUnknownFields(input, ['decisionId', 'expectedDecisionVersion', 'changeId']);
            const id = decisionId(input.decisionId),
              version = expectedVersion(input.expectedDecisionVersion);
            const ledger = {
              storageReads: 0,
              jiraCalls: 0,
              graphCalls: 0,
              rawNodes: 0,
              graphBytes: 0,
              writes: 0,
            };
            Object.defineProperty(ledger, 'deadline', { value: Date.now() + 20000 });
            const read = async (fn) => {
              if (Date.now() >= ledger.deadline) throw new Error('Context deadline exceeded');
              if (++ledger.storageReads > 22) throw new Error('Read budget');
              return fn();
            };
            const initialConsistency = await read(() => repository.dependencyConsistency?.(tenant));
            const parent = await read(() => repository.getDecision(tenant, id));
            if (!parent || parent.id !== id)
              throw new DecisionError('NOT_FOUND', 'Decision not found.');
            if (parent.version !== version)
              throw new DecisionError('CONFLICT', 'Decision changed. Refresh it first.');
            const observedAt = now();
            const output = {
              decisionId: id,
              decisionVersion: version,
              observedAt,
              findings: [],
              branches: [],
              coverage: 'bounded-observation',
              complete: false,
              limitations: [
                'current-viewer-only',
                'scope-withheld-empty-is-ambiguous',
                'non-transactional',
                'no-causation',
                'no-persistent-snapshot',
                'source-associations-sampled',
                'jira-relationships-sampled',
                'project-team-sampled',
                'commitments-sampled',
                'cases-sampled',
                'inbound-predecessors-not-enumerated',
                'association-index-eventually-consistent',
              ],
            };
            let cloud = request.context.cloudId;
            const providerAllowed =
              typeof cloud === 'string' &&
              /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(cloud);
            if (!providerAllowed) {
              cloud = undefined;
              output.branches.push({ kind: 'source', coverage: 'unavailable' });
            }
            let cases = [];
            if (caseRepository) {
              const p = await read(() => caseRepository.page(CASE, id, undefined, 3));
              if (!p || !Array.isArray(p.values) || p.values.length > 3)
                throw new Error('Invalid case page');
              cases = p.values.filter((c) => c.decisionId === id);
            }
            let commitments = [];
            let successor;
            let selectedChange;
            if (commitmentsRepository) {
              const p = await read(() =>
                commitmentsRepository.listCommitments(tenant, id, { limit: 5 }),
              );
              if (!p || !Array.isArray(p.values) || p.values.length > 5)
                throw new Error('Invalid commitment page');
              commitments = p.values.map(publicCommitment).filter((v) => v && v.decisionId === id);
            }
            if (parent.supersededByDecisionId) {
              const targetId = decisionId(parent.supersededByDecisionId);
              if (targetId === id) throw new Error('Invalid successor');
              successor = await read(() => repository.getDecision(tenant, targetId));
              if (!successor) output.limitations.push('successor-unavailable');
            }
            if (input.changeId !== undefined) {
              if (!/^decisionchange_[a-f0-9]{32}$/.test(input.changeId) || !changesRepository)
                throw new DecisionError('VALIDATION_ERROR', 'Invalid change context.');
              selectedChange = await read(() => changesRepository.get(tenant, input.changeId));
              if (
                !validCommitted(selectedChange, input.changeId) ||
                selectedChange.decisionId !== id ||
                selectedChange.toVersion > version
              )
                throw new Error('Invalid change context');
              output.changeContext = {
                id: input.changeId,
                decisionId: id,
                fromVersion: selectedChange.fromVersion,
                toVersion: selectedChange.toVersion,
              };
            }
            const page = providerAllowed
              ? await read(() =>
                  repository.listWorkLinks(tenant, { decisionId: id, status: 'active', limit: 2 }),
                )
              : { values: [] };
            if (!page || !Array.isArray(page.values) || page.values.length > 2)
              throw new Error('Invalid source page');
            const sources = [];
            const issueCache = new Map();
            const issueRead = (key) => {
              if (!issueCache.has(key))
                issueCache.set(
                  key,
                  Promise.resolve().then(() => provider.jiraSource(key, ledger)),
                );
              return issueCache.get(key);
            };
            const seenLinks = new Map();
            for (const link of page.values) {
              if (seenLinks.has(link.id)) {
                if (digest(seenLinks.get(link.id)) !== digest(link))
                  throw new Error('Conflicting source associations');
                continue;
              }
              seenLinks.set(link.id, link);
              if (
                link.decisionId !== id ||
                link.status !== 'active' ||
                !/^worklink_[a-f0-9]{32}$/.test(link.id) ||
                !Number.isSafeInteger(link.version)
              )
                continue;
              try {
                const issue = await issueRead(link.jiraIssueId);
                if (
                  !['key', 'summary', 'projectKey', 'projectName'].every(
                    (k) => typeof issue[k] === 'string',
                  )
                )
                  throw new Error('Invalid viewer metadata');
                sources.push({ link, issue });
                output.findings.push({
                  id: digest(['jira-rest', link.id]),
                  provider: 'jira-rest',
                  contractVersion: 2,
                  kind: 'explicit-link',
                  source: id,
                  target: {
                    id: issue.id,
                    type: 'JiraWorkItem',
                    label: `${issue.key} · ${issue.summary}`,
                    key: issue.key,
                  },
                  path: [link.id],
                  observedAt,
                  coverage: 'observed',
                });
              } catch (error) {
                output.branches.push({
                  kind: 'source',
                  coverage:
                    error?.code === 'PROVIDER_PERMISSION_DENIED'
                      ? 'permission-denied'
                      : 'unavailable',
                });
              }
            }
            const projectFinding = (issue, link, relation) => ({
              id: digest([
                'issue-project',
                issue.id,
                issue.projectId,
                link.id,
                relation?.relationshipId ?? 'direct',
              ]),
              provider: 'jira-rest',
              contractVersion: 2,
              kind: 'issue-project',
              source: issue.id,
              target: {
                id: issue.projectId,
                type: 'JiraSpace',
                label: `${issue.projectKey} · ${issue.projectName}`,
              },
              path: [link.id, ...(relation ? [relation.relationshipId] : [])],
              observedAt,
              coverage: 'observed',
            });
            for (const { issue, link } of sources)
              output.findings.push(projectFinding(issue, link));
            const add = (kind, source, node, path, coverage) =>
              output.findings.push({
                id: digest([kind, source, node.id, path]),
                provider: 'teamwork-graph',
                contractVersion: 2,
                kind: { goals: 'issue-goal', teams: 'space-team', spaces: 'team-space' }[kind],
                source,
                target: node,
                path,
                observedAt,
                coverage,
              });
            for (const { issue, link } of sources)
              for (const relation of issue.relationships) {
                try {
                  const target = await issueRead(relation.id);
                  output.findings.push({
                    id: digest([
                      'jira-relationship',
                      issue.id,
                      target.id,
                      relation.direction,
                      relation.typeId,
                      relation.relationshipId,
                      link.id,
                    ]),
                    provider: 'jira-rest',
                    contractVersion: 2,
                    kind: 'issue-relationship',
                    source: issue.id,
                    target: {
                      id: target.id,
                      type: 'JiraWorkItem',
                      label: `${target.key} · ${target.summary}`,
                      key: target.key,
                    },
                    path: [link.id, relation.direction],
                    relationship: {
                      direction: relation.direction,
                      typeId: relation.typeId,
                      relationshipId: relation.relationshipId,
                      type: relation.type ?? 'relationship',
                      label: relation.label ?? 'related work',
                    },
                    observedAt,
                    coverage: 'observed',
                  });
                  output.findings.push(projectFinding(target, link, relation));
                } catch {
                  output.branches.push({ kind: 'relationship', coverage: 'unavailable' });
                }
              }
            const teams = [];
            const query = async (kind, source, path) => {
              try {
                const result = await provider.query(kind, source, cloud, ledger);
                output.branches.push({ kind, coverage: result.coverage });
                for (const node of result.nodes) {
                  add(kind, source, node, path, result.coverage);
                  if (kind === 'teams' && !teams.some((v) => v.id === node.id)) teams.push(node);
                }
                return result;
              } catch (error) {
                if (ledger.graphBytes > 131072 || ledger.rawNodes > 35)
                  throw new Error('Provider budget exhausted', { cause: error });
                output.branches.push({
                  kind,
                  coverage:
                    error?.code === 'PROVIDER_PERMISSION_DENIED'
                      ? 'permission-denied'
                      : 'unavailable',
                });
                return undefined;
              }
            };
            const queriedIssues = new Set();
            for (const { issue, link } of sources) {
              if (queriedIssues.has(issue.id)) continue;
              queriedIssues.add(issue.id);
              await query('goals', `ari:cloud:jira:${cloud}:issue/${issue.id}`, [link.id]);
            }
            if (sources[0])
              await query(
                'teams',
                `ari:cloud:jira:${cloud}:project/${sources[0].issue.projectId}`,
                [sources[0].link.id],
              );
            if (teams.length > 2) output.limitations.push('team-traversal-sampled');
            for (const team of teams.slice(0, 2))
              await query('spaces', team.id, [sources[0].link.id, team.id]);
            // Reuse observations across authorized roots without repeating provider hydration.
            // Distinct explicit associations retain distinct provenance even for one logical issue.
            for (const fact of [...output.findings]) {
              if (fact.provider !== 'teamwork-graph') continue;
              const origin = sources.find((v) => v.link.id === fact.path[0]);
              for (const candidate of sources) {
                if (candidate.link.id === fact.path[0]) continue;
                const matches =
                  fact.kind === 'issue-goal'
                    ? candidate.issue.id === origin?.issue.id
                    : candidate.issue.projectId === origin?.issue.projectId;
                if (!matches) continue;
                const path = [candidate.link.id, ...fact.path.slice(1)];
                output.findings.push({
                  ...fact,
                  path,
                  id: digest([fact.kind, fact.source, fact.target.id, path]),
                });
              }
            }
            // No provider result survives a changed/removed source association or decision version.
            const finalIssues = new Map();
            for (const { link, issue } of sources) {
              const finalLink = await read(() => repository.getWorkLink(tenant, link.id));
              if (
                !finalLink ||
                finalLink.decisionId !== id ||
                finalLink.version !== link.version ||
                finalLink.status !== 'active' ||
                finalLink.jiraIssueId !== link.jiraIssueId
              )
                throw new DecisionError('CONFLICT', 'Source evidence changed. Refresh context.');
              if (!finalIssues.has(issue.id))
                finalIssues.set(
                  issue.id,
                  Promise.resolve().then(() => provider.jiraSource(issue.id, ledger)),
                );
              const finalIssue = await finalIssues.get(issue.id);
              if (
                finalIssue.projectId !== issue.projectId ||
                finalIssue.updatedAt !== issue.updatedAt
              )
                throw new DecisionError('CONFLICT', 'Source evidence changed. Refresh context.');
            }
            for (const child of cases) {
              const finalCase = await read(() => caseRepository.get(CASE, child.id));
              if (!finalCase || digest(finalCase) !== digest(child))
                throw new DecisionError('CONFLICT', 'Case context changed. Refresh context.');
            }
            for (const child of commitments) {
              const finalChild = publicCommitment(
                await read(() => commitmentsRepository.getCommitment(tenant, child.id)),
              );
              if (!finalChild || digest(finalChild) !== digest(child))
                throw new DecisionError('CONFLICT', 'Commitment context changed. Refresh context.');
            }
            if (successor) {
              const finalSuccessor = await read(() => repository.getDecision(tenant, successor.id));
              if (!finalSuccessor || digest(finalSuccessor) !== digest(successor))
                throw new DecisionError('CONFLICT', 'Successor changed. Refresh context.');
            }
            if (selectedChange) {
              const finalChange = await read(() => changesRepository.get(tenant, input.changeId));
              if (!finalChange || digest(finalChange) !== digest(selectedChange))
                throw new DecisionError('CONFLICT', 'Change context changed. Refresh context.');
            }
            if (providerAllowed) {
              const finalPage = await read(() =>
                repository.listWorkLinks(tenant, { decisionId: id, status: 'active', limit: 2 }),
              );
              if (!finalPage || !Array.isArray(finalPage.values))
                throw new Error('Invalid source recheck');
              const signature = (p) =>
                digest(
                  p.values
                    .map((v) => [v.id, v.version, v.status, v.decisionId, v.jiraIssueId])
                    .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
                );
              if (signature(finalPage) !== signature(page))
                throw new DecisionError(
                  'CONFLICT',
                  'Source associations changed. Refresh context.',
                );
            }
            const finalConsistency = await read(() => repository.dependencyConsistency?.(tenant));
            if (digest(initialConsistency ?? null) !== digest(finalConsistency ?? null))
              throw new DecisionError(
                'CONFLICT',
                'Dependency context changed. Reassess explicitly.',
              );
            const final = await read(() => repository.getDecision(tenant, id));
            if (!final || digest(final) !== digest(parent))
              throw new DecisionError('CONFLICT', 'Decision changed. Refresh context.');
            const distinct = new Map();
            for (const f of output.findings) {
              if (distinct.has(f.id) && digest(distinct.get(f.id)) !== digest(f))
                throw new Error('Conflicting evidence identity');
              distinct.set(f.id, f);
            }
            output.findings = [...distinct.values()];
            const binding = digest([tenant, cloud ?? 'no-site']);
            output.contractVersion = 3;
            output.siteId = cloud ?? null;
            output.sourceBindings = sources.map((v) => ({
              workLinkId: v.link.id,
              version: v.link.version,
            }));
            output.generation = digest([
              binding,
              digest(actor),
              digest(initialConsistency ?? null),
              id,
              version,
              observedAt,
              output.sourceBindings,
              output.findings,
              commitments.map((v) => [v.id, v.version]),
              cases.map((v) => [v.id, v.version]),
              successor ? [successor.id, successor.version] : null,
              output.changeContext ?? null,
            ]);
            output.graph = buildMap({
              parent,
              cloud,
              binding,
              findings: output.findings,
              commitments,
              cases,
              successor,
              observedAt,
            });
            output.limitations.push(...output.graph.limitations);
            if (bytes({ ok: true, data: output }) > 524288) throw new Error('Response budget');
            onLedger({ ...ledger, responseBytes: bytes({ ok: true, data: output }) });
            return output;
          },
          { operationId: 'context.teamwork-graph' },
        );
      },
    },
    admission,
  );
}
