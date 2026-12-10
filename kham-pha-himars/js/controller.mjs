import { fadeStops, fitStoryFrame, progressFromRects } from './scroll-story-layout.mjs';

'use strict';

function mountHimarsGraphics(root, warnoModel) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let headerHeight = 0;
  let scrollFrame = 0;
  let draggedScrubber = null;

  const cardClearance = 4;

  function readingLine(pinned) {
    return headerHeight + pinned.getBoundingClientRect().height + cardClearance;
  }

  function setPinGeometry(graphic, pinned, finalCard) {
    graphic.style.setProperty('--hm-pin-top', headerHeight + 'px');
    graphic.style.setProperty('--hm-reading-line', readingLine(pinned) + 'px');
    const tail = finalCard.getBoundingClientRect().height + cardClearance;
    graphic.style.setProperty('--hm-pin-tail', tail + 'px');
  }

  function cardPositions(narrativeCards) {
    return narrativeCards.map(card => ({
      top: card.previousElementSibling.getBoundingClientRect().top,
      height: card.getBoundingClientRect().height,
    }));
  }

  function scrubStops(rectangles, probe, overview) {
    const stops = rectangles.map(card => card.top - probe);
    if (overview) {
      const margin = parseFloat(getComputedStyle(overview).scrollMarginBlockStart);
      stops.unshift(Math.min(overview.getBoundingClientRect().top - margin, stops[0] - 1));
    }
    return stops;
  }

  function readScrubber(input, stops) {
    const positions = stops.map((top, index) => ({ top, height: 0, at: index / (stops.length - 1) }));
    const state = progressFromRects(positions, 0, { reducedMotion: reduced.matches });
    if (input !== draggedScrubber) {
      setScrubberValue(input, Math.floor(state.progress * Number(input.max) + 1e-6));
    }
    return state.index;
  }

  function seekScrubber(input, stops, inset = 0) {
    const progress = Number(input.value) / Number(input.dataset.stepUnits);
    const index = Math.floor(progress);
    const fraction = progress - index;
    const next = stops[index + 1] ?? stops[index];
    const top = window.scrollY + stops[index] + fraction * (next - stops[index]) + inset;
    window.scrollTo({ top: Math.ceil(top), behavior: 'instant' });
    scheduleScroll();
  }

  function drawScrubberProgress(input) {
    const fraction = Number(input.value) / Number(input.max);
    input.style.setProperty('--hm-scrub-progress', fraction * 100 + '%');
  }

  function setScrubberValue(input, value) {
    input.value = String(value);
    drawScrubberProgress(input);
  }

  function bindScrubber(input, seek) {
    const units = Number(input.dataset.stepUnits);
    input.addEventListener('pointerdown', () => { draggedScrubber = input; });
    input.addEventListener('input', () => {
      drawScrubberProgress(input);
      seek();
    });
    input.addEventListener('keydown', event => {
      const direction = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
      if (!direction) return;
      event.preventDefault();
      const step = Number(input.value) / units;
      const next = direction > 0 ? Math.floor(step) + 1 : Math.ceil(step) - 1;
      setScrubberValue(input, next * units);
      seek();
    });
  }

  function fadeNarrative(graphic, rectangles, index, fadeLine) {
    const cardHeight = Math.max(...rectangles.map(card => card.height));
    const currentCard = rectangles[index];
    const clearTo = currentCard ? currentCard.top + currentCard.height : fadeLine;
    const revealLine = Math.max(fadeLine + cardHeight, clearTo);
    const fade = fadeStops(revealLine, rectangles[0].top, window.innerHeight);
    graphic.style.setProperty('--hm-fade-start', fade.start + 'px');
    graphic.style.setProperty('--hm-fade-end', fade.end + 'px');
  }

  function readNarrativeScroll(graphic, pinned, narrativeCards, input, overview) {
    if (graphic.dataset.layout !== 'pinned') return;
    const rect = graphic.getBoundingClientRect();
    if (rect.bottom <= 0 || rect.top >= window.innerHeight) return;
    const rectangles = cardPositions(narrativeCards);
    const probe = readingLine(pinned);
    const index = readScrubber(input, scrubStops(rectangles, probe, overview)) - (overview ? 1 : 0);
    fadeNarrative(graphic, rectangles, index, probe);
    return index;
  }

  function stageAspectRatio(stage) {
    const [width, height] = getComputedStyle(stage).aspectRatio.split('/').map(Number);
    return width / height;
  }

  function measureViewport() {
    const headers = [...document.querySelectorAll('#top-header, #wrap-main-nav, .topbar-sticky')];
    headerHeight = Math.max(0, ...headers.map(header => {
      const style = getComputedStyle(header);
      const top = parseFloat(style.top);
      return ['sticky', 'fixed'].includes(style.position) && style.visibility === 'visible' && top >= 0
        ? top + header.getBoundingClientRect().height
        : 0;
    }));
    return window.visualViewport?.height ?? window.innerHeight;
  }

  function scheduleScroll() {
    if (scrollFrame) return;
    scrollFrame = requestAnimationFrame(() => {
      scrollFrame = 0;
      for (const graphic of graphics) graphic.sync();
    });
  }

  function initExplore(explore) {
    const exterior = explore.querySelector('[data-exterior]');
    const viewLabel = explore.querySelector('[data-view-label]');
    const partButtons = [...explore.querySelectorAll('[data-part]')];
    const exploreScrubber = explore.querySelector('input[type=range]');
    const pins = [...explore.querySelectorAll('[data-pin]')];
    const descriptions = [...explore.querySelectorAll('[data-description]')];
    const rangePanel = explore.querySelector('[data-range-panel]');
    const canvas = explore.querySelector('[data-vehicle-canvas]');
    const fallback = explore.querySelector('.hm-fallback-art');
    const caption = explore.querySelector('[data-explore-caption]');
    const modelCredit = explore.querySelector('[data-model-credit]');
    if (warnoModel) {
      exterior.setAttribute('data-model-pending', '');
      caption.textContent = 'Đang tải mô hình 3D…';
    }
    const viewLabels = ['', 'Bên hông'];
    const viewNames = ['overview', 'side'];
    const partViews = ['cabin', 'chassis', 'launcher', 'pod', 'range'];
    const partLabels = [
      '1. Cabin',
      '2. Khung xe',
      '3 · Bệ phóng tự động',
      '4. Cụm đạn',
      '5 · Bản đồ bắn 3D (80–90 km)',
    ];
    const zoomBoxes = ['110 34 555 261', '30 65 930 437', '408 38 520 244', '404 18 520 244', '0 0 1000 470'];
    const fallbackPositions = [
      [[27, 43], [62, 87], [76, 51], [87, 20]],
      [[25, 44], [56, 88], [72, 61], [77, 28]],
    ];
    const scenePositions = [
      [[23, 41], [49, 83], [66, 61], [79, 27]],
      [[25, 40], [54, 82], [69, 59], [79, 22]],
    ];
    const localModelPositions = [
      [[21, 46], [47, 81], [65, 58], [79, 26]],
      [[23, 41], [53, 83], [67, 57], [79, 23]],
    ];
    const rangePart = partButtons.length - 1;
    let selectedPart = -1;
    let currentView = 0;
    let freeOrbit = false;
    let viewer = null;
    let loading = null;
    const crewPills = [...explore.querySelectorAll('[data-crew-pills] span')];
    const speedEl = explore.querySelector('[data-spec-speed]');
    const distEl = explore.querySelector('[data-spec-dist]');
    const pitchEl = explore.querySelector('[data-spec-pitch]');
    const tubesEl = explore.querySelector('[data-spec-tubes]');
    const tubeDots = [...explore.querySelectorAll('[data-tube-dots] i')];
    const areaEl = explore.querySelector('[data-spec-area]');

    function applyExploreHud({ crewCount = 3, speedKmh = 85, distKm = 500, pitchDeg = 46, litTubes = 6, areaRatio = 8 } = {}) {
      crewPills.forEach((pill, i) => pill.classList.toggle('is-on', i < crewCount));
      if (speedEl) speedEl.textContent = `${speedKmh} km/h`;
      if (distEl) distEl.textContent = `${distKm} km`;
      if (pitchEl) pitchEl.textContent = `${pitchDeg}°`;
      if (tubesEl) tubesEl.textContent = `${litTubes}/6`;
      tubeDots.forEach((dot, i) => dot.classList.toggle('is-on', i < litTubes));
      if (areaEl) areaEl.textContent = `~${areaRatio} lần`;
    }

    function updateExplore(animate = true) {
      const showRange = selectedPart === rangePart;
      const showFallbackRange = showRange && !viewer;
      const showParts = selectedPart >= 0;
      const fallbackView = showParts && !showRange ? Number(descriptions[selectedPart].dataset.angle) : currentView;
      const sceneView = showParts ? partViews[selectedPart] : viewNames[currentView];
      exterior.dataset.view = String(fallbackView);
      exterior.dataset.camera = showRange ? 'range' : freeOrbit ? 'orbit' : sceneView;
      rangePanel.hidden = !showFallbackRange;
      modelCredit.hidden = exterior.dataset.model !== 'warno';
      viewLabel.textContent = showParts && viewer ? partLabels[selectedPart]
        : freeOrbit && viewer ? 'Xoay tự do' : viewLabels[fallbackView];
      viewLabel.hidden = showFallbackRange || !viewLabel.textContent;
      fallback.setAttribute('viewBox', showParts ? zoomBoxes[selectedPart] : '0 0 1000 470');

      const positions = exterior.dataset.model === 'warno' ? localModelPositions[currentView]
        : viewer ? scenePositions[currentView] : fallbackPositions[currentView];
      pins.forEach((pin, index) => {
        pin.hidden = selectedPart >= 0 || freeOrbit;
        const [x, y] = positions[index];
        pin.toggleAttribute('data-label-left', index === 1 || x >= 72);
        pin.style.setProperty('--pin-x', x + '%');
        pin.style.setProperty('--pin-y', y + '%');
      });
      if (!viewer) applyExploreHud();
      if (!freeOrbit) viewer?.setView(sceneView, animate);
    }

    function showFallback() {
      viewer = null;
      freeOrbit = false;
      exterior.dataset.renderMode = '2d';
      exterior.removeAttribute('data-model-pending');
      delete exterior.dataset.model;
      caption.textContent = 'Minh họa 2.5D · Không theo tỷ lệ kỹ thuật';
      updateExplore(false);
    }

    function loadScene() {
      if (loading) return loading;
      loading = import('./himars-scene.mjs').then(async ({ mountScene, loadExterior }) => {
        const model = warnoModel ? await loadExterior(warnoModel) : undefined;
        viewer = mountScene(exterior, canvas, showFallback, {
          exterior: model,
          onExploreUpdate: applyExploreHud,
        });
        exterior.dataset.renderMode = '3d';
        if (model) exterior.dataset.model = 'warno';
        caption.textContent = 'Mô hình 3D minh họa ngoại thất · Không theo tỷ lệ kỹ thuật';
        updateExplore(false);
        exterior.removeAttribute('data-model-pending');
      }).catch(showFallback);
      return loading;
    }

    function setPart(index, fromPin = false) {
      if (index === rangePart && selectedPart !== rangePart) {
        rangePanel.dataset.entry = selectedPart === rangePart - 1 ? 'pod' : 'comparison';
      }
      selectedPart = index;
      freeOrbit = false;
      const title = descriptions[index]?.querySelector('h3').textContent;
      exploreScrubber.setAttribute('aria-valuetext', title ? `${index + 1} trên ${partButtons.length}, ${title}` : 'Tổng quan');
      partButtons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === selectedPart)));
      descriptions.forEach((card, i) => {
        if (i === selectedPart) card.setAttribute('aria-current', 'step');
        else card.removeAttribute('aria-current');
      });
      if (fromPin) partButtons[index].focus({ preventScroll: true });
      updateExplore();
      loadScene();
    }

    const explorePin = explore.querySelector('.hm-explore-pin');
    let scrollIndex = -1;

    function syncExploreScroll() {
      const index = readNarrativeScroll(explore, explorePin, descriptions, exploreScrubber, explore);
      if (index === undefined || index === scrollIndex) return;
      scrollIndex = index;
      if (index !== selectedPart) setPart(index);
    }

    function choosePart(index, fromPin = false) {
      if (index < 0) currentView = 0;
      if (index !== selectedPart || freeOrbit) {
        setPart(index, fromPin);
        fit({ keepExploreFlow: true });
      }
      const value = (index + 1) * Number(exploreScrubber.dataset.stepUnits);
      setScrubberValue(exploreScrubber, value);
      if (explore.dataset.layout !== 'pinned') return;
      scrollIndex = index;
      // Aim just inside the selected chapter after its readout has been laid out.
      seekScrubber(exploreScrubber, scrubStops(cardPositions(descriptions), readingLine(explorePin), explore), index >= 0 ? 4 : 0);
    }

    partButtons.forEach((button, index) => button.addEventListener('click', () => choosePart(index)));
    pins.forEach((button, index) => button.addEventListener('click', () => choosePart(index, true)));

    let gesture = null;
    exterior.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0 || event.target.closest('button, a') || selectedPart === rangePart) return;
      gesture = { x: event.clientX, y: event.clientY, lastX: event.clientX };
      exterior.setPointerCapture(event.pointerId);
    });
    exterior.addEventListener('pointermove', event => {
      if (!gesture || !viewer) return;
      const dx = event.clientX - gesture.x;
      if (!gesture.moving && (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(event.clientY - gesture.y))) return;
      if (!gesture.moving) {
        gesture.moving = true;
        freeOrbit = true;
        updateExplore(false);
      }
      viewer.rotate(event.clientX - gesture.lastX);
      gesture.lastX = event.clientX;
    });
    exterior.addEventListener('pointercancel', () => { gesture = null; });
    exterior.addEventListener('pointerup', event => {
      if (!gesture) return;
      const dx = event.clientX - gesture.x;
      const dy = event.clientY - gesture.y;
      gesture = null;
      if (viewer || Math.abs(dx) < 32 || Math.abs(dx) < Math.abs(dy)) return;
      currentView = currentView === 1 ? 0 : 1;
      setPart(-1);
      setScrubberValue(exploreScrubber, 0);
    });
    explore.addEventListener('keydown', event => {
      if (event.key === 'Escape' && (selectedPart >= 0 || freeOrbit)) {
        setPart(-1);
        setScrubberValue(exploreScrubber, 0);
      }
    });
    explore.classList.add('hm-ready');
    exterior.classList.add('hm-ready');
    updateExplore(false);
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        observer.disconnect();
        loadScene();
      }, { rootMargin: '280px 0px' });
      observer.observe(exterior);
    } else {
      loadScene();
    }

    function fit({ keepExploreFlow = false } = {}) {
      const visibleHeight = measureViewport();
      const aspectRatio = stageAspectRatio(exterior);
      const naturalHeight = exterior.clientWidth / aspectRatio;
      const mobile = aspectRatio < 2;
      // Keep the taller mobile ratio in document flow when the full stage cannot pin.
      const frame = fitStoryFrame({
        viewportHeight: visibleHeight, headerHeight,
        chromeHeight: explorePin.offsetHeight - exterior.offsetHeight,
        narrativeHeight: Math.max(112, ...descriptions.map(card => card.offsetHeight)),
        sceneWidth: exterior.clientWidth, aspectRatio,
        maxHeight: mobile ? visibleHeight : undefined,
        minStageHeight: mobile ? naturalHeight : 150,
      });
      // A shorter readout must not re-pin the graphic midway through a selection.
      const pinExplore = frame.pinning && !(keepExploreFlow && explore.dataset.layout === 'flow');
      explore.dataset.layout = pinExplore ? 'pinned' : 'flow';
      const stageHeight = pinExplore ? frame.stageHeight : naturalHeight;
      explore.style.setProperty('--hm-explore-stage-height', stageHeight + 'px');
      setPinGeometry(explore, explorePin, descriptions.at(-1));
      if (!pinExplore) scrollIndex = -1;
      scheduleScroll();
    }

    bindScrubber(exploreScrubber, () => {
      const index = Math.floor(Number(exploreScrubber.value) / Number(exploreScrubber.dataset.stepUnits)) - 1;
      if (index < 0) currentView = 0;
      if (explore.dataset.layout === 'pinned') {
        if (index < 0) setPart(-1);
        scrollIndex = undefined;
        seekScrubber(exploreScrubber, scrubStops(cardPositions(descriptions), readingLine(explorePin), explore));
      } else if (index !== selectedPart || freeOrbit) {
        setPart(index);
      }
    });
    const observer = new ResizeObserver(() => fit({ keepExploreFlow: true }));
    observer.observe(explorePin);
    return { fit, sync: syncExploreScroll };
  }

  function initStory(story) {
    const pin = story.querySelector('.hm-story-pin');
    const scene = story.querySelector('.hm-story-stage');
    const cards = [...story.querySelectorAll('[data-card]')];
    const chapters = [...story.querySelectorAll('[data-chapter]')];
    const scrubber = story.querySelector('input[type=range]');
    const announce = story.querySelector('[data-announcement]');
    const hudBadge = story.querySelector('[data-hud-badge]');
    const hudMetric = story.querySelector('[data-hud-metric]');
    if (warnoModel) scene.setAttribute('data-model-pending', '');
    let currentChapter = -1;
    let storyViewer;

    async function loadStoryScene() {
      try {
        const { mountScene, loadExterior } = await import('./himars-scene.mjs');
        const model = warnoModel ? await loadExterior(warnoModel) : undefined;
        storyViewer = mountScene(scene, scene.querySelector('canvas'), () => {
          storyViewer = null;
          delete scene.dataset.render;
          delete scene.dataset.model;
        }, {
          mode: 'story',
          exterior: model,
          onHudUpdate: ({ badge, metric }) => {
            if (hudBadge) hudBadge.textContent = badge;
            if (hudMetric) hudMetric.textContent = metric;
          },
        });
        scene.dataset.render = '3d';
        storyViewer.setStoryStage(Math.max(currentChapter, 0), false);
        if (model) scene.dataset.model = 'warno';
      } catch {
        // Reveal the illustrated fallback when the selected model cannot load.
      } finally {
        scene.removeAttribute('data-model-pending');
      }
    }
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        observer.disconnect();
        loadStoryScene();
      }, { rootMargin: '250px' });
      observer.observe(scene);
    } else {
      loadStoryScene();
    }

    function renderChapter(index, fromControl = false) {
      if (index === currentChapter) return;
      currentChapter = index;
      storyViewer?.setStoryStage(index, true);
      const { title } = cards[index].dataset;
      scene.dataset.frameCurrent = String(index);
      scrubber.setAttribute('aria-valuetext', (index + 1) + ' trên ' + cards.length + ', ' + title);
      chapters.forEach((button, i) => {
        if (i === index) button.setAttribute('aria-current', 'step');
        else button.removeAttribute('aria-current');
      });
      cards.forEach((card, i) => {
        if (i === index) card.setAttribute('aria-current', 'step');
        else card.removeAttribute('aria-current');
      });
      if (fromControl) announce.textContent = title;
    }

    function fit() {
      const visibleHeight = measureViewport();
      const chromeHeight = pin.offsetHeight - scene.offsetHeight;
      const storyAspectRatio = stageAspectRatio(scene);
      const mobileStory = storyAspectRatio < 5 / 3;
      const frame = fitStoryFrame({
        viewportHeight: visibleHeight, headerHeight, chromeHeight,
        narrativeHeight: Math.max(112, ...cards.map(card => card.offsetHeight)),
        sceneWidth: scene.clientWidth,
        aspectRatio: storyAspectRatio,
        maxHeight: mobileStory ? visibleHeight : undefined,
        minStageHeight: mobileStory ? scene.clientWidth / storyAspectRatio : 150,
      });
      story.dataset.layout = frame.pinning ? 'pinned' : 'flow';
      story.style.setProperty('--hm-scene-height', frame.stageHeight + 'px');
      setPinGeometry(story, pin, cards.at(-1));
      scheduleScroll();
    }

    function chooseChapter(index) {
      renderChapter(index, true);
      setScrubberValue(scrubber, index * Number(scrubber.dataset.stepUnits));
      if (story.dataset.layout !== 'pinned') return;
      seekScrubber(scrubber, scrubStops(cardPositions(cards), readingLine(pin)));
    }

    chapters.forEach((button, i) => button.addEventListener('click', () => chooseChapter(i)));
    bindScrubber(scrubber, () => {
      if (story.dataset.layout === 'pinned') {
        seekScrubber(scrubber, scrubStops(cardPositions(cards), readingLine(pin)));
      } else {
        renderChapter(Math.floor(Number(scrubber.value) / Number(scrubber.dataset.stepUnits)));
      }
    });
    story.classList.add('hm-ready');
    renderChapter(0);
    return {
      fit,
      sync() {
        const chapter = readNarrativeScroll(story, pin, cards, scrubber);
        if (chapter !== undefined) renderChapter(chapter);
      },
    };
  }

  const graphics = [...root.querySelectorAll('.hm-graphic')].map(graphic =>
    graphic.matches('.hm-explore') ? initExplore(graphic) : initStory(graphic));

  function fitGraphics() {
    for (const graphic of graphics) graphic.fit();
  }

  function releaseScrubber() {
    if (!draggedScrubber) return;
    draggedScrubber = null;
    scheduleScroll();
  }
  window.addEventListener('pointerup', releaseScrubber);
  window.addEventListener('pointercancel', releaseScrubber);
  window.addEventListener('scroll', scheduleScroll, { passive: true });
  window.addEventListener('resize', fitGraphics, { passive: true });
  window.visualViewport?.addEventListener('resize', fitGraphics);
  reduced.addEventListener('change', scheduleScroll);
  fitGraphics();
  document.fonts.ready.then(fitGraphics);
}

export { mountHimarsGraphics };
