export class AnkiError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AnkiError';
  }
}

export class AnkiUnreachableError extends Error {
  constructor(message = "Anki isn't answering") {
    super(message);
    this.name = 'AnkiUnreachableError';
  }
}

function escapeSearch(text) {
  return String(text).replace(/[\\"*_]/g, '\\$&');
}

export function createAnkiClient({ fetch: send, url }) {
  async function invoke(action, params = {}) {
    let response;
    try {
      response = await send(url, {
        method: 'POST',
        body: JSON.stringify({ action, version: 6, params }),
        signal: AbortSignal.timeout(5000),
      });
    } catch {
      throw new AnkiUnreachableError();
    }
    if (!response.ok) {
      throw new AnkiError(`Anki refused the request (HTTP ${response.status})`);
    }
    let reply;
    try {
      reply = await response.json();
    } catch {
      throw new AnkiError('Anki sent an answer that could not be read');
    }
    if (reply.error) {
      if (String(reply.error).includes('collection is not available')) {
        throw new AnkiUnreachableError();
      }
      throw new AnkiError(String(reply.error));
    }
    return reply.result;
  }

  async function resolveModel(preferred) {
    const names = await invoke('modelNames');
    if (preferred) {
      if (!names.includes(preferred)) {
        throw new AnkiError(`Note type "${preferred}" was not found in Anki`);
      }
      const fields = await invoke('modelFieldNames', { modelName: preferred });
      if (fields.length < 2) {
        throw new AnkiError(`Note type "${preferred}" needs at least two fields`);
      }
      return { name: preferred, front: fields[0], back: fields[1] };
    }
    const ordered = names.includes('Basic')
      ? ['Basic', ...names.filter((name) => name !== 'Basic')]
      : names;
    for (const name of ordered) {
      const fields = await invoke('modelFieldNames', { modelName: name });
      if (fields.length >= 2) return { name, front: fields[0], back: fields[1] };
    }
    throw new AnkiError('No note type with two fields was found in Anki');
  }

  async function addCard(note, deck, key) {
    await invoke('createDeck', { deck });
    if (key) {
      const found = await invoke('findNotes', { query: `"deck:${escapeSearch(deck)}" tag:${key}` });
      if (found.length) return 'duplicate';
    }
    try {
      await invoke('addNote', { note });
      return 'saved';
    } catch (error) {
      if (error instanceof AnkiError && /duplicate/i.test(error.message)) return 'duplicate';
      throw error;
    }
  }

  return { invoke, resolveModel, addCard };
}
