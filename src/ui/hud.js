import { modeOf } from '../core/match.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function chipHTML(g, i, on) {
  const mode = modeOf(g);
  const v = mode.view(g)[i];
  const marks = v.marks
    ? `<div class="mk">${v.marks.map((m, k) => `<span data-m="${m}">${mode.columns[k]}</span>`).join('')}</div>`
    : '';
  return `<div class="chip${on ? ' on' : ''}${v.out ? ' out' : ''}">
    <div class="nm">${esc(g.players[i].name)}</div>
    <div class="mn">${esc(v.main)}${v.tag ? `<em>${esc(v.tag)}</em>` : ''}</div>
    ${v.sub ? `<div class="sb">${esc(v.sub)}</div>` : ''}${marks}</div>`;
}

export class Hud {
  constructor() {
    this.el = $('#hud');
    this.chips = $('#chips');
    this.tag = $('#modeTag');
    this.call = $('#callout');
    this.aim = $('#aim');
    this.power = $('#power i');
    this.spin = $('#spin i');
    this.darts = $('#darts');
    this.fx = $('#fx');
    this.items = $('#items');
    this.gainEl = $('#gain');
    this.gains = [];
    this.onItem = null;
    this.items.onclick = (e) => {
      const b = e.target.closest('button');
      if (b) this.onItem?.(b.dataset.id);
    };
  }
  // badges for the items acting on the coming throw
  setFx(list) {
    this.fx.innerHTML = list.map((it) => `<span class="${it.kind}">${it.icon} ${it.name}</span>`).join('');
  }
  // the thrower's crate items: [{ id, icon, key, n, off }], or null to hide
  setItems(list) {
    this.items.innerHTML = (list || [])
      .map((it) => `<button data-id="${it.id}" class="${it.kind}${it.off ? ' off' : ''}"><kbd>${it.key}</kbd>${it.icon}<b>${it.n}</b></button>`)
      .join('');
  }
  // small toasts, one after another
  gain(text, kind = 'coin') {
    this.gains.push([text, kind]);
    if (this.gains.length === 1) this._gain();
  }
  _gain() {
    const el = this.gainEl;
    const [text, kind] = this.gains[0];
    el.textContent = text;
    el.className = kind;
    void el.offsetWidth;
    el.classList.add('go');
    setTimeout(() => {
      this.gains.shift();
      if (this.gains.length) this._gain();
      else el.classList.remove('go');
    }, 1100);
  }
  show(on) {
    this.el.hidden = !on;
    if (!on) {
      this.call.classList.remove('go');
      this.setFx([]);
    }
  }
  // `active` lets the chip stay lit on the thrower while their result is on screen
  setScore(g, active = g.turn) {
    const mode = modeOf(g);
    const round = mode.rounds ? ` · ${g.round}/${Math.max(mode.rounds, g.round)}` : '';
    this.tag.textContent = mode.title(g.opts) + round;
    this.chips.innerHTML = g.players.map((_, i) => chipHTML(g, i, i === active && !g.over)).join('');
  }
  setDarts(used, total) {
    if (this.darts.children.length !== total) this.darts.innerHTML = '<i></i>'.repeat(total);
    [...this.darts.children].forEach((d, i) => d.classList.toggle('used', i < used));
  }
  setAim(a) {
    this.power.style.width = `${Math.max(3, a.power * 100)}%`;
    this.spin.style.left = `${50 + a.spin * 50}%`;
  }
  aimVisible(on) {
    this.aim.classList.toggle('off', !on);
  }
  callout(text, note, kind) {
    const c = this.call;
    c.children[0].textContent = text;
    c.children[1].textContent = note || '';
    c.className = kind;
    void c.offsetWidth;
    c.classList.add('go');
  }
}
