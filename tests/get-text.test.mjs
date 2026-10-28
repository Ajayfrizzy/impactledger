import assert from 'node:assert/strict';
import test from 'node:test';

import { GET_TEXT_RESPONSE, getText } from '../src/get-text.mjs';

test('getText preserves the resolver response contract', () => {
  assert.equal(getText({ payload: { example: 'my-invoke-variable' } }), GET_TEXT_RESPONSE);
  assert.equal(GET_TEXT_RESPONSE, 'Hello world!');
});
