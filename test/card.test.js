import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildNote, duplicateKey, escapeHtml } from '../extension/src/card.js';

const capture = {
  source: 'run',
  translation: 'fut',
  sl: 'en',
  tl: 'hu',
  alternatives: [{ word: 'futás', pos: 'Noun', back: ['running', 'run'] }],
};
const settings = { deck: 'Google Translate', model: '' };
const model = { name: 'Basic', front: 'Front', back: 'Back' };

test('builds a note for the chosen deck and model', () => {
  const note = buildNote(capture, settings, model);
  assert.equal(note.deckName, 'Google Translate');
  assert.equal(note.modelName, 'Basic');
  assert.equal(note.fields.Front, 'run');
  assert.deepEqual(note.tags.slice(0, 2), ['google-translate', 'en-hu']);
});

test('the note carries its duplicate key as a tag and leaves duplicate checking to that key', () => {
  const note = buildNote(capture, settings, model);
  assert.match(note.tags[2], /^gt-[0-9a-f]{16}$/);
  assert.equal(note.tags[2], duplicateKey(capture, settings));
  assert.equal(note.tags.length, 3);
  assert.deepEqual(note.options, { allowDuplicate: true });
});

const hungarianFirst = { deck: 'Google Translate', model: '', frontLanguage: 'hu' };
const typedHungarian = {
  source: 'fut',
  translation: 'run',
  sl: 'hu',
  tl: 'en',
  alternatives: [{ word: 'run', pos: 'Verb', back: ['fut', 'szalad'] }],
};

test('the chosen language goes on the front when it is the translation', () => {
  const note = buildNote(capture, hungarianFirst, model);
  assert.equal(note.fields.Front, 'fut');
  assert.equal(note.fields.Back, '<div>run</div>');
  assert.deepEqual(note.tags.slice(0, 2), ['google-translate', 'en-hu']);
});

test('the typed text stays on the front when it is already the chosen language', () => {
  const note = buildNote(typedHungarian, hungarianFirst, model);
  assert.equal(note.fields.Front, 'fut');
  assert.equal(note.fields.Back, '<div>run</div>');
});

test('the typed text stays on the front when neither language is the chosen one', () => {
  const note = buildNote({ ...capture, tl: 'de', translation: 'laufen' }, hungarianFirst, model);
  assert.equal(note.fields.Front, 'run');
  assert.equal(note.fields.Back, '<div>laufen</div>');
});

test('the chosen language is matched whatever its letter case', () => {
  const note = buildNote({ ...capture, tl: 'HU' }, { ...hungarianFirst, frontLanguage: 'Hu' }, model);
  assert.equal(note.fields.Front, 'fut');
});

test('no chosen language means the typed text is the front', () => {
  assert.equal(buildNote(capture, { ...hungarianFirst, frontLanguage: '' }, model).fields.Front, 'run');
});

test('the same pair typed either way round has the same duplicate key', () => {
  assert.equal(duplicateKey(capture, hungarianFirst), duplicateKey({ ...typedHungarian, alternatives: [] }, hungarianFirst));
});

test('the duplicate key ignores letter case', () => {
  assert.equal(
    duplicateKey({ ...capture, source: 'Run', translation: 'Fut' }, hungarianFirst),
    duplicateKey(capture, hungarianFirst),
  );
});

test('another translation of the same front has another duplicate key', () => {
  assert.notEqual(
    duplicateKey({ ...capture, source: 'big', translation: 'nagy' }, hungarianFirst),
    duplicateKey({ ...capture, source: 'large', translation: 'nagy' }, hungarianFirst),
  );
});

test('the back is only the translation, even when Google lists others', () => {
  assert.equal(buildNote(capture, settings, model).fields.Back, '<div>fut</div>');
});

test('escapes markup and keeps line breaks', () => {
  const note = buildNote(
    { ...capture, source: 'a <b> & "c"\nd', translation: '1 < 2' },
    settings,
    model,
  );
  assert.equal(note.fields.Front, 'a &lt;b&gt; &amp; "c"<br>d');
  assert.equal(note.fields.Back, '<div>1 &lt; 2</div>');
});

test('uses the model field names', () => {
  const note = buildNote(capture, settings, { name: 'M', front: 'Szó', back: 'Jelentés' });
  assert.deepEqual(Object.keys(note.fields), ['Szó', 'Jelentés']);
});

test('escapeHtml leaves plain text, quotes and apostrophes alone', () => {
  assert.equal(escapeHtml(`árvíztűrő "tükörfúrógép" don't`), `árvíztűrő "tükörfúrógép" don't`);
});

test('language tags never contain spaces', () => {
  const note = buildNote({ ...capture, sl: 'zh CN', tl: '' }, settings, model);
  assert.deepEqual(note.tags.slice(0, 2), ['google-translate', 'zh_CN-auto']);
});
