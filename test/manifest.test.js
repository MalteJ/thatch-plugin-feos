// SPDX-FileCopyrightText: Malte Janduda
// SPDX-License-Identifier: Apache-2.0

// The manifest's actions as FeOS needs them: Pause now and Hibernate now
// note the idle times before they shorten one, put it back in their
// finally, and are not offered while a note is left; the sandbox's notice
// offers Restore then. (Thatch's own tests run these templates.)

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const m = JSON.parse(readFileSync(new URL('../thatch-plugin.json', import.meta.url), 'utf8'));
const KEY = 'thatch-plugin-feos.maltej.github.io/idle-before';
const action = (id) => m.contributions.actions.find((a) => a.id === id);

for (const [id, field] of [['pause', 'pauseAfter'], ['hibernate', 'hibernateAfter']]) {
  test(`${id}: the note in the same patch as the shortening, the way back in finally`, () => {
    const a = action(id);
    const changes = a.steps.filter((s) => s.type === 'change');
    assert.equal(changes.length, 1);
    const patch = changes[0].objects[0].patch;
    assert.equal(patch.metadata.annotations[KEY], '{{ object.spec.idle | json }}');
    assert.deepEqual(patch.spec, { idle: { [field]: '1s' } });
    assert.equal(a.finally.length, 1);
    const back = a.finally[0].objects[0];
    assert.match(back.if, new RegExp(KEY.replace(/\./g, '\\.')));
    assert.equal(back.patch.metadata.annotations[KEY], null);
    assert.match(back.patch.spec.idle[field], /fromJson \| get:'\.\w+' \| orNull/);
    assert.ok(JSON.stringify(a.when).includes('"exists":false'));
  });
}

test('the notice offers Restore, which puts all three back after a dry run', () => {
  const sb = m.contributions.kinds.find((k) => k.kind === 'Sandbox' && k.group === 'sandbox.feos.neonephos.org');
  const [n] = sb.notices;
  assert.equal(n.title, 'Idle times were shortened by Thatch and not restored');
  const r = action(n.action);
  assert.deepEqual(r.on, ['notice']);
  assert.deepEqual(r.steps.map((s) => s.type), ['explain', 'check', 'change']);
  assert.deepEqual(Object.keys(r.steps[2].objects[0].patch.spec.idle), ['pauseAfter', 'hibernateAfter', 'expireAfter']);
});

test('a tenant: FeOS may read its Secrets, said in plain words, on by default', () => {
  const t = action('create-tenant');
  assert.match(t.steps[0].text, /FeOS's control plane may read this namespace's Secrets, so that sandboxes get their credentials/);
  assert.equal(t.steps[1].schema.properties.secrets.default, true);
});
