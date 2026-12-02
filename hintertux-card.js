/*!
 * Hintertux Card — webcam loop, countdown and snow forecast for a ski holiday, in one Home Assistant card.
 * Webcams: feratel (public player clips). Weather: Open-Meteo.com (CC BY 4.0). MIT licence.
 */
const VERSION = '1.0.0';

// ─────────────────────────── defaults ───────────────────────────
const DEFAULT_CAMS = [
  { id: 5552, name: 'Gefrorene Wand', elevation: 3250 },
  { id: 5553, name: 'Tuxer Fernerhaus', elevation: 2660 },
  { id: 5554, name: 'Rastkogel', elevation: 2160 },
  { id: 5551, name: 'Sommerberg', elevation: 2100 },
];
const DEFAULT_POINTS = [
  { name: 'Gefrorene Wand', latitude: 47.07, longitude: 11.68, elevation: 3250 },
  { name: 'Tuxer Fernerhaus', latitude: 47.07, longitude: 11.68, elevation: 2660 },
  { name: 'Sommerbergalm', latitude: 47.08, longitude: 11.68, elevation: 2100 },
  { name: 'Hintertux dorp', latitude: 47.106, longitude: 11.681, elevation: 1500 },
];

const I18N = {
  nl: {
    locale: 'nl-NL', countdown: 'Aftellen', snow: 'Sneeuw & temperatuur', forecast: 'Verwachte sneeuwval',
    days: (n) => `Nog ${n} dagen`, tomorrow: 'Morgen vertrek!', today: 'Vandaag vertrek!',
    during: 'Op wintersport', home: 'Weer thuis', until: 'tot en met',
    next7: 'Komende 7 dagen', next16: 'Komende 16 dagen', first: 'Eerste sneeuw',
    none: 'niet in zicht', todayW: 'vandaag', tomorrowW: 'morgen',
    snowfall: 'Sneeuwval', meanTemp: 'Gem. temperatuur', trip: 'Vakantie',
    noWeather: 'Weerdata nu niet beschikbaar', weather: 'Weer',
  },
  en: {
    locale: 'en-GB', countdown: 'Countdown', snow: 'Snow & temperature', forecast: 'Expected snowfall',
    days: (n) => `${n} days to go`, tomorrow: 'Leaving tomorrow!', today: 'Leaving today!',
    during: 'On the slopes', home: 'Back home', until: 'until',
    next7: 'Next 7 days', next16: 'Next 16 days', first: 'First snow',
    none: 'not in sight', todayW: 'today', tomorrowW: 'tomorrow',
    snowfall: 'Snowfall', meanTemp: 'Mean temperature', trip: 'Holiday',
    noWeather: 'Weather data unavailable right now', weather: 'Weather',
  },
};

// ─────────────────────────── helpers ───────────────────────────
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const DAY = 864e5;
const today0 = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function parseDate(v) {
  if (v instanceof Date && !isNaN(v)) return new Date(v.getUTCFullYear(), v.getUTCMonth(), v.getUTCDate()); // unquoted YAML date
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? ''));
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
}
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* no storage */ } },
};

// ─────────────────────────── feratel webcam loop ───────────────────────────
// feratel has no live stream: its player plays the latest ~50 s clip (~40 MB, not cacheable) whose address changes
// with every clip. We read the current address from the public player page (CORS allowed) and play it muted.
const FRESH = 20 * 60e3;   // a remembered clip address stays usable this long
const AHEAD = 15;          // load the next cam this many seconds before the switch
const TRANSPARENT = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const clipName = (u) => (u ? u.split('/').pop().split('?')[0] : '');
const stillUrl = (id) => `https://wtvpict.feratel.com/picture/37/${id}.jpeg?t=${Math.floor(Date.now() / 60e3)}`;
const cachedClip = (id) => { const c = store.get('hintertux-card-clip-' + id); return c && Date.now() - c.at < FRESH ? c.url : null; };

async function lookupClip(id) {
  try {
    const r = await fetch(`https://webtv.feratel.com/webtv/?design=v5&cam=${id}&c2=0`, { mode: 'cors', cache: 'no-store' });
    const m = (await r.text()).match(/https:\/\/[\w.-]+\.feratel\.co\.at\/[\w./-]+Vid\.mp4/);
    if (m) {
      const url = m[0] + '?dcsdesign=feratel4';   // the clip only plays with the parameter the feratel player adds
      store.set('hintertux-card-clip-' + id, { url, at: Date.now() });
      return url;
    }
  } catch (e) { /* offline or blocked: keep what we have */ }
  return null;
}

