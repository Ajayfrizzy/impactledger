import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dependencyHarness } from './helpers/dependency-harness.mjs';
import { ok } from './helpers/case-harness.mjs';
import { judgingHarness, ordinaryResources } from './helpers/judging-admission.mjs';
import { INSTALLATION } from './helpers/hosted-admission.mjs';
import { initializeConsistency } from '../src/dependencies/consistency.mjs';
import { createFollowThroughExportService } from '../src/follow-through-export/service.mjs';
import { ForgeFollowThroughRepository } from '../src/follow-through-export/repository.mjs';
import { respond } from '../src/negotiation/participation.mjs';
import { AUDIT_ENTITY, COMMITMENT_ENTITY } from '../src/commitments/schema.mjs';
import { stableId } from '../src/decisions/service.mjs';

const exportAllocation = {
  ...ordinaryResources(),
  readBytes: 12000000,
  readUnits: 1536,
  writeBytes: 16000,
};

test('workspace observation ignores property order but rejects genuine revision changes', async () => {
  const h = await dependencyHarness({ installationId: INSTALLATION });
  await initializeConsistency(h.storage, INSTALLATION, { quiescentCutover: true });
  const a = await h.newChild();
  const b = await h.newChild();
  const w = await h.newWorkspace();
  ok(await h.enroll(w, a));
  ok(await h.enroll(w, b));
  await h.propose(w, a, b);
  const repo = h.dependencyRepository;
  const read = repo.dependencyConsistency.bind(repo);
  let n = 0;
  repo.dependencyConsistency = async (tenant) => {
    const record = await read(tenant);
    return ++n % 2 ? record : Object.fromEntries(Object.entries(record).reverse());
  };
  const request = h.request({ workspaceId: w.id });
  assert.equal(ok(await h.dependencies.getDependencyWorkspace(request)).workspace.version, 4);
  repo.dependencyConsistency = async (tenant) => {
    const record = await read(tenant);
    return ++n % 2 ? record : { ...record, revision: record.revision + 1 };
  };
  const conflict = await h.dependencies.getDependencyWorkspace(request);
  assert.equal(conflict.ok, false);
  assert.equal(conflict.error.code, 'CONFLICT');
  assert.equal(conflict.error.message, 'Dependency consistency changed during observation.');
});

test('repeat acknowledgement cannot silently supersede accepted current responsibility', () => {
  const current = {
    state: 'assessing',
    consentGeneration: 3,
    participants: [
      {
        accountId: 'reviewer',
        required: true,
        approvedBy: 'manager',
        approvedAt: '2026-12-07T16:00:00.000Z',
        state: 'accepted',
        acceptedAt: '2026-12-07T16:05:00.000Z',
        generation: 3,
        version: 3,
      },
    ],
  };
  const next = structuredClone(current);
  const input = { action: 'acknowledge', expectedParticipantVersion: 3, consentGeneration: 3 };
  const parameters = {
    current,
    next,
    actor: 'reviewer',
    at: '2026-12-07T16:06:00.000Z',
    invalidate: () => assert.fail('Current acceptance must not be invalidated'),
  };
  assert.throws(() => respond({ ...parameters, input }), { code: 'CONFLICT' });
  assert.deepEqual(next, current);
  const withdrawn = respond({
    ...parameters,
    input: { ...input, action: 'withdraw', reason: 'Explicit withdrawal' },
  });
  assert.equal(withdrawn.from, 'accepted');
  assert.equal(withdrawn.to, 'withdrawn');
  assert.equal(next.participants[0].state, 'withdrawn');
  assert.equal(next.participants[0].acceptedAt, undefined);
});

