import { writeFile } from 'node:fs/promises';
import { caseHarness, ok } from './case-harness.mjs';
const h = await caseHarness();
const createResult = await h.service.createImpactCase(h.createRequest());
const c = ok(createResult).case;
const get = () => h.service.getImpactCase(h.request({ decisionId: h.parent.id, caseId: c.id }));
const identified = await get();
const assessResult = await h.act(c.id, 'assess');
ok(assessResult);
const assessing = await get();
const child = await h.newChild();
ok(await h.service.linkImpactCaseCommitment(h.linkRequest(c.id, child.id)));
const linked = await get();
const joinResult = await h.act(c.id, 'nominate', {
  participantAccountId: 'manager',
  expectedParticipantVersion: 0,
  required: true,
  reason: 'Explicitly require manager responsibility',
});
ok(joinResult);
const joined = await get();
const acceptResult = await h.act(c.id, 'accept-responsibility', {
  expectedParticipantVersion: 1,
  consentGeneration: h.current(c.id).consentGeneration,
});
ok(acceptResult);
const accepted = await get();
const agreeResult = await h.act(c.id, 'agree');
ok(agreeResult);
const agreed = await get();
const startResult = await h.act(c.id, 'start-execution');
ok(startResult);
const executing = await get();
await h.fulfill(child.id);
const childDetail = await h.commitments.getDecisionCommitment(
  h.request({ decisionId: h.parent.id, commitmentId: child.id }),
);
ok(childDetail);
const resolveResult = await h.act(c.id, 'resolve', {
  expectedCommitmentVersions: { [child.id]: h.child(child.id).version },
});
ok(resolveResult);
const resolved = await get();
const history = await h.service.listImpactCaseAudit(
  h.request({ decisionId: h.parent.id, caseId: c.id }),
);
ok(history);
const childList = await h.commitments.listDecisionCommitments(
  h.request({ decisionId: h.parent.id, limit: 20 }),
);
ok(childList);
const data = {
  childList,
  fictionalLocalFixture: true,
  decision: h.parent,
  candidate: h.candidate(),
  createResult,
  identified,
  assessResult,
  assessing,
  linked,
  joinResult,
  joined,
  acceptResult,
  accepted,
  agreeResult,
  agreed,
  startResult,
  executing,
  childDetail,
  resolveResult,
  resolved,
  history,
};
await writeFile(
  'static/hello-world/src/cases/case.fixture.json',
  JSON.stringify(data, null, 2) + '\n',
);
