# Google Translate → Anki Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Chrome extension that adds a "Save to Anki" button to translate.google.com and turns the current translation into an Anki card.

**Architecture:** A page script reads the translation off the page and hands it to a background worker. The worker builds the note and posts it to the AnkiConnect add-on on `http://127.0.0.1:8765`; when Anki does not answer, the capture is kept in `chrome.storage.local` and retried. All logic that does not need a browser lives in plain ES modules tested with Node.

**Tech Stack:** Chrome Manifest V3, plain JavaScript (no build step, no dependencies), Node 24 built-in test runner, AnkiConnect API version 6.

**Spec:** `docs/design.md`

## Global Constraints

- No runtime or dev dependencies. `npm test` runs `node --test test/`.
- No comments in code.
- The folder is not a git repository; there are no commit steps.
- The only network destination is `http://127.0.0.1:8765`.
- Defaults: deck `Google Translate`, note type auto (prefers `Basic`), tags `google-translate` and `<sl>-<tl>`, shortcut Alt+S.
- Every save ends in exactly one of four visible results: `saved`, `duplicate`, `queued`, `error`.

## Shared types

```js
Capture  = { source: string, translation: string, sl: string, tl: string,
             alternatives: Array<{ word: string, pos: string, back: string[] }> }
Settings = { deck: string, model: string }
Model    = { name: string, front: string, back: string }
Result   = { status: 'saved'|'duplicate'|'queued'|'error', message: string }
```

`Settings.model === ''` means "pick automatically".

## Review Focus

1. Text containing `<`, `>`, `&` or quotes must show literally on the card, never as markup. (Task 1)
2. Anki open but sitting at the profile picker answers `collection is not available`; that must queue, not error. (Task 2)
3. Saving the same word twice while Anki is closed must leave one queued entry. (Task 3)
4. A queued entry that can never be sent (its note type was deleted) must not stop the entries behind it. (Task 3)
5. Pressing save before the translation has appeared must say so instead of making a card with an empty back. (Task 3)

---

### Task 1: Card builder

**Files:**
- Create: `package.json`, `extension/src/card.js`
- Test: `test/card.test.js`

**Interfaces:**
- Produces: `escapeHtml(text: string): string`, `buildNote(capture: Capture, settings: Settings, model: Model): object` (an AnkiConnect note).

- [ ] **Step 1: Write the failing tests**

```js
const capture = { source: 'run', translation: 'fut', sl: 'en', tl: 'hu',
  alternatives: [{ word: 'futás', pos: 'Noun', back: ['running', 'run'] }] };
const settings = { deck: 'Google Translate', model: '' };
const model = { name: 'Basic', front: 'Front', back: 'Back' };

test('builds a note for the chosen deck and model', () => {
  const note = buildNote(capture, settings, model);
  assert.equal(note.deckName, 'Google Translate');
  assert.equal(note.modelName, 'Basic');
  assert.equal(note.fields.Front, 'run');
  assert.deepEqual(note.tags, ['google-translate', 'en-hu']);
  assert.deepEqual(note.options, { allowDuplicate: false, duplicateScope: 'deck',
    duplicateScopeOptions: { deckName: 'Google Translate', checkChildren: false, checkAllModels: false } });
});
test('back holds the translation then the alternatives', () => {
  const back = buildNote(capture, settings, model).fields.Back;
  assert.ok(back.startsWith('<div>fut</div>'));
  assert.ok(back.includes('<b>futás</b> <i>noun</i> – running, run'));
});
test('no alternatives means no list', () => {
  const back = buildNote({ ...capture, alternatives: [] }, settings, model).fields.Back;
  assert.equal(back, '<div>fut</div>');
});
test('escapes markup and keeps line breaks', () => {
  const note = buildNote({ ...capture, source: 'a <b> & "c"\nd', translation: '1 < 2' }, settings, model);
  assert.equal(note.fields.Front, 'a &lt;b&gt; &amp; &quot;c&quot;<br>d');
  assert.ok(note.fields.Back.startsWith('<div>1 &lt; 2</div>'));
});
test('uses the model field names', () => {
  const note = buildNote(capture, settings, { name: 'M', front: 'Szó', back: 'Jelentés' });
  assert.deepEqual(Object.keys(note.fields), ['Szó', 'Jelentés']);
});
```

