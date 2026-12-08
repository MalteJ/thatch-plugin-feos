// SPDX-FileCopyrightText: Malte Janduda
// SPDX-License-Identifier: Apache-2.0

// A sandbox's idle times, as FeOS's leader counts them
// (gardener-feos internal/sandbox, reconciler.go): from its last call
// (status.lastActiveTime, or its making), it pauses after pauseAfter
// while running, hibernates after hibernateAfter (pausing on the way),
// and, hibernated, expires at status.expiresAt (its last call and
// expireAfter). A call that runs holds all of them.

// IDLE is the API's pattern of a duration (metav1.Duration).
export const IDLE = '^([0-9]+(\\.[0-9]+)?(ns|us|ms|s|m|h))+$';

const UNIT = { ns: 1e-6, us: 1e-3, ms: 1, s: 1e3, m: 6e4, h: 36e5 };

// ms is a Go duration in milliseconds, or null.
export function ms(d) {
  if (typeof d !== 'string' || !new RegExp(IDLE).test(d)) return null;
  let out = 0;
  for (const m of d.matchAll(/([0-9]+(?:\.[0-9]+)?)(ns|us|ms|s|m|h)/g)) out += Number(m[1]) * UNIT[m[2]];
  return out;
}

// short is a Go duration as people say it: 30m0s → 30m, 1h0m0s → 1h.
export function short(d) {
  if (typeof d !== 'string') return '';
  return d.replace(/(\d)h0m0s$/, '$1h').replace(/(\d)m0s$/, '$1m').replace(/^(\d+)h0m(\d)/, '$1h$2') || d;
}

const time = (t) => {
  const n = t ? new Date(t).getTime() : NaN;
  return Number.isNaN(n) ? null : n;
};

// lastCall is when the sandbox was last called: its lastActiveTime, a
// later call (an event of one), or its making.
export function lastCall(sb, callAt) {
  const st = sb.status || {};
  return Math.max(time(st.lastActiveTime) || 0, time(callAt) || 0) || time(sb.metadata.creationTimestamp) || 0;
}

// timers are what comes next of an idle sandbox, soonest first, its last
// call at callAt if that is later than its lastActiveTime:
// [{ what: 'pauses' | 'hibernates' | 'expires', at (ms), after (its idle
// time, as said) }]. Empty for a sandbox that does not idle.
export function timers(sb, { callAt } = {}) {
  const st = sb.status || {};
  const idle = (st.resolved && st.resolved.idle) || {};
  const last = lastCall(sb, callAt);
  const out = [];
  const add = (what, d) => {
    const n = ms(d);
    if (n != null) out.push({ what, at: last + n, after: short(d) });
  };
  if (st.phase === 'Running') {
    add('pauses', idle.pauseAfter);
    add('hibernates', idle.hibernateAfter);
    add('expires', idle.expireAfter);
  } else if (st.phase === 'Paused') {
    add('hibernates', idle.hibernateAfter);
    add('expires', idle.expireAfter);
  } else if (st.phase === 'Hibernated') {
    if (time(st.expiresAt)) out.push({ what: 'expires', at: time(st.expiresAt), after: short(idle.expireAfter) });
    else add('expires', idle.expireAfter);
  }
  // Running, it pauses on its way to hibernating when that comes first:
  // a pause after its hibernation is none.
  const h = out.find((t) => t.what === 'hibernates');
  return out.filter((t) => !(t.what === 'pauses' && h && h.at <= t.at)).sort((a, b) => a.at - b.at);
}

const PAST = { pauses: 'pausing…', hibernates: 'hibernating…', expires: 'expiring…' };

// idleValue is the Idle column's value: the next thing it does, as the
// host counts it down ("pauses in 12s").
export function idleValue(sb, opts) {
  const st = sb.status || {};
  const [t] = timers(sb, opts);
  if (!t) {
    if (st.phase === 'Running') return { text: 'never idles' };
    if (st.phase === 'Hibernated') return { text: 'kept until called' };
    return '';
  }
  return { text: `${t.what} {at}`, at: new Date(t.at).toISOString(), late: PAST[t.what], title: `after ${t.after} without a call` };
}

// latestCall is when the last ToolCall event of a sandbox was: the door
// reports each call as one (internal/sandbox, calls.go), and a call is
// activity the sandbox's lastActiveTime shows only once it pauses.
export function latestCall(events) {
  let best = null;
  for (const e of events || []) {
    if (e.reason !== 'ToolCall') continue;
    const at = time(e.lastTimestamp) || time(e.eventTime) || time(e.metadata && e.metadata.creationTimestamp);
    if (at && (best == null || at > best)) best = at;
  }
  return best;
}
