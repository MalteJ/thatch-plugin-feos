// SPDX-FileCopyrightText: Malte Janduda
// SPDX-License-Identifier: Apache-2.0

// The forms of the plugin's actions (its ask steps' schemaFrom), as JSON
// Schemas that Thatch draws: of the templates there are, and of a
// template's parameters, each field empty to take the template's.

import { IDLE, short } from './idle.js';

export const NAME = '^[a-z0-9]([-a-z0-9]*[a-z0-9])?$';
const NAME_WORDS = 'lower case letters, digits and -, at most 63';
const IDLE_WORDS = 'a duration: 90s, 15m, 1h30m';

// pickTemplate is the first form of "Create a sandbox": in which
// namespace, from which template. templates: the SandboxTemplates there
// are; ns: the window's namespace ('' for all); object: the template whose
// page the action began on, if it did.
export function pickTemplate({ templates, ns, object }) {
  const here = templates.filter((t) => !ns || t.metadata.namespace === ns);
  const key = (t) => `${t.metadata.namespace}/${t.metadata.name}`;
  const choices = here.map(key).sort();
  const namespaces = [...new Set(here.map((t) => t.metadata.namespace))];
  if (ns && !namespaces.includes(ns)) namespaces.unshift(ns);
  const startedOn = object && object.kind === 'SandboxTemplate' ? key(object) : '';
  for (const n of namespaces.sort()) choices.push(`${n}/`);
  return {
    type: 'object',
    description: here.length ? 'A template gives the sandbox what you leave empty in the next form.'
      : `There is no template${ns ? ` in ${ns}` : ''}: the sandbox gets what you give it, and FeOS's defaults.`,
    required: ['from'],
    properties: {
      from: {
        type: 'string', title: 'Template', enum: choices, default: startedOn || choices[0] || '',
        'x-mono': true, 'x-wide': true,
        description: 'namespace/template; namespace/ alone: no template',
      },
    },
  };
}

const parts = (from) => {
  const i = String(from || '').indexOf('/');
  return i < 0 ? { namespace: '', template: '' } : { namespace: from.slice(0, i), template: from.slice(i + 1) };
};

const join = (v, sep) => (Array.isArray(v) && v.length ? v.map((x) => (x && typeof x === 'object' ? x.name : x)).join(sep) : '');

