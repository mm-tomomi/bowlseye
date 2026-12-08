import { BALLS, GRID, PALETTE, BLANK, statPips } from '../balls.js';
import { ITEMS, ITEM, CRATE_PRICE } from '../core/items.js';
import { TROPHIES } from '../rewards.js';
import { profile } from '../profile.js';
import { audio } from '../audio/audio.js';
import { h, mount } from './menus.js';

const TABS = [['balls', 'BALLS'], ['crates', 'CRATES'], ['trophies', 'TROPHIES']];

export function showShop(stage, onBack, tab = 'balls', at = BALLS.findIndex((b) => b.id === profile.get().ball)) {
  const el = mount(
    h(`<div class="shop">
      <div class="purse"></div>
      <div class="row">${TABS.map(([id, label]) => `<button class="pill${id === tab ? ' on' : ''}" data-tab="${id}">${label}</button>`).join('')}</div>
      <div class="tab ${tab}"></div>
    </div>`),
    tab !== 'balls',
  );
  const body = el.querySelector('.tab');
  const purse = el.querySelector('.purse');
  const coins = () => (purse.textContent = profile.coins.toLocaleString('en-US'));
  const back = () => {
    stage.setSkin(profile.myBall());
    onBack();
  };
  el.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => showShop(stage, onBack, b.dataset.tab, at)));
  stage.showcase = tab === 'balls' ? 'top' : null;
  coins();

  if (tab === 'balls') {
    const draw = () => {
      const b = BALLS[at];
      const p = profile.get();
      const owned = p.owned.includes(b.id);
      const worn = p.ball === b.id;
      stage.setSkin({ id: b.id, design: profile.design(b.id) });
      body.replaceChildren(
        h(`<div class="stand"></div>`),
        h(`<div class="panel slim rack">
          <div class="picker"><button class="arrow" data-d="-1">◀</button><h2>${b.name}</h2><button class="arrow" data-d="1">▶</button></div>
          <div class="stats">${statPips(b)
            .map(([name, n]) => `<div><span>${name}</span>${'<i class="on"></i>'.repeat(n)}${'<i></i>'.repeat(5 - n)}</div>`)
            .join('')}</div>
          <div class="row">
            <button class="btn ghost" data-back>BACK</button>
            ${owned ? '<button class="btn ghost" data-paint>DESIGN</button>' : ''}
            <button class="btn${owned ? ' alt' : ' price'}${worn || (!owned && p.coins < b.price) ? ' dim' : ''}" data-go>${owned ? (worn ? 'IN USE' : 'USE') : b.price}</button>
          </div>
        </div>`),
      );
      body.querySelectorAll('[data-d]').forEach(
        (a) =>
          (a.onclick = () => {
            at = (at + +a.dataset.d + BALLS.length) % BALLS.length;
            draw();
          }),
      );
      body.querySelector('[data-back]').onclick = back;
      const paint = body.querySelector('[data-paint]');
      if (paint) paint.onclick = () => showPaint(stage, b, () => showShop(stage, onBack, 'balls', at));
      body.querySelector('[data-go]').onclick = () => {
        if (owned) profile.equip(b.id);
        else if (profile.buy(b.id)) audio.play('impact', 0.7);
        coins();
        draw();
      };
    };
    draw();
  } else if (tab === 'crates') {
    body.replaceChildren(
      h(`<div class="crate"><div class="prize"><em></em><b></b></div><div class="lid"></div><div class="box"></div></div>`),
      h(`<div class="bag"></div>`),
      h(`<div class="row"><button class="btn ghost" data-back>BACK</button><button class="btn price" data-open>${CRATE_PRICE}</button></div>`),
    );
    const crate = body.querySelector('.crate');
    const open = body.querySelector('[data-open]');
    const bag = () => {
      body.querySelector('.bag').innerHTML = ITEMS.map(
        (it) => `<div class="${it.kind}${profile.count(it.id) ? '' : ' none'}"><em>${it.icon}</em><span>${it.name}</span><b>${profile.count(it.id)}</b></div>`,
      ).join('');
      open.classList.toggle('dim', profile.coins < CRATE_PRICE);
    };
    let busy = false;
    open.onclick = () => {
      if (busy) return;
      const id = profile.openCrate();
      if (!id) return;
      busy = true;
      coins();
      crate.className = 'crate shake';
      audio.play('roll', 0.6);
      setTimeout(() => {
        if (!crate.isConnected) return;
        crate.querySelector('em').textContent = ITEM[id].icon;
        crate.querySelector('b').textContent = ITEM[id].name;
        crate.className = `crate open ${ITEM[id].kind}`;
        audio.play('impact', 0.9);
        bag();
        coins();
        busy = false;
      }, 750);
    };
    body.querySelector('[data-back]').onclick = back;
    bag();
  } else {
    const have = profile.get().trophies;
    body.replaceChildren(
      h(`<div class="cups">${TROPHIES.map(
        (t) => `<div class="${have.includes(t.id) ? 'got' : ''}"><em>${t.icon}</em><span>${t.name}</span><b>${t.coins}</b></div>`,
      ).join('')}</div>`),
      h(`<div class="row"><button class="btn ghost" data-back>BACK</button></div>`),
    );
    body.querySelector('[data-back]').onclick = back;
  }
}

