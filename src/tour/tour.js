// @ts-check
/* The product tour without React Native, for Hyperhomes (one page inside native shells) and HyperCapital (Next.js), and
 * for HyperMixer and HyperJudge's website in hyperdistribution-studio. The same tour as Hypercurated's (decision 183):
 * a dimmed page with a rounded hole over the element being explained, and a card with Skip, Back, Next and "2 of 4".
 * A step whose target is not on the page is dropped, so nothing points at air. Shown once per person on this device.
 *
 *   const stop = startTour({ app, who, steps, theme, delay })   does nothing when this person has seen it
 *   startTour({ ..., replay: true })                            shows it again (a "Replay the tour" button)
 *   stop()                                                      takes it away without counting it as seen
 *
 * Copied by scripts/sync-tour.mjs: edit it only in apps/hyperhomes/web/src. */

/** @typedef {{ target?: string, title: string, body: string, cta?: string }} TourStep  target: a CSS selector; cta: the main button's words */
/** @typedef {{ card: string, ink: string, mut: string, line: string, fill: string, accent: string, accentInk: string, font?: string, titleFont?: string }} TourTheme */

const PAD = 8; // breathing room around the highlighted element
const GAP = 14;
const EDGE = 16;
let running = false;

const seenKey = (/** @type {string} */ app, /** @type {string} */ who) => `hyper.tour.v1.${app}.${who}`;
/** A storage failure counts as seen: never nag. */
const seen = (/** @type {string} */ k) => { try { return localStorage.getItem(k) !== null; } catch { return true; } };
const mark = (/** @type {string} */ k, /** @type {string} */ how) => { try { localStorage.setItem(k, how); } catch { /* private mode */ } };

/** The first match that is drawn: a bar can have one copy for phones and one for computers. @param {string} sel */
const find = (sel) => [...document.querySelectorAll(sel)].find((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; });

/** @param {{ app: string, who?: string | null, steps: TourStep[], theme: TourTheme, delay?: number, replay?: boolean }} o
 * @returns {() => void} */
export function startTour({ app, who, steps, theme: t, replay = false, delay = replay ? 0 : 1500 }) {
  const key = seenKey(app, who || 'guest');
  // Someone who saw it as a guest and then signed in is not shown it again.
  if (!replay && (seen(key) || seen(seenKey(app, 'guest')))) return () => undefined;
  /** @type {(() => void) | null} */
  let close = null;
  let tries = 5; // the page may still be loading what the tour points at
  const attempt = () => {
    const shown = steps.filter((s) => !s.target || find(s.target));
    // Never over an open dialog, a second tour, or a page with nothing to point at yet.
    const busy = running || [...document.querySelectorAll('[aria-modal="true"]')].some((e) => e.getClientRects().length);
    if (busy || !shown.some((s) => s.target)) { if (--tries > 0) timer = setTimeout(attempt, 1000); return; }
    close = draw(shown, t, (how) => mark(key, how));
  };
  let timer = setTimeout(attempt, delay);
  return () => { clearTimeout(timer); close?.(); };
}

