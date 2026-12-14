import { AnkiUnreachableError } from './anki.js';
import { buildNote, duplicateKey } from './card.js';

function clean(input) {
  if (!input || typeof input !== 'object') return null;
  const source = String(input.source ?? '').trim();
  const translation = String(input.translation ?? '').trim();
  if (!source || !translation) return null;
  return {
    source,
    translation,
    sl: String(input.sl ?? ''),
    tl: String(input.tl ?? ''),
  };
}

export function createSaver({ anki, queue, getSettings }) {
  async function send(capture) {
    const settings = await getSettings();
    const model = await anki.resolveModel(settings.model);
    const status = await anki.addCard(
      buildNote(capture, settings, model),
      settings.deck,
      duplicateKey(capture, settings),
    );
    return { status, deck: settings.deck };
  }

  async function flush() {
    const counts = { sent: 0, duplicates: 0, failed: 0, remaining: 0 };
    for (const capture of await queue.all()) {
      try {
        const { status } = await send(capture);
        await queue.remove(capture);
        counts[status === 'saved' ? 'sent' : 'duplicates'] += 1;
      } catch (error) {
        if (error instanceof AnkiUnreachableError) break;
        counts.failed += 1;
      }
    }
    counts.remaining = await queue.size();
    return counts;
  }

  async function save(input) {
    const capture = clean(input);
    if (!capture) return { status: 'error', message: 'Nothing to save yet' };
    let sent;
    try {
      sent = await send(capture);
    } catch (error) {
      if (!(error instanceof AnkiUnreachableError)) {
        return { status: 'error', message: error.message };
      }
      const added = await queue.add(capture);
      const waiting = await queue.size();
      return {
        status: 'queued',
        message: added
          ? `Anki isn't running. Saved for later (${waiting} waiting)`
          : `Already waiting for Anki (${waiting} waiting)`,
      };
    }
    return sent.status === 'saved'
      ? { status: 'saved', message: `Saved to "${sent.deck}"` }
      : { status: 'duplicate', message: `Already in "${sent.deck}"` };
  }

  return { save, flush };
}
