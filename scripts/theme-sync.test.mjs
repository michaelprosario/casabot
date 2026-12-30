// frontend/ and agentframe/ are separate workspaces that share one look by copying the theme file.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (app) => readFileSync(new URL(`../${app}/src/theme/_casabot-theme.scss`, import.meta.url), 'utf8');

test('both apps use the same theme file', () => {
  assert.ok(read('agentframe') === read('frontend'), 'Copy frontend/src/theme/_casabot-theme.scss to agentframe/src/theme/');
});
