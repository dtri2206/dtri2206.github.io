/* Tri Nguyen — page motion (classic script, no libraries).
 * Everything that moves with the scroll is a function of the scroll position, so it plays backwards and
 * survives jumps. Only the opening (letters, portrait, sheen) runs on time, once.
 * The graphite sheet itself is drawn by graphene.js, which reads window.FILM written here.
 */
(() => {
  'use strict';

  /* ---------- Speed table: change a number here, nowhere else ---------- */
  const SPEED = {
    peekIn: 0.25,        // certificate preview response (s)
    introDone: 2400,     // ms after load when the opening is finished
  };
  // the hero -> Research camera move (wide screens): one scroll down plays it by itself, one scroll up at the top
  // of Research plays it back. Durations in ms; the beats keep their proportions.
  // Each auto step: a base duration and separate forward / reverse speeds (duration = base / speed)
  const A_BASE = 3000, A_FWD_SPEED = 1, A_REV_SPEED = 1;            // hero <-> Research (through the sheet)
  const RP_BASE = 2800, RP_FWD_SPEED = 1.2, RP_REV_SPEED = RP_FWD_SPEED * 2;   // Research <-> Projects (the sheet stands up): back is twice the forward speed
  const SWAP_BASE = 1000, PROJ_SWAP_SPEED = 1.3;                    // one project to the next (the door): 1000 / 1.3 = 769 ms
  const SWAP_FWD_SPEED = PROJ_SWAP_SPEED, SWAP_REV_SPEED = PROJ_SWAP_SPEED;
  const PA_BASE = 2800, PA_FWD_SPEED = 1, PA_REV_SPEED = 1;         // Projects <-> Awards (graphite becomes diamond)
  const SHEEN_MS = 700;                                             // the light across the certificate, once on arrival
  const CV_URL = '';     // put the CV path here (e.g. 'assets/cv.pdf') and the CV buttons appear

  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
  const pinMq = matchMedia('(min-width: 901px) and (prefers-reduced-motion: no-preference)');
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = t => { t = clamp(t); return t * t * (3 - 2 * t); };
  const root = document.documentElement;

  /* ---------- Spring (used by the certificate preview and the lightbox) ---------- */
  class Spring {
    constructor(value, { damping = 1, response = 0.4 } = {}) {
      this.x = value; this.v = 0; this.target = value; this.config(damping, response);
      this.subs = []; this.raf = 0; this.last = 0; this.rest = null;
    }
    config(damping, response) { this.k = Math.pow((2 * Math.PI) / response, 2); this.c = (4 * Math.PI * damping) / response; }
    on(fn) { this.subs.push(fn); return this; }
    emit() { for (const fn of this.subs) fn(this.x); }
    jump(x) { this.stop(); this.x = this.target = x; this.v = 0; this.emit(); }
    stop() { cancelAnimationFrame(this.raf); this.raf = 0; }
    to(target, { velocity, damping, response } = {}) {
      this.target = target;
      if (velocity !== undefined) this.v = velocity;
      if (damping !== undefined || response !== undefined) this.config(damping ?? 1, response ?? 0.4);
      if (reduceMotion.matches) { this.jump(target); this.rest?.(); return; }
      if (!this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame(t => this.tick(t)); }
    }
    tick(now) {
      let dt = Math.min((now - this.last) / 1000, 1 / 30); this.last = now;
      while (dt > 0) { const s = Math.min(1 / 240, dt); const a = -this.k * (this.x - this.target) - this.c * this.v; this.v += a * s; this.x += this.v * s; dt -= s; }
      if (Math.abs(this.x - this.target) < 0.01 && Math.abs(this.v) < 0.5) { this.x = this.target; this.v = 0; this.raf = 0; this.emit(); this.rest?.(); return; }
      this.emit(); this.raf = requestAnimationFrame(t => this.tick(t));
    }
  }
  const project = (v, d = 0.998) => (v / 1000) * d / (1 - d);
  const rubberband = (over, dim, c = 0.55) => (over * dim * c) / (dim + c * Math.abs(over));

  /* ---------- Opening: split the name into letters, start when the fonts are in ---------- */
  $$('[data-split]').forEach(el => {
    const t = el.textContent; el.textContent = '';
    [...t].forEach((c, i) => { const s = document.createElement('span'); s.className = 'ch'; s.textContent = c; s.style.setProperty('--i', i + (el === $$('[data-split]')[1] ? 3 : 0)); el.appendChild(s); });
  });
  let started = false;
  const start = () => {
    if (started) return; started = true;
    requestAnimationFrame(() => root.classList.add('is-ready'));
    setTimeout(() => root.classList.add('intro-done'), reduceMotion.matches ? 0 : SPEED.introDone);
  };
  (document.fonts?.ready || Promise.resolve()).then(start);
  setTimeout(start, 700);

  /* ---------- CV buttons stay hidden until there is a file ---------- */
  if (CV_URL) $$('[data-cv]').forEach(a => { a.href = CV_URL; a.target = '_blank'; a.rel = 'noopener'; a.hidden = false; });

  /* ---------- Toast ---------- */
  const toast = $('#toast'); let toastTimer;
  const showToast = (msg) => { toast.textContent = msg; toast.classList.add('is-on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove('is-on'), 1800); };

  /* ---------- Scene palette: background, text, light. Blended in OKLab while scrolling ---------- */
  // bg1, bg2, ink, muted, link, title-top, title-bottom, line, button, button-ink   | blue light, warm light, diamond light
  const PAL = [
    [['#16191f', '#0c0d11', '#eef2f7', '#b4bfcc', '#8fcbf5', '#8a93a1', '#3c424c', '#2b3039', '#e8eef6', '#0d1a2c'], [0.85, 0.35, 0]],   // hero: night graphite
    [['#0f2747', '#0a1626', '#eef3fa', '#b7c6d9', '#8fd0ff', '#9fb3cc', '#3d5473', '#233a5a', '#e8f1fb', '#0a1f3d'], [1.00, 0.10, 0]],   // research: blue graphite
    [['#20242a', '#121418', '#eef2f7', '#b8c1cd', '#8fcbf5', '#8d95a2', '#454b55', '#2e333b', '#efe9df', '#1e1a14'], [0.45, 0.85, 0]],   // projects: warm graphite
    [['#dde3ea', '#aeb6c2', '#111821', '#3e4a5a', '#00539f', '#5b6676', '#1d2530', '#b6bfcb', '#111821', '#f4f6f9'], [0.25, 0.25, 0.9]], // awards: diamond
    [['#f4f6f9', '#e2e8ef', '#111821', '#46505e', '#00539f', '#6b7584', '#28303b', '#cfd7e1', '#111821', '#f4f6f9'], [0.15, 0.30, 0.35]],// outside: bright silver
    [['#002f56', '#06142c', '#eef4ff', '#b5c8e3', '#9fd3ff', '#8fb2d9', '#2f5786', '#1c3d66', '#eef4ff', '#06142c'], [1.00, 0.15, 0]],   // contact: night blue
  ];
  const VARS = ['--bg1', '--bg2', '--ink', '--muted', '--link', '--t1', '--t2', '--line', '--btn', '--btn-ink'];
  const toLin = c => (c /= 255) <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  const toSrgb = c => Math.round(255 * clamp(c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055));
  const hexToLab = h => {
    const [r, g, b] = [1, 3, 5].map(i => toLin(parseInt(h.slice(i, i + 2), 16)));
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
  };
  const labToHex = ([L, A, B]) => {
    const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, s = (L - 0.0894841775 * A - 1.2914855480 * B) ** 3;
    const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s];
    return '#' + rgb.map(v => toSrgb(v).toString(16).padStart(2, '0')).join('');
  };
  const LAB = PAL.map(([cols]) => cols.map(hexToLab));
  const scenes = $$('.scene');
  const themeMeta = $('meta[name="theme-color"]');
  let palKey = '';

  // s: a float 0..5. Scene j takes over while its top crosses the middle band of the screen.
  // film B: how far the sheet has stood up (scene 1 -> 2); graphene.js uses the same number through FILM.s
  const filmB_s = f => { const t = clamp((f - 0.18) / 0.62); return 0.6 * t + 0.4 * smooth(t); };
  function sceneFloat(vh, tops, fp) {
    let s = 0;
    for (let j = 1; j < scenes.length; j++) {
      const top = tops[j];
      let t = smooth((0.62 * vh - top) / (0.4 * vh));
      if (j === 1 && playingA()) t = smooth((fp - 0.4) / 0.35);   // while a film plays, the colours follow it, not the scroll
      if (playingB() && j >= 1) t = j === 1 ? 1 : j === 2 ? filmB_s(film.fp) : 0;
      if (playingC() && j >= 1) t = j <= 2 ? 1 : j === 3 ? smooth((film.fp - 0.2) / 0.5) : 0;   // C: night graphite -> Awards silver
      if (j === scenes.length - 1) {   // the last scene cannot rise far: finish it as the page ends
        const left = root.scrollHeight - vh - scrollY;
        if (t > 0) t = Math.max(t, smooth(1 - left / (0.35 * vh)));
      }
      s += t;
    }
    return s;
  }
  function applyPalette(s) {
    const i = Math.min(Math.floor(s), PAL.length - 2), f = s - i;
    const cols = LAB[i].map((c, k) => c.map((v, j) => v + (LAB[i + 1][k][j] - v) * f)).map(labToHex);
    const lights = PAL[i][1].map((v, k) => lerp(v, PAL[i + 1][1][k], f));
    const key = cols.join() + lights.map(v => v.toFixed(3)).join();
    if (key === palKey) return;
    palKey = key;
    VARS.forEach((n, k) => root.style.setProperty(n, cols[k]));
    root.style.setProperty('--gB', lights[0].toFixed(3));
    root.style.setProperty('--gW', lights[1].toFixed(3));
    root.style.setProperty('--gP', lights[2].toFixed(3));
    root.style.colorScheme = s > 2.5 && s < 4.5 ? 'light' : 'dark';
    themeMeta?.setAttribute('content', cols[0]);
  }

  /* ---------- Reveal once on arrival ---------- */
  const io = new IntersectionObserver(entries => entries.forEach(e => {
    if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
  }), { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
  $$('[data-reveal], [data-in], .outside__photos .shot').forEach(el => io.observe(el));
  // stagger rows that arrive together
  $$('.awards__list [data-in]').forEach((el, i) => { el.style.transitionDelay = (i * 0.06) + 's'; });

  /* ---------- Top bar ---------- */
  const top = $('#top');
  const navLinks = $$('.top__nav a'), navSecs = navLinks.map(a => document.getElementById(a.dataset.section));
  function nav(vh, secTops, fp) {
    if (playingA()) secTops = secTops.map((t, i) => navSecs[i] === research ? (fp > 0.6 ? 0 : vh) : t);
    if (playingB()) secTops = secTops.map((t, i) => navSecs[i] === research ? (film.fp > 0.5 ? -vh : 0) : navSecs[i] === projSec ? (film.fp > 0.5 ? 0 : vh) : t);
    if (playingC()) secTops = secTops.map((t, i) => navSecs[i] === projSec ? (film.fp > 0.5 ? -vh : 0) : navSecs[i] === awSec ? (film.fp > 0.5 ? 0 : vh) : t);
    const y = scrollY;
    top.classList.toggle('is-solid', y > 40);       // the bar never hides; a light backing keeps the words readable
    if (film.playing) return;                       // during an auto step the underline stays until the step lands
    let on = -1;
    secTops.forEach((t, i) => { if (t < vh * 0.45) on = i; });
    navLinks.forEach((a, i) => a.classList.toggle('is-active', i === on));
  }

  /* ---------- Links inside the page: an instant cut to the section's resting state ---------- */
  // No film, no swap, no smooth scroll. A step that is playing stops at once. Research shows the recorder
  // standing, Projects the first project, Awards the first certificate (and its light once). The words that
  // usually rise in are already in place. From there, scrolling plays the usual next / previous step.
  const scrollToY = y => scrollTo({ top: Math.max(0, y), behavior: 'instant' });
  function cutTo(el) {
    film.playing = false; film.end = -1e9;          // cancel; no inertia guard after a cut
    measureLanding();
    root.classList.add('cutting');                  // transitions off for this one change
    el.querySelectorAll('[data-reveal], [data-in], .shot').forEach(n => { n.classList.add('is-in'); io.unobserve(n); });
    let y;
    if (el.id === 'about') y = 0;
    else if (el.id === 'research') y = filmOn() ? landY : el.getBoundingClientRect().top + scrollY - 60;
    else if (el.id === 'projects') { projK = 0; y = pinMq.matches ? projY : el.getBoundingClientRect().top + scrollY - 60; }
    else if (el.id === 'awards') { pickAward(0); y = filmOn() ? awY : el.getBoundingClientRect().top + scrollY - 60; }
    else y = el.getBoundingClientRect().top + scrollY - 60;
    scrollToY(y);
    window.dispatchEvent(new Event('film-cut'));    // graphene.js drops a hand turn in progress
    frame();
    void root.offsetWidth; requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('cutting')));
    if (el.id === 'awards') playSheen();
  }
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href^="#"]'); if (!a || a.hasAttribute('data-cv')) return;
    const el = document.getElementById(a.getAttribute('href').slice(1)); if (!el) return;
    e.preventDefault();
    history.replaceState(null, '', '#' + el.id);
    cutTo(el);
  });

  /* ---------- Hero: name rises faster than the page, portrait slower ---------- */
  const hero = $('.hero'), heroName = $('.hero__name'), person = $('.hero__person'), heroCopy = $('.hero__copy');
  function stageHero(vh, heroH, fp) {
    if (!pinMq.matches) { heroName.style.transform = person.style.transform = heroCopy.style.transform = ''; heroName.style.opacity = heroCopy.style.opacity = ''; if (root.classList.contains('intro-done')) person.style.opacity = ''; return; }
    if (film.playing || (filmOn() && fp > 0 && scrollY < 2)) {   // the film: everything leaves in the first 15 % while the sheet wakes up
      const q = clamp(fp / 0.15), o = 1 - q;
      heroName.style.transform = `translate3d(0, ${(-q * vh * 0.1).toFixed(1)}px, 0)`;
      heroCopy.style.transform = `translate3d(0, ${(-q * vh * 0.05).toFixed(1)}px, 0)`;
      person.style.transform = `translate3d(0, ${(-q * vh * 0.03).toFixed(1)}px, 0) scale(${(1 - q * 0.03).toFixed(4)})`;
      heroName.style.opacity = heroCopy.style.opacity = o.toFixed(3);
      if (root.classList.contains('intro-done')) person.style.opacity = o.toFixed(3);
      hero.style.visibility = q >= 1 ? 'hidden' : '';
      return;
    }
    heroName.style.opacity = heroCopy.style.opacity = ''; hero.style.visibility = '';
    const p = clamp(scrollY / Math.max(1, heroH));
    heroName.style.transform = `translate3d(0, ${(-p * vh * 0.3).toFixed(1)}px, 0)`;
    heroCopy.style.transform = `translate3d(0, ${(-p * vh * 0.12).toFixed(1)}px, 0)`;
    person.style.transform = `translate3d(0, ${(p * vh * 0.16).toFixed(1)}px, 0)`;
    if (root.classList.contains('intro-done')) person.style.opacity = String(1 - smooth((p - 0.25) / 0.6));
  }

  /* ---------- The two films (wide screens): auto camera moves between hero, Research and Projects ---------- */
  // A: hero <-> Research (the camera goes through the sheet). B: Research <-> Projects (the sheet stands up into
  // the wall behind the projects). Each runs on time and lands on its end; while one plays, scroll input is
  // swallowed. The page jumps between the two ends at a moment when nothing of either shows (A 16 %, B 22 %).
  const researchText = $('.research__text');
  const projTitle = $('.projects__title'), projIndex = $('.projects__index');
  const filmOn = () => pinMq.matches && root.classList.contains('film');
  pinMq.addEventListener?.('change', () => root.classList.toggle('film', pinMq.matches && !window.__noGL));
  const film = { playing: false, w: 'A', dir: 1, t0: 0, fp: 0, end: -1e9, k0: 0, k1: 0, ms: 1000 };
  const JUMP = { A: 0.16, B: 0.22, C: 0.5, P: 0 };
  let landY = 0, projY = 0, awY = 0, projK = 0;      // projK: the project in front while Projects rests
  const landingY = () => landY;                      // Research centred in the window
  function measureLanding() {
    const r = research.getBoundingClientRect(); landY = Math.round(r.top + scrollY + Math.max(0, (r.height - innerHeight) / 2));
    projY = Math.round(projSec.getBoundingClientRect().top + scrollY);   // Projects fills the window
    awY = Math.round(awSec.getBoundingClientRect().top + scrollY);       // Awards starts at the top of the window
  }
  const ends = w => w === 'A' ? [0, landY] : w === 'B' ? [landY, projY] : w === 'C' ? [projY, awY] : [projY, projY];
  const durOf = (w, dir) => w === 'A' ? A_BASE / (dir > 0 ? A_FWD_SPEED : A_REV_SPEED) : w === 'B' ? RP_BASE / (dir > 0 ? RP_FWD_SPEED : RP_REV_SPEED)
    : w === 'C' ? PA_BASE / (dir > 0 ? PA_FWD_SPEED : PA_REV_SPEED) : film.ms;
  // time -> progress: constant speed with soft starts and stops (speed never above 1.14x the average)
  const filmEase = t => { t = clamp(t); const a = 0.12, v = 1 / (1 - a); return t < a ? v * t * t / (2 * a) : t > 1 - a ? 1 - v * (1 - t) * (1 - t) / (2 * a) : v * (t - a / 2); };
  const goY = y => { if (scrollY !== y) scrollTo({ top: y, behavior: 'instant' }); };
  function playFilm(dir, w = 'A') {
    if (!filmOn() || film.playing) return;
    measureLanding();
    if (w === 'B') projK = 0;                        // B leaves from / arrives at the first project
    if (w === 'C' && dir > 0) projK = N - 1;         // C leaves from / arrives at the last one
    film.playing = true; film.w = w; film.dir = dir; film.t0 = performance.now(); film.fp = dir > 0 ? 0 : 1;
    goY(ends(w)[dir > 0 ? 0 : 1]);                   // always start from one end
    request();
  }
  function swapTo(i) {                               // a project change, played on time (the door swings)
    if (!pinMq.matches || film.playing || i === projK || i < 0 || i >= N) return;
    measureLanding();
    const d = Math.abs(i - projK);
    film.playing = true; film.w = 'P'; film.dir = 1; film.k0 = projK; film.k1 = i; film.fp = 0;
    film.ms = SWAP_BASE / (i > projK ? SWAP_FWD_SPEED : SWAP_REV_SPEED) * Math.pow(d, 0.7);
    film.t0 = performance.now(); goY(projY); request();
  }
  function stepFilm() {                              // called first in each frame: advances the film and does the jump
    if (!film.playing) return;
    const [y0, y1] = ends(film.w), j = JUMP[film.w];
    const T = clamp((performance.now() - film.t0) / durOf(film.w, film.dir));
    film.fp = film.dir > 0 ? filmEase(T) : 1 - filmEase(T);
    goY(film.w === 'P' ? y0 : film.fp >= j ? y1 : y0);
    if (T >= 1) {
      film.playing = false; film.end = performance.now(); goY(film.dir > 0 ? y1 : y0);
      if (film.w === 'P') projK = film.k1;
      if (film.w === 'C' && film.dir > 0) playSheen();
    }
  }
  const playingA = () => film.playing && film.w === 'A', playingB = () => film.playing && film.w === 'B';
  const playingC = () => film.playing && film.w === 'C', playingP = () => film.playing && film.w === 'P';
  // which way would this input go? start a film instead of scrolling between two ends
  const busy = () => film.playing || performance.now() - film.end < 450;   // the tail of a trackpad fling is swallowed too
  // one gesture = one step: hero -> Research -> project 1 -> 2 -> 3 -> Awards, and back
  let lastWheel = 0, lastSY = scrollY;
  addEventListener('scroll', () => {
    const y = scrollY;
    if (filmOn() && !film.playing && lastSY >= awY - 4 && y < awY - 4 && y > projY + 4) { scrollToY(awY); film.end = performance.now(); lastSY = awY; return; }
    lastSY = y;
  }, { passive: true });
  function filmInput(down, e, dist = 0, key = false) {
    if (!pinMq.matches) return;
    const now = performance.now(), fresh = e.type !== 'wheel' || now - lastWheel > 160;   // a new gesture, not the tail of the last one
    if (e.type === 'wheel') lastWheel = now;
    if (key ? film.playing : busy()) { if (film.playing || filmOn() || Math.abs(scrollY - projY) <= 4) e.preventDefault(); return; }
    measureLanding();
    const y = scrollY, F = filmOn(), atProj = Math.abs(y - projY) <= 4;
    const go = f => { e.preventDefault(); f(); };
    if (down) {
      if (F && y < landY - 40) go(() => playFilm(1, 'A'));
      else if (F && y < projY - 40) go(() => playFilm(1, 'B'));
      else if (atProj && projK < N - 1) go(() => swapTo(projK + 1));
      else if (F && (atProj || (y > projY + 4 && y < awY - 40))) go(() => playFilm(1, 'C'));
    } else {
      if (atProj && projK > 0) go(() => swapTo(projK - 1));
      else if (F && atProj) go(() => playFilm(-1, 'B'));
      else if (F && Math.abs(y - awY) <= 4) { if (fresh) go(() => playFilm(-1, 'C')); else e.preventDefault(); }   // at rest at Awards: a new gesture plays it back
      else if (F && y > awY + 4 && y - dist < awY) go(() => { scrollToY(awY); film.end = performance.now(); });   // scrolling up from Outside: stop at Awards' top
      else if (F && y > landY + 4 && y - dist <= projY + 4) go(() => playFilm(-1, 'B'));
      else if (F && y > 2 && y - dist <= landY + 4) go(() => playFilm(-1, 'A'));        // ... or the top of Research
    }
  }
  addEventListener('wheel', e => {
    const d = e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? innerHeight : 1);
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) filmInput(d > 0, e, Math.abs(d)); else if (film.playing) e.preventDefault();
  }, { passive: false });
  addEventListener('keydown', e => {
    if (e.target.closest?.('input, textarea, [contenteditable]') || !$('#lightbox')?.hidden) return;
    const down = ['ArrowDown', 'PageDown', 'End'].includes(e.key) || (e.key === ' ' && !e.shiftKey);
    const up = ['ArrowUp', 'PageUp', 'Home'].includes(e.key) || (e.key === ' ' && e.shiftKey);
    if (down || up) filmInput(down, e, e.key.startsWith('Arrow') ? 40 : innerHeight * 0.9, true);
  });
  let touchY = null;
  addEventListener('touchstart', e => { touchY = e.touches[0]?.clientY ?? null; }, { passive: true });
  addEventListener('touchmove', e => {
    if (pinMq.matches && film.playing) { e.preventDefault(); return; }
    if (touchY == null) return; const dy = touchY - e.touches[0].clientY;
    // on a step screen the page never scrolls under the finger: the swipe is one step once it passes the threshold
    if (pinMq.matches) { const y = scrollY, step = filmOn() ? (y < awY - 4 || (Math.abs(y - awY) <= 4 && dy < 0)) : Math.abs(y - projY) <= 4; if (step) e.preventDefault(); }
    if (Math.abs(dy) > 40) { filmInput(dy > 0, e, Math.abs(dy)); touchY = null; }   // a real swipe, not a small slip
  }, { passive: false });
  // a reload or a link that lands between two ends goes to the nearer end, never a half-played frame
  let settled = false;
  addEventListener('hashchange', () => {
    if (!filmOn() || film.playing) return; measureLanding();
    if (location.hash === '#research') goY(landY); else if (location.hash === '#projects') { projK = 0; goY(projY); } else if (location.hash === '#awards') { goY(awY); playSheen(); }
  });
  function settleFilm() {
    if (!filmOn() || film.playing) return;
    measureLanding();
    const y = scrollY;
    if (location.hash === '#research' && !settled) goY(landY);
    else if (location.hash === '#projects' && !settled) { projK = 0; goY(projY); }
    else if (location.hash === '#awards' && !settled) { goY(awY); if (!sheenDone) playSheen(); }
    else if (y > 2 && y < landY - 4) goY(y < landY / 2 ? 0 : landY);
    else if (y > landY + 4 && y < projY - 4) goY(y < (landY + projY) / 2 ? landY : projY);
    else if (y > projY + 4 && y < awY - 4) { const toAw = y > (projY + awY) / 2; goY(toAw ? awY : projY); if (toAw && !sheenDone) playSheen(); }
  }
  // film C, both sides: the last card goes back into the sheet and the words leave; then the certificate and the list come in
  const awText = $('.awards__text');
  function stageFilmC(f3) {
    if (!playingC()) { awStage.style.opacity = awText.style.opacity = awText.style.transform = ''; return; }
    const out = smooth(f3 / 0.14), a = smooth(f3 / 0.26), l = layers[N - 1];
    l.style.transform = l.style.transform.replace('perspective(1800px) ', `perspective(1800px) translate3d(${(70 * a).toFixed(1)}px, ${(-40 * a).toFixed(1)}px, ${(-900 * a).toFixed(1)}px) `);
    const lo = (1 - smooth((f3 - 0.12) / 0.14)) * +l.style.opacity; l.style.opacity = lo.toFixed(3); l.style.visibility = lo < 0.02 ? 'hidden' : 'visible';
    shades[N - 1].style.opacity = (0.7 * a).toFixed(3);
    const o = 1 - out, ty = `translate3d(0, ${(-out * 20).toFixed(1)}px, 0)`;
    [projTitle, projIndex].forEach(el => { el.style.opacity = o.toFixed(3); el.style.transform = ty; });
    texts.forEach(t => { const v = +t.style.opacity * o; t.style.opacity = v.toFixed(3); t.style.visibility = v < 0.02 ? 'hidden' : 'visible'; });
    const po = +photos.style.opacity * o; photos.style.opacity = po.toFixed(3); photos.style.visibility = po < 0.02 ? 'hidden' : 'visible';
    const slabIn = smooth((f3 - 0.74) / 0.14), listIn = smooth((f3 - 0.8) / 0.15);
    awStage.style.opacity = slabIn.toFixed(3);
    awText.style.opacity = listIn.toFixed(3); awText.style.transform = `translate3d(0, ${((1 - listIn) * 20).toFixed(1)}px, 0)`;
  }
  // film B, the Projects side: the first card comes out of the sheet toward you, then the words come in
  function stageFilmB(f2) {
    if (!playingB()) { if (!playingC()) projTitle.style.opacity = projTitle.style.transform = projIndex.style.opacity = projIndex.style.transform = ''; return; }
    const a = smooth((f2 - 0.6) / 0.3), op = smooth((f2 - 0.6) / 0.12), tIn = smooth((f2 - 0.78) / 0.15);
    if (a < 1) {
      const l = layers[0];
      l.style.transform = l.style.transform.replace('perspective(1800px) ', `perspective(1800px) translate3d(${(-80 * (1 - a)).toFixed(1)}px, ${(50 * (1 - a)).toFixed(1)}px, ${(-900 * (1 - a)).toFixed(1)}px) `);
      l.style.opacity = op.toFixed(3); l.style.visibility = op < 0.02 ? 'hidden' : 'visible';
      shades[0].style.opacity = (0.7 * (1 - a)).toFixed(3);
    }
    layers.forEach((l, i) => { if (i > 0) { const o = +l.style.opacity * tIn; l.style.opacity = o.toFixed(3); l.style.visibility = o < 0.02 ? 'hidden' : 'visible'; } });
    const ty = `translate3d(0, ${((1 - tIn) * 20).toFixed(1)}px, 0)`;
    [projTitle, projIndex].forEach(el => { el.style.opacity = tIn.toFixed(3); el.style.transform = ty; });
    texts.forEach(t => { const o = +t.style.opacity * tIn; t.style.opacity = o.toFixed(3); t.style.visibility = o < 0.02 ? 'hidden' : 'visible'; });
  }
  function stageFilmText(fp, f2) {
    if (!film.playing) { researchText.style.opacity = researchText.style.transform = ''; return; }
    if (film.w === 'B') {                           // B: the words leave first, while the recorder sinks
      const o = smooth(f2 / 0.18); researchText.style.opacity = (1 - o).toFixed(3); researchText.style.transform = `translate3d(0, ${(-o * 24).toFixed(1)}px, 0)`; return;
    }
    const t = smooth((fp - 0.86) / 0.12);             // the Research text comes in once the recorder stands
    researchText.style.opacity = t.toFixed(3);
    researchText.style.transform = `translate3d(0, ${((1 - t) * 24).toFixed(1)}px, 0)`;
  }

  /* ---------- Research: SATE lifts off the graphite table and turns ---------- */
  const device = $('#device'), dShadow = $('#device-shadow'), research = $('#research');
  function stageResearch(vh, r) {
    const p = clamp((vh - r.top) / (vh + r.height));          // 0 when the section enters, 1 when it leaves
    const lift = smooth((p - 0.2) / 0.5);
    device.style.transform = `translate(-50%, ${(-lift * 26).toFixed(1)}px) rotate(${(-4 + lift * -6).toFixed(2)}deg)`;
    dShadow.style.transform = `translateX(-50%) scale(${(1 - lift * 0.25).toFixed(3)})`;
    dShadow.style.opacity = String(0.9 - lift * 0.35);
    return p;
  }

  /* ---------- Projects: three layers of the stack, one comes forward at a time ---------- */
  const projSec = $('#projects'), layers = $$('.proj__media'), texts = $$('.proj__text'), photos = $('.proj__photos');
  const idxBtns = $$('.projects__index button'), N = layers.length;
  const shades = layers.map(l => { const d = document.createElement('span'); d.className = 'layer__shade'; d.setAttribute('aria-hidden', 'true'); l.appendChild(d); return d; });
  let kNow = -0.5;
  function stageProjects(vh, r) {
    if (!pinMq.matches) {
      layers.forEach((l, i) => { l.style.transform = l.style.transformOrigin = ''; l.style.opacity = ''; l.style.zIndex = ''; l.style.visibility = ''; shades[i].style.opacity = ''; });
      texts.forEach(t => { t.style.opacity = ''; t.style.transform = ''; t.style.visibility = ''; });
      photos.style.opacity = ''; photos.style.visibility = '';
      return { k: 0, p: 0 };
    }
    // no pin: the project in front changes only by auto steps (swapTo), which move k on time
    // forward: the door starts fast and settles (a door opening from face-on barely changes at first, which read
    // as a slow start); backward already looks like that, since the incoming picture settles face-on
    kNow = playingP() ? lerp(film.k0, film.k1, film.k1 > film.k0 ? 1 - (1 - film.fp) ** 1.7 : film.fp) : playingB() ? 0 : playingC() ? N - 1 : projK;
    const k = clamp(kNow, 0, N - 1), p = k / (N - 1);
    if (k > 1.2 && video && video.preload !== 'auto') video.preload = 'auto';   // buffer the demo before it can be played
    // one change: the front picture swings open like a door on its right edge (always opaque) and is gone when it
    // stands edge-on; the next one, already opaque underneath, comes forward in the same stroke. Never two
    // see-through pictures over each other, and never an empty frame.
    const n = Math.min(Math.floor(k), N - 1), f = k - n;
    const fwdSwap = playingP() && film.k1 > film.k0;
    const swing = fwdSwap ? clamp(f / 0.96) : clamp((f - 0.04) / 0.92);   // forward moves from the first frame (no lead-in)
    const peekOp = dep => clamp(2.6 - dep);           // depth 1 fully, depth 2 a little
    layers.forEach((l, i) => {
      const rel = i - n;
      let x = 0, y = 0, z = 0, ry = -9, op = 0, shade = 0, dep = 0, zi = 1;
      const peekPose = dd => { x = dd * 14; y = -dd * 24; z = -dd * 90; shade = 0.6 * clamp(dd); };
      if (rel === 0) {                                // front, then the door
        x = swing * 60; ry = -9 - swing * 81; op = swing >= 1 ? 0 : 1; shade = 0.55 * swing; zi = 100;
      } else if (rel >= 1) {                          // behind: each comes one step forward while the door opens
        dep = rel - swing; peekPose(dep); op = peekOp(dep); zi = 100 - rel * 10;
      }
      const act = 1 - clamp(dep);
      l.style.transformOrigin = '100% 50%';
      l.style.transform = `perspective(1800px) translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, ${z.toFixed(1)}px) rotateY(${ry.toFixed(2)}deg) rotateX(${(2.5 - act).toFixed(2)}deg)`;
      l.style.opacity = op.toFixed(3);
      shades[i].style.opacity = shade.toFixed(3);    // dimming is an overlay's opacity, not a filter
      l.style.zIndex = String(zi);
      l.style.visibility = op < 0.02 ? 'hidden' : 'visible';
      const t = texts[i], to = clamp((0.5 - Math.abs(i - k)) / 0.14);   // one text at a time: out before .5, in after
      t.style.opacity = to.toFixed(3);
      t.style.transform = `translate3d(0, ${((i - k) * 26).toFixed(1)}px, 0)`;
      t.style.visibility = to < 0.02 ? 'hidden' : 'visible';
    });
    const ls = clamp((0.5 - Math.abs((N - 1) - k)) / 0.14);
    photos.style.opacity = ls.toFixed(3); photos.style.visibility = ls < 0.02 ? 'hidden' : 'visible';
    const on = Math.round(k);
    idxBtns.forEach((b, i) => b.classList.toggle('is-on', i === on));
    return { k, p };
  }
  // jump to a project: scroll to the point where its layer is in front
  const gotoProject = i => {
    if (!pinMq.matches) { layers[i].scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'center' }); return; }
    measureLanding(); if (Math.abs(scrollY - projY) > 4) { projK = i; goY(projY); request(); return; }
    swapTo(i);                                       // the same auto step as a scroll
  };
  // keyboard: focus landing inside a project that is not in front brings it forward
  $$('.proj').forEach((a, i) => a.addEventListener('focusin', () => { if (pinMq.matches && i !== projK && !film.playing) gotoProject(i); }));
  idxBtns.forEach(b => b.addEventListener('click', () => gotoProject(+b.dataset.goto)));
  // a click on a layer that is not in front brings it forward instead of opening it
  layers.forEach((l, i) => l.addEventListener('click', e => {
    if (!pinMq.matches) return;
    if (i !== projK || film.playing) { e.preventDefault(); e.stopPropagation(); if (!film.playing) gotoProject(i); }
  }, true));

  /* ---------- Awards: a plain list; the chosen row's certificate stands beside it as one lit slab ---------- */
  // no pin and no extra scroll. Mouse: hover or focus picks a row, click opens it. Touch: the first tap picks the
  // row, a tap on the picked row (or on the slab) opens it. While the section passes, the slab tilts a little and
  // a light crosses it once.
  const awSec = $('#awards'), awRows = $$('.award'), awStage = $('#awards-stage');
  const awTilt = document.createElement('div'); awTilt.className = 'awards__tilt'; awStage.appendChild(awTilt);
  const slabs = awRows.map(row => {
    const im = $('img', row), w = +im.getAttribute('width'), h = +im.getAttribute('height');
    const slab = document.createElement('div'); slab.className = 'slab';
    const card = document.createElement('div'); card.className = 'slab__card'; card.style.setProperty('--ar', (w / h).toFixed(4));
    const img = document.createElement('img'); img.src = im.getAttribute('src'); img.alt = ''; img.loading = 'lazy'; img.decoding = 'async'; img.width = w; img.height = h;
    const light = document.createElement('span'); light.className = 'slab__light';
    card.append(img, light); slab.appendChild(card); awTilt.appendChild(slab);
    card.addEventListener('click', () => row.click());
    return slab;
  });
  let awOn = -1, awTouch = false;
  function pickAward(i) {
    if (i === awOn) return;
    awOn = i;
    slabs.forEach((sl, j) => sl.classList.toggle('is-on', j === i));
    awRows.forEach((r, j) => r.classList.toggle('is-on', j === i));
  }
  pickAward(0);
  // Every arrival at Awards starts on the first row (BMEI). A row is picked by the mouse only when it really
  // moves: a cursor that was already resting over the list when the section arrived (or that the page scrolled
  // under, with the browser's synthetic hover) changes nothing. Leaving the list keeps the last row.
  let awX = null, awY0 = null, awIn = false;
  document.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    const moved = awX !== null && (e.screenX !== awX || e.screenY !== awY0);
    awX = e.screenX; awY0 = e.screenY;
    if (!moved) return;
    const row = e.target.closest?.('.award'), i = row ? awRows.indexOf(row) : -1;
    if (i >= 0) pickAward(i);
  }, { passive: true });
  function awEntry(vh, r) {                        // a fresh arrival: back to the first row
    const inNow = (playingC() && film.dir > 0) || (r.top < vh * 0.5 && r.bottom > vh * 0.5);
    if (inNow && !awIn) pickAward(0);
    awIn = inNow;
  }
  awRows.forEach((r, i) => {
    r.addEventListener('pointerdown', e => { awTouch = e.pointerType !== 'mouse'; });
    r.addEventListener('focus', () => { if (!awTouch) pickAward(i); });   // a tap focuses first: let the click decide
    r.addEventListener('click', e => {             // capture: runs before the lightbox's listener on the document
      if (awTouch && i !== awOn) { e.preventDefault(); e.stopPropagation(); pickAward(i); }
      awTouch = false;
    }, true);
  });
  // the light crosses the slab once, quickly, when the section comes into view (time-based, not tied to the
  // scroll), then it is gone; it can play again only after the section has gone back below the window
  // the light crosses the certificate once (SHEEN_MS) when you arrive: after the Projects -> Awards film, or once
  // Awards has settled after a link or a reload. A row picked later gets no sweep. Without the films (phones),
  // it plays as Awards comes into view.
  let awSheen = false, sheenDone = false;
  awTilt.style.setProperty('--sheen', SHEEN_MS + 'ms');
  function playSheen() {
    if (reduceMotion.matches) return;
    sheenDone = true; awTilt.classList.remove('sheen'); void awTilt.offsetWidth; awTilt.classList.add('sheen');
    clearTimeout(awTilt._t); awTilt._t = setTimeout(() => awTilt.classList.remove('sheen'), SHEEN_MS + 80);
  }
  function stageAwards(vh, r) {
    if (reduceMotion.matches) return;
    if (!filmOn()) {
      if (r.top > vh) awSheen = false;
      else if (!awSheen && r.top < vh * 0.7 && r.bottom > 0) { awSheen = true; playSheen(); }
    }
    if (r.bottom < 0 || r.top > vh) return;
    const p = clamp((vh - r.top) / (vh + r.height));   // 0 entering, 1 leaving
    awTilt.style.transform = `rotateY(-11deg) rotateX(${lerp(8, -3, p).toFixed(2)}deg) translate3d(0, ${lerp(18, -18, p).toFixed(1)}px, 0)`;
  }

  /* ---------- Listening Station video plays on its own layer ---------- */
  const lsLayer = $('#ls-layer'), video = $('#ls-video'), playBtn = $('#ls-play');
  playBtn?.addEventListener('click', () => {
    if (pinMq.matches && Math.abs((N - 1) - kNow) > 0.4) gotoProject(N - 1);
    lsLayer.classList.add('is-playing'); video.controls = true; video.play().catch(() => {});
  });
  video?.addEventListener('ended', () => { lsLayer.classList.remove('is-playing'); video.controls = false; });
  function guardVideo(k, r) {
    if (!video || video.paused) return;
    const away = r.bottom < 0 || r.top > innerHeight || (pinMq.matches && Math.abs((N - 1) - k) > 0.6);
    if (away) { video.pause(); lsLayer.classList.remove('is-playing'); video.controls = false; }
  }

  /* ---------- Outside the lab: photos drift at slightly different speeds ---------- */
  const shots = $$('.outside__photos .shot'), outside = $('#outside');
  function stageOutside(vh, r) {
    if (reduceMotion.matches) return;
    const c = (r.top + r.height / 2 - vh / 2) / vh;  // 0 when the section is centred
    shots.forEach(s => s.style.setProperty('--py', (c * vh * (+s.dataset.par || 0)).toFixed(1) + 'px'));
  }

  /* ---------- Contact: the email leans toward the pointer ---------- */
  const mag = $('.magnetic');
  if (mag && finePointer.matches && !reduceMotion.matches) {
    const mx = new Spring(0, { damping: 0.7, response: 0.35 }), my = new Spring(0, { damping: 0.7, response: 0.35 });
    const draw = () => { mag.style.transform = `translate3d(${mx.x.toFixed(1)}px, ${my.x.toFixed(1)}px, 0)`; };
    mx.on(draw); my.on(draw);
    mag.addEventListener('pointermove', e => { const r = mag.getBoundingClientRect(); mx.to((e.clientX - r.left - r.width / 2) * 0.06); my.to((e.clientY - r.top - r.height / 2) * 0.12); });
    mag.addEventListener('pointerleave', () => { mx.to(0); my.to(0); });
  }

  /* ---------- One frame for everything scroll-driven ---------- */
  const FILM = window.FILM = { s: 0, k: 0, pinP: 0, research: 0, pinned: pinMq.matches, version: 0 };
  let raf = 0, settling = 0;
  function frame() {
    raf = 0;
    stepFilm();
    const vh = innerHeight;
    // 1. read: every measurement first, so the writes below never force a second layout in the same frame
    const tops = scenes.map(el => el.getBoundingClientRect().top), secTops = navSecs.map(el => el.getBoundingClientRect().top);
    const heroH = hero.offsetHeight, rRes = research.getBoundingClientRect(), rProj = projSec.getBoundingClientRect();
    const fp = playingA() ? film.fp : (filmOn() && scrollY < 2 ? 0 : 1), f2 = playingB() ? film.fp : 0, f3 = playingC() ? film.fp : 0;
    const rAw = awSec.getBoundingClientRect(), rOut = outside.getBoundingClientRect();
    // 2. write
    const s = sceneFloat(vh, tops, fp);
    applyPalette(s);
    nav(vh, secTops, fp);
    stageHero(vh, heroH, fp);
    stageFilmText(fp, f2);
    let rp = stageResearch(vh, rRes);
    if (playingB()) rp = clamp((vh - (rRes.top + scrollY - landY)) / (vh + rRes.height));   // the recorder keeps its Research turn
    const { k, p } = stageProjects(vh, rProj);
    stageFilmB(f2);
    stageFilmC(f3);
    stageOutside(vh, rOut);
    guardVideo(k, rProj);
    awEntry(vh, rAw); stageAwards(vh, rAw);
    FILM.s = s; FILM.k = k; FILM.pinP = p; FILM.research = rp; FILM.pinned = pinMq.matches; FILM.film = fp; FILM.filmOn = filmOn(); FILM.filmPlaying = playingA(); FILM.filmY1 = landY; FILM.film2 = f2; FILM.film2Playing = playingB(); FILM.filmY2 = projY; FILM.film3 = f3; FILM.film3Playing = playingC(); FILM.filmY3 = awY; FILM.anyPlaying = film.playing; FILM.projK = projK; FILM.version++;
    if (film.playing) request();
    window.FILM.onFrame?.();
  }
  const request = () => { if (!raf) raf = requestAnimationFrame(frame); };
  addEventListener('scroll', request, { passive: true });
  addEventListener('resize', () => { measureLanding(); frame(); });
  pinMq.addEventListener?.('change', () => frame());
  addEventListener('load', () => { measureLanding(); settleFilm(); frame(); requestAnimationFrame(() => { settleFilm(); frame(); }); setTimeout(() => { settleFilm(); settled = true; frame(); }, 400); });
  measureLanding(); frame();

  /* ---------- Lightbox: zooms from the tapped item and back ---------- */
  (() => {
    const lb = $('#lightbox'); if (!lb) return;
    const img = $('.lightbox__img', lb), scrim = $('.lightbox__scrim', lb), cap = $('.lightbox__cap', lb);
    const btns = $$('.lightbox__btn', lb);
    const prog = new Spring(0, { damping: 1, response: 0.38 });
    const dx = new Spring(0, { damping: 1, response: 0.32 }), dy = new Spring(0, { damping: 1, response: 0.32 });
    let items = [], idx = 0, thumb = null, to = null, from = { x: 0, y: 0, s: 1 }, isOpen = false, lastFocus = null;
    const fit = (el) => {
      const nw = el.naturalWidth || +el.getAttribute('width') || 4, nh = el.naturalHeight || +el.getAttribute('height') || 3;
      const narrow = innerWidth < 760;
      const mw = innerWidth - (narrow ? 24 : 160), mh = innerHeight - (narrow ? 170 : 150);
      const sc = Math.min(mw / nw, mh / nh, 1.6);
      const w = nw * sc, h = nh * sc;
      return { x: (innerWidth - w) / 2, y: (innerHeight - h) / 2 - (narrow ? 20 : 0), w, h };
    };
    const thumbRect = () => {
      let r = $('img', thumb).getBoundingClientRect();
      if (!r.width) r = thumb.getBoundingClientRect();
      const sc = Math.min(r.width / to.w, r.height / to.h);
      return { x: r.left + (r.width - to.w * sc) / 2, y: r.top + (r.height - to.h * sc) / 2, s: sc };
    };
    function render() {
      if (!to) return;
      const p = prog.x, q = clamp(p);
      const s = from.s + (1 - from.s) * p;
      const x = from.x + (to.x - from.x) * p + dx.x, y = from.y + (to.y - from.y) * p + dy.x;
      const pull = Math.min(1, Math.abs(dy.x) / 420);
      img.style.transform = `translate3d(${x}px,${y}px,0) scale(${s * (1 - pull * 0.25)})`;
      img.style.opacity = String(Math.min(1, q * 3));
      scrim.style.opacity = String(q * (1 - pull));
      const ui = String(Math.max(0, q * 2 - 1) * (1 - pull));
      cap.style.opacity = ui; btns.forEach(b => { b.style.opacity = ui; });
    }
    prog.on(render); dx.on(render); dy.on(render);
    function show(i, dir = 0) {
      idx = (i + items.length) % items.length; thumb = items[idx];
      const t = $('img', thumb);
      img.src = t.currentSrc || t.src; img.alt = t.alt; cap.textContent = t.alt;
      to = fit(t); img.style.width = to.w + 'px'; img.style.height = to.h + 'px';
      if (dir) { dx.jump(dir * 90); dx.to(0, { damping: 1, response: 0.4 }); }
      render();
    }
    function open(btn) {
      const group = btn.closest('[data-group]');
      items = group ? $$('[data-zoom]', group) : [btn];
      lb.classList.toggle('is-single', items.length < 2);
      lastFocus = btn;
      const wasOpen = isOpen || !lb.hidden;
      show(items.indexOf(btn));
      if (!wasOpen) { from = thumbRect(); prog.jump(0); }
      isOpen = true; prog.rest = null;
      lb.hidden = false; root.style.overflow = 'hidden';
      dx.jump(0); dy.jump(0);
      prog.to(1, { damping: 1, response: 0.38 });
      $('.lightbox__close', lb).focus({ preventScroll: true });
    }
    function close() {
      if (!isOpen) return;
      isOpen = false;
      const p = prog.x;
      const curX = from.x + (to.x - from.x) * p + dx.x, curY = from.y + (to.y - from.y) * p + dy.x;
      dx.jump(0); dy.jump(0);
      from = thumbRect();
      to = { ...to, x: p ? (curX - from.x * (1 - p)) / p : to.x, y: p ? (curY - from.y * (1 - p)) / p : to.y };
      prog.rest = () => { if (isOpen) return; lb.hidden = true; root.style.overflow = ''; lastFocus?.focus({ preventScroll: true }); };
      prog.to(0, { damping: 1, response: 0.34 });
    }
    document.addEventListener('click', e => {
      const btn = e.target.closest('[data-zoom]');
      if (btn && !lb.contains(btn)) { e.preventDefault(); open(btn); }
    });
    $('.lightbox__close', lb).addEventListener('click', () => close());
    $('.lightbox__prev', lb).addEventListener('click', () => show(idx - 1, -1));
    $('.lightbox__next', lb).addEventListener('click', () => show(idx + 1, 1));
    scrim.addEventListener('click', () => close());
    addEventListener('keydown', e => {
      if (lb.hidden) return;
      if (e.key === 'Escape') close();
      if (e.key === 'ArrowRight' && items.length > 1) show(idx + 1, 1);
      if (e.key === 'ArrowLeft' && items.length > 1) show(idx - 1, -1);
    });
    addEventListener('resize', () => { if (isOpen && thumb) { to = fit($('img', thumb)); img.style.width = to.w + 'px'; img.style.height = to.h + 'px'; render(); } });
    let g = null;
    img.addEventListener('pointerdown', e => {
      if (!isOpen) return;
      img.setPointerCapture(e.pointerId); dx.stop(); dy.stop();
      g = { sx: e.clientX - dx.x, sy: e.clientY - dy.x, ox: e.clientX, oy: e.clientY, axis: null, hist: [{ x: e.clientX, y: e.clientY, t: e.timeStamp }] };
    });
    img.addEventListener('pointermove', e => {
      if (!g) return;
      const mx = e.clientX - g.ox, my = e.clientY - g.oy;
      if (!g.axis) { if (Math.hypot(mx, my) < 8) return; g.axis = Math.abs(mx) > Math.abs(my) && items.length > 1 ? 'x' : 'y'; }
      if (g.axis === 'x') { dx.x = dx.target = e.clientX - g.sx; }
      else { let y = e.clientY - g.sy; if (y < 0) y = -rubberband(-y, innerHeight); dy.x = dy.target = y; }
      render();
      g.hist.push({ x: e.clientX, y: e.clientY, t: e.timeStamp }); if (g.hist.length > 6) g.hist.shift();
    });
    const end = (e) => {
      if (!g) return;
      const d = g; g = null;
      const a = d.hist[0], b = d.hist[d.hist.length - 1], dt = Math.max(1, b.t - a.t);
      let vx = (b.x - a.x) / dt * 1000, vy = (b.y - a.y) / dt * 1000;
      if (e.timeStamp - b.t > 80) { vx = 0; vy = 0; }
      if (d.axis === 'x') {
        const proj = dx.x + project(vx, 0.99);
        if (proj < -110) show(idx + 1, 1); else if (proj > 110) show(idx - 1, -1); else dx.to(0, { velocity: vx, damping: 0.85 });
      } else if (d.axis === 'y') {
        const proj = dy.x + project(vy, 0.99);
        if (proj > 160) close(); else dy.to(0, { velocity: vy, damping: 0.85, response: 0.35 });
      }
    };
    img.addEventListener('pointerup', end);
    img.addEventListener('pointercancel', end);
  })();

  /* ---------- Copy email ---------- */
  $('#copy')?.addEventListener('click', async () => {
    const text = $('#email').textContent.trim();
    try { await navigator.clipboard.writeText(text); showToast('Email copied'); }
    catch {
      const r = document.createRange(); r.selectNodeContents($('#email'));
      const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
      showToast('Email selected. Press Cmd+C to copy');
    }
  });

  $('#year').textContent = new Date().getFullYear();
})();
