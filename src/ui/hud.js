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
    this.coins = $('#bonus');
  }
  show(on) {
    this.el.hidden = !on;
    if (!on) this.call.classList.remove('go');
    if (!on) this.coins.classList.remove('go');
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
  // coins won or lost on the lane
  bonus(amount) {
    const b = this.coins;
    b.textContent = (amount > 0 ? '+' : '−') + Math.abs(amount);
    b.className = amount > 0 ? '' : 'neg';
    void b.offsetWidth;
    b.classList.add('go');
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
