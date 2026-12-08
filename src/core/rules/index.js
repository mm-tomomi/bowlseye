import x01 from './x01.js';
import cricket from './cricket.js';
import clock from './clock.js';
import shanghai from './shanghai.js';
import killer from './killer.js';
import halveit from './halveit.js';
import baseball from './baseball.js';
import cornhole from './cornhole.js';

export const MODES = { x01, cricket, clock, shanghai, killer, halveit, baseball, cornhole };
export const MODE_LIST = [x01, cricket, clock, shanghai, killer, halveit, baseball, cornhole];

export function defaultOptions(mode) {
  return Object.fromEntries(mode.options.map((o) => [o.key, o.default]));
}
