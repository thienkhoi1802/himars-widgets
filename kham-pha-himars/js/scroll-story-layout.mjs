// Layout/progress primitives; the article owns its DOM, renderer and event wiring.
const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const finite = (value, name) => {
  if (!Number.isFinite(value)) throw new TypeError(`${name} must be finite.`);
  return value;
};

export function fitStoryFrame({
  viewportHeight, headerHeight = 0, chromeHeight = 0, narrativeHeight = 0,
  sceneWidth, aspectRatio = 1.75, maxHeight = 600,
  clearance = 24, minStageHeight = 160,
}) {
  for (const [name, value] of Object.entries({
    viewportHeight, headerHeight, chromeHeight, narrativeHeight, sceneWidth,
    aspectRatio, maxHeight, clearance, minStageHeight,
  })) {
    finite(value, name);
    if (value < 0 || (['aspectRatio', 'maxHeight'].includes(name) && value === 0)) {
      throw new RangeError(`${name} has an invalid size.`);
    }
  }
  const budget = Math.max(0, Math.min(maxHeight, viewportHeight - headerHeight - clearance));
  const naturalHeight = sceneWidth / aspectRatio;
  const stageAllowance = Math.max(0, budget - chromeHeight - narrativeHeight);
  const fittedHeight = Math.min(naturalHeight, stageAllowance);
  const pinning = fittedHeight >= minStageHeight;
  // Short/zoomed layouts keep readable art and prose in ordinary page flow.
  const stageHeight = pinning ? fittedHeight : naturalHeight;
  return {
    budget, pinning, stageHeight,
    pinHeight: stageHeight + chromeHeight,
    viewingHeight: stageHeight + chromeHeight + narrativeHeight,
  };
}

export function fadeStops(revealLine, listTop, viewportHeight) {
  const start = finite(revealLine, 'revealLine') - finite(listTop, 'listTop');
  const height = finite(viewportHeight, 'viewportHeight');
  const available = Math.max(1, height - revealLine);
  const distance = Math.min(clamp(height * 0.5, 280, 440), available);
  return { start, end: start + distance };
}

// Explicit positions support narrative cards that skip intermediate scene beats.
export function progressFromRects(cards, probe, { reducedMotion = false } = {}) {
  if (!cards.length) throw new RangeError('At least one narrative card is required.');
  finite(probe, 'probe');
  cards.forEach((card, index) => {
    finite(card.top, 'card.top');
    finite(card.height, 'card.height');
    finite(card.at, 'card.at');
    if (card.height < 0 || card.at < 0 || card.at > 1 ||
        (index && (card.top <= cards[index - 1].top || card.at <= cards[index - 1].at))) {
      throw new RangeError('Cards need increasing tops/progress and nonnegative heights.');
    }
  });
  let index = 0;
  for (let i = 1; i < cards.length; i++) {
    if (cards[i].top <= probe) index = i;
  }
  const card = cards[index];
  if (reducedMotion) return { index, progress: card.at };
  const next = cards[index + 1];
  const fraction = clamp((probe - card.top) /
    Math.max(1, next ? next.top - card.top : card.height));
  return {
    index,
    progress: card.at + ((next ? next.at : 1) - card.at) * fraction,
  };
}

export function annotationVisible(progress, start, end) {
  finite(progress, 'progress');
  finite(start, 'start');
  finite(end, 'end');
  if (start < 0 || end > 1 || start >= end) {
    throw new RangeError('An annotation requires one increasing interval inside0-1.');
  }
  return progress >= start && progress < end;
}
