/* ============================================================
   split-flap — a split-flap display (Solari board, Vestaboard,
   flip clock) for any element. Zero dependencies, one file.

   Each tile is four half-cards: the top half of the current
   character falls away (ease-in, like gravity) revealing the next
   one, then the bottom half of the next one lands (ease-out, with a
   small bounce on the final flap). Tiles cycle forward through a
   drum of characters the way a real board does, so A → D flips
   through B and C. Transform-only Web Animations: composited, smooth.

   Drums (the order a tile cycles through):
     SplitFlap.VESTA   " A-Z 1-90 !@#$()-+&=;:'"%,./?°" (Vestaboard order)
     SplitFlap.DIGITS  "0123456789"  (clocks: 9 → 0 is one flap)
     null              no cycling: one flap straight to the target (flip clock)
   Characters outside the drum are reached in one flap.

   Drop-in:
     <span data-split-flap>HELLO</span>
     <span data-split-flap data-clock></span>          (data-clock="12" for 12 h)
     <span data-split-flap data-countdown="2027-01-01T00:00:00"></span>
     <div data-split-flap data-rows="6" data-cols="22"></div>
     <script src="split-flap.js"></script>
   data-* options: rows, cols, drum (vesta|digits|none|<chars>), align
   (left|center|right), seps, flip-ms, sound. The board is el.splitFlap.

   API:
     const b = new SplitFlap(el, opts)     opts as above plus stagger, jitter, upper
     await b.set("TEXT" | "LINE 1\nLINE 2" | ["LINE 1", "LINE 2"])  resolves when settled
     b.sound(true, 0.3)                    synthesized flap clicks; call from a click handler
     SplitFlap.clock(el, {hour12, seconds, format(date)})            → board; board.stop()
     SplitFlap.countdown(el, target, opts)  → board; fires "splitflap:done" on el at zero

   Skin with custom properties on the element or an ancestor; size
   follows font-size: --sf-bg, --sf-fg, --sf-w (.8em), --sf-h (1.18em), --sf-gap,
   --sf-row-gap, --sf-radius, --sf-font, --sf-weight, --sf-split,
   --sf-split-color, --sf-perspective, --sf-nudge (glyph baseline),
   --sf-condense (horizontal squeeze, .8: the narrow look of board fonts).
   ============================================================ */
