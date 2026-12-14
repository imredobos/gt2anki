import http from 'node:http';

export async function startFakeAnki({ models, decks } = {}) {
  const state = {
    url: '',
    notes: [],
    decks: decks ? [...decks] : ['Default'],
    models: models ?? { Basic: ['Front', 'Back'], Cloze: ['Text', 'Back Extra'] },
    down: false,
    collectionClosed: false,
    failFronts: [],
    close: () => new Promise((resolve) => server.close(resolve)),
  };

  const handlers = {
    version: () => 6,
    deckNames: () => state.decks,
    createDeck: ({ deck }) => {
      if (!state.decks.includes(deck)) state.decks.push(deck);
      return 1;
    },
    modelNames: () => Object.keys(state.models),
    modelFieldNames: ({ modelName }) => {
      if (!state.models[modelName]) throw new Error(`model was not found: ${modelName}`);
      return state.models[modelName];
    },
    findNotes: ({ query }) => {
      const match = /^"deck:((?:[^"\\]|\\.)*)" tag:(\S+)$/.exec(query);
      if (!match) throw new Error(`unsupported query: ${query}`);
      const deck = match[1].replace(/\\(.)/g, '$1');
      return state.notes
        .map((note, index) => ({ note, id: 1001 + index }))
        .filter(({ note }) => note.deckName === deck && note.tags.includes(match[2]))
        .map(({ id }) => id);
    },
    addNote: ({ note }) => {
      const fields = state.models[note.modelName];
      if (!fields) throw new Error(`model was not found: ${note.modelName}`);
      const front = note.fields[fields[0]];
      if (!state.decks.includes(note.deckName)) throw new Error(`deck was not found: ${note.deckName}`);
      if (state.failFronts.includes(front)) throw new Error('boom');
      const duplicate = note.options?.allowDuplicate !== true && state.notes.some(
        (existing) =>
          existing.deckName === note.deckName &&
          existing.fields[state.models[existing.modelName][0]] === front,
      );
      if (duplicate) throw new Error('cannot create note because it is a duplicate');
      state.notes.push(note);
      return 1000 + state.notes.length;
    },
  };

  const server = http.createServer((req, res) => {
    if (state.down) {
      req.socket.destroy();
      return;
    }
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      let reply;
      try {
        const { action, params, version } = JSON.parse(body);
        if (version !== 6) throw new Error('unsupported version');
        if (state.collectionClosed) throw new Error('collection is not available');
        if (!handlers[action]) throw new Error('unsupported action');
        reply = { result: handlers[action](params ?? {}), error: null };
      } catch (error) {
        reply = { result: null, error: error.message };
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(reply));
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  state.url = `http://127.0.0.1:${server.address().port}`;
  return state;
}
