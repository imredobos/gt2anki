import { createAnkiClient } from './anki.js';
import { createQueue } from './queue.js';
import { createSaver } from './saver.js';

const DEFAULTS = { deck: 'Google Translate', model: '', frontLanguage: 'hu' };
const ALARM = 'flush';

const storage = {
  get: async (key) => (await chrome.storage.local.get(key))[key],
  set: (key, value) => chrome.storage.local.set({ [key]: value }),
};

const anki = createAnkiClient({
  fetch: (...args) => fetch(...args),
  url: globalThis.GT_ANKI_URL ?? 'http://127.0.0.1:8765',
});
const queue = createQueue(storage);

async function getSettings() {
  return { ...DEFAULTS, ...(await storage.get('settings')) };
}

const saver = createSaver({ anki, queue, getSettings });

async function refreshBadge() {
  const waiting = await queue.size();
  await chrome.action.setBadgeBackgroundColor({ color: '#b3261e' });
  await chrome.action.setBadgeText({ text: waiting ? String(waiting) : '' });
}

async function status() {
  const settings = await getSettings();
  const waiting = await queue.all();
  try {
    const decks = await anki.invoke('deckNames');
    const models = await anki.invoke('modelNames');
    return { reachable: true, decks, models, queue: waiting, settings };
  } catch {
    return { reachable: false, decks: [], models: [], queue: waiting, settings };
  }
}

const handlers = {
  save: ({ capture }) => saver.save(capture),
  flush: () => saver.flush(),
  status,
  setSettings: async ({ settings }) => {
    await storage.set('settings', {
      deck: String(settings?.deck ?? '').trim() || DEFAULTS.deck,
      model: String(settings?.model ?? ''),
      frontLanguage: String(settings?.frontLanguage ?? DEFAULTS.frontLanguage).trim().toLowerCase(),
    });
    return { ok: true };
  },
  clearQueue: async () => {
    await queue.clear();
    return { ok: true };
  },
};

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender?.id !== chrome.runtime.id) return false;
  const handler = handlers[message?.type];
  if (!handler) return false;
  Promise.resolve()
    .then(() => handler(message))
    .catch((error) => ({ status: 'error', message: error.message }))
    .then(async (reply) => {
      await refreshBadge().catch(() => {});
      sendResponse(reply);
      if (message.type !== 'save') return;
      if (reply?.status !== 'saved' && reply?.status !== 'duplicate') return;
      if (!(await queue.size())) return;
      await saver.flush();
      await refreshBadge();
    })
    .catch(() => {});
  return true;
});

function scheduleRetry() {
  chrome.alarms.create(ALARM, { periodInMinutes: 1 });
}

chrome.alarms.get(ALARM).then((alarm) => alarm || scheduleRetry());
chrome.runtime.onInstalled.addListener(scheduleRetry);
chrome.runtime.onStartup.addListener(scheduleRetry);

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== ALARM) return;
  if (await queue.size()) await saver.flush();
  await refreshBadge();
});

chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());
