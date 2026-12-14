import { test, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startFakeAnki } from './fake-anki.js';

const fake = await startFakeAnki();
after(() => fake.close());

const store = new Map();
const listeners = {};
const badge = [];
const alarms = [];
let opened = 0;

const event = (name) => ({
  addListener: (listener) => {
    listeners[name] = listener;
  },
});

globalThis.GT_ANKI_URL = fake.url;
globalThis.chrome = {
  storage: {
    local: {
      get: async (key) => (store.has(key) ? { [key]: structuredClone(store.get(key)) } : {}),
      set: async (items) => {
        for (const [key, value] of Object.entries(items)) store.set(key, structuredClone(value));
      },
    },
  },
  runtime: {
    id: 'self',
    onMessage: event('message'),
    onInstalled: event('installed'),
    onStartup: event('startup'),
    openOptionsPage: () => {
      opened += 1;
    },
  },
  alarms: {
    create: (name, info) => alarms.push({ name, info }),
    get: async () => undefined,
    onAlarm: event('alarm'),
  },
  action: {
    onClicked: event('clicked'),
    setBadgeText: async (details) => void badge.push(details),
    setBadgeBackgroundColor: async () => {},
  },
};

await import('../extension/src/background.js');
await new Promise((resolve) => setTimeout(resolve, 0));
const alarmsAtStart = structuredClone(alarms);

async function until(check) {
  for (let tries = 0; tries < 200; tries += 1) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.fail('condition was not met in time');
}

function send(message, sender = { id: 'self' }) {
  return new Promise((resolve) => {
    const keep = listeners.message(message, sender, resolve);
    if (keep !== true) resolve(undefined);
  });
}

const word = (source) => ({ source, translation: 'x', sl: 'en', tl: 'hu', alternatives: [] });

beforeEach(() => {
  store.clear();
  badge.length = 0;
  fake.notes.length = 0;
  fake.down = false;
});

test('a save message adds a note and answers saved', async () => {
  const reply = await send({ type: 'save', capture: word('run') });
  assert.deepEqual(reply, { status: 'saved', message: 'Saved to "Google Translate"' });
  assert.equal(fake.notes.length, 1);
});

test('status lists decks, models, the queue and the settings', async () => {
  fake.down = true;
  await send({ type: 'save', capture: word('run') });
  fake.down = false;
  const reply = await send({ type: 'status' });
  assert.equal(reply.reachable, true);
  assert.ok(reply.decks.includes('Default'));
  assert.deepEqual(reply.models, ['Basic', 'Cloze']);
  assert.deepEqual(reply.queue.map((entry) => entry.source), ['run']);
  assert.deepEqual(reply.settings, { deck: 'Google Translate', model: '', frontLanguage: 'hu' });
});

test('status says when Anki is not answering', async () => {
  fake.down = true;
  const reply = await send({ type: 'status' });
  assert.equal(reply.reachable, false);
  assert.deepEqual(reply.decks, []);
});

test('the badge shows the queue size', async () => {
  fake.down = true;
  await send({ type: 'save', capture: word('run') });
  assert.deepEqual(badge.at(-1), { text: '1' });
  fake.down = false;
  const counts = await send({ type: 'flush' });
  assert.deepEqual(counts, { sent: 1, duplicates: 0, failed: 0, remaining: 0 });
  assert.deepEqual(badge.at(-1), { text: '' });
});

test('setSettings changes the deck used', async () => {
  assert.deepEqual(await send({ type: 'setSettings', settings: { deck: ' Words ', model: 'Basic' } }), { ok: true });
  await send({ type: 'save', capture: word('run') });
  assert.equal(fake.notes[0].deckName, 'Words');
  assert.deepEqual((await send({ type: 'status' })).settings, { deck: 'Words', model: 'Basic', frontLanguage: 'hu' });
});

test('a blank deck name falls back to the default', async () => {
  await send({ type: 'setSettings', settings: { deck: '  ', model: '' } });
  assert.equal((await send({ type: 'status' })).settings.deck, 'Google Translate');
});

test('clearQueue empties the queue and the badge', async () => {
  fake.down = true;
  await send({ type: 'save', capture: word('run') });
  assert.deepEqual(await send({ type: 'clearQueue' }), { ok: true });
  assert.deepEqual((await send({ type: 'status' })).queue, []);
  assert.deepEqual(badge.at(-1), { text: '' });
});

test('the alarm sends what is waiting', async () => {
  fake.down = true;
  await send({ type: 'save', capture: word('run') });
  fake.down = false;
  await listeners.alarm({ name: 'flush' });
  assert.equal(fake.notes.length, 1);
  assert.deepEqual(badge.at(-1), { text: '' });
});

test('a successful save sends what is waiting afterwards', async () => {
  fake.down = true;
  await send({ type: 'save', capture: word('a') });
  fake.down = false;
  await send({ type: 'save', capture: word('b') });
  await until(() => fake.notes.length === 2);
  await until(() => badge.at(-1)?.text === '');
  assert.deepEqual((await send({ type: 'status' })).queue, []);
});

test('starting the worker schedules the retry alarm when it is missing', () => {
  assert.deepEqual(alarmsAtStart, [{ name: 'flush', info: { periodInMinutes: 1 } }]);
});

test('installing schedules the retry alarm', () => {
  alarms.length = 0;
  listeners.installed();
  assert.deepEqual(alarms, [{ name: 'flush', info: { periodInMinutes: 1 } }]);
  alarms.length = 0;
  listeners.startup();
  assert.deepEqual(alarms, [{ name: 'flush', info: { periodInMinutes: 1 } }]);
});

test('clicking the toolbar icon opens the options page', () => {
  listeners.clicked();
  assert.equal(opened, 1);
});

test('messages from another extension are ignored', async () => {
  assert.equal(await send({ type: 'save', capture: word('run') }, { id: 'other' }), undefined);
  assert.equal(fake.notes.length, 0);
});

test('unknown messages are ignored', async () => {
  assert.equal(await send({ type: 'nonsense' }), undefined);
  assert.equal(await send(undefined), undefined);
});

test('Hungarian goes on the front unless the setting says otherwise', async () => {
  await send({ type: 'save', capture: { source: 'run', translation: 'fut', sl: 'en', tl: 'hu', alternatives: [] } });
  assert.equal(fake.notes[0].fields.Front, 'fut');
  assert.equal(fake.notes[0].fields.Back, '<div>run</div>');
});

test('setSettings stores the front language', async () => {
  await send({ type: 'setSettings', settings: { deck: 'Words', model: '', frontLanguage: ' EN ' } });
  assert.equal((await send({ type: 'status' })).settings.frontLanguage, 'en');
  await send({ type: 'save', capture: { source: 'run', translation: 'fut', sl: 'en', tl: 'hu', alternatives: [] } });
  assert.equal(fake.notes[0].fields.Front, 'run');
  await send({ type: 'setSettings', settings: { deck: 'Words', model: '', frontLanguage: '' } });
  assert.equal((await send({ type: 'status' })).settings.frontLanguage, '');
});
