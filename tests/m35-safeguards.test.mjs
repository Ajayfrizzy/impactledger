import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { writeFile } from 'node:fs/promises';
import { caseHarness, ok } from './helpers/case-harness.mjs';
import { bytes } from '../src/cases/records.mjs';
test('M35-A1 exact child version protected in proposal acceptance transaction', async () => {
  const h = await caseHarness(),
    c = await h.create(),
    child = await h.newChild();
  ok(await h.act(c.id, 'assess'));
  ok(await h.childAct(child.id, 'accept'));
  ok(await h.service.linkImpactCaseCommitment(h.linkRequest(c.id, child.id)));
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
  const p = ok(
    await h.negotiation.createImpactProposal(
      base({
        kind: 'commitment',
        targetId: child.id,
        expectedTargetVersion: h.child(child.id).version,
        terms: { title: 'Proposed new scope' },
      }),
    ),
  ).proposal;
  h.storage.beforeTransactionExecute = () => {
    h.child(child.id).version++;
  };
  assert.equal(
    (
      await h.negotiation.actImpactProposal(
        base({
          proposalId: p.id,
          expectedProposalVersion: p.version,
          termsDigest: p.termsDigest,
          action: 'accept',
        }),
      )
    ).ok,
    false,
  );
  assert.equal(h.storage.entities.get('impactledger-m3-proposal').get(p.id).acceptances.length, 0);
});
for (const state of ['agreed', 'executing'])
  for (const action of ['challenge', 'decline', 'withdraw'])
    test(`M35-A2 ${action} from ${state} preserves submitted and resulting generations`, async () => {
      const h = await caseHarness(),
        c = await h.create();
      ok(await h.act(c.id, 'assess'));
      if (state === 'executing') {
        const child = await h.newChild();
        ok(await h.service.linkImpactCaseCommitment(h.linkRequest(c.id, child.id)));
      }
      await h.consent(c.id);
      ok(await h.act(c.id, 'agree'));
      if (state === 'executing') ok(await h.act(c.id, 'start-execution'));
      const before = h.current(c.id),
        p = before.participants[0];
      ok(
        await h.act(c.id, action, {
          expectedParticipantVersion: p.version,
          consentGeneration: before.consentGeneration,
          reason: 'Explicit response against original terms',
        }),
      );
      const history = ok(
        await h.service.listImpactCaseAudit(h.request({ decisionId: h.parent.id, caseId: c.id })),
      );
      const event = history.values.find((e) => e.action === action);
      assert.equal(event.changes.participant.generation, before.consentGeneration);
      assert.equal(event.changes.participant.resultingGeneration, before.consentGeneration + 1);
      assert.equal(event.changes.participant.participantVersion, p.version + 1);
      assert.equal(event.actorAccountId, 'manager');
    });
test('M35-A3 maximum multibyte and JSON escaped terms retain full exact history with wire metadata', async () => {
  const measurements = [];
  for (const [kind, from, to] of [
    ['multibyte', '🙂'.repeat(2000), '界'.repeat(4000)],
    ['escaped', '\u0000'.repeat(2000) + 'a'.repeat(2000), '\u0001'.repeat(2000) + 'b'.repeat(2000)],
  ]) {
    const h = await caseHarness(),
      c = await h.create();
    ok(await h.act(c.id, 'assess'));
    ok(
      await h.act(c.id, 'edit', {
        title: '前'.repeat(200),
        description: from,
        proposedResolution: from,
      }),
    );
    ok(
      await h.act(c.id, 'edit', {
        title: '後'.repeat(200),
        description: to,
        proposedResolution: to,
      }),
    );
    const history = ok(
      await h.service.listImpactCaseAudit(h.request({ decisionId: h.parent.id, caseId: c.id })),
    );
    const e = history.values.find((e) => e.changes.termsDelta?.description?.from === from);
    assert.equal(e.changes.termsDelta.description.to, to);
    assert.equal(e.changes.termsDelta.proposedResolution.from, from);
    const raw = [...h.storage.entities.get('impactledger-m3-audit').values()].find(
      (e) => e.changes.termsDelta?.description?.from === from,
    );
    const receipt = [...h.storage.entities.get('impactledger-m3-mutation').values()].find(
      (r) => r.state === 'completed' && r.result.description === to,
    );
    const record = h.storage.entities.get('impactledger-m3-case').get(c.id);
    measurements.push({
      kind,
      utf8TextBytes: Buffer.byteLength(to),
      caseBytes: bytes(record),
      auditBytes: bytes(raw),
      receiptBytes: bytes(receipt),
      wireBytes: h.transactionLedgers.at(-1).bytes,
    });
    assert.ok(bytes(raw) <= 65536);
    assert.ok(bytes(record) <= 32768);
    assert.ok(bytes(receipt) <= 49152);
    assert.ok(h.transactionLedgers.at(-1).bytes <= 524288);
  }
  await writeFile(
    'docs/archive/reports/evidence/R-G03C/terms-size-measurements.json',
    JSON.stringify(measurements, null, 2) + '\n',
  );
});
