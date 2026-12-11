import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasCurrentGlobalJiraAdmin } from '../src/admission/jira-global-admin.mjs';

test('requires a current explicit global Jira ADMINISTER result through asUser', async () => {
  let calls = 0;
  const client = {
    asUser() {
      calls++;
      return {
        requestJira: async (path) => {
          assert.match(path.value_, /mypermissions\?permissions=ADMINISTER/);
          return {
            ok: true,
            json: async () => ({ permissions: { ADMINISTER: { havePermission: true } } }),
          };
        },
      };
    },
  };
  assert.equal(await hasCurrentGlobalJiraAdmin({ client }), true);
  assert.equal(await hasCurrentGlobalJiraAdmin({ client }), true);
  assert.equal(calls, 2);
});

test('denies failed, missing, false and malformed permission responses', async () => {
  for (const response of [
    { ok: false },
    { ok: true, json: async () => ({}) },
    { ok: true, json: async () => ({ permissions: { ADMINISTER: { havePermission: false } } }) },
    { ok: true, json: async () => ({ permissions: { ADMINISTER: { havePermission: 'true' } } }) },
  ]) {
    assert.equal(
      await hasCurrentGlobalJiraAdmin({
        client: { asUser: () => ({ requestJira: async () => response }) },
      }),
      false,
    );
  }
  assert.equal(
    await hasCurrentGlobalJiraAdmin({
      client: {
        asUser: () => {
          throw Error('denied');
        },
      },
    }),
    false,
  );
});
