(() => {
  const BUTTON_ID = 'gt-anki-save';
  const TOAST_ID = 'gt-anki-toast';
  let busy = false;
  let toastTimer = 0;
  let mountTimer = 0;
  let edit = null;

  const visible = (node) => !!node && node.getClientRects().length > 0;

  function toast(message, status) {
    let node = document.getElementById(TOAST_ID);
    if (!node) {
      node = document.createElement('div');
      node.id = TOAST_ID;
      node.setAttribute('role', 'status');
      document.body.append(node);
    }
    node.textContent = message;
    node.dataset.status = status;
    node.dataset.shown = 'true';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      node.dataset.shown = 'false';
    }, 3000);
  }

  const extract = () => globalThis.gtAnkiExtract(document, location.href);

  function shownText() {
    try {
      return (new URL(location.href).searchParams.get('text') ?? '').trim();
    } catch {
      return '';
    }
  }

  function fresh(capture) {
    return globalThis.gtAnkiIsFresh({ edit, now: Date.now(), shownText: shownText(), capture });
  }

  async function settledCapture() {
    let capture = extract();
    if (capture && !fresh(capture)) toast('Waiting for the translation…', 'waiting');
    while (capture && !fresh(capture)) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      capture = extract();
    }
    return capture;
  }

  async function save() {
    if (busy) {
      toast('Still saving the previous word', 'waiting');
      return;
    }
    busy = true;
    try {
      const capture = await settledCapture();
      if (!capture || !capture.source || !capture.translation) {
        toast('Nothing to save yet', 'error');
        return;
      }
      let result;
      try {
        result = await chrome.runtime.sendMessage({ type: 'save', capture });
      } catch {
        toast('Extension was updated — reload this page', 'error');
        return;
      }
      if (result?.status) toast(result.message, result.status);
      else toast('No answer from the extension — reload this page', 'error');
    } finally {
      busy = false;
    }
  }

  function makeButton() {
    const button = document.createElement('button');
    button.id = BUTTON_ID;
    button.type = 'button';
    button.title = 'Save to Anki (⌥S)';
    button.setAttribute('aria-label', 'Save to Anki');
    button.textContent = '+ Anki';
    button.addEventListener('click', (event) => {
      if (!event.isTrusted) return;
      event.preventDefault();
      event.stopPropagation();
      save();
    });
    return button;
  }

  function mount() {
    const button = document.getElementById(BUTTON_ID) ?? makeButton();
    const copy = [...document.querySelectorAll('button[jsname="kImuFf"]')].find(visible);
    const slot = copy?.closest('[data-is-tooltip-wrapper]') ?? copy;
    const row = slot?.parentElement;

    if (row) {
      button.dataset.floating = 'false';
      if (button.parentElement !== row) row.prepend(button);
      return;
    }

    if (extract()?.translation) {
      button.dataset.floating = 'true';
      if (button.parentElement !== document.body) document.body.append(button);
      return;
    }

    button.remove();
  }

  function scheduleMount() {
    clearTimeout(mountTimer);
    mountTimer = setTimeout(mount, 150);
  }

  document.addEventListener(
    'keydown',
    (event) => {
      if (!event.isTrusted) return;
      if (event.code !== 'KeyS' || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      event.stopPropagation();
      save();
    },
    true,
  );

  document.addEventListener(
    'input',
    (event) => {
      const box = event.target;
      if (!(box instanceof HTMLTextAreaElement) || box.hasAttribute('lang')) return;
      edit = { at: Date.now(), translation: extract()?.translation ?? '' };
    },
    true,
  );

  new MutationObserver(scheduleMount).observe(document.body, { childList: true, subtree: true });
  mount();
})();