class CamLoop {
  constructor(box, cams, opts = {}) {
    this.box = box;
    this.cams = cams;
    this.max = Number(opts.max) || 0;
    this.loop = cams.length > 1;
    this.holdMs = this.loop ? 12e3 : 30e3;
    this.tag = box.querySelector('.tag');
    this.dotsEl = box.querySelector('.dots');
    this.layers = [this._mkLayer(), this._mkLayer()];
    this.cur = 0;
    this.pos = Math.max(0, cams.findIndex((c) => String(c.id) === String(opts.start)));
    this.next = null; this.gen = 0; this.holdTimer = null; this.busy = false;
    this.visible = false; this.inView = false; this.attached = false; this.begun = false;
    if (this.loop) cams.forEach(() => this.dotsEl.appendChild(document.createElement('i')));
    this._label(this.pos);
    const L0 = this.layers[0];
    L0.k = this.pos;
    L0.d.classList.add('on');
    L0.d.style.backgroundImage = `url("${stillUrl(cams[this.pos].id)}")`;

    // swipe left / right (or arrow keys) for the next / previous cam; vertical swipes still scroll
    let sx = null, sy = 0;
    box.addEventListener('pointerdown', (e) => { sx = e.clientX; sy = e.clientY; });
    box.addEventListener('pointercancel', () => { sx = null; });
    box.addEventListener('pointerup', (e) => {
      if (sx === null) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      sx = null;
      if (Math.abs(dx) > 40 && Math.abs(dx) > 1.5 * Math.abs(dy)) this.step(dx < 0 ? 1 : -1);
    });
    box.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') this.step(1);
      else if (e.key === 'ArrowLeft') this.step(-1);
    });

    // nothing plays or downloads while the card is out of view (closed pop-up, other view, screen off)
    this._onVis = () => this._update();
    this.io = 'IntersectionObserver' in window
      ? new IntersectionObserver((es) => { this.inView = es[es.length - 1].isIntersecting; this._update(); })
      : null;
  }

  attach() {
    if (this.attached) return;
    this.attached = true;
    document.addEventListener('visibilitychange', this._onVis);
    if (this.io) this.io.observe(this.box); else { this.inView = true; this._update(); }
  }

  detach() {
    if (!this.attached) return;
    this.attached = false;
    document.removeEventListener('visibilitychange', this._onVis);
    if (this.io) this.io.disconnect();
    this._update();
  }

  destroy() {
    this.detach();
    clearTimeout(this.holdTimer);
    this.layers.forEach((L) => { L.v.pause(); L.v.removeAttribute('src'); L.v.load(); });
  }

  step(dir) { if (this.loop) this.advance((this.pos + dir + this.cams.length) % this.cams.length, true); }

  _update() { this._setVisible(this.attached && this.inView && !document.hidden); }

  _mkLayer() {
    const d = document.createElement('div');
    d.className = 'layer';
    const v = document.createElement('video');
    v.muted = true; v.defaultMuted = true; v.playsInline = true; v.preload = 'auto';
    v.poster = TRANSPARENT;   // otherwise the Android app (WebView) shows a grey play-button poster while loading
    ['muted', 'playsinline', 'disablepictureinpicture', 'disableremoteplayback'].forEach((a) => v.setAttribute(a, ''));
    d.append(v);
    this.box.prepend(d);
    const L = { d, v, k: -1, url: null };
    // fade the video in only once a real frame is on screen; until then the still image of the layer shows
    const shown = () => { if (v.currentTime > 0 && !v.paused) v.classList.add('on'); };
    v.addEventListener('playing', () => {
      if ('requestVideoFrameCallback' in v) v.requestVideoFrameCallback(() => v.classList.add('on'));
      else shown();
    });
    v.addEventListener('timeupdate', () => {
      shown();
      if (L !== this.layers[this.cur]) return;
      const end = this.max ? Math.min(this.max, v.duration || this.max) : v.duration;
      if (isFinite(end) && end - v.currentTime < AHEAD) this._prepare();
      if (this.max && v.currentTime >= this.max) this.advance();
    });
    v.addEventListener('ended', () => { if (L === this.layers[this.cur]) this.advance(); });
    v.addEventListener('error', () => {
      if (!L.url) return;
      L.url = null;                                 // stale or broken clip: fall back to the still image
      if (L === this.layers[this.cur]) this._hold();
    });
    return L;
  }

  _label(k) {
    const c = this.cams[k];
    this.tag.textContent = c.name;
    if (c.elevation) { const s = document.createElement('span'); s.textContent = ` · ${c.elevation} m`; this.tag.append(s); }
    [...this.dotsEl.children].forEach((d, j) => d.classList.toggle('on', j === k));
  }

  _setCam(L, k, url) {
    L.k = k; L.url = url || null;
    L.d.style.backgroundImage = `url("${stillUrl(this.cams[k].id)}")`;
    L.v.classList.remove('on');
    if (L.url) { L.v.src = L.url; L.v.load(); } else { L.v.removeAttribute('src'); L.v.load(); }
  }

  // cam k in the hidden layer, paused. fast (a swipe): a recently remembered clip address, no lookup first.
  _prepare(k = (this.pos + 1) % this.cams.length, fast = false) {
    if (!this.loop) return null;
    if (this.next && this.next.k === k) return this.next.p;
    const g = ++this.gen, L = this.layers[1 - this.cur], id = this.cams[k].id;
    L.v.pause();
    L.d.style.backgroundImage = `url("${stillUrl(id)}")`;
    const known = fast && cachedClip(id);
    const p = (known ? Promise.resolve(known) : lookupClip(id))
      .then((url) => { if (g === this.gen) this._setCam(L, k, url || cachedClip(id)); return L; });
    this.next = { k, p };
    return p;
  }

  _hold() {                                         // no moving image: keep the still, move on after a while
    clearTimeout(this.holdTimer);
    if (this.loop && this.visible) this._prepare();
    this.holdTimer = setTimeout(() => this.advance(), this.holdMs);
  }

  _start(L) {
    clearTimeout(this.holdTimer);
    if (!this.visible) return;
    if (L.url) L.v.play().catch(() => { if (L === this.layers[this.cur] && L.v.paused && this.visible) this._hold(); });
    else this._hold();
  }

  async advance(k, fast) {                         // to cam k (default: the next one in the loop)
    if (this.busy || !this.visible) return;
    this.busy = true;
    clearTimeout(this.holdTimer);
    const from = this.layers[this.cur];
    try {
      if (!this.loop) {                             // single cam: a newer clip takes over, else run it again
        const url = await lookupClip(this.cams[0].id);
        if (url && clipName(url) !== clipName(from.url)) { this._setCam(from, 0, url); this._start(from); }
        else if (from.url) { from.v.currentTime = 0; this._start(from); }
        else this._hold();
        return;
      }
      const to = await this._prepare(k ?? (this.pos + 1) % this.cams.length, fast);
      this.next = null;
      this.pos = to.k; this.cur = 1 - this.cur;
      to.d.classList.add('on');
      from.d.classList.remove('on');
      this._label(this.pos);
      this._start(to);
      setTimeout(() => { if (from !== this.layers[this.cur]) from.v.pause(); }, 900);
    } finally { this.busy = false; }
  }

  _setVisible(on) {
    if (on === this.visible) return;
    this.visible = on;
    const L = this.layers[this.cur];
    if (!on) { clearTimeout(this.holdTimer); L.v.pause(); this.layers[1 - this.cur].v.pause(); return; }
    if (!this.begun) { this._begin(); return; }
    if (L.url && L.v.ended) this.advance(); else this._start(L);
  }

  _begin() {                                       // first time in view: remembered clip at once, else after lookup
    this.begun = true;
    const L0 = this.layers[0], k = this.pos, id = this.cams[k].id;
    const remembered = cachedClip(id);
    if (remembered) { this._setCam(L0, k, remembered); this._start(L0); lookupClip(id); return; }
    lookupClip(id).then((url) => {
      if (L0 === this.layers[this.cur] && L0.k === k && !L0.url) { this._setCam(L0, k, url); this._start(L0); }
    });
  }
}

