import { MODE_LIST, MODES, defaultOptions } from '../core/rules/index.js';
import { CPU_LEVELS } from '../cpu.js';
import { store } from '../store.js';
import { chipHTML } from './hud.js';

const screen = document.querySelector('#screen');
const COLORS = ['#ffd23f', '#ff3d7f', '#27e0c8', '#7b5cff', '#ff8a3d', '#4cd964'];
const KEYS = `<div class="keys">
  <span><kbd>W A S D</kbd>MOVE</span><span><kbd>RIGHT DRAG</kbd>AIM</span><span><kbd>WHEEL</kbd>SPIN</span>
  <span><kbd>LEFT DRAG</kbd>POWER</span><span><kbd>SPACE</kbd>THROW</span></div>`;

function h(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

function mount(el, veil = true) {
  screen.replaceChildren(el);
  screen.classList.toggle('veil', veil);
  return el;
}

export function clearScreen() {
  screen.replaceChildren();
  screen.classList.remove('veil');
}

export function showTitle(onPlay) {
  const el = mount(
    h(`<div class="col">
      <div class="logo">B<i class="eye"></i>WLSEYE</div>
      <button class="btn">PLAY</button>
      ${KEYS}
    </div>`),
    false,
  );
  el.querySelector('.btn').onclick = onPlay;
}

export function showSetup(onStart, onBack) {
  const saved = store.get('setup');
  const s = saved || {
    modeId: 'x01',
    opts: {},
    bumpers: false,
    players: [
      { name: store.get('profile').name, cpu: null },
      { name: 'CPU', cpu: 'medium' },
    ],
  };
  const optsFor = {};
  MODE_LIST.forEach((m) => (optsFor[m.id] = { ...defaultOptions(m), ...(m.id === s.modeId ? s.opts : {}) }));

  const el = mount(
    h(`<div class="panel">
      <div class="picker"><button class="arrow" data-d="-1">◀</button><h2></h2><button class="arrow" data-d="1">▶</button></div>
      <div class="row opts"></div>
      <div class="seats"></div>
      <div class="row"><button class="pill" data-bump>BUMPERS</button></div>
      <div class="row"><button class="btn ghost" data-back>BACK</button><button class="btn" data-go>START</button></div>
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
    opts.replaceChildren();
    for (const def of m.options) {
      if (def.toggle) {
        const b = h(`<button class="pill${o[def.key] ? ' on' : ''}">${def.label.toUpperCase()}</button>`);
        b.onclick = () => {
          o[def.key] = !o[def.key];
          drawMode();
        };
        opts.append(b);
      } else
        for (const c of def.choices) {
          const b = h(`<button class="pill${o[def.key] === c ? ' on' : ''}">${c}</button>`);
          b.onclick = () => {
            o[def.key] = c;
            drawMode();
          };
          opts.append(b);
        }
    }
  };
  const drawSeats = () => {
    seats.replaceChildren();
    s.players.forEach((p, i) => {
      const lv = p.cpu ? 'CPU ' + '●'.repeat(CPU_LEVELS.indexOf(p.cpu) + 1) + '○'.repeat(2 - CPU_LEVELS.indexOf(p.cpu)) : '';
      const seat = h(`<div class="seat" style="--c:${COLORS[i]}">
        <button class="face">${p.cpu ? '🤖' : '🎳'}</button>
        <input maxlength="10" spellcheck="false" />
        <div class="lv">${lv}</div>
        ${s.players.length > 1 ? '<button class="x">✕</button>' : ''}
      </div>`);
      const inp = seat.querySelector('input');
      inp.value = p.name;
      inp.oninput = () => (p.name = inp.value.toUpperCase());
      seat.querySelector('.face').onclick = () => {
        const order = [null, ...CPU_LEVELS];
        p.cpu = order[(order.indexOf(p.cpu) + 1) % order.length];
        if (p.cpu && /^PLAYER \d$|^$/.test(p.name)) p.name = 'CPU';
        if (!p.cpu && p.name === 'CPU') p.name = 'PLAYER ' + (i + 1);
        drawSeats();
      };
      const x = seat.querySelector('.x');
      if (x)
        x.onclick = () => {
          s.players.splice(i, 1);
          drawSeats();
        };
      seats.append(seat);
    });
    if (s.players.length < 6) {
      const add = h(`<button class="seat add">+</button>`);
      add.onclick = () => {
        s.players.push({ name: 'PLAYER ' + (s.players.length + 1), cpu: null });
        drawSeats();
      };
      seats.append(add);
    }
  };
  const drawBump = () => bump.classList.toggle('on', s.bumpers);

  el.querySelectorAll('.arrow').forEach(
    (a) =>
      (a.onclick = () => {
        const i = MODE_LIST.findIndex((m) => m.id === s.modeId);
        s.modeId = MODE_LIST[(i + +a.dataset.d + MODE_LIST.length) % MODE_LIST.length].id;
        drawMode();
      }),
  );
  bump.onclick = () => {
    s.bumpers = !s.bumpers;
    drawBump();
  };
  el.querySelector('[data-back]').onclick = onBack;
  el.querySelector('[data-go]').onclick = () => {
    const mode = MODES[s.modeId];
    s.players.forEach((p, i) => (p.name = p.name.trim() || 'PLAYER ' + (i + 1)));
    if (s.players.length < (mode.minPlayers || 1)) {
      s.players.push({ name: 'CPU', cpu: 'medium' });
      drawSeats();
    }
    s.opts = optsFor[s.modeId];
    store.set('setup', s);
    const me = s.players.find((p) => !p.cpu);
    if (me) store.set('profile', { ...store.get('profile'), name: me.name });
    onStart(JSON.parse(JSON.stringify(s)));
  };
  drawMode();
  drawSeats();
  drawBump();
}

export function showOver(g, onAgain, onMenu) {
  const names = g.winners.map((i) => g.players[i].name);
  const head = names.length === 1 ? `${names[0]} WINS` : names.length === g.players.length ? 'DRAW' : names.join(' & ');
  const el = mount(
    h(`<div class="col">
      <div class="big"></div>
      <div class="final">${g.players.map((_, i) => chipHTML(g, i, g.winners.includes(i)).replace('chip on', 'chip on win')).join('')}</div>
      <div class="row"><button class="btn ghost" data-menu>MENU</button><button class="btn" data-again>AGAIN</button></div>
    </div>`),
  );
  el.querySelector('.big').textContent = head;
  el.querySelector('[data-again]').onclick = onAgain;
  el.querySelector('[data-menu]').onclick = onMenu;
}

export function showPause(onResume, onQuit) {
  const el = mount(
    h(`<div class="col">
      <div class="big">PAUSED</div>
      <div class="row"><button class="btn ghost" data-quit>QUIT</button><button class="btn" data-resume>RESUME</button></div>
      ${KEYS}
    </div>`),
  );
  el.querySelector('[data-resume]').onclick = onResume;
  el.querySelector('[data-quit]').onclick = onQuit;
}