/** @param {TourStep[]} steps @param {TourTheme} t @param {(how: 'done' | 'skipped') => void} finish */
function draw(steps, t, finish) {
  running = true;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const before = /** @type {HTMLElement | null} */ (document.activeElement);
  let index = 0;

  const el = (/** @type {string} */ tag, /** @type {string} */ css, text = '') => {
    const e = document.createElement(tag);
    e.style.cssText = css;
    e.textContent = text;
    return e;
  };
  const font = t.font || 'inherit';
  const layer = el('div', 'position:fixed;inset:0;z-index:2147483000;overflow:hidden');
  const hole = el('div', 'position:absolute;box-shadow:0 0 0 9999px rgba(0,0,0,.72);pointer-events:none');
  const card = el('div', `position:absolute;box-sizing:border-box;width:min(440px,calc(100vw - ${EDGE * 2}px));padding:20px;border-radius:20px;background:${t.card};border:1px solid ${t.line};color:${t.ink};font-family:${font};text-align:left;${still ? '' : 'transition:opacity .22s'}`);
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  const count = el('p', `margin:0 0 6px;font:600 13px/1.3 ${font};color:${t.mut}`);
  const title = el('h2', `margin:0 0 6px;font:600 22px/1.25 ${t.titleFont || font};color:${t.ink}`);
  const body = el('p', `margin:0;font:400 15px/1.45 ${font};color:${t.mut}`);
  title.id = 'hyper-tour-title';
  body.id = 'hyper-tour-body';
  card.setAttribute('aria-labelledby', title.id);
  card.setAttribute('aria-describedby', body.id);
  const row = el('div', 'display:flex;align-items:center;gap:10px;margin-top:18px');
  const button = (/** @type {string} */ css, /** @type {string} */ label) => {
    const b = /** @type {HTMLButtonElement} */ (el('button', `min-height:44px;border:0;border-radius:22px;cursor:pointer;font:600 15px/1 ${font};${css}`, label));
    b.type = 'button';
    return b;
  };
  const skip = button(`padding:0 8px 0 0;background:none;color:${t.mut};font-weight:400`, 'Skip');
  skip.setAttribute('aria-label', 'Skip the tour');
  const back = button(`padding:0 16px;background:${t.fill};color:${t.ink}`, 'Back');
  const next = button(`padding:0 22px;background:${t.accent};color:${t.accentInk}`, 'Next');
  row.append(skip, el('span', 'flex:1'), back, next);
  card.append(count, title, body, row);
  layer.append(hole, card);

  const place = () => {
    const w = innerWidth;
    const h = innerHeight;
    const sel = steps[index].target;
    const r = sel ? find(sel)?.getBoundingClientRect() : undefined;
    const ch = card.offsetHeight;
    const cw = card.offsetWidth;
    let top = (h - ch) / 2;
    let left = (w - cw) / 2;
    if (r) {
      const x = r.left - PAD, y = r.top - PAD, hw = r.width + PAD * 2, hh = r.height + PAD * 2;
      Object.assign(hole.style, { left: `${x}px`, top: `${y}px`, width: `${hw}px`, height: `${hh}px`, borderRadius: `${Math.min(hh / 2, 28)}px` });
      top = y + hh / 2 < h / 2 ? y + hh + GAP : y - GAP - ch;
      left = x + hw / 2 - cw / 2;
    } else {
      Object.assign(hole.style, { left: '50%', top: '-20px', width: '0', height: '0', borderRadius: '0' });
    }
    card.style.top = `${Math.max(EDGE, Math.min(top, h - ch - EDGE))}px`;
    card.style.left = `${Math.max(EDGE, Math.min(left, w - cw - EDGE))}px`;
  };
  const show = () => {
    const s = steps[index];
    const last = index === steps.length - 1;
    count.textContent = `${index + 1} of ${steps.length}`;
    count.hidden = steps.length === 1;
    title.textContent = s.title;
    body.textContent = s.body;
    skip.style.visibility = last ? 'hidden' : 'visible';
    back.style.display = index ? '' : 'none';
    next.textContent = s.cta || (last ? 'Done' : 'Next');
    if (s.target) find(s.target)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    place();
    if (!still) { card.style.opacity = '0'; requestAnimationFrame(() => { card.style.opacity = '1'; }); }
    next.focus({ preventScroll: true });
  };
  const close = () => {
    if (!running || !layer.isConnected) return;
    running = false;
    layer.remove();
    removeEventListener('resize', place);
    removeEventListener('scroll', place, true);
    document.removeEventListener('keydown', keys, true);
    before?.focus?.({ preventScroll: true });
  };
  const end = (/** @type {'done' | 'skipped'} */ how) => { finish(how); close(); };
  /** Escape skips; Tab stays on the card; the page's own shortcuts wait until the tour is over. @param {KeyboardEvent} e */
  const keys = (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); end('skipped'); return; }
    if (e.key !== 'Tab') return;
    e.preventDefault();
    const all = [skip, back, next].filter((b) => b.style.visibility !== 'hidden' && b.style.display !== 'none');
    const at = all.indexOf(/** @type {HTMLButtonElement} */ (document.activeElement));
    all[(at + (e.shiftKey ? -1 : 1) + all.length) % all.length].focus();
  };
  skip.onclick = () => end('skipped');
  back.onclick = () => { index -= 1; show(); };
  next.onclick = () => { if (index === steps.length - 1) end('done'); else { index += 1; show(); } };
  // A tap on the dimmed page does nothing: nothing is dismissed by accident.
  layer.addEventListener('click', (e) => e.stopPropagation());
  addEventListener('resize', place);
  addEventListener('scroll', place, true);
  document.addEventListener('keydown', keys, true);
  document.body.append(layer);
  show();
  return close;
}
