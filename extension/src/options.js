const el = (id) => document.getElementById(id);
const ask = (message) => chrome.runtime.sendMessage(message);

const LANGUAGES = [
  'hu', 'en', 'de', 'fr', 'es', 'it', 'pt', 'nl', 'pl', 'cs', 'sk', 'ro', 'hr', 'sr', 'sl', 'uk',
  'ru', 'sv', 'da', 'no', 'fi', 'el', 'tr', 'ar', 'iw', 'zh-cn', 'ja', 'ko',
];
const languageNames = new Intl.DisplayNames(['en'], { type: 'language' });

function languageName(code) {
  try {
    return languageNames.of(code === 'iw' ? 'he' : code) ?? code;
  } catch {
    return code;
  }
}

function option(value, label) {
  const node = document.createElement('option');
  node.value = value;
  node.textContent = label;
  return node;
}

async function refresh() {
  const status = await ask({ type: 'status' });

  const connection = el('connection');
  connection.className = status.reachable ? 'ok' : 'down';
  connection.textContent = status.reachable
    ? 'Connected to Anki'
    : "Anki isn't answering — open Anki and check the AnkiConnect add-on is installed";

  if (document.activeElement !== el('deck')) el('deck').value = status.settings.deck;
  el('decks').replaceChildren(...status.decks.map((deck) => option(deck, deck)));

  const models = status.models.includes(status.settings.model) || !status.settings.model
    ? status.models
    : [status.settings.model, ...status.models];
  el('model').replaceChildren(
    option('', 'Automatic (Basic when available)'),
    ...models.map((model) => option(model, model)),
  );
  el('model').value = status.settings.model;

  const front = status.settings.frontLanguage ?? '';
  const languages = !front || LANGUAGES.includes(front) ? LANGUAGES : [front, ...LANGUAGES];
  el('front').replaceChildren(
    option('', 'What I typed'),
    ...languages.map((code) => option(code, languageName(code))),
  );
  el('front').value = front;

  el('waiting').replaceChildren(
    ...status.queue.map((entry) => {
      const item = document.createElement('li');
      item.textContent = `${entry.source} → ${entry.translation}`;
      return item;
    }),
  );
  el('waiting-empty').hidden = status.queue.length > 0;
  el('send').disabled = status.queue.length === 0;
  el('clear').disabled = status.queue.length === 0;
}

async function saveSettings() {
  await ask({
    type: 'setSettings',
    settings: { deck: el('deck').value, model: el('model').value, frontLanguage: el('front').value },
  });
  await refresh();
}

el('deck').addEventListener('change', saveSettings);
el('model').addEventListener('change', saveSettings);
el('front').addEventListener('change', saveSettings);
el('send').addEventListener('click', async () => {
  await ask({ type: 'flush' });
  await refresh();
});
el('clear').addEventListener('click', async () => {
  await ask({ type: 'clearQueue' });
  await refresh();
});
window.addEventListener('focus', refresh);

refresh();
