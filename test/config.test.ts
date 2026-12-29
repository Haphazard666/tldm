import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The privacy policy says settings and the Recent list are stored on the phone only. Expo turns
// Android's cloud backup on unless the config says no.
test('Android backup is off', () => {
  const { expo } = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8'));
  assert.equal(expo.android.allowBackup, false);
});
