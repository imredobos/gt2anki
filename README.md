# Google Translate to Anki

Adds an **Anki** button to translate.google.com. One click (or ⌥S) turns the current translation into an Anki card.

## Set up (once)

1. **Install AnkiConnect in Anki.** Open Anki → Tools → Add-ons → Get Add-ons…, paste the code `2055492159`, press OK, then restart Anki. AnkiConnect is what lets other programs add cards.
2. **Load the extension in Chrome.** Open `chrome://extensions`, switch on **Developer mode** (top right), press **Load unpacked** and pick the `extension` folder that sits next to this file.
3. Reload any Google Translate tab that was already open.
4. **Recommended on a Mac:** stop macOS from putting Anki to sleep while it is in the background, otherwise saves can report "Anki isn't running" while Anki is open behind Chrome. Run these once in Terminal, then restart Anki:

```bash
defaults write net.ankiweb.dtop NSAppSleepDisabled -bool true
```

```bash
defaults write net.ichi2.anki NSAppSleepDisabled -bool true
```

```bash
defaults write org.qt-project.Qt.QtWebEngineCore NSAppSleepDisabled -bool true
```

## Use

- Translate something on translate.google.com.
- Press **+ Anki** in the row of icons under the translation, or press ⌥S.
- A note at the bottom of the page says what happened:

| Note | Meaning |
| --- | --- |
| Saved to "Google Translate" | The card is in Anki. |
| Already in "Google Translate" | That word with that translation is in the deck already; nothing was added. |
| Anki isn't running. Saved for later | The word is kept in the browser and sent when Anki is open. Retries every minute and on the next save. |
| Anything else | The reason Anki gave; nothing was added. |

**Hungarian is always the front of the card.** Translate English → Hungarian or Hungarian → English: either way the Hungarian side is the front and the English side is the back. Translations that do not involve Hungarian keep what you typed on the front. The front language can be changed in the settings.

The back holds only the one translation Google shows at the top; the "More translations" list is never added.

A word counts as already saved when the same front and back are in the deck, so two English words with the same Hungarian meaning (big, large → nagy) become two cards.

Cards are tagged `google-translate`, the language pair such as `en-hu`, and a `gt-…` tag the extension uses to recognise cards it has already saved; leave that tag in place.

## Settings

Click the extension's icon in the Chrome toolbar. There you choose the deck (default: `Google Translate`, created on first save), the note type (default: `Basic`) and the language that goes on the front (default: Hungarian), and see the words still waiting for Anki. A red number on the icon is the count of waiting words.

## Tests

```bash
npm test
```

The tests need Node 22 or newer and nothing else. They run the saving logic against a stand-in for Anki, so Anki does not need to be open.
