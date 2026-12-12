// The app owns selection, navigation and save state. The lens only follows native buttons.
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const page = document.documentElement;
const hosts = [
  ['.screen-dock', '[data-dock]'],
  ['.mode-tabs', '[data-mode]'],
  ['.duration-rail', '[data-minutes]'],
  ['#wonder-switch', '[data-page]'],
  ['.bh-tabs', '[data-tab]']
];
const actions = '#start-button, #finish-button, #harvest-button, #build-button, #bh-done, #manual-form [type=submit], #confirm-yes';
const mark = (tag, attr) => {
  const el = document.createElement(tag);
  el.setAttribute('aria-hidden', 'true');
  el.setAttribute(attr, '');
  return el;
};

// On touch screens the initial button can receive a second, implicit click after a slide.
// Consume just that click. Both renderers deliver the choice via the button's own click().
function gestures(root, native) {
  let drag, suppress = false;
  root.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0) return;
    suppress = false;
    const button = e.target.closest('[data-liquid-choice]');
    if (!button || button.disabled) return;
    drag = {id: e.pointerId, x: e.clientX, y: e.clientY, button};
  });
  root.addEventListener('pointermove', e => {
    if (motion.matches) return;
    const box = root.getBoundingClientRect();
    root.style.setProperty('--glint', (e.clientX - box.left) + 'px');
    if (drag?.id !== e.pointerId) return;
    const dx = e.clientX - drag.x;
    if (!drag.sliding && (Math.abs(dx) < 7 || Math.abs(dx) < Math.abs(e.clientY - drag.y))) return;
    drag.sliding = true;
    if (native()) return;
    if (drag.button.isConnected && !drag.button.hasPointerCapture(e.pointerId)) drag.button.setPointerCapture(e.pointerId);
    const hl = root.querySelector('[data-glass-highlight]');
    if (!hl) return;
    const old = hl.parentElement.getBoundingClientRect();
    const x = Math.max(box.left + old.width / 2, Math.min(e.clientX, box.right - old.width / 2));
    hl.style.translate = (x - old.left - old.width / 2) + 'px';
    root.dataset.dragging = '';
  });
  function end(e) {
    if (drag?.id !== e.pointerId) return;
    const slide = drag.sliding && e.type === 'pointerup';
    drag = null;
    delete root.dataset.dragging;
    const hl = root.querySelector('[data-glass-highlight]');
    if (hl) hl.style.removeProperty('translate');
    if (!slide || motion.matches) return;
    suppress = true;
    if (native()) return;
    const options = Array.from(root.querySelectorAll('[data-liquid-choice]:enabled'));
    const distance = el => {
      const box = el.getBoundingClientRect();
      return Math.abs(box.left + box.width / 2 - e.clientX);
    };
    options.sort((a, b) => distance(a) - distance(b))[0]?.click();
  }
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
  root.addEventListener('click', e => {
    if (suppress && e.isTrusted && e.detail) {
      suppress = false;
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, true);
  root.addEventListener('keydown', e => {
    const target = e.target.closest('[data-liquid-choice]');
    if (!target || e.altKey || e.ctrlKey || e.metaKey) return;
    const options = Array.from(root.querySelectorAll('[data-liquid-choice]:enabled'));
    const i = options.indexOf(target), n = options.length;
    const next = {ArrowLeft: (i+n-1)%n, ArrowRight: (i+1)%n, Home: 0, End: n-1}[e.key];
    if (next === undefined || i < 0) return;
    e.preventDefault();
    options[next].focus({preventScroll: true});
    if (target.matches('[role=tab]')) options[next].click();
  });
}

function track([selector, match]) {
  const root = document.querySelector(selector);
  root.dataset.liquidRail = '';
  const fill = mark('i', 'data-glass-highlight');
  let active, last, lens, animation;
  function sync(animate) {
    const buttons = Array.from(root.querySelectorAll(match));
    for (const el of buttons) {
      if (!el.hasAttribute('data-liquid-choice')) el.dataset.liquidChoice = '';
      if (el.hasAttribute('data-minutes')) el.setAttribute('aria-pressed', String(el.classList.contains('selected')));
    }
    const chosen = buttons.find(el => el.matches('.selected,[aria-current=page],[aria-selected=true]'));
    if (!chosen) {
      fill.remove();
      last = active = null;
      return;
    }
    const changed = active !== chosen;
    if (!changed && animate && fill.parentNode === chosen) return;
    if (fill.parentNode !== chosen) chosen.prepend(fill);
    active = chosen;
    const box = chosen.getBoundingClientRect();
    const current = box.width ? box.left + box.width / 2 - root.getBoundingClientRect().left : null;
    const dx = last != null && current != null ? last - current : 0;
    last = current;
    const slide = animate && changed && Math.abs(dx) >= 1 && !motion.matches;
    if (lens) lens.sync(slide);
    else if (slide && fill.animate) {
      animation?.cancel();
      animation = fill.animate([
        {transform: 'translateX(' + dx + 'px)'},
        {transform: 'translateX(' + dx * .38 + 'px) scale(1.15,.88)', offset: .28},
        {transform: 'translateX(' + dx * -.04 + 'px) scale(.98,1.04)', offset: .67},
        {transform: 'none'}
      ], {duration: 390, easing: 'ease-out'});
    }
  }
  sync(false);
  gestures(root, () => !!lens);
  // Durations are regenerated by renderTimer, while the rail and its canvas survive.
  new MutationObserver(() => sync(true)).observe(root, {
    subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'aria-selected', 'aria-current']
  });
  new ResizeObserver(() => sync(false)).observe(root);
  return (kit, canvas) => {
    animation?.cancel();
    lens = kit.mountLens(canvas);
    return () => { lens?.dispose(); lens = null; };
  };
}

// Scrolling inside a long plan should never switch between the room and the village.
const panel = document.querySelector('.room-dock');
function keepScroll(event) {
  const list = event.target.closest('.plan-draft, .plan-run');
  if (panel.scrollHeight > panel.clientHeight + 1 || (list && list.scrollHeight > list.clientHeight))
    event.stopPropagation();
}
panel.addEventListener('touchstart', keepScroll, {passive: true});
panel.addEventListener('wheel', keepScroll, {passive: true});

const rails = hosts.map(track);
const cleanups = [];
function reset() {
  while (cleanups.length) cleanups.pop()();
  page.dataset.glass = motion.matches ? 'reduced' : 'css';
}
function attach(host, mount) {
  const canvas = mark('canvas', 'data-glass-canvas');
  host.prepend(canvas);
  cleanups.push(() => canvas.remove());
  const dispose = mount(canvas);
  if (dispose) cleanups.push(dispose);
}
async function enhance() {
  reset();
  if (motion.matches || !window.WebGL2RenderingContext) return;
  try {
    const kit = await import('./vendor/glasslens.js?v=1');
    if (motion.matches || cleanups.length || !kit.getGlassEngine()) return;
    kit.setGlassTempo('quick');
    hosts.forEach(([selector], i) => attach(document.querySelector(selector), c => rails[i](kit, c)));
    // One shared GL context for the moving lenses and the raised action surfaces.
    for (const button of document.querySelectorAll(actions)) {
      button.dataset.glassHost = '';
      attach(button, c => kit.mountLayer(c, {material: 'tinted', pull: true, tint: .72}));
    }
    page.dataset.glass = 'webgl';
  } catch (error) {
    reset();
    console.warn('GlassLens unavailable, keeping native controls', error);
  }
}
motion.addEventListener('change', enhance);
window.addEventListener('glasslens-lost', reset);
enhance();