- [ ] **Step 2: Run `npm test`** — expected: FAIL, module not found.
- [ ] **Step 3: Implement both functions in `extension/src/card.js`.** Alternatives render as `<ul class="gt-alts">` with one `<li>` per entry; `pos` is lower-cased and omitted with its `<i>` when empty; the ` – back, back` part is omitted when `back` is empty.
- [ ] **Step 4: Run `npm test`** — expected: PASS.

### Task 2: AnkiConnect client

**Files:**
- Create: `extension/src/anki.js`, `test/fake-anki.js`
- Test: `test/anki.test.js`

**Interfaces:**
- Produces:
  - `class AnkiUnreachableError extends Error`, `class AnkiError extends Error`
  - `createAnkiClient({ fetch, url }): { invoke(action: string, params?: object): Promise<any>, resolveModel(preferred: string): Promise<Model>, addCard(note: object, deck: string): Promise<'saved'|'duplicate'> }`
  - `startFakeAnki({ models?, decks? }): Promise<{ url, notes: object[], decks: string[], models: Record<string,string[]>, down: boolean, collectionClosed: boolean, close(): Promise<void> }>` — an HTTP server speaking AnkiConnect v6 for `version`, `deckNames`, `createDeck`, `modelNames`, `modelFieldNames`, `addNote`. `addNote` answers `cannot create note because it is a duplicate` when a stored note in the same deck has the same first field. While `down` is true it destroys the socket; while `collectionClosed` is true every action answers `collection is not available`.

- [ ] **Step 1: Write the failing tests** against the fake server:

```js
test('invoke returns the result', ...)                     // version -> 6
test('connection failure is AnkiUnreachableError', ...)   // fake.down = true
test('collection not available is AnkiUnreachableError', ...) // fake.collectionClosed = true
test('other Anki errors are AnkiError with the message', ...) // unknown action
test('resolveModel prefers Basic when nothing is chosen', ...) // -> { name:'Basic', front:'Front', back:'Back' }
test('resolveModel falls back to the first model with two fields', ...) // models { Cloze1: ['Text'], Szavak: ['Szó','Jelentés'] }
test('resolveModel rejects a missing chosen model', ...)  // AnkiError /"Nope" was not found/
test('addCard creates the deck and adds the note', ...)   // 'saved', fake.decks includes deck, fake.notes.length 1
test('addCard reports a duplicate', ...)                  // second identical call -> 'duplicate', notes.length 1
```

- [ ] **Step 2: Run `npm test`** — expected: FAIL.
- [ ] **Step 3: Implement `extension/src/anki.js`.** `invoke` posts `{ action, version: 6, params }` with `signal: AbortSignal.timeout(5000)`; a rejected fetch or a timeout throws `AnkiUnreachableError`; a non-2xx status throws `AnkiError('Anki refused the request (HTTP <status>)')`; an `error` containing `collection is not available` throws `AnkiUnreachableError`; any other `error` throws `AnkiError(error)`. `addCard` calls `createDeck` then `addNote` and maps an `AnkiError` whose message contains `duplicate` to `'duplicate'`.
- [ ] **Step 4: Run `npm test`** — expected: PASS.

### Task 3: Queue and saver

**Files:**
- Create: `extension/src/queue.js`, `extension/src/saver.js`
- Test: `test/saver.test.js`

**Interfaces:**
- Consumes: `buildNote`, `createAnkiClient`, `AnkiUnreachableError`, `startFakeAnki`.
- Produces:
  - `createQueue(storage: { get(key): Promise<any>, set(key, value): Promise<void> }): { add(capture): Promise<boolean>, all(): Promise<Capture[]>, replace(captures): Promise<void>, size(): Promise<number> }` — stored under key `queue`; `add` returns `false` and stores nothing when an entry with the same `source`, `sl` and `tl` exists.
  - `createSaver({ anki, queue, getSettings: () => Promise<Settings> }): { save(capture): Promise<Result>, flush(): Promise<{ sent: number, duplicates: number, failed: number, remaining: number }> }`

- [ ] **Step 1: Write the failing tests** (in-memory storage, real client, fake server):

