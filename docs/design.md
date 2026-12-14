# Google Translate → Anki: design

## Intent

Words looked up in Google Translate on the Mac should end up in Anki as flashcards with one click, so looking a word up and learning it are the same motion.

## Goals

- A "Save to Anki" button and a keyboard shortcut on translate.google.com.
- One save makes one card. The front is the side in the chosen front language (Hungarian by default), whichever way the translation went; the back is the other side. When neither side is in that language, the typed text is the front. Google's alternative translations are never added to the card (both changed 2026-12-14 at the user's request).
- Cards land in the Anki desktop app right away, in a deck chosen once in settings.
- Duplicates are skipped with a visible note. A duplicate is the same front and back already in the deck, recognised by a `gt-…` tag on the card, so one Hungarian word can carry several English cards.
- If Anki is not running, the word waits in a queue and is sent the next time Anki answers.

## Non-goals

- The Google Translate phone app.
- Saving automatically on every translation. Google translates as you type, so that would fill the deck with half-typed words.
- Translations made elsewhere (the Translate popup on other sites, Google Search's translate box).
- Audio, example sentences, images.

## Anti-goals

- Losing a word silently. Every save ends in a visible result: saved, already in deck, queued, or a named error.
- Sending anything anywhere other than the local Anki app.

## Constraints

- Anki 26.9 is installed with no add-ons. The AnkiConnect add-on (code 2055492159) has to be installed in Anki once; it is what lets other programs add cards.
- AnkiConnect accepts requests from browser extensions by default, so no Anki configuration is needed.
- Google Translate's page markup is not a public interface and changes. The typed text and the language pair are read from the page address, which is stable; only the translation is read from the page itself.

## Approaches

1. **Browser extension + AnkiConnect (picked).** A button on the page, cards go straight into Anki. One-click, immediate, no accounts involved. Needs the AnkiConnect add-on and Anki open (the queue covers when it is not).
2. **Star words in Google Translate, import the saved list.** Works on the phone too, but saving is a separate import step run later, and the export goes through Google Sheets. Rejected: translating happens on the Mac in the browser, so the extra step buys nothing.
3. **Bookmarklet.** No install, but a page on translate.google.com cannot reliably talk to the local Anki app, and there is nowhere to keep a queue or settings. Rejected.

## Decisions (builder's calls)

- Chrome extension, Manifest V3. Chrome is installed; the same extension loads in Opera and Brave.
- Default deck "Google Translate", created if missing. Default note type "Basic" with fields Front and Back. Both changeable in the extension's options page.
- Tags on each card: `google-translate` and the language pair, such as `en-hu`.
- Shortcut: Alt+S on the Translate page.
- Duplicate check is scoped to the chosen deck and done by the extension's own tag, not by Anki's first-field check.
- No build step and no dependencies: plain JavaScript files loaded unpacked.

## Parts

- **Page script** on translate.google.com: adds the button, reads the typed text, language pair and translation, shows the result as a small toast.
- **Background worker**: talks to AnkiConnect at `http://127.0.0.1:8765`, makes sure the deck exists, adds the note, keeps the queue and retries it.
- **Options page**: deck, note type, a "test connection" button, and the queue with its count.

## Testing

- The card-building and queue logic are plain functions tested with Node's built-in test runner.
- The Anki side is tested against a stand-in AnkiConnect server, then against the real one once the add-on is installed.
