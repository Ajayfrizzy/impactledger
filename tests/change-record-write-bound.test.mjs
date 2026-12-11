import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { scopeStorage } from '../src/admission/scoped-storage.mjs';
import { runRequest } from '../src/admission/request-scope.mjs';
import { CHANGE_ENTITY, MAX_CHANGE_RECORD_BYTES } from '../src/changes/records.mjs';

function mock() {
  let writes = 0;
  const raw = {
    entity() {
      return {
        async set() {
          writes++;
        },
      };
    },
    transact() {
      return {
        set() {
          return this;
        },
        check() {
          return this;
        },
        async execute() {
          writes++;
        },
      };
    },
  };
  return { storage: scopeStorage(raw), writes: () => writes };
}
const valueWithBytes = (size) => ({ text: 'x'.repeat(size - Buffer.byteLength('{"text":""}')) });

test('standalone change record writes enforce the existing 160 KiB serialized bound before SDK dispatch', async () => {
  const h = mock();
  const valid = valueWithBytes(MAX_CHANGE_RECORD_BYTES);
  assert.equal(Buffer.byteLength(JSON.stringify(valid)), MAX_CHANGE_RECORD_BYTES);
  await h.storage.entity(CHANGE_ENTITY).set('key', valid);
  await assert.rejects(
    h.storage.entity(CHANGE_ENTITY).set('key', valueWithBytes(MAX_CHANGE_RECORD_BYTES + 1)),
  );
  assert.equal(h.writes(), 1);
});

test('multibyte and nested content is measured as UTF-8 JSON before standalone dispatch', async () => {
  const h = mock();
  await h.storage.entity(CHANGE_ENTITY).set('key', { nested: ['😀'.repeat(40000)] });
  await assert.rejects(
    h.storage.entity(CHANGE_ENTITY).set('key', { nested: ['😀'.repeat(41000)] }),
  );
  await assert.rejects(h.storage.entity(CHANGE_ENTITY).set('key', null));
  assert.equal(h.writes(), 1);
});

test('scoped transaction rejects oversize change records before transaction construction', () => {
  const h = mock();
  const c = {
    resolver: 'createDecision',
    finished: false,
    sealed: false,
    uncertain: false,
    scope: { keys: { [CHANGE_ENTITY]: ['key'] } },
  };
  assert.throws(() =>
    runRequest(c, () =>
      h.storage
        .transact()
        .set('key', valueWithBytes(MAX_CHANGE_RECORD_BYTES + 1), { entityName: CHANGE_ENTITY }),
    ),
  );
  assert.equal(h.writes(), 0);
});

test('unscoped transaction facade enforces the same change record limit', async () => {
  const h = mock();
  const tx = h.storage.transact();
  assert.throws(() =>
    tx.set('key', valueWithBytes(MAX_CHANGE_RECORD_BYTES + 1), { entityName: CHANGE_ENTITY }),
  );
  assert.equal(h.writes(), 0);
  await tx
    .set('key', valueWithBytes(MAX_CHANGE_RECORD_BYTES), { entityName: CHANGE_ENTITY })
    .execute();
  assert.equal(h.writes(), 1);
});