```js
test('saves a card', ...)            // status 'saved', message 'Saved to "Google Translate"', fake.notes.length 1
test('reports a duplicate', ...)     // second save: status 'duplicate', message 'Already in "Google Translate"'
test('empty translation is refused', ...) // translation '  ' -> status 'error', message 'Nothing to save yet', nothing sent or queued
test('queues when Anki is down', ...)    // status 'queued', message "Anki isn't running. Saved for later (1 waiting)"
test('queues when the collection is closed', ...) // status 'queued'
test('the same word is queued once', ...) // two saves while down -> queue size 1, second message 'Already waiting for Anki (1 waiting)'
test('flush sends what was queued', ...)  // down, save 2 words, up, flush -> { sent: 2, duplicates: 0, failed: 0, remaining: 0 }
test('flush stops while Anki is still down', ...) // -> { sent: 0, duplicates: 0, failed: 0, remaining: 2 }
test('a failing entry does not block the rest', ...) // fake addNote rejects front 'bad' with 'boom' -> { sent: 1, failed: 1, remaining: 1 }
test('a successful save also sends the queue', ...) // down, save 'a', up, save 'b' -> fake.notes.length 2, queue size 0
test('other errors are shown, not queued', ...) // settings.model 'Nope' -> status 'error', message /was not found/, queue size 0
```

The fake server grows a `failFronts: string[]` list for the blocking test.

- [ ] **Step 2: Run `npm test`** — expected: FAIL.
- [ ] **Step 3: Implement both modules.** `save` trims `source` and `translation`; refuses when either is empty. `flush` walks the queue in order, drops entries that come back `saved` or `duplicate`, keeps entries that throw `AnkiError`, and stops at the first `AnkiUnreachableError`. `save` runs `flush` after a `saved` or `duplicate` result when the queue is not empty.
- [ ] **Step 4: Run `npm test`** — expected: PASS.

### Task 4: Extension shell — manifest, background worker, options page

**Files:**
- Create: `extension/manifest.json`, `extension/src/background.js`, `extension/src/options.html`, `extension/src/options.js`
- Test: `test/background.test.js`

**Interfaces:**
- Consumes: `createAnkiClient`, `createQueue`, `createSaver`.
- Produces: runtime messages handled by the worker:
  - `{ type: 'save', capture }` → `Result`
  - `{ type: 'flush' }` → the `flush()` counts
  - `{ type: 'status' }` → `{ reachable: boolean, decks: string[], models: string[], queue: Capture[], settings: Settings }`
  - `{ type: 'setSettings', settings }` → `{ ok: true }`
  - `{ type: 'clearQueue' }` → `{ ok: true }`

- [ ] **Step 1: Write the failing test.** Install a stub `globalThis.chrome` (`storage.local.get/set` over a Map, `runtime.onMessage/onInstalled/onStartup.addListener`, `runtime.openOptionsPage`, `alarms.create`, `alarms.onAlarm.addListener`, `action.onClicked.addListener`, `action.setBadgeText`, `action.setBadgeBackgroundColor`), set `globalThis.GT_ANKI_URL` to the fake server, import `background.js`, then drive the captured `onMessage` listener:

```js
test('a save message adds a note and answers saved', ...)
test('status lists decks, models and the queue', ...)
test('the badge shows the queue size', ...)   // down, save -> setBadgeText last called with { text: '1' }; up, flush -> { text: '' }
test('setSettings changes the deck used', ...) // deck 'Words' -> note.deckName 'Words'
```

- [ ] **Step 2: Run `npm test`** — expected: FAIL.
- [ ] **Step 3: Write `manifest.json`:** `manifest_version` 3, name `Google Translate to Anki`, version `1.0.0`, permissions `storage` and `alarms`, host permission `http://127.0.0.1:8765/*`, background `{ service_worker: 'src/background.js', type: 'module' }`, content script on `https://translate.google.com/*` loading `src/extract.js`, `src/content.js` and `src/content.css` at `document_idle`, `options_ui` `{ page: 'src/options.html', open_in_tab: true }`, `action` with title `Google Translate to Anki`.
- [ ] **Step 4: Implement `background.js`.** URL is `globalThis.GT_ANKI_URL ?? 'http://127.0.0.1:8765'`. Settings live under storage key `settings`, defaulting to `{ deck: 'Google Translate', model: '' }`. An alarm named `flush` fires every minute and flushes when the queue is not empty. The badge is refreshed after every save, flush and clear. Clicking the toolbar icon opens the options page. Message listeners return `true` and answer asynchronously.
- [ ] **Step 5: Implement the options page:** a deck text input with a datalist of Anki's decks, a note type select (`Automatic` plus Anki's note types), a connection line (`Connected to Anki` / `Anki isn't answering — open Anki and check the AnkiConnect add-on is installed`), the waiting list with `Send now` and `Clear`. Settings save on change.
- [ ] **Step 6: Run `npm test`** — expected: PASS.

