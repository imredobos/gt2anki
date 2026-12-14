const KEY = 'queue';

function same(a, b) {
  return a.source === b.source && a.sl === b.sl && a.tl === b.tl;
}

export function createQueue(storage) {
  let chain = Promise.resolve();

  function locked(task) {
    const run = chain.then(task);
    chain = run.catch(() => {});
    return run;
  }

  async function read() {
    return (await storage.get(KEY)) ?? [];
  }

  return {
    all: () => locked(read),
    size: () => locked(async () => (await read()).length),
    add: (capture) =>
      locked(async () => {
        const entries = await read();
        if (entries.some((entry) => same(entry, capture))) return false;
        await storage.set(KEY, [...entries, capture]);
        return true;
      }),
    remove: (capture) =>
      locked(async () => {
        const entries = await read();
        await storage.set(KEY, entries.filter((entry) => !same(entry, capture)));
      }),
    clear: () => locked(() => storage.set(KEY, [])),
  };
}
