// SPDX-FileCopyrightText: Malte Janduda
// SPDX-License-Identifier: Apache-2.0

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { idleValue, latestCall, ms, short, timers } from '../src/idle.js';

const T0 = Date.parse('2026-12-08T12:00:00Z');
const sb = (phase, idle, extra = {}) => ({
  metadata: { name: 'zz', namespace: 'e2e6', creationTimestamp: '2026-12-08T11:00:00Z' },
  status: { phase, lastActiveTime: '2026-12-08T12:00:00Z', resolved: { idle }, ...extra },
});

test('durations as the API writes them', () => {
  assert.equal(ms('30m0s'), 30 * 6e4);
  assert.equal(ms('1h30m'), 90 * 6e4);
  assert.equal(ms('1.5s'), 1500);
  assert.equal(ms('soon'), null);
  assert.equal(short('30m0s'), '30m');
  assert.equal(short('2h0m0s'), '2h');
  assert.equal(short('1m30s'), '1m30s');
});

test('a running sandbox pauses, then hibernates, then expires', () => {
  const ts = timers(sb('Running', { pauseAfter: '1m', hibernateAfter: '2m', expireAfter: '24h' }));
  assert.deepEqual(ts.map((t) => [t.what, t.at - T0]), [['pauses', 6e4], ['hibernates', 12e4], ['expires', 24 * 36e5]]);
});

test('hibernating first, it pauses only on the way', () => {
  const ts = timers(sb('Running', { pauseAfter: '30m', hibernateAfter: '2m' }));
  assert.deepEqual(ts.map((t) => t.what), ['hibernates']);
});

test('a later call counts', () => {
  const [t] = timers(sb('Running', { pauseAfter: '1m' }), { callAt: T0 + 30e3 });
  assert.equal(t.at - T0, 90e3);
});

test('a hibernated sandbox expires at its expiresAt', () => {
  const [t] = timers(sb('Hibernated', { expireAfter: '24h' }, { expiresAt: '2026-12-09T00:00:00Z' }));
  assert.equal(t.what, 'expires');
  assert.equal(new Date(t.at).toISOString(), '2026-12-09T00:00:00.000Z');
});

test('the Idle column', () => {
  const v = idleValue(sb('Running', { pauseAfter: '1m' }));
  assert.equal(v.text, 'pauses {at}');
  assert.equal(v.at, '2026-12-08T12:01:00.000Z');
  assert.equal(v.late, 'pausing…');
  assert.deepEqual(idleValue(sb('Running', {})), { text: 'never idles' });
  assert.deepEqual(idleValue(sb('Hibernated', { pauseAfter: '1m' })), { text: 'kept until called' });
  assert.equal(idleValue(sb('Pending', { pauseAfter: '1m' })), '');
});

test('the latest call of the events', () => {
  assert.equal(latestCall([
    { reason: 'ToolCall', lastTimestamp: '2026-12-08T12:00:00Z' },
    { reason: 'Running', lastTimestamp: '2026-12-08T13:00:00Z' },
    { reason: 'ToolCall', eventTime: '2026-12-08T12:05:00.000000Z' },
  ]), T0 + 5 * 6e4);
  assert.equal(latestCall([]), null);
});