// sandboxParams is the form of a sandbox's parameters: each field shows
// its template's value, which it takes when left empty. tpl: the
// template's object, or null; credentials: the names of the namespace's
// HTTP credentials.
export function sandboxParams({ from, tpl, credentials = [], taken = [] }) {
  const { namespace, template } = parts(from);
  const s = (tpl && tpl.spec) || {};
  const idle = s.idle || {};
  const res = s.resources || {};
  const of = (v, none = '') => (v === undefined || v === null || v === '' ? none : String(v));
  const inherit = (v) => (v === undefined || v === null || v === '' ? undefined : `${template}: ${v}`);
  return {
    type: 'object',
    description: template ? `Fields left empty take the template ${template}'s value (shown in grey).`
      : 'Without a template, the image is needed; FeOS gives the rest its defaults.',
    required: template ? ['name'] : ['name', 'image'],
    properties: {
      namespace: { type: 'string', default: namespace, 'x-hidden': true },
      template: { type: 'string', default: template, 'x-hidden': true },
      name: {
        type: 'string', title: 'Name', pattern: NAME, maxLength: 63, 'x-patternWords': NAME_WORDS, 'x-mono': true,
        'x-placeholder': suggest(template || 'sandbox', taken), description: `In ${namespace}.`,
      },
      image: { type: 'string', title: 'Image', 'x-section': 'Container', 'x-mono': true, 'x-wide': true, 'x-placeholder': inherit(s.image) || 'ghcr.io/…/busybox:1.37' },
      pullSecrets: {
        type: 'string', title: 'Pull secrets', 'x-section': 'Container', 'x-mono': true,
        'x-placeholder': inherit(join(s.imagePullSecrets, ', ')), description: 'Names of the namespace\'s Secrets, with commas.',
      },
      workdir: { type: 'string', title: 'Workdir', 'x-section': 'Container', 'x-mono': true, 'x-placeholder': inherit(s.workdir) || '/' },
      command: { type: 'string', title: 'Command', 'x-section': 'Container', 'x-multiline': true, 'x-mono': true, 'x-placeholder': of(join(s.command, '\n'), 'its image\'s'), description: 'One argument a line.' },
      env: {
        type: 'string', title: 'Environment', 'x-section': 'Container', 'x-multiline': true, 'x-mono': true,
        'x-placeholder': of((s.env || []).map((e) => `${e.name}=${e.value ?? ''}`).join('\n'), 'NAME=value'), description: 'NAME=value, one a line.',
      },
      cpu: { type: 'integer', title: 'vCPUs', minimum: 1, maximum: 64, 'x-section': 'Size', 'x-placeholder': inherit(res.cpu) },
      memory: { type: 'string', title: 'Memory', pattern: '^[0-9]+(Mi|Gi)$', 'x-patternWords': 'a size: 512Mi, 2Gi', 'x-section': 'Size', 'x-mono': true, 'x-placeholder': inherit(res.memory) },
      disk: { type: 'string', title: 'Disk', pattern: '^[0-9]+(Mi|Gi)$', 'x-patternWords': 'a size: 10Gi', 'x-section': 'Size', 'x-mono': true, 'x-placeholder': inherit(res.disk) },
      pauseAfter: { type: 'string', title: 'pauseAfter', pattern: IDLE, 'x-patternWords': IDLE_WORDS, 'x-section': 'Idle times', 'x-mono': true, 'x-placeholder': inherit(short(idle.pauseAfter)), description: 'it pauses' },
      hibernateAfter: { type: 'string', title: 'hibernateAfter', pattern: IDLE, 'x-patternWords': IDLE_WORDS, 'x-section': 'Idle times', 'x-mono': true, 'x-placeholder': inherit(short(idle.hibernateAfter)), description: 'it hibernates' },
      expireAfter: { type: 'string', title: 'expireAfter', pattern: IDLE, 'x-patternWords': IDLE_WORDS, 'x-section': 'Idle times', 'x-mono': true, 'x-placeholder': inherit(short(idle.expireAfter)), description: 'it expires' },
      credentials: {
        type: 'string', title: 'HTTP credentials', 'x-section': 'Credentials', 'x-mono': true, 'x-wide': true,
        'x-placeholder': inherit(join(s.credentials, ', ')),
        description: credentials.length ? `With commas; the namespace has ${credentials.join(', ')}.` : 'The namespace has none.',
      },
    },
  };
}

// suggest is a name not yet taken: base-1, base-2, …
export function suggest(base, taken) {
  const t = new Set(taken);
  const b = base.slice(0, 56);
  for (let i = 1; ; i++) if (!t.has(`${b}-${i}`)) return `${b}-${i}`;
}

// idleForm is the form of a sandbox's idle times: each field with its own
// value, empty to keep what it has.
export function idleForm({ object }) {
  const own = (object.spec && object.spec.idle) || {};
  const now = (object.status && object.status.resolved && object.status.resolved.idle) || {};
  const field = (k, words) => ({
    type: 'string', title: k, pattern: IDLE, 'x-patternWords': IDLE_WORDS, 'x-mono': true, default: short(own[k]) || '',
    'x-placeholder': now[k] ? `now ${short(now[k])}` : 'none', description: words,
  });
  return {
    type: 'object',
    description: 'Empty: as it is now.',
    properties: {
      pauseAfter: field('pauseAfter', 'without a call, it pauses on its node'),
      hibernateAfter: field('hibernateAfter', 'it hibernates into the object store'),
      expireAfter: field('expireAfter', 'it expires and cannot come back'),
    },
  };
}
