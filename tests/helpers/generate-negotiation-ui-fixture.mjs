import { writeFile } from 'node:fs/promises';
import { caseHarness, ok } from './case-harness.mjs';
const h = await caseHarness(),
  c = await h.create();
ok(await h.act(c.id, 'assess'));
await h.consent(c.id);
const base = (extra) =>
  h.request({
    decisionId: h.parent.id,
    caseId: c.id,
    expectedDecisionVersion: 1,
    expectedVersion: h.current(c.id).version,
    clientRequestId: h.uuid(),
    ...extra,
  });
const get = () => h.service.getImpactCase(h.request({ decisionId: h.parent.id, caseId: c.id }));
const initial = await get();
const request = h.request(
  {
    decisionId: h.parent.id,
    caseId: c.id,
    expectedDecisionVersion: 1,
    expectedVersion: h.current(c.id).version,
    clientRequestId: h.uuid(),
    kind: 'participation',
    terms: {},
  },
  'affected',
);
const requestResult = await h.negotiation.createImpactProposal(request);
ok(requestResult);
const createResult = await h.negotiation.createImpactProposal(
  base({
    kind: 'case',
    terms: { proposedResolution: 'Explicitly negotiated response for migration' },
  }),
);
const p = ok(createResult).proposal;
const proposed = await get();
const getProposal = () =>
  h.negotiation.getImpactProposal(
    h.request({ decisionId: h.parent.id, caseId: c.id, proposalId: p.id }),
  );
const proposedDetail = await getProposal();
const acceptResult = await h.negotiation.actImpactProposal(
  base({
    proposalId: p.id,
    expectedProposalVersion: p.version,
    termsDigest: p.termsDigest,
    action: 'accept',
  }),
);
const accepted = ok(acceptResult).proposal;
const acceptedDetail = await getProposal(),
  acceptedCase = await get();
const applyResult = await h.negotiation.applyImpactProposal(
  base({ proposalId: p.id, expectedProposalVersion: accepted.version, termsDigest: p.termsDigest }),
);
ok(applyResult);
const appliedDetail = await getProposal(),
  appliedCase = await get();
const listResult = await h.negotiation.listImpactProposals(
  h.request({ decisionId: h.parent.id, caseId: c.id }),
);
ok(listResult);
const responseHarness = await caseHarness(),
  responseCase = await responseHarness.create();
ok(await responseHarness.act(responseCase.id, 'assess'));
await responseHarness.consent(responseCase.id);
const responseGet = () =>
  responseHarness.service.getImpactCase(
    responseHarness.request({ decisionId: responseHarness.parent.id, caseId: responseCase.id }),
  );
const responses = { initial: await responseGet() };
for (const action of ['acknowledge', 'challenge', 'decline']) {
  const c = responseHarness.current(responseCase.id),
    p = c.participants[0];
  const result = await responseHarness.act(responseCase.id, action, {
    expectedParticipantVersion: p.version,
    consentGeneration: c.consentGeneration,
    ...(action === 'acknowledge'
      ? {}
      : {
          reason:
            action === 'challenge'
              ? 'Disputed causal relationship'
              : 'Cannot own the amended scope',
        }),
  });
  ok(result);
  responses[action] = { result, detail: await responseGet() };
}
const data = {
  responses,
  fictionalLocalFixture: true,
  initial,
  requestResult,
  createResult,
  proposed,
  proposedDetail,
  acceptResult,
  acceptedDetail,
  acceptedCase,
  applyResult,
  appliedDetail,
  appliedCase,
  listResult,
};
await writeFile(
  'static/hello-world/src/cases/negotiation.fixture.json',
  JSON.stringify(data, null, 2) + '\n',
);
