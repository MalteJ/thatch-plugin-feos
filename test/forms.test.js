// SPDX-FileCopyrightText: Malte Janduda
// SPDX-License-Identifier: Apache-2.0

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { idleForm, pickTemplate, sandboxParams, suggest } from '../src/forms.js';
import { steps, values } from '../src/main.js';

const tpl = (ns, name, spec = {}) => ({ kind: 'SandboxTemplate', metadata: { namespace: ns, name }, spec });

test('the templates to choose from, and no template', () => {
  const s = pickTemplate({ templates: [tpl('e2e6', 'python'), tpl('e2e7', 'python'), tpl('e2e6', 'with-echo')], ns: 'e2e6', object: null });
  assert.deepEqual(s.properties.from.enum, ['e2e6/python', 'e2e6/with-echo', 'e2e6/']);
  assert.equal(s.properties.from.default, 'e2e6/python');
  const all = pickTemplate({ templates: [tpl('e2e6', 'python'), tpl('e2e7', 'python')], ns: '', object: tpl('e2e7', 'python') });
  assert.equal(all.properties.from.default, 'e2e7/python');
  assert.deepEqual(all.properties.from.enum, ['e2e6/python', 'e2e7/python', 'e2e6/', 'e2e7/']);
  assert.deepEqual(pickTemplate({ templates: [], ns: 'e2e9' }).properties.from.enum, ['e2e9/']);
});

test('a template\'s parameters, each empty to take the template\'s', () => {
  const t = tpl('e2e6', 'python', { image: 'python:3.13-slim', resources: { cpu: 2, memory: '2Gi' }, idle: { pauseAfter: '1m' }, imagePullSecrets: [{ name: 'ghcr' }] });
  const s = sandboxParams({ from: 'e2e6/python', tpl: t, credentials: ['github'], taken: ['python-1'] });
  assert.deepEqual(s.required, ['name']);
  assert.equal(s.properties.namespace.default, 'e2e6');
  assert.equal(s.properties.template.default, 'python');
  assert.equal(s.properties.image['x-placeholder'], 'python: python:3.13-slim');
  assert.equal(s.properties.cpu['x-placeholder'], 'python: 2');
  assert.equal(s.properties.pullSecrets['x-placeholder'], 'python: ghcr');
  assert.equal(s.properties.pauseAfter['x-placeholder'], 'python: 1m');
  assert.equal(s.properties.name['x-placeholder'], 'python-2');
  assert.match(s.properties.credentials.description, /github/);
  const none = sandboxParams({ from: 'e2e6/', tpl: null });
  assert.deepEqual(none.required, ['name', 'image']);
  assert.equal(none.properties.template.default, '');
  assert.ok(new RegExp(s.properties.pauseAfter.pattern).test('1h30m'));
  assert.ok(!new RegExp(s.properties.pauseAfter.pattern).test('soon'));
});

test('names not taken', () => {
  assert.equal(suggest('sb', []), 'sb-1');
  assert.equal(suggest('sb', ['sb-1', 'sb-2']), 'sb-3');
});

test('the idle form has the sandbox\'s own idle times', () => {
  const s = idleForm({ object: { spec: { idle: { pauseAfter: '30m0s' } }, status: { resolved: { idle: { pauseAfter: '30m0s', hibernateAfter: '2m0s' } } } } });
  assert.equal(s.properties.pauseAfter.default, '30m');
  assert.equal(s.properties.hibernateAfter.default, '');
  assert.equal(s.properties.hibernateAfter['x-placeholder'], 'now 2m');
});

test('the steps read through the API they are given', async () => {
  const asked = [];
  const api = {
    json: async (p) => {
      asked.push(p);
      if (p.endsWith('/sandboxtemplates')) return { items: [tpl('e2e6', 'python')] };
      if (p.endsWith('/sandboxtemplates/python')) return tpl('e2e6', 'python', { image: 'python:3.13-slim' });
      return { items: [] };
    },
  };
  const s1 = await steps.pickTemplate({ ns: 'e2e6', answers: {} }, api);
  assert.deepEqual(s1.properties.from.enum, ['e2e6/python', 'e2e6/']);
  const s2 = await steps.sandboxParams({ ns: 'e2e6', answers: { from: 'e2e6/python' } }, api);
  assert.equal(s2.properties.image['x-placeholder'], 'python: python:3.13-slim');
  assert.deepEqual(asked, [
    '/apis/sandbox.feos.neonephos.org/v1alpha1/namespaces/e2e6/sandboxtemplates',
    '/apis/sandbox.feos.neonephos.org/v1alpha1/namespaces/e2e6/sandboxtemplates/python',
    '/apis/sandbox.feos.neonephos.org/v1alpha1/namespaces/e2e6/httpcredentials',
    '/apis/sandbox.feos.neonephos.org/v1alpha1/namespaces/e2e6/sandboxes',
  ]);
  assert.equal(typeof values.idle, 'function');
});