async function exportFixture(dense = false) {
  const h = await dependencyHarness({ installationId: INSTALLATION });
  const a = await h.newChild(h.parent.id, 'Prerequisite handoff');
  const b = await h.newChild(h.parent.id, 'Dependent readiness');
  const c = await h.newChild(h.parent.id, 'Third supported commitment');
  if (!dense) {
    await h.fulfill(a.id);
    ok(await h.childAct(b.id, 'accept'));
    await h.fulfill(c.id);
    const workspace = await h.newWorkspace();
    ok(await h.enroll(workspace, a));
    ok(await h.enroll(workspace, b));
  }
  if (dense) {
    // Synthetic, valid-shape stress rows only, never a mutation or imported live fixture.
    // Three sampled children, 50 audit rows per child, and a 50-row candidate page.
    for (let n = 3; n < 50; n++) await h.newChild(h.parent.id, `Candidate ${n}`);
    const children = h.storage.entities.get(COMMITMENT_ENTITY);
    const audits = h.storage.entities.get(AUDIT_ENTITY);
    for (const [id, child] of children) {
      child.description = '界'.repeat(4000);
      if (![a.id, b.id, c.id].includes(id)) continue;
      child.updatedAt = '2026-11-30T00:00:00.000Z';
      child.version = 50;
      const template = [...audits.values()].find((row) => row.commitmentId === id);
      for (const [key, row] of audits) if (row.commitmentId === id) audits.delete(key);
      for (let version = 1; version <= 50; version++) {
        const key = stableId('commitmentaudit', id, String(version), 'commitment.updated');
        audits.set(key, {
          ...structuredClone(template),
          action: 'commitment.updated',
          commitmentVersion: version,
          occurredAt: new Date(
            Date.parse('2026-11-30T00:00:00.000Z') + version * 1000,
          ).toISOString(),
          changes: { description: { from: '字'.repeat(4000), to: '界'.repeat(4000) } },
        });
      }
    }
  }
  return h;
}
async function runExport(h, resources) {
  const judge = judgingHarness({ storage: h.storage, resources });
  await judge.bootstrapJudging();
  const service = createFollowThroughExportService({
    admission: h.admission,
    repository: new ForgeFollowThroughRepository({ storage: h.storage }),
    decisions: h.decisions,
    now: h.now,
  });
  const result = await judge.invoke(
    'exportDecisionFollowThrough',
    { decisionId: h.parent.id },
    service.exportDecisionFollowThrough,
  );
  const ledger = judge.ledger.findLast((row) => row.event === 'admitted-invocation');
  return { result, ledger };
}

test('old follow-through reservation fails a supported populated fixture; proposed reservation passes', async () => {
  const old = await runExport(await exportFixture());
  assert.equal(old.result.ok, false);
  assert.ok(old.ledger.usage.readBytes > 128000);
  const corrected = await runExport(await exportFixture(), {
    exportDecisionFollowThrough: exportAllocation,
  });
  assert.equal(ok(corrected.result).commitments.length, 3);
  assert.ok(corrected.ledger.usage.readBytes <= exportAllocation.readBytes);
  assert.ok(corrected.ledger.usage.readUnits <= exportAllocation.readUnits);
  assert.ok(corrected.ledger.usage.sdkRequests <= exportAllocation.sdkRequests);
  console.log(
    'follow-through old/fixed read bytes:',
    old.ledger.usage.readBytes,
    corrected.ledger.usage.readBytes,
  );
});

test('proposed export reservation accommodates dense bounded observation and preserves disclosure', async () => {
  const { result, ledger } = await runExport(await exportFixture(true), {
    exportDecisionFollowThrough: exportAllocation,
  });
  const document = ok(result);
  assert.equal(document.commitments.length, 3);
  assert.equal(ledger.detail.businessRawRows, 203);
  assert.ok(document.completeness.payloadTruncated);
  assert.equal(document.completeness.complete, false);
  assert.ok(ledger.usage.readBytes <= exportAllocation.readBytes);
  assert.ok(ledger.usage.readUnits <= exportAllocation.readUnits);
  assert.ok(ledger.usage.sdkRequests <= exportAllocation.sdkRequests);
  for (const child of document.commitments) {
    assert.equal(child.dependencyWorkspaceId, undefined);
    assert.equal(child.creationReceiptId, undefined);
  }
  console.log('dense follow-through usage:', JSON.stringify(ledger.usage));
});
