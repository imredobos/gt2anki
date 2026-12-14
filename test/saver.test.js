import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAnkiClient } from '../extension/src/anki.js';
import { createQueue } from '../extension/src/queue.js';
import { createSaver } from '../extension/src/saver.js';
import { startFakeAnki } from './fake-anki.js';

function memoryStorage() {
  const data = new Map();
  return {
    get: async (key) => structuredClone(data.get(key)),
    set: async (key, value) => void data.set(key, structuredClone(value)),
  };
}

async function setup(t, { settings = { deck: 'Google Translate', model: '' } } = {}) {
  const fake = await startFakeAnki();
  t.after(() => fake.close());
  const anki = createAnkiClient({ fetch, url: fake.url });
  const queue = createQueue(memoryStorage());
  const saver = createSaver({ anki, queue, getSettings: async () => settings });
  return { fake, queue, saver };
}

const word = (source, translation = 'x') => ({ source, translation, sl: 'en', tl: 'hu', alternatives: [] });

test('saves a card', async (t) => {
  const { fake, saver } = await setup(t);
  const result = await saver.save(word('run', 'fut'));
  assert.deepEqual(result, { status: 'saved', message: 'Saved to "Google Translate"' });
  assert.equal(fake.notes.length, 1);
  assert.equal(fake.notes[0].fields.Front, 'run');
});

test('reports a duplicate', async (t) => {
  const { fake, saver } = await setup(t);
  await saver.save(word('run'));
  const result = await saver.save(word('run'));
  assert.deepEqual(result, { status: 'duplicate', message: 'Already in "Google Translate"' });
  assert.equal(fake.notes.length, 1);
});

test('trims what it saves', async (t) => {
  const { fake, saver } = await setup(t);
  await saver.save(word('  run \n', ' fut '));
  assert.equal(fake.notes[0].fields.Front, 'run');
  assert.equal(fake.notes[0].fields.Back, '<div>fut</div>');
});

test('empty translation is refused', async (t) => {
  const { fake, queue, saver } = await setup(t);
  const result = await saver.save(word('run', '  '));
  assert.deepEqual(result, { status: 'error', message: 'Nothing to save yet' });
  assert.equal(fake.notes.length, 0);
  assert.equal(await queue.size(), 0);
});

test('empty source is refused', async (t) => {
  const { saver } = await setup(t);
  assert.equal((await saver.save(word('', 'fut'))).status, 'error');
});

test('a malformed capture is refused', async (t) => {
  const { saver } = await setup(t);
  assert.deepEqual(await saver.save(undefined), { status: 'error', message: 'Nothing to save yet' });
});

test('queues when Anki is down', async (t) => {
  const { fake, queue, saver } = await setup(t);
  fake.down = true;
  const result = await saver.save(word('run'));
  assert.deepEqual(result, {
    status: 'queued',
    message: "Anki isn't running. Saved for later (1 waiting)",
  });
  assert.equal(await queue.size(), 1);
});

test('queues when the collection is closed', async (t) => {
  const { fake, queue, saver } = await setup(t);
  fake.collectionClosed = true;
  assert.equal((await saver.save(word('run'))).status, 'queued');
  assert.equal(await queue.size(), 1);
});

test('the same word is queued once', async (t) => {
  const { fake, queue, saver } = await setup(t);
  fake.down = true;
  await saver.save(word('run'));
  const result = await saver.save(word('run'));
  assert.deepEqual(result, { status: 'queued', message: 'Already waiting for Anki (1 waiting)' });
  assert.equal(await queue.size(), 1);
});

test('flush sends what was queued', async (t) => {
  const { fake, queue, saver } = await setup(t);
  fake.down = true;
  await saver.save(word('run'));
  await saver.save(word('walk'));
  fake.down = false;
  assert.deepEqual(await saver.flush(), { sent: 2, duplicates: 0, failed: 0, remaining: 0 });
  assert.deepEqual(fake.notes.map((note) => note.fields.Front), ['run', 'walk']);
  assert.equal(await queue.size(), 0);
});

test('flush stops while Anki is still down', async (t) => {
  const { fake, saver } = await setup(t);
  fake.down = true;
  await saver.save(word('run'));
  await saver.save(word('walk'));
  assert.deepEqual(await saver.flush(), { sent: 0, duplicates: 0, failed: 0, remaining: 2 });
});

