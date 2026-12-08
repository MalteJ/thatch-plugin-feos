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

test('a namespace for sandboxes: FeOS may read its Secrets, said in plain words, on by default', () => {
  for (const id of ['grant-agent', 'setup-namespace']) {
    const t = action(id);
    assert.match(t.steps[0].text, /FeOS's control plane may read this namespace's Secrets|lets FeOS read the namespace's Secrets/);
    assert.equal(t.steps[1].schema.properties.secrets.default, true);
  }
});

test('no tenant object: a namespace is one, and the picker is the tenant switch', () => {
  const c = m.contributions;
  assert.equal(action('create-tenant'), undefined);
  const [p] = c.perspectives;
  assert.equal(p.namespace.label, 'Tenant');
  const ids = p.sidebar.flatMap((s) => s.items).map((e) => e.id);
  assert.deepEqual(ids.slice(0, 7), ['overview', 'sandboxes', 'templates', 'agents', 'credentials', 'http-credentials', 'nodes']);
  assert.ok(!ids.includes('tenants'));
  assert.match(c.glossary.tenant, /^a namespace/);
});

test('Set up a namespace: a namespace (made only when new), an agent, its roles as feos-admin names them, a kubeconfig', () => {
  const f = m.contributions.flows.find((x) => x.id === 'setup-namespace');
  assert.deepEqual(f.steps.map((s) => s.id), ['namespace', 'create', 'agent', 'roles']);
  assert.equal(f.steps[1].if, '{{ steps.namespace.new }}');
  const g = action('grant-agent');
  const names = g.steps.find((s) => s.type === 'change').objects.map((o) => o.object.metadata.name);
  assert.deepEqual(names, ['{{ answers.agent }}', 'sandbox-editor-sa-{{ answers.agent }}', 'sandbox-user-sa-{{ answers.agent }}',
    'sandbox-reader-sa-{{ answers.agent }}', 'sandbox-credential-user-sa-{{ answers.agent }}', 'feos-sandboxes-secrets']);
  const [kc] = f.end.results;
  assert.equal(kc.type, 'kubeconfig');
  assert.ok(m.permissions.kube.some((r) => r.resources.includes('serviceaccounts/token') && r.verbs.includes('create')));
  assert.deepEqual(m.permissions.serviceAccountTokens[0].audiences, []);
});

test('Run a sandbox: from a template, by the plugin\'s own create action', () => {
  const f = m.contributions.flows.find((x) => x.id === 'run-sandbox');
  assert.deepEqual(f.steps.map((s) => Object.keys(s).find((k) => ['choose', 'action', 'explain'].includes(k))), ['choose', 'action', 'explain']);
  assert.equal(f.steps[1].action, 'create-sandbox');
  assert.equal(m.engines.thatch, '>=0.3.0');
});
