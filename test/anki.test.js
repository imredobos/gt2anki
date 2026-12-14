import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAnkiClient, AnkiError, AnkiUnreachableError } from '../extension/src/anki.js';
import { startFakeAnki } from './fake-anki.js';

async function setup(options) {
  const fake = await startFakeAnki(options);
  const anki = createAnkiClient({ fetch, url: fake.url });
  return { fake, anki };
}

const note = (front) => ({
  deckName: 'Google Translate',
  modelName: 'Basic',
  fields: { Front: front, Back: 'x' },
  tags: [],
  options: { allowDuplicate: false },
});

test('invoke returns the result', async (t) => {
  const { fake, anki } = await setup();
  t.after(() => fake.close());
  assert.equal(await anki.invoke('version'), 6);
});

test('connection failure is AnkiUnreachableError', async (t) => {
  const { fake, anki } = await setup();
  t.after(() => fake.close());
  fake.down = true;
  await assert.rejects(anki.invoke('version'), AnkiUnreachableError);
});

test('a closed port is AnkiUnreachableError', async () => {
  const anki = createAnkiClient({ fetch, url: 'http://127.0.0.1:1' });
  await assert.rejects(anki.invoke('version'), AnkiUnreachableError);
});

test('collection not available is AnkiUnreachableError', async (t) => {
  const { fake, anki } = await setup();
  t.after(() => fake.close());
  fake.collectionClosed = true;
  await assert.rejects(anki.invoke('deckNames'), AnkiUnreachableError);
});

test('other Anki errors are AnkiError with the message', async (t) => {
  const { fake, anki } = await setup();
  t.after(() => fake.close());
  await assert.rejects(anki.invoke('nonsense'), (error) => {
    assert.ok(error instanceof AnkiError);
    assert.ok(!(error instanceof AnkiUnreachableError));
    assert.equal(error.message, 'unsupported action');
    return true;
  });
});

test('a refused request is AnkiError with the status', async () => {
  const refuse = async () => new Response('', { status: 403 });
  const anki = createAnkiClient({ fetch: refuse, url: 'http://127.0.0.1:8765' });
  await assert.rejects(anki.invoke('version'), (error) => {
    assert.ok(error instanceof AnkiError);
    assert.equal(error.message, 'Anki refused the request (HTTP 403)');
    return true;
  });
});

test('resolveModel prefers Basic when nothing is chosen', async (t) => {
  const { fake, anki } = await setup();
  t.after(() => fake.close());
  assert.deepEqual(await anki.resolveModel(''), { name: 'Basic', front: 'Front', back: 'Back' });
});

test('resolveModel falls back to the first model with two fields', async (t) => {
  const { fake, anki } = await setup({ models: { Egy: ['Text'], Szavak: ['Szó', 'Jelentés'] } });
  t.after(() => fake.close());
  assert.deepEqual(await anki.resolveModel(''), { name: 'Szavak', front: 'Szó', back: 'Jelentés' });
});

test('resolveModel uses the chosen model', async (t) => {
  const { fake, anki } = await setup();
  t.after(() => fake.close());
  assert.deepEqual(await anki.resolveModel('Cloze'), { name: 'Cloze', front: 'Text', back: 'Back Extra' });
});

test('resolveModel rejects a missing chosen model', async (t) => {
  const { fake, anki } = await setup();
  t.after(() => fake.close());
  await assert.rejects(anki.resolveModel('Nope'), (error) => {
    assert.ok(error instanceof AnkiError);
    assert.match(error.message, /"Nope" was not found/);
    return true;
  });
});

test('resolveModel rejects a chosen model with one field', async (t) => {
  const { fake, anki } = await setup({ models: { Egy: ['Text'] } });
  t.after(() => fake.close());
  await assert.rejects(anki.resolveModel('Egy'), /needs at least two fields/);
});

test('resolveModel rejects when no model has two fields', async (t) => {
  const { fake, anki } = await setup({ models: { Egy: ['Text'] } });
  t.after(() => fake.close());
  await assert.rejects(anki.resolveModel(''), /No note type with two fields/);
});

test('addCard creates the deck and adds the note', async (t) => {
  const { fake, anki } = await setup();
  t.after(() => fake.close());
  assert.equal(await anki.addCard(note('run'), 'Google Translate'), 'saved');
  assert.ok(fake.decks.includes('Google Translate'));
  assert.equal(fake.notes.length, 1);
});

test('requests carry API version 6', async (t) => {
  const { fake, anki } = await setup();
  t.after(() => fake.close());
  let sent;
  const spy = createAnkiClient({
    fetch: (url, init) => {
      sent = JSON.parse(init.body);
      return fetch(url, init);
    },
    url: fake.url,
  });
  await spy.invoke('deckNames');
  assert.deepEqual(sent, { action: 'deckNames', version: 6, params: {} });
});

test('addCard reports a duplicate', async (t) => {
  const { fake, anki } = await setup();
  t.after(() => fake.close());
  await anki.addCard(note('run'), 'Google Translate');
  assert.equal(await anki.addCard(note('run'), 'Google Translate'), 'duplicate');
  assert.equal(fake.notes.length, 1);
});

const keyed = (front, deck, key) => ({
  deckName: deck,
  modelName: 'Basic',
  fields: { Front: front, Back: 'x' },
  tags: ['google-translate', key],
  options: { allowDuplicate: true },
});

test('addCard reports a duplicate when the key is already in the deck', async (t) => {
  const { fake, anki } = await setup();
  t.after(() => fake.close());
  assert.equal(await anki.addCard(keyed('nagy', 'Words', 'gt-1'), 'Words', 'gt-1'), 'saved');
  assert.equal(await anki.addCard(keyed('nagy', 'Words', 'gt-1'), 'Words', 'gt-1'), 'duplicate');
  assert.equal(fake.notes.length, 1);
});

test('the same front with another key is saved', async (t) => {
  const { fake, anki } = await setup();
  t.after(() => fake.close());
  await anki.addCard(keyed('nagy', 'Words', 'gt-1'), 'Words', 'gt-1');
  assert.equal(await anki.addCard(keyed('nagy', 'Words', 'gt-2'), 'Words', 'gt-2'), 'saved');
  assert.equal(fake.notes.length, 2);
});

test('the same key in another deck is not a duplicate', async (t) => {
  const { fake, anki } = await setup();
  t.after(() => fake.close());
  await anki.addCard(keyed('nagy', 'Words', 'gt-1'), 'Words', 'gt-1');
  assert.equal(await anki.addCard(keyed('nagy', 'Other', 'gt-1'), 'Other', 'gt-1'), 'saved');
});

test('deck names with quotes and wildcards are searched literally', async (t) => {
  const { fake, anki } = await setup();
  t.after(() => fake.close());
  const deck = 'My "odd"_deck*';
  await anki.addCard(keyed('nagy', deck, 'gt-1'), deck, 'gt-1');
  assert.equal(await anki.addCard(keyed('nagy', deck, 'gt-1'), deck, 'gt-1'), 'duplicate');
  await anki.addCard(keyed('nagy', 'My "odd"Xdeck*', 'gt-1'), 'My "odd"Xdeck*', 'gt-1');
  assert.equal(fake.notes.length, 2);
});
