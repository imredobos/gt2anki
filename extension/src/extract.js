globalThis.gtAnkiExtract = function gtAnkiExtract(doc, href) {
  const visible = (node) => !!node && node.getClientRects().length > 0;
  const text = (node) =>
    (node?.innerText ?? node?.textContent ?? '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim();

  const boxes = [...doc.querySelectorAll('textarea:not([lang])')];
  const sourceBox = boxes.find(visible) ?? boxes[0];
  if (!sourceBox) return null;

  let params;
  try {
    params = new URL(href).searchParams;
  } catch {
    params = new URLSearchParams();
  }

  const sourceArea = sourceBox.closest('c-wiz');
  const source = sourceBox.value.trim() || (params.get('text') ?? '').trim();

  const spans = [...doc.querySelectorAll('span[lang]')].filter(
    (span) =>
      span.getAttribute('lang') &&
      visible(span) &&
      !span.closest('[role="listitem"]') &&
      !(sourceArea && sourceArea.contains(span)) &&
      text(span),
  );
  const first = spans[0];
  const region = first?.closest('[role="region"]') ?? null;

  let translation = '';
  let tl = '';
  if (first) {
    tl = first.getAttribute('lang');
    const group = spans.filter(
      (span) =>
        span.getAttribute('lang') === tl &&
        span.getAttribute('jsname') === first.getAttribute('jsname') &&
        span.closest('[role="region"]') === region,
    );
    translation = [...new Set(group.map(text))].join(' / ');
  } else {
    const hidden = doc.querySelector('textarea[lang]');
    translation = hidden?.value.trim() ?? '';
    tl = hidden?.getAttribute('lang') ?? '';
  }
  tl = tl || params.get('tl') || '';

  let sl = params.get('sl') ?? '';
  if (!sl || sl === 'auto') {
    sl = sourceArea?.querySelector('span[lang]')?.getAttribute('lang') || 'auto';
  }

  return { source, translation, sl, tl };
};