// ─────────────────────────── Open-Meteo weather ───────────────────────────
const WX_TTL = 30 * 60e3;
const wxMem = new Map();

function weatherUrl(points) {
  const q = new URLSearchParams({
    latitude: points.map((p) => p.latitude).join(','),
    longitude: points.map((p) => p.longitude).join(','),
    current: 'temperature_2m,snow_depth,weather_code',
    daily: 'snowfall_sum,temperature_2m_mean,temperature_2m_max,temperature_2m_min',
    timezone: 'auto',
    forecast_days: '16',
  });
  if (points.every((p) => p.elevation != null)) q.set('elevation', points.map((p) => p.elevation).join(','));
  return 'https://api.open-meteo.com/v1/forecast?' + q.toString().replace(/%2C/g, ',');
}

function peekWeather(url) {
  const m = wxMem.get(url);
  if (m && m.data) return m;
  const s = store.get('hintertux-card-wx');
  return s && s.url === url ? s : null;
}

async function getWeather(url) {
  const known = peekWeather(url);
  if (known && Date.now() - known.at < WX_TTL) return known.data;
  const m = wxMem.get(url);
  if (m && m.pending) return m.pending;
  const pending = fetch(url).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then((j) => {
    const data = Array.isArray(j) ? j : [j];
    const entry = { url, at: Date.now(), data };
    wxMem.set(url, entry);
    store.set('hintertux-card-wx', entry);
    return data;
  }).finally(() => { const e = wxMem.get(url); if (e) delete e.pending; });
  wxMem.set(url, { ...(known || {}), pending });
  return pending;
}