// Pixel designer for one ball. The ball on the lane updates with every stroke.
function showPaint(stage, ball, onDone) {
  const saved = profile.design(ball.id) || BLANK;
  let cells = [...saved];
  let color = '1';
  let tool = 'pen';
  const el = mount(
    h(`<div class="duo"><div class="gap"></div>
      <div class="panel paint">
        <div class="grid">${'<i></i>'.repeat(GRID * GRID)}</div>
        <div class="swatches">${PALETTE.map((c, i) => `<button data-c="${i.toString(16)}" style="--c:${c}"></button>`).join('')}<button data-c="." class="rub"></button></div>
        <div class="row"><button class="pill" data-tool="pen">DRAW</button><button class="pill" data-tool="fill">FILL</button><button class="pill" data-clear>CLEAR</button></div>
        <div class="row"><button class="btn ghost" data-back>BACK</button><button class="btn" data-save>SAVE</button></div>
      </div></div>`),
    false,
  );
  stage.showcase = 'side';
  const grid = el.querySelector('.grid');
  const dots = [...grid.children];
  let dirty = false;
  const show = () => {
    dots.forEach((d, i) => (d.style.background = cells[i] === '.' ? '' : PALETTE[parseInt(cells[i], 16)]));
    if (dirty) return;
    dirty = true;
    requestAnimationFrame(() => {
      dirty = false;
      stage.setSkin({ id: ball.id, design: cells.join('') });
    });
  };
  const pick = () => {
    el.querySelectorAll('[data-c]').forEach((b) => b.classList.toggle('on', b.dataset.c === color));
    el.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === tool));
  };
  const flood = (i, to) => {
    const from = cells[i];
    if (from === to) return;
    const todo = [i];
    while (todo.length) {
      const k = todo.pop();
      if (cells[k] !== from) continue;
      cells[k] = to;
      const x = k % GRID;
      if (x > 0) todo.push(k - 1);
      if (x < GRID - 1) todo.push(k + 1);
      if (k >= GRID) todo.push(k - GRID);
      if (k < GRID * (GRID - 1)) todo.push(k + GRID);
    }
  };
  let down = null; // the colour being laid while the pointer is held
  const touch = (e) => {
    const r = grid.getBoundingClientRect();
    const x = Math.floor(((e.clientX - r.left) / r.width) * GRID);
    const y = Math.floor(((e.clientY - r.top) / r.height) * GRID);
    if (x < 0 || y < 0 || x >= GRID || y >= GRID) return;
    if (tool === 'fill' && down !== '.') flood(y * GRID + x, down);
    else cells[y * GRID + x] = down;
    show();
  };
  grid.oncontextmenu = (e) => e.preventDefault();
  grid.onpointerdown = (e) => {
    down = e.button === 2 ? '.' : color;
    grid.setPointerCapture(e.pointerId);
    touch(e);
  };
  grid.onpointermove = (e) => down !== null && tool === 'pen' && touch(e);
  grid.onpointerup = grid.onpointercancel = () => (down = null);
  el.querySelectorAll('[data-c]').forEach(
    (b) =>
      (b.onclick = () => {
        color = b.dataset.c;
        pick();
      }),
  );
  el.querySelectorAll('[data-tool]').forEach(
    (b) =>
      (b.onclick = () => {
        tool = b.dataset.tool;
        pick();
      }),
  );
  el.querySelector('[data-clear]').onclick = () => {
    cells = [...BLANK];
    show();
  };
  el.querySelector('[data-back]').onclick = onDone;
  el.querySelector('[data-save]').onclick = () => {
    profile.setDesign(ball.id, cells.join(''));
    onDone();
  };
  pick();
  show();
}
