import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../extension/src/fresh.js';

const isFresh = globalThis.gtAnkiIsFresh;
const capture = (source, translation) => ({ source, translation, sl: 'en', tl: 'hu', alternatives: [] });

test('fresh when nothing was typed since the page loaded', () => {
  assert.equal(isFresh({ edit: null, now: 1000, shownText: 'run', capture: capture('run', 'fut') }), true);
});

test('not fresh while the old translation is still on screen', () => {
  const edit = { at: 1000, translation: 'fut' };
  assert.equal(isFresh({ edit, now: 1300, shownText: 'walk', capture: capture('walk', 'fut') }), false);
});

test('not fresh while the page has not picked up the typed text', () => {
  const edit = { at: 1000, translation: 'fut' };
  assert.equal(isFresh({ edit, now: 1300, shownText: 'run', capture: capture('walk', 'séta') }), false);
});

test('fresh once the translation changed for the typed text', () => {
  const edit = { at: 1000, translation: 'fut' };
  assert.equal(isFresh({ edit, now: 1300, shownText: 'walk', capture: capture('walk', 'séta') }), true);
});

test('not fresh while there is still no translation', () => {
  const edit = { at: 1000, translation: '' };
  assert.equal(isFresh({ edit, now: 1300, shownText: 'walk', capture: capture('walk', '') }), false);
});

test('fresh after the settle time even if nothing changed', () => {
  const edit = { at: 1000, translation: 'fut' };
  assert.equal(isFresh({ edit, now: 3500, shownText: 'run', capture: capture('run ', 'fut') }), true);
});

test('the settle time can be set', () => {
  const edit = { at: 1000, translation: 'fut' };
  assert.equal(isFresh({ edit, now: 1300, shownText: 'x', capture: capture('walk', 'fut'), settleMs: 200 }), true);
});