// ─────────────────────────── styles ───────────────────────────
const CSS = `
  :host { display: block; --hc-accent: var(--light-blue-color, #03a9f4); --hc-warm: var(--warning-color, #ffa600);
          --hc-stripe: rgba(127, 127, 127, .1); }
  ha-card { display: flex; flex-direction: column; gap: 22px; padding: 16px; overflow: hidden; }
  ha-card.plain { background: none; border: none; box-shadow: none; padding: 0; }
  .title { font-size: var(--ha-font-size-xl, 20px); font-weight: var(--ha-font-weight-bold, 700); color: var(--primary-text-color); }
  h3 { margin: 0 0 10px; font-size: var(--ha-font-size-l, 16px); font-weight: var(--ha-font-weight-bold, 700);
       color: var(--primary-text-color); letter-spacing: .01em; }

  .cam { position: relative; aspect-ratio: 16 / 9; overflow: hidden; background: #000; outline: none;
         border-radius: 10px; isolation: isolate; -webkit-mask-image: -webkit-radial-gradient(white, black);
         touch-action: pan-y; user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent; }
  ha-card.plain .cam { border-radius: var(--ha-card-border-radius, 12px); }
  .layer { position: absolute; inset: 0; background: #000 center / cover no-repeat; opacity: 0; transition: opacity .8s ease; }
  .layer.on { opacity: 1; }
  .layer video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; pointer-events: none;
                 opacity: 0; transition: opacity .6s ease; }
  .layer video.on { opacity: 1; }
  .layer video::-webkit-media-controls, .layer video::-webkit-media-controls-start-playback-button,
  .layer video::-webkit-media-controls-overlay-play-button { display: none !important; -webkit-appearance: none; }
  .tag { position: absolute; left: 10px; bottom: 10px; z-index: 2; padding: 4px 9px; border-radius: 999px;
         font: 600 12px/1.3 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #fff; white-space: nowrap;
         background: rgba(0, 0, 0, .38); -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); }
  .tag span { font-weight: 400; opacity: .8; }
  .dots { position: absolute; right: 12px; bottom: 16px; z-index: 2; display: flex; gap: 5px; }
  .dots i { width: 6px; height: 6px; border-radius: 50%; background: rgba(255, 255, 255, .45); transition: background .4s; }
  .dots i.on { background: #fff; }

  .tile { display: flex; flex-direction: column; gap: 6px; padding: 16px; border-radius: var(--ha-card-border-radius, 12px);
          background: color-mix(in srgb, var(--hc-accent) 24%, var(--ha-card-background, var(--card-background-color, #1c1c1c))); }
  .tile .ic { width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; margin-bottom: 4px;
              background: color-mix(in srgb, var(--hc-accent) 28%, transparent); color: var(--hc-accent); --mdc-icon-size: 22px; }
  .tile .big { font-size: 32px; line-height: 1.15; font-weight: var(--ha-font-weight-bold, 700); color: var(--primary-text-color); }
  .tile .sub { font-size: var(--ha-font-size-m, 14px); color: var(--primary-text-color); opacity: .85; }

  .table .row { display: grid; grid-template-columns: 1fr auto auto 3.8em; gap: 14px; align-items: baseline;
                padding: 9px 12px; border-radius: 10px; font-size: var(--ha-font-size-m, 14px);
                font-variant-numeric: tabular-nums; color: var(--primary-text-color); }
  .table .row:nth-child(odd) { background: var(--hc-stripe); }
  .table .el { color: var(--secondary-text-color); text-align: right; }
  .table .sn { color: var(--hc-accent); font-weight: 600; text-align: right; }
  .table .tp { text-align: right; }

  .list .item { display: flex; align-items: center; gap: 12px; padding: 10px 2px; font-size: var(--ha-font-size-m, 14px);
                color: var(--primary-text-color); border-bottom: 1px solid var(--divider-color, rgba(127, 127, 127, .2)); }
  .list .item:last-child { border-bottom: none; }
  .list ha-icon { color: var(--hc-accent); --mdc-icon-size: 22px; }
  .list .v { margin-left: auto; font-weight: 600; font-variant-numeric: tabular-nums; }

  .readout { margin: 14px 0 2px; min-height: 1.3em; font-size: 13px; color: var(--secondary-text-color); font-variant-numeric: tabular-nums; }
  .readout b { color: var(--primary-text-color); font-weight: 600; }
  .chart { width: 100%; height: 200px; cursor: pointer; touch-action: pan-y; -webkit-tap-highlight-color: transparent; }
  .chart svg { display: block; overflow: visible; }
  .chart .ax { font-size: 11px; fill: var(--secondary-text-color); }
  .chart .grid { stroke: var(--divider-color, rgba(127, 127, 127, .25)); stroke-width: 1; }
  .chart .bar { fill: var(--hc-accent); transition: opacity .2s; }
  .chart.sel .bar { opacity: .7; }
  .chart.sel .bar.on { opacity: 1; }
  .chart .col { fill: var(--primary-text-color); opacity: .06; }
  .chart .trip { fill: var(--hc-accent); opacity: .12; }
  .chart .line { fill: none; stroke: var(--hc-warm); stroke-width: 2.5; stroke-linejoin: round; stroke-linecap: round; }
  .chart .dot { fill: var(--hc-warm); stroke: var(--ha-card-background, var(--card-background-color, #fff)); stroke-width: 2; }
  .legend { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px 16px; margin-top: 8px;
            font-size: 12px; color: var(--secondary-text-color); }
  .legend i { display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-right: 6px; vertical-align: -1px; }
  .legend .b { background: var(--hc-accent); }
  .legend .l { height: 3px; border-radius: 2px; vertical-align: 3px; background: var(--hc-warm); }
  .legend .t { background: color-mix(in srgb, var(--hc-accent) 30%, transparent); }
  .muted { color: var(--secondary-text-color); font-size: var(--ha-font-size-m, 14px); padding: 6px 2px; }
  .credit { margin-top: -12px; text-align: right; font-size: 11px; color: var(--secondary-text-color); }
  .credit a { color: inherit; }
`;

