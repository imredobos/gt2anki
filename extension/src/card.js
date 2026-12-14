export function escapeHtml(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function toHtml(text) {
  return escapeHtml(text).replace(/\r?\n/g, '<br>');
}

function languageTag(code) {
  return String(code || 'auto').trim().replace(/\s+/g, '_') || 'auto';
}

function sameLanguage(a, b) {
  return String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();
}

function sides(capture, settings) {
  const wanted = String(settings.frontLanguage ?? '').trim();
  const flipped =
    wanted !== '' && sameLanguage(capture.tl, wanted) && !sameLanguage(capture.sl, wanted);
  return flipped
    ? { front: capture.translation, back: capture.source }
    : { front: capture.source, back: capture.translation };
}

function hash(text) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

export function duplicateKey(capture, settings) {
  const { front, back } = sides(capture, settings);
  return `gt-${hash(`${front.toLowerCase()}\n${back.toLowerCase()}`)}`;
}

export function buildNote(capture, settings, model) {
  const { front, back } = sides(capture, settings);
  return {
    deckName: settings.deck,
    modelName: model.name,
    fields: {
      [model.front]: toHtml(front),
      [model.back]: `<div>${toHtml(back)}</div>`,
    },
    tags: [
      'google-translate',
      `${languageTag(capture.sl)}-${languageTag(capture.tl)}`,
      duplicateKey(capture, settings),
    ],
    options: { allowDuplicate: true },
  };
}
