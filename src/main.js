// SPDX-FileCopyrightText: Malte Janduda
// SPDX-License-Identifier: Apache-2.0

// The FeOS plugin's code, which Thatch runs in a frame of its own: no
// network, the cluster only through Thatch, and only as far as the
// manifest's permissions, which the person granted, allow.
//
// values.idle   the Idle column: what a sandbox does next, counted down
// views.idle    a sandbox's idle timers, on its page
// steps.*       the forms of the actions (their ask steps' schemaFrom)

import { idleValue, lastCall, latestCall, timers } from './idle.js';
import { idleForm, pickTemplate as pickForm, sandboxParams as paramsForm } from './forms.js';

const GROUP = 'sandbox.feos.neonephos.org';
const API = `/apis/${GROUP}/v1alpha1`;

const enc = encodeURIComponent;

async function eventsOf(api, sb) {
  const r = await api.json(`/api/v1/namespaces/${enc(sb.metadata.namespace)}/events`, {
    query: { fieldSelector: `involvedObject.uid=${sb.metadata.uid}` },
  });
  return (r && r.items) || [];
}

export const values = {
  idle: (sb) => idleValue(sb),
};

// ---------------------------------------------------------------- views --

const WORD = { pauses: 'Pauses', hibernates: 'Hibernates', expires: 'Expires' };
const DOT = { pauses: 'warn', hibernates: 'sleep', expires: 'bad' };
const PAST = { pauses: 'pausing…', hibernates: 'hibernating…', expires: 'expiring…' };

function span(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m${m < 10 && s % 60 ? ` ${s % 60}s` : ''}`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h${m % 60 ? ` ${m % 60}m` : ''}`;
  return `${Math.floor(h / 24)}d`;
}

const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

export const views = {
  // idle draws a sandbox's next idle steps, each with the time left and a
  // bar of its idle time gone by; it ticks every second.
  idle(root, props, api) {
    let sb = props.object;
    let callAt = null;
    let alive = true;
    const box = el('div', 't-timers');
    root.append(box);

    const draw = () => {
      const now = Date.now();
      const ts = timers(sb, { callAt });
      box.textContent = '';
      const phase = (sb.status && sb.status.phase) || 'New';
      if (!ts.length) {
        const why = phase === 'Running' ? 'It runs while it is not idle, and has no idle times: it never pauses.'
          : phase === 'Hibernated' ? 'It is kept in the object store until it is called: it has no expireAfter.'
            : phase === 'Paused' ? 'It stays paused until it is called: it has no hibernateAfter.'
              : `It is ${phase.toLowerCase()}: its idle times count once it runs.`;
        box.append(el('p', 't-muted t-small', why));
      }
      for (const t of ts) {
        const left = t.at - now;
        const row = el('div', 't-timer');
        const head = el('div', 't-row');
        head.append(el('span', `t-dot ${DOT[t.what]}`), el('b', '', WORD[t.what]),
          el('span', 't-mono', left > 0 ? `in ${span(left)}` : PAST[t.what]),
          el('span', 't-muted t-small', t.after ? `after ${t.after} without a call` : ''));
        const bar = el('div', `t-bar ${DOT[t.what]}`);
        const fill = el('span');
        // the share of its idle time gone by since the last call
        const from = lastFrom(sb, callAt);
        const frac = Math.min(1, Math.max(0, (now - from) / Math.max(1, t.at - from)));
        fill.style.width = `${(frac * 100).toFixed(1)}%`;
        bar.append(fill);
        row.append(head, bar);
        box.append(row);
      }
      const last = lastFrom(sb, callAt);
      if (last) box.append(el('p', 't-muted t-small', `Last call ${span(now - last)} ago${callAt && callAt >= last ? ' (its event)' : ''}. A call holds them all; the next one wakes it.`));
    };

    const look = () => eventsOf(api, sb).then((evs) => { callAt = latestCall(evs); draw(); }, () => {});
    draw();
    look();
    const tick = setInterval(() => alive && draw(), 1000);
    const poll = setInterval(() => alive && look(), 15000);
    return {
      update(p) { sb = p.object; draw(); look(); },
      dispose() { alive = false; clearInterval(tick); clearInterval(poll); },
    };
  },
};

const lastFrom = lastCall;

// ---------------------------------------------------------------- steps --

export const steps = {
  async pickTemplate(ctx, api) {
    const path = ctx.ns ? `${API}/namespaces/${enc(ctx.ns)}/sandboxtemplates` : `${API}/sandboxtemplates`;
    const r = await api.json(path);
    return pickForm({ templates: (r && r.items) || [], ns: ctx.ns, object: ctx.object });
  },
  async sandboxParams(ctx, api) {
    const from = String(ctx.answers.from || '');
    const i = from.indexOf('/');
    const ns = from.slice(0, i);
    const name = from.slice(i + 1);
    const [tpl, creds, sbs] = await Promise.all([
      name ? api.json(`${API}/namespaces/${enc(ns)}/sandboxtemplates/${enc(name)}`).catch(() => null) : null,
      api.json(`${API}/namespaces/${enc(ns)}/httpcredentials`).then((x) => x.items.map((c) => c.metadata.name), () => []),
      api.json(`${API}/namespaces/${enc(ns)}/sandboxes`).then((x) => x.items.map((s) => s.metadata.name), () => []),
    ]);
    return paramsForm({ from, tpl, credentials: creds, taken: sbs });
  },
  idleForm: (ctx) => idleForm({ object: ctx.object }),
};