// ─────────────────────────── the card ───────────────────────────
class HintertuxCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._sel = 0;
  }

  static getStubConfig() {
    return { departure: iso(new Date(Date.now() + 30 * DAY)), return: iso(new Date(Date.now() + 37 * DAY)), destination: 'Hintertux' };
  }

  setConfig(config) {
    if (!config || typeof config !== 'object') throw new Error('Invalid configuration');
    for (const k of ['departure', 'return']) {
      if (config[k] != null && config[k] !== '' && !parseDate(config[k])) throw new Error(`${k}: use a date like "2027-01-03"`);
    }
    const cams = (Array.isArray(config.cams) && config.cams.length ? config.cams : DEFAULT_CAMS).map((c) => {
      const o = typeof c === 'object' ? c : { id: c };
      const known = DEFAULT_CAMS.find((d) => String(d.id) === String(o.id)) || {};
      if (!o.id) throw new Error('cams: every cam needs an id (the feratel cam number)');
      return { ...known, ...o, name: o.name || known.name || `Cam ${o.id}` };
    });
    const points = Array.isArray(config.snow_points) && config.snow_points.length ? config.snow_points : DEFAULT_POINTS;
    points.forEach((p) => { if (p.latitude == null || p.longitude == null) throw new Error('snow_points: latitude and longitude are required'); });
    this._config = { ...config, cams, points };
    if (this._built) {
      this._teardown();
      this._build();
      if (this.isConnected) this._connect();
    }
  }

  set hass(hass) {
    this._hass = hass;
    const lang = this._langKey();
    if (lang !== this._lang) {
      this._lang = lang;
      if (this._built) { this._renderTexts(); this._renderCountdown(); this._renderWeather(); }
    }
  }

  connectedCallback() {
    if (!this._config) return;
    if (!this._built) this._build();
    this._connect();
  }

  disconnectedCallback() { this._disconnect(); }

  getCardSize() { return 14; }

  getGridOptions() { return { columns: 'full', rows: 'auto', min_columns: 6 }; }

  // ── lifecycle ──
  _show(part) { return this._config[`show_${part}`] !== false; }

  _build() {
    const c = this._config;
    const countdown = this._show('countdown') && parseDate(c.departure);
    this.shadowRoot.innerHTML = `<style>${CSS}</style>
      <ha-card class="${c.plain ? 'plain' : ''}">
        ${c.title ? `<div class="title">${esc(c.title)}</div>` : ''}
        ${this._show('webcam') ? '<div class="cam" tabindex="0"><div class="tag"></div><div class="dots"></div></div>' : ''}
        ${countdown ? `<section><h3 data-t="countdown"></h3>
          <div class="tile"><div class="ic"><ha-icon icon="mdi:ski"></ha-icon></div><div class="big"></div><div class="sub"></div></div></section>` : ''}
        ${this._show('snow') ? '<section><h3 data-t="snow"></h3><div class="table"></div></section>' : ''}
        ${this._show('forecast') ? `<section><h3 data-t="forecast"></h3><div class="list"></div>
          <div class="readout"></div><div class="chart"></div><div class="legend"></div></section>` : ''}
        ${this._show('snow') || this._show('forecast')
          ? '<div class="credit"><span data-t="weather"></span>: <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo.com</a></div>' : ''}
      </ha-card>`;
    this._built = true;
    this._lang = this._langKey();
    this._renderTexts();

    const cam = this.shadowRoot.querySelector('.cam');
    this._cam = cam ? new CamLoop(cam, c.cams, { start: c.start_cam, max: c.max_seconds }) : null;

    const chart = this.shadowRoot.querySelector('.chart');
    if (chart) {
      const pick = (e) => {
        const g = this._geo;
        if (!g) return;
        const r = chart.getBoundingClientRect();
        const i = Math.floor((e.clientX - r.left - g.l) / g.band);
        if (i >= 0 && i < g.n && i !== this._sel) { this._sel = i; this._drawChart(); }
      };
      chart.addEventListener('pointerdown', pick);
      chart.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || e.buttons) pick(e); });
    }

    this._wxUrl = weatherUrl(c.points);
    const known = peekWeather(this._wxUrl);
    this._wx = known ? known.data : null;
    this._renderCountdown();
    this._renderWeather();
  }

  _connect() {
    if (this._connected) return;
    this._connected = true;
    if (this._cam) this._cam.attach();
    this._tick = setInterval(() => this._renderCountdown(), 10 * 60e3);
    if (this._show('snow') || this._show('forecast')) {
      this._loadWeather();
      this._wxTimer = setInterval(() => this._loadWeather(), WX_TTL);
    }
    const chart = this.shadowRoot.querySelector('.chart');
    if (chart && 'ResizeObserver' in window) {
      this._ro = new ResizeObserver(() => this._drawChart());
      this._ro.observe(chart);
    }
  }

  _disconnect() {
    if (!this._connected) return;
    this._connected = false;
    if (this._cam) this._cam.detach();
    clearInterval(this._tick);
    clearInterval(this._wxTimer);
    if (this._ro) this._ro.disconnect();
  }

  _teardown() {
    this._disconnect();
    if (this._cam) this._cam.destroy();
    this._cam = null;
    this._built = false;
  }

  // ── text ──
  _langKey() {
    const l = String(this._config?.language || this._hass?.locale?.language || this._hass?.language || navigator.language || 'en');
    return l.toLowerCase().startsWith('nl') ? 'nl' : 'en';
  }

  _t() { return I18N[this._lang] || I18N.en; }

  _renderTexts() {
    const t = this._t();
    this.shadowRoot.querySelectorAll('[data-t]').forEach((el) => { el.textContent = t[el.dataset.t]; });
  }

  _fmt(n, digits) {
    return Number(n).toLocaleString(this._t().locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }

  _longDate(d) {
    const s = d.toLocaleDateString(this._t().locale, { weekday: 'long', day: 'numeric', month: 'long' });
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  // ── countdown ──
  _renderCountdown() {
    const big = this.shadowRoot.querySelector('.tile .big');
    if (!big) return;
    const t = this._t(), c = this._config;
    const dep = parseDate(c.departure), ret = parseDate(c.return);
    const days = Math.round((dep - today0()) / DAY);
    const where = c.destination ? ` · ${c.destination}` : '';
    let text, sub = this._longDate(dep) + where;
    if (days > 1) text = t.days(days);
    else if (days === 1) text = t.tomorrow;
    else if (days === 0) text = t.today;
    else if (ret && today0() <= ret) { text = t.during; sub = `${t.until} ${this._longDate(ret).toLowerCase()}${where}`; }
    else if (ret) { text = t.home; sub = c.destination || ''; }
    else text = t.during;
    big.textContent = text;
    this.shadowRoot.querySelector('.tile .sub').textContent = sub;
  }

  // ── weather ──
  async _loadWeather() {
    try {
      this._wx = await getWeather(this._wxUrl);
      this._wxErr = false;
    } catch (e) {
      this._wxErr = true;
    }
    this._renderWeather();
  }

  _fcIndex() {
    const f = this._config.forecast_point, pts = this._config.points;
    if (typeof f === 'number') return Math.min(Math.max(0, f), pts.length - 1);
    if (typeof f === 'string') { const i = pts.findIndex((p) => p.name === f); if (i >= 0) return i; }
    return pts === DEFAULT_POINTS ? 1 : 0;
  }

  _renderWeather() {
    if (!this._built) return;
    const t = this._t(), pts = this._config.points, wx = this._wx;
    const table = this.shadowRoot.querySelector('.table');
    if (table) {
      table.innerHTML = pts.map((p, i) => {
        const cur = wx && wx[i] && wx[i].current;
        const elev = p.elevation ?? (wx && wx[i] && wx[i].elevation);
        const snow = cur && cur.snow_depth != null ? `${this._fmt(cur.snow_depth * 100, 0)} cm` : '–';
        const temp = cur && cur.temperature_2m != null ? `${this._fmt(cur.temperature_2m, 1)}°` : '–';
        return `<div class="row"><span>${esc(p.name)}</span><span class="el">${elev != null ? `${this._fmt(elev, 0)} m` : '–'}</span>
          <span class="sn">${snow}</span><span class="tp">${temp}</span></div>`;
      }).join('') + (!wx && this._wxErr ? `<div class="muted">${t.noWeather}</div>` : '');
    }

    const list = this.shadowRoot.querySelector('.list');
    if (!list) return;
    const d = wx && wx[this._fcIndex()] && wx[this._fcIndex()].daily;
    if (!d) {
      list.innerHTML = this._wxErr ? `<div class="muted">${t.noWeather}</div>` : '';
      this.shadowRoot.querySelector('.chart').innerHTML = '';
      return;
    }
    const sf = (d.snowfall_sum || []).map((v) => Number(v) || 0);
    const sum = (n) => sf.slice(0, n).reduce((a, b) => a + b, 0);
    const fi = sf.findIndex((v) => v >= 1);
    const first = fi < 0 ? t.none : fi === 0 ? t.todayW : fi === 1 ? t.tomorrowW
      : new Date(d.time[fi] + 'T12:00:00').toLocaleDateString(t.locale, { weekday: 'short', day: 'numeric', month: 'short' });
    const item = (icon, name, value) => `<div class="item"><ha-icon icon="${icon}"></ha-icon><span>${name}</span><span class="v">${value}</span></div>`;
    list.innerHTML = item('mdi:weather-snowy', t.next7, `${this._fmt(sum(7), 0)} cm`)
      + item('mdi:weather-snowy-heavy', t.next16, `${this._fmt(sum(16), 0)} cm`)
      + item('mdi:snowflake', t.first, first);
    this._drawChart();
  }

  _drawChart() {
    const box = this.shadowRoot.querySelector('.chart');
    const wx = this._wx;
    if (!box || !wx) return;
    const d = wx[this._fcIndex()] && wx[this._fcIndex()].daily;
    const W = Math.round(box.clientWidth);
    if (!d || !W) return;
    const t = this._t(), c = this._config;
    const n = d.time.length, H = 200, m = { l: 42, r: 34, t: 8, b: 24 };
    const pw = W - m.l - m.r, ph = H - m.t - m.b, band = pw / n;
    const snow = d.snowfall_sum.map((v) => Number(v) || 0);
    const temp = d.temperature_2m_mean.map((v) => (v == null ? null : Number(v)));
    this._geo = { l: m.l, band, n };
    if (this._sel >= n) this._sel = 0;

    // left axis (snowfall, cm): at least 0–8, nice steps; right axis (temperature): at least −15…0
    const sMaxData = Math.max(0, ...snow);
    const sStep = [1, 2, 5, 10, 20, 50, 100, 200].find((s) => s * 4 >= Math.max(8, sMaxData)) || Math.ceil(sMaxData / 4);
    const sMax = sStep * 4;
    const tv = temp.filter((v) => v != null);
    const lo = Math.min(-15, Math.floor(Math.min(...tv))), hi = Math.max(0, Math.ceil(Math.max(...tv)));
    const tStep = [1, 2, 5, 10, 20].find((s) => Math.floor(lo / s) * s + 4 * s >= hi) || 20;
    const tLo = Math.floor(lo / tStep) * tStep, tHi = tLo + 4 * tStep;
    const x = (i) => m.l + band * (i + 0.5);
    const yt = (v) => m.t + ph - ((v - tLo) / (tHi - tLo)) * ph;
    let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t.snowfall)}">`;

    // holiday shading
    const dep = parseDate(c.departure), ret = parseDate(c.return) || dep;
    let trip = false;
    if (dep) {
      const idx = d.time.map((ts, i) => ({ i, day: parseDate(ts) })).filter((o) => o.day >= dep && o.day <= ret).map((o) => o.i);
      if (idx.length) {
        trip = true;
        s += `<rect class="trip" x="${m.l + band * idx[0]}" y="${m.t}" width="${band * idx.length}" height="${ph}" rx="4"/>`;
      }
    }
    s += `<rect class="col" x="${m.l + band * this._sel}" y="${m.t}" width="${band}" height="${ph}" rx="4"/>`;
    for (let k = 0; k <= 4; k++) {
      const yy = (m.t + ph - (k * ph) / 4).toFixed(1);
      s += `<line class="grid" x1="${m.l}" x2="${W - m.r}" y1="${yy}" y2="${yy}"/>`
        + `<text class="ax" x="${m.l - 6}" y="${yy}" text-anchor="end" dominant-baseline="middle">${sStep * k} cm</text>`
        + `<text class="ax" x="${W - m.r + 6}" y="${yy}" dominant-baseline="middle">${tLo + tStep * k}°</text>`;
    }
    const bw = Math.max(2, Math.min(18, band * 0.62));
    snow.forEach((v, i) => {
      const h = v > 0 ? Math.max(1.5, (v / sMax) * ph) : 0;
      s += `<rect class="bar${i === this._sel ? ' on' : ''}" x="${(x(i) - bw / 2).toFixed(1)}" y="${(m.t + ph - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="${Math.min(3, bw / 3).toFixed(1)}"/>`;
    });
    const line = temp.map((v, i) => (v == null ? null : `${x(i).toFixed(1)},${yt(v).toFixed(1)}`)).filter(Boolean).join(' ');
    if (line) s += `<polyline class="line" points="${line}"/>`;
    if (temp[this._sel] != null) s += `<circle class="dot" cx="${x(this._sel).toFixed(1)}" cy="${yt(temp[this._sel]).toFixed(1)}" r="4.5"/>`;
    const every = Math.max(1, Math.ceil(44 / band));
    d.time.forEach((ts, i) => {
      if (i % every) return;
      const day = new Date(ts + 'T12:00:00');
      const wd = day.toLocaleDateString(t.locale, { weekday: 'short' }).replace('.', '');
      s += `<text class="ax" x="${x(i).toFixed(1)}" y="${H - 6}" text-anchor="middle">${wd} ${day.getDate()}</text>`;
    });
    box.innerHTML = s + '</svg>';
    box.classList.add('sel');

    const day = new Date(d.time[this._sel] + 'T12:00:00');
    const label = this._sel === 0 ? t.todayW : this._sel === 1 ? t.tomorrowW
      : day.toLocaleDateString(t.locale, { weekday: 'short', day: 'numeric', month: 'short' });
    this.shadowRoot.querySelector('.readout').innerHTML = `<b>${esc(label.charAt(0).toUpperCase() + label.slice(1))}</b>`
      + ` · ${t.snowfall.toLowerCase()} ${this._fmt(snow[this._sel], 1)} cm`
      + (temp[this._sel] != null ? ` · ${this._fmt(temp[this._sel], 1)}°` : '');
    this.shadowRoot.querySelector('.legend').innerHTML = `<span><i class="b"></i>${t.snowfall}</span>`
      + `<span><i class="l"></i>${t.meanTemp}</span>` + (trip ? `<span><i class="t"></i>${t.trip}</span>` : '');
  }
}

if (!customElements.get('hintertux-card')) {
  customElements.define('hintertux-card', HintertuxCard);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: 'hintertux-card',
    name: 'Hintertux Card',
    description: 'Webcams (feratel), countdown and snow forecast (Open-Meteo) for a ski holiday in Hintertux.',
    preview: false,
    documentationURL: 'https://github.com/EppeEupe/hintertux-card',
  });
  console.info(`%c HINTERTUX-CARD %c ${VERSION} `, 'color:#fff;background:#03a9f4;font-weight:700', 'color:#03a9f4;background:#fff');
}