### Task 5: Page script

**Files:**
- Create: `extension/src/extract.js`, `extension/src/content.js`, `extension/src/content.css`

**Interfaces:**
- Consumes: the `save` message from Task 4.
- Produces: `globalThis.gtAnkiExtract(doc: Document, href: string): Capture | null`

Page facts, observed on translate.google.com on 2026-12-14:
- The source box is the first `textarea` without a `lang` attribute.
- The main translation is a visible `span[lang]` that is not inside `[role="listitem"]` and not in the same `c-wiz` as the source box. Its `lang` is the target language. A hidden `textarea[lang]` holds the same text.
- Each row of "More translations" is a `[role="listitem"]` holding a `span[lang=<target>]` (the word), a part-of-speech line, and `li[lang]` back-translations.
- The row of action buttons under the translation contains `button[jsname="kImuFf"]` (Copy translation).

- [ ] **Step 1: Implement `extract.js`.** Returns `null` when there is no source box. `source` is the box's trimmed value, falling back to the `text` URL parameter. `translation` joins, with ` / `, the visible translation spans that share the first one's `lang`, `jsname` and `[role="region"]` (two appear for gendered translations); falls back to the hidden `textarea[lang]`. `sl` is the `sl` URL parameter unless it is missing or `auto`, in which case it is the `lang` of the `span[lang]` beside the source box, else `auto`. `tl` is the translation element's `lang`, else the `tl` URL parameter. `alternatives` takes at most 8 rows; `pos` is the second non-empty line of the row's text when it is neither the word nor a back-translation, with zero-width characters stripped.
- [ ] **Step 2: Verify on the live page.** Open `https://translate.google.com/?sl=en&tl=hu&text=run&op=translate`, evaluate `extract.js`, call `gtAnkiExtract(document, location.href)`. Expected: `source` `run`, `translation` `fut`, `sl` `en`, `tl` `hu`, first alternative `{ word: 'futás', pos: 'Noun', back: ['running', 'run', 'the running'] }`. Repeat with a sentence (`text=good%20morning`): expected a translation and an empty `alternatives`.
- [ ] **Step 3: Implement `content.js` and `content.css`.** A `Save to Anki` button (`id="gt-anki-save"`, title `Save to Anki (⌥S)`) is inserted before the tooltip wrapper of the Copy button; when that button is absent and a translation exists, the same button is shown fixed at the bottom right. A debounced `MutationObserver` on `document.body` re-mounts it when the page redraws. Click and Alt+S (`event.code === 'KeyS'`, no Ctrl or Cmd, `preventDefault`) both extract and send. The result shows as a toast for 3 seconds, coloured by status. A `null` capture or a thrown `sendMessage` shows `Nothing to save yet` or `Extension was updated — reload this page`.
- [ ] **Step 4: Verify on the live page** with `chrome.runtime.sendMessage` stubbed to answer `{ status: 'saved', message: 'Saved to "Google Translate"' }`: the button appears in the action row, a click shows the toast, the stub received the capture from Step 2, and the button is still there after typing a new word.

### Task 6: Install steps and real-Anki check

**Files:**
- Create: `README.md`

- [ ] **Step 1: Write `README.md`:** install AnkiConnect (Anki → Tools → Add-ons → Get Add-ons → `2055492159` → restart Anki); load the extension (`chrome://extensions` → Developer mode → Load unpacked → the `extension` folder); how to save; where the settings are; what the four results mean.
- [ ] **Step 2: With AnkiConnect installed and Anki open**, run `curl -s -X POST http://127.0.0.1:8765 -d '{"action":"version","version":6}'` — expected `{"result": 6, "error": null}` — then save one word from the page and confirm the card in the chosen deck.