test('queue changes made at the same time are all kept', async () => {
  const queue = createQueue(memoryStorage());
  await queue.add(word('old'));
  await Promise.all([queue.add(word('a')), queue.remove(word('old')), queue.add(word('b'))]);
  assert.deepEqual((await queue.all()).map((entry) => entry.source).sort(), ['a', 'b']);
});

test('the same word in another language pair is queued separately', async () => {
  const queue = createQueue(memoryStorage());
  assert.equal(await queue.add(word('run')), true);
  assert.equal(await queue.add({ ...word('run'), tl: 'de' }), true);
  assert.equal(await queue.add(word('run')), false);
  assert.equal(await queue.size(), 2);
});

test('clear empties the queue', async () => {
  const queue = createQueue(memoryStorage());
  await queue.add(word('run'));
  await queue.clear();
  assert.equal(await queue.size(), 0);
});

test('flush drops queued words that are already in the deck', async (t) => {
  const { fake, queue, saver } = await setup(t);
  await saver.save(word('run'));
  fake.down = true;
  await queue.add(word('run'));
  fake.down = false;
  assert.deepEqual(await saver.flush(), { sent: 0, duplicates: 1, failed: 0, remaining: 0 });
});

test('a failing entry does not block the rest', async (t) => {
  const { fake, queue, saver } = await setup(t);
  fake.down = true;
  await saver.save(word('bad'));
  await saver.save(word('good'));
  fake.down = false;
  fake.failFronts = ['bad'];
  assert.deepEqual(await saver.flush(), { sent: 1, duplicates: 0, failed: 1, remaining: 1 });
  assert.deepEqual((await queue.all()).map((entry) => entry.source), ['bad']);
  assert.deepEqual(fake.notes.map((note) => note.fields.Front), ['good']);
});

test('a save answers without waiting for the queue', async (t) => {
  const { fake, queue, saver } = await setup(t);
  fake.down = true;
  await saver.save(word('a'));
  fake.down = false;
  assert.equal((await saver.save(word('b'))).status, 'saved');
  assert.deepEqual(fake.notes.map((note) => note.fields.Front), ['b']);
  assert.equal(await queue.size(), 1);
});

test('other errors are shown, not queued', async (t) => {
  const { queue, saver } = await setup(t, { settings: { deck: 'Google Translate', model: 'Nope' } });
  const result = await saver.save(word('run'));
  assert.equal(result.status, 'error');
  assert.match(result.message, /was not found/);
  assert.equal(await queue.size(), 0);
});

test('uses the deck from settings', async (t) => {
  const { fake, saver } = await setup(t, { settings: { deck: 'Words', model: '' } });
  const result = await saver.save(word('run'));
  assert.equal(result.message, 'Saved to "Words"');
  assert.equal(fake.notes[0].deckName, 'Words');
});

const hungarianFirst = { deck: 'Google Translate', model: '', frontLanguage: 'hu' };

test('two words with the same front are both saved', async (t) => {
  const { fake, saver } = await setup(t, { settings: hungarianFirst });
  assert.equal((await saver.save(word('big', 'nagy'))).status, 'saved');
  assert.equal((await saver.save(word('large', 'nagy'))).status, 'saved');
  assert.deepEqual(fake.notes.map((note) => [note.fields.Front, note.fields.Back]), [
    ['nagy', '<div>big</div>'],
    ['nagy', '<div>large</div>'],
  ]);
});

test('the same pair typed the other way round is a duplicate', async (t) => {
  const { fake, saver } = await setup(t, { settings: hungarianFirst });
  await saver.save(word('run', 'fut'));
  const result = await saver.save({ source: 'fut', translation: 'run', sl: 'hu', tl: 'en', alternatives: [] });
  assert.deepEqual(result, { status: 'duplicate', message: 'Already in "Google Translate"' });
  assert.equal(fake.notes.length, 1);
});

test('what Google lists as other translations is not kept', async (t) => {
  const { fake, queue, saver } = await setup(t);
  const listed = { ...word('fut', 'run'), alternatives: [{ word: 'run', pos: 'Verb', back: ['fut'] }] };
  await saver.save(listed);
  assert.equal(fake.notes[0].fields.Back, '<div>run</div>');
  fake.down = true;
  await saver.save({ ...listed, source: 'szalad' });
  assert.deepEqual(await queue.all(), [{ source: 'szalad', translation: 'run', sl: 'en', tl: 'hu' }]);
});
