globalThis.gtAnkiIsFresh = function gtAnkiIsFresh({ edit, now, shownText, capture, settleMs = 2500 }) {
  if (!edit) return true;
  if (now - edit.at >= settleMs) return true;
  return shownText === capture.source && capture.translation !== edit.translation;
};