(function () {
  'use strict';
  const VESTA = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890!@#$()-+&=;:\'"%,./?°';
  const DIGITS = '0123456789';
  const DRUMS = { vesta: VESTA, digits: DIGITS, none: null };
  const hasDOM = typeof document !== 'undefined';
  const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const CSS = `
.sf{display:inline-flex;flex-direction:column;gap:var(--sf-row-gap,.14em);vertical-align:middle;line-height:1;
  font-family:var(--sf-font,"Helvetica Neue",Helvetica,Arial,sans-serif);font-weight:var(--sf-weight,700);font-variant-numeric:tabular-nums}
.sf-rows{display:contents}
.sf-row{display:flex;gap:var(--sf-gap,.08em)}
.sf-tile{position:relative;flex:none;width:var(--sf-w,.8em);height:var(--sf-h,1.18em);perspective:var(--sf-perspective,3em);
  color:var(--sf-fg,#f4f1e8);border-radius:var(--sf-radius,.08em);box-shadow:0 .04em .08em rgba(0,0,0,.45)}
.sf-half{position:absolute;left:0;right:0;height:50%;overflow:hidden;background-color:var(--sf-bg,#1c1c1e);
  backface-visibility:hidden;-webkit-backface-visibility:hidden}
.sf-top{top:0;transform-origin:50% 100%;border-radius:var(--sf-radius,.08em) var(--sf-radius,.08em) 0 0;
  background-image:linear-gradient(rgba(255,255,255,.07),rgba(255,255,255,0))}
.sf-bot{top:50%;transform-origin:50% 0;border-radius:0 0 var(--sf-radius,.08em) var(--sf-radius,.08em);
  background-image:linear-gradient(rgba(0,0,0,0),rgba(0,0,0,.2))}
.sf-half>span{display:block;height:200%;line-height:var(--sf-h,1.18em);text-align:center;padding-top:var(--sf-nudge,0);box-sizing:border-box;
  white-space:pre;transform:scaleX(var(--sf-condense,.8))}
.sf-bot>span{transform:translateY(-50%) scaleX(var(--sf-condense,.8))}
.sf-flap{visibility:hidden;z-index:2;will-change:transform}
.sf-tile::after{content:"";position:absolute;left:0;right:0;top:50%;z-index:3;height:var(--sf-split,.035em);
  transform:translateY(-50%);background:var(--sf-split-color,rgba(0,0,0,.65))}
.sf-sep{display:flex;align-items:center;justify-content:center;height:var(--sf-h,1.18em);min-width:.32em}
.sf-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}`;

  let styled = false;
  function injectStyle() {
    if (styled || !hasDOM) return;
    styled = true;
    const s = document.createElement('style');
    s.dataset.splitFlapCss = '';
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  /** Characters a tile shows on its way from `from` to `to`, forward through the drum (ends with `to`). */
  function path(from, to, drum) {
    if (from === to) return [];
    const i = drum ? drum.indexOf(from) : -1, j = drum ? drum.indexOf(to) : -1;
    if (i < 0 || j < 0) return [to];
    const out = [];
    for (let k = (i + 1) % drum.length; ; k = (k + 1) % drum.length) {
      out.push(drum[k]);
      if (k === j) return out;
    }
  }

  /** Text → rows of exactly `cols` characters. Lines that fit are kept verbatim (spacing is layout); longer ones word-wrap. */
  function layout(text, rows, cols, align) {
    const lines = [];
    for (const para of Array.isArray(text) ? text.map(String) : String(text).split('\n')) {
      if (!cols || para.length <= cols) { lines.push(para); continue; }
      let line = '';
      for (const word of para.split(/\s+/).filter(Boolean)) {
        if (line && (line + ' ' + word).length > cols) { lines.push(line); line = ''; }
        line = line ? line + ' ' + word : word;
        while (line.length > cols) { lines.push(line.slice(0, cols)); line = line.slice(cols); }
      }
      lines.push(line);
    }
    const w = cols || Math.max(0, ...lines.map((l) => l.length));
    const h = rows || lines.length;
    return Array.from({ length: h }, (_, r) => {
      const l = (lines[r] || '').slice(0, w), pad = w - l.length;
      const left = align === 'right' ? pad : align === 'center' ? Math.floor(pad / 2) : 0;
      return ' '.repeat(left) + l + ' '.repeat(pad - left);
    });
  }

  /** ms → "D:HH:MM:SS" (days padded to dayDigits, omitted when 0) or "HH:MM:SS". Rounds up, so it reads 00:00:01 until done. */
  function fmtCountdown(ms, dayDigits = 0) {
    const s = Math.max(0, Math.ceil(ms / 1000)), p = (n) => String(n).padStart(2, '0');
    const d = Math.floor(s / 86400), hms = `${p(Math.floor(s / 3600) % 24)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`;
    return dayDigits ? `${String(d).padStart(dayDigits, '0')}:${hms}` : `${p(Math.floor(s / 3600))}:${hms.slice(3)}`;
  }

  class Tile {
    constructor(board) {
      this.b = board;
      this.cur = this.target = ' ';
      this.running = false;
      this.el = document.createElement('span');
      this.el.className = 'sf-tile';
      this.h = ['sf-top', 'sf-bot', 'sf-top sf-flap', 'sf-bot sf-flap'].map((c) => {
        const half = document.createElement('span');
        half.className = 'sf-half ' + c;
        half.appendChild(document.createElement('span'));
        this.el.appendChild(half);
        return half;
      });
      this.show(' ');
    }
    show(c) { for (const x of this.h) x.firstChild.textContent = c; }
    /** Retargets a running tile in place; otherwise starts it. Resolves when the tile shows its latest target. */
    to(c, delay) {
      this.target = c;
      if (!this.running) { this.running = true; this.done = this.run(delay); }
      return this.done;
    }
    async run(delay) {
      const o = this.b.o;
      try {
        if (delay && this.cur !== this.target && o.flipMs > 0) await sleep(delay);
        while (this.cur !== this.target) {
          if (o.flipMs <= 0 || reduced() || !this.el.isConnected) { this.cur = this.target; this.show(this.cur); break; }
          const next = path(this.cur, this.target, o.drum)[0];
          await this.flip(next, next === this.target);
          this.cur = next;
        }
      } finally {
        this.running = false;   // cleared in the same tick the loop sees cur === target, so a later to() always restarts it
      }
    }
    async flip(next, last) {
      const T = this.b.o.flipMs, [top, bot, ftop, fbot] = this.h;
      top.firstChild.textContent = next;          // revealed as the flap falls
      ftop.firstChild.textContent = this.cur;     // falls
      fbot.firstChild.textContent = next;         // lands
      bot.firstChild.textContent = this.cur;      // covered when it lands
      ftop.style.visibility = fbot.style.visibility = 'visible';
      this.b.click();
      const fall = ftop.animate([{ transform: 'rotateX(0deg)' }, { transform: 'rotateX(-90deg)' }],
        { duration: T / 2, easing: 'cubic-bezier(.5,0,1,.6)', fill: 'forwards' });
      const land = fbot.animate(last
        ? [{ transform: 'rotateX(90deg)', easing: 'cubic-bezier(.4,0,1,1)' }, { transform: 'rotateX(0deg)', offset: 0.55, easing: 'ease-out' },
           { transform: 'rotateX(16deg)', offset: 0.75, easing: 'ease-in' }, { transform: 'rotateX(0deg)' }]
        : [{ transform: 'rotateX(90deg)' }, { transform: 'rotateX(0deg)' }],
        { duration: last ? T * 1.6 : T / 2, delay: T / 2, easing: last ? 'linear' : 'cubic-bezier(0,.4,.5,1)', fill: 'both' });
      try {
        await fall.finished;
        ftop.style.visibility = 'hidden';
        await land.finished;
      } catch { /* cancelled: board rebuilt */ }
      bot.firstChild.textContent = ftop.firstChild.textContent = next;
      fbot.style.visibility = 'hidden';
      fall.cancel(); land.cancel();
    }
  }

  let audio = null, noise = null, lastClick = 0;

  class SplitFlap {
    constructor(el, opts = {}) {
      injectStyle();
      const initial = el.textContent.trim();
      this.el = el;
      this.o = Object.assign({ drum: VESTA, flipMs: 70, stagger: 22, jitter: 40, align: 'left', seps: '', upper: true, sound: false }, opts);
      this.tiles = [];
      this.key = null;
      el.classList.add('sf');
      el.textContent = '';
      this.sr = document.createElement('span');
      this.sr.className = 'sf-sr';
      this.rows = document.createElement('span');
      this.rows.className = 'sf-rows';
      this.rows.setAttribute('aria-hidden', 'true');
      el.append(this.sr, this.rows);
      el.splitFlap = this;
      if (this.o.sound) this.sound(true, this.o.sound);
      if (initial) this.set(initial);
    }

    set(text) {
      const o = this.o, up = (s) => (o.upper ? String(s).toUpperCase() : String(s));
      const lines = layout(Array.isArray(text) ? text.map(up) : up(text), o.rows, o.cols, o.align);
      const key = lines.map((l) => l.replace(/[^]/g, (c) => (o.seps.includes(c) ? c : '.'))).join('\n');
      if (key !== this.key) this.build(lines, key);
      this.sr.textContent = lines.map((l) => l.trim()).filter(Boolean).join('\n');
      const flat = lines.join('');
      return Promise.all(this.tiles.map((t, i) => t && t.to(flat[i], (i % (lines[0].length || 1)) * o.stagger + Math.random() * o.jitter)));
    }

    build(lines, key) {
      this.key = key;
      this.rows.textContent = '';
      this.tiles = [];
      for (const line of lines) {
        const row = document.createElement('span');
        row.className = 'sf-row';
        for (const c of line) {
          if (this.o.seps.includes(c)) {
            const sep = document.createElement('span');
            sep.className = 'sf-sep';
            sep.textContent = c;
            row.appendChild(sep);
            this.tiles.push(null);
          } else {
            const t = new Tile(this);
            row.appendChild(t.el);
            this.tiles.push(t);
          }
        }
        this.rows.appendChild(row);
      }
    }

    /** Flap clicks on or off; volume 0-1. Browsers only start audio after a gesture, so call it from a click handler
        or let the next tap anywhere start it. */
    sound(on = true, volume = 0.3) {
      this.o.sound = on ? (typeof volume === 'number' ? volume : 0.3) : false;
      if (!on || typeof AudioContext !== 'function') return;
      audio = audio || new AudioContext();
      audio.resume();
      addEventListener('pointerdown', () => audio.resume(), { once: true });
    }

    click() {
      if (!this.o.sound || !audio || audio.state !== 'running') return;
      const now = audio.currentTime;
      if (now - lastClick < 0.012) return;    // many tiles at once: one click per 12 ms is plenty
      lastClick = now;
      if (!noise) {
        noise = audio.createBuffer(1, Math.ceil(audio.sampleRate * 0.03), audio.sampleRate);
        const d = noise.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 4);
      }
      const src = audio.createBufferSource(), f = audio.createBiquadFilter(), g = audio.createGain();
      src.buffer = noise;
      f.type = 'bandpass';
      f.frequency.value = 1800 + Math.random() * 1400;
      g.gain.value = this.o.sound;
      src.connect(f).connect(g).connect(audio.destination);
      src.start(now);
    }
  }

  /** Calls fn(now, stop) now and just after every whole second until stop(); returns stop. */
  function everySecond(fn) {
    let t, on = true;
    const stop = () => { on = false; clearTimeout(t); };
    const tick = () => { fn(new Date(), stop); if (on) t = setTimeout(tick, 1005 - (Date.now() % 1000)); };
    tick();
    return stop;
  }

  SplitFlap.clock = (el, opts = {}) => {
    const p = (n) => String(n).padStart(2, '0');
    const fmt = opts.format || ((d) => {
      const h = opts.hour12 ? d.getHours() % 12 || 12 : d.getHours();
      return [h, d.getMinutes(), d.getSeconds()].slice(0, opts.seconds === false ? 2 : 3).map(p).join(':');
    });
    const b = new SplitFlap(el, Object.assign({ drum: DIGITS, seps: ':' }, opts));
    b.stop = everySecond((d) => b.set(fmt(d)));
    return b;
  };

  SplitFlap.countdown = (el, target, opts = {}) => {
    const end = new Date(target).getTime();
    const left = () => end - Date.now();
    const days = Math.floor(Math.max(0, left()) / 86400000);
    const dayDigits = days ? String(days).length : 0;
    // Counting down, so the drum runs 9 → 0: each second is one flap.
    const b = new SplitFlap(el, Object.assign({ drum: '9876543210', seps: ':' }, opts));
    b.stop = everySecond((_, stop) => {
      const ms = left();
      b.set(fmtCountdown(ms, dayDigits));
      if (ms <= 0) { stop(); el.dispatchEvent(new CustomEvent('splitflap:done', { bubbles: true })); }
    });
    return b;
  };

  Object.assign(SplitFlap, { VESTA, DIGITS, path, layout, fmtCountdown });
  globalThis.SplitFlap = SplitFlap;

  function auto() {
    for (const el of document.querySelectorAll('[data-split-flap]:not(.sf)')) {
      const d = el.dataset, o = {};
      if (d.rows) o.rows = +d.rows;
      if (d.cols) o.cols = +d.cols;
      if (d.drum) o.drum = d.drum in DRUMS ? DRUMS[d.drum] : d.drum;
      if (d.align) o.align = d.align;
      if (d.seps) o.seps = d.seps;
      if (d.flipMs) o.flipMs = +d.flipMs;
      if ('sound' in d) o.sound = true;
      if ('clock' in d) SplitFlap.clock(el, Object.assign(o, { hour12: d.clock === '12' }));
      else if (d.countdown) SplitFlap.countdown(el, d.countdown, o);
      else new SplitFlap(el, o);
    }
  }
  if (hasDOM) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', auto);
    else auto();
  }
})();
