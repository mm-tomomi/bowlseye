import { MODE_LIST, MODES, defaultOptions } from '../core/rules/index.js';
import { CPU_LEVELS } from '../cpu.js';
import { COURSES, COURSE_LIST } from '../core/course.js';
import { store } from '../store.js';
import { SEAT_COLORS } from '../config.js';
import { chipHTML } from './hud.js';
import { audio } from '../audio/audio.js';
import { jukebox } from '../audio/jukebox.js';

const screen = document.querySelector('#screen');
const COLORS = SEAT_COLORS;
const KEYS = `<div class="keys">
  <span><kbd>W A S D</kbd>MOVE</span><span><kbd>RIGHT DRAG</kbd>AIM</span><span><kbd>WHEEL</kbd>SPIN</span>
  <span><kbd>LEFT DRAG</kbd>POWER</span><span><kbd>SPACE</kbd>THROW</span></div>`;

export function h(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

export function mount(el, veil = true) {
  screen.replaceChildren(el);
  screen.classList.toggle('veil', veil);
  return el;
}

export function clearScreen() {
  screen.replaceChildren();
  screen.classList.remove('veil');
}

export function showSettings(onBack) {
  const el = mount(
    h(`<div class="panel slim">
      ${[['ambience', 'AMBIENCE'], ['sfx', 'EFFECTS'], ['music', 'MUSIC']]
        .map(([k, label]) => `<label class="vol"><span>${label}</span><input type="range" min="0" max="1" step="0.01" data-k="${k}" /></label>`)
        .join('')}
      ${audio.track ? `<div class="track">♪ ${audio.track}</div>` : ''}
      <textarea class="links" rows="3" spellcheck="false" placeholder="YOUTUBE LINKS"></textarea>
      <div class="row"><button class="arrow" data-toggle>▶</button><button class="arrow" data-next>⏭</button></div>
      <button class="btn ghost" data-back>BACK</button>
    </div>`),
  );
  el.querySelectorAll('input[type=range]').forEach((r) => {
    r.value = audio.vol[r.dataset.k];
    r.oninput = () => audio.setVolume(r.dataset.k, +r.value);
    r.onchange = () => r.dataset.k === 'sfx' && audio.play('impact', 0.6);
  });
  const links = el.querySelector('.links');
  const toggle = el.querySelector('[data-toggle]');
  links.value = jukebox.links;
  links.onchange = () => jukebox.setLinks(links.value);
  const draw = () => (toggle.textContent = jukebox.playing ? '⏸' : '▶');
  jukebox.onChange = draw;
  jukebox.dock(true);
  toggle.onclick = () => {
    jukebox.setLinks(links.value);
    jukebox.toggle();
  };
  el.querySelector('[data-next]').onclick = () => jukebox.next();
  el.querySelector('[data-back]').onclick = () => {
    jukebox.setLinks(links.value);
    jukebox.onChange = null;
    jukebox.dock(false);
    onBack();
  };
  draw();
}

export function showTitle(onPlay, onOnline, onSettings, onShop) {
  const el = mount(
    h(`<div class="col">
      <div class="logo">B<i class="eye"></i>WLSEYE</div>
      <div class="row"><button class="btn" data-play>PLAY</button><button class="btn alt" data-online>ONLINE</button><button class="btn shopb" data-shop>SHOP</button><button class="arrow gear" data-settings>⚙</button></div>
      ${KEYS}
    </div>`),
    false,
  );
  el.querySelector('[data-play]').onclick = onPlay;
  el.querySelector('[data-online]').onclick = onOnline;
  el.querySelector('[data-settings]').onclick = onSettings;
  el.querySelector('[data-shop]').onclick = onShop;
}

// A fresh setup, remembering the last mode and options used on this browser.
export function newSetup(online) {
  const saved = store.get('setup');
  const me = { name: store.get('profile').name, cpu: null, owner: online ? 'p0' : undefined };
  return {
    modeId: saved?.modeId || 'x01',
    opts: saved?.opts || {},
    bumpers: saved?.bumpers || false,
    course: COURSES[saved?.course] ? saved.course : 'alley',
    players: online ? [me] : saved?.players || [me, { name: 'CPU', cpu: 'medium' }],
  };
}

export function showOnline({ code = '', error = '', onHost, onJoin, onBack }) {
  const el = mount(
    h(`<div class="panel slim">
      <input class="name" maxlength="10" spellcheck="false" />
      <button class="btn" data-host>HOST</button>
      <div class="row join"><input class="code" maxlength="4" spellcheck="false" placeholder="CODE" /><button class="btn alt" data-join>JOIN</button></div>
      <div class="err"></div>
      <button class="btn ghost" data-back>BACK</button>
    </div>`),
  );
  const name = el.querySelector('.name');
  const codeIn = el.querySelector('.code');
  const err = el.querySelector('.err');
  name.value = store.get('profile').name;
  codeIn.value = code;
  err.textContent = error;
  const who = () => {
    const n = name.value.trim().toUpperCase() || 'PLAYER';
    store.set('profile', { ...store.get('profile'), name: n });
    return n;
  };
  const busy = () => {
    err.textContent = '';
    el.classList.add('busy');
  };
  codeIn.oninput = () => (codeIn.value = codeIn.value.toUpperCase().replace(/[^A-Z]/g, ''));
  el.querySelector('[data-host]').onclick = () => {
    busy();
    onHost(who());
  };
  const join = () => {
    if (codeIn.value.length !== 4) return codeIn.focus();
    busy();
    onJoin(codeIn.value, who());
  };
  el.querySelector('[data-join]').onclick = join;
  codeIn.onkeydown = (e) => e.key === 'Enter' && join();
  el.querySelector('[data-back]').onclick = onBack;
  if (code) codeIn.focus();
}

// One panel for local setup and for the online lobby.
//   role: 'local' | 'host' | 'client'; s is edited in place and onChange fires after every edit.
export function showSetup({ s, role = 'local', code, me, onChange, onCourse, onMode, onStart, onBack }) {
  const edit = role !== 'client';
  const optsFor = {};
  MODE_LIST.forEach((m) => (optsFor[m.id] = { ...defaultOptions(m), ...(m.id === s.modeId ? s.opts : {}) }));
  const changed = () => {
    s.opts = optsFor[s.modeId];
    onChange?.();
  };

  const el = mount(
    h(`<div class="panel${edit ? '' : ' ro'}">
      ${code ? `<div class="room"><b>${code}</b><button class="pill" data-copy>COPY LINK</button></div>` : ''}
      <div class="picker"><button class="arrow" data-d="-1">◀</button><h2></h2><button class="arrow" data-d="1">▶</button></div>
      <div class="picker course"><button class="arrow" data-c="-1">◀</button><h3></h3><button class="arrow" data-c="1">▶</button></div>
      <div class="row opts"></div>
      <div class="seats"></div>
      <div class="row"><button class="pill" data-bump>BUMPERS</button></div>
      <div class="row"><button class="btn ghost" data-back>${role === 'local' ? 'BACK' : 'LEAVE'}</button>${edit ? '<button class="btn" data-go>START</button>' : ''}</div>
    </div>`),
  );
  const title = el.querySelector('h2');
  const opts = el.querySelector('.opts');
  const seats = el.querySelector('.seats');
  const bump = el.querySelector('[data-bump]');

  const drawMode = () => {
    const m = MODES[s.modeId];
    const o = optsFor[m.id];
    title.textContent = m.name;
    onMode?.(m.id);
    opts.replaceChildren();
    for (const def of m.options) {
      const add = (label, on, set) => {
        const b = h(`<button class="pill${on ? ' on' : ''}">${label}</button>`);
        b.onclick = () => {
          set();
          drawMode();
          changed();
        };
        opts.append(b);
      };
      if (def.toggle) add(def.label.toUpperCase(), o[def.key], () => (o[def.key] = !o[def.key]));
      else for (const c of def.choices) add(c, o[def.key] === c, () => (o[def.key] = c));
    }
  };
  const drawSeats = () => {
    seats.replaceChildren();
    s.players.forEach((p, i) => {
      const mine = role === 'local' || (role === 'host' && (p.owner === me || p.cpu));
      const human = role === 'local' ? !p.cpu : p.owner === me;
      const lv = p.cpu ? 'CPU ' + '●'.repeat(CPU_LEVELS.indexOf(p.cpu) + 1) + '○'.repeat(2 - CPU_LEVELS.indexOf(p.cpu)) : '';
      const seat = h(`<div class="seat${p.owner && p.owner === me ? ' me' : ''}" style="--c:${COLORS[i]}">
        <button class="face"${mine ? '' : ' disabled'}>${p.cpu ? '🤖' : '🎳'}</button>
        <input maxlength="10" spellcheck="false"${mine && (human || role === 'local') ? '' : ' readonly'} />
        <div class="lv">${lv}</div>
        ${mine && s.players.length > 1 && !(role === 'host' && p.owner === me) ? '<button class="x">✕</button>' : ''}
      </div>`);
      const inp = seat.querySelector('input');
      inp.value = p.name;
      inp.oninput = () => {
        p.name = inp.value.toUpperCase();
        onChange?.();
      };
      seat.querySelector('.face').onclick = () => {
        // local seats cycle human -> cpu levels; online CPU seats cycle levels only
        const order = role === 'local' ? [null, ...CPU_LEVELS] : p.cpu ? CPU_LEVELS : [null];
        p.cpu = order[(order.indexOf(p.cpu) + 1) % order.length];
        if (p.cpu && /^PLAYER \d$|^$/.test(p.name)) p.name = 'CPU';
        if (!p.cpu && p.name === 'CPU') p.name = 'PLAYER ' + (i + 1);
        drawSeats();
        changed();
      };
      const x = seat.querySelector('.x');
      if (x)
        x.onclick = () => {
          s.players.splice(i, 1);
          drawSeats();
          changed();
        };
      seats.append(seat);
    });
    if (edit && s.players.length < 6) {
      const add = h(`<button class="seat add">+</button>`);
      add.onclick = () => {
        s.players.push(role === 'local' ? { name: 'PLAYER ' + (s.players.length + 1), cpu: null } : { name: 'CPU', cpu: 'medium', owner: null });
        drawSeats();
        changed();
      };
      seats.append(add);
    }
  };
  const drawBump = () => bump.classList.toggle('on', s.bumpers);
  const drawCourse = () => {
    if (!COURSES[s.course]) s.course = 'alley';
    el.querySelector('h3').textContent = COURSES[s.course].name;
    onCourse?.(s.course);
  };
  el.querySelectorAll('.arrow[data-c]').forEach(
    (a) =>
      (a.onclick = () => {
        const i = COURSE_LIST.indexOf(s.course);
        s.course = COURSE_LIST[(i + +a.dataset.c + COURSE_LIST.length) % COURSE_LIST.length];
        drawCourse();
        changed();
      }),
  );

  el.querySelectorAll('.arrow[data-d]').forEach(
    (a) =>
      (a.onclick = () => {
        const i = MODE_LIST.findIndex((m) => m.id === s.modeId);
        s.modeId = MODE_LIST[(i + +a.dataset.d + MODE_LIST.length) % MODE_LIST.length].id;
        drawMode();
        changed();
      }),
  );
  bump.onclick = () => {
    s.bumpers = !s.bumpers;
    drawBump();
    changed();
  };
  const copy = el.querySelector('[data-copy]');
  if (copy)
    copy.onclick = () => {
      const url = new URL(location.href);
      url.searchParams.set('join', code);
      navigator.clipboard?.writeText(url.href);
      copy.textContent = 'COPIED';
      copy.classList.add('on');
      setTimeout(() => {
        copy.textContent = 'COPY LINK';
        copy.classList.remove('on');
      }, 1400);
    };
  el.querySelector('[data-back]').onclick = onBack;
  const go = el.querySelector('[data-go]');
  if (go)
    go.onclick = () => {
      const mode = MODES[s.modeId];
      s.players.forEach((p, i) => (p.name = p.name.trim() || 'PLAYER ' + (i + 1)));
      while (s.players.length < (mode.minPlayers || 1)) s.players.push({ name: 'CPU', cpu: 'medium', owner: role === 'local' ? undefined : null });
      s.opts = optsFor[s.modeId];
      s.seed = Math.floor(Math.random() * 2 ** 31); // every browser lays the course out from this
      store.set('setup', role === 'local' ? s : { ...store.get('setup'), modeId: s.modeId, opts: s.opts, bumpers: s.bumpers, course: s.course });
      const mine = s.players.find((p) => (role === 'local' ? !p.cpu : p.owner === me));
      if (mine) store.set('profile', { ...store.get('profile'), name: mine.name });
      onStart(JSON.parse(JSON.stringify(s)));
    };
  drawMode();
  drawSeats();
  drawBump();
  drawCourse();
}

// buttons: [[label, handler, primary?], ...]
export function showOver(g, buttons, coins = 0) {
  const names = g.winners.map((i) => g.players[i].name);
  const head = names.length === 1 ? `${names[0]} WINS` : names.length === g.players.length ? 'DRAW' : names.join(' & ');
  const el = mount(
    h(`<div class="col">
      <div class="big"></div>
      <div class="final">${g.players.map((_, i) => chipHTML(g, i, g.winners.includes(i))).join('')}</div>
      ${coins > 0 ? `<div class="purse">+${coins}</div>` : ''}
      <div class="row"></div>
    </div>`),
  );
  el.querySelector('.big').textContent = head;
  addButtons(el.querySelector('.row'), buttons);
}

export function showPause(buttons, title = 'PAUSED') {
  const el = mount(h(`<div class="col"><div class="big">${title}</div><div class="row"></div>${KEYS}</div>`));
  addButtons(el.querySelector('.row'), buttons);
}

export function showNotice(text, onOk) {
  const el = mount(h(`<div class="col"><div class="big">${text}</div><div class="row"></div></div>`));
  addButtons(el.querySelector('.row'), [['OK', onOk, true]]);
}

function addButtons(row, buttons) {
  for (const [label, fn, primary] of buttons) {
    const b = h(`<button class="btn${primary ? '' : ' ghost'}">${label}</button>`);
    b.onclick = fn;
    row.append(b);
  }
}
