// Browser-local persistence behind a tiny interface, so a remote store can replace it later.
const KEY = 'bowlseye:v1';

const defaults = {
  profile: { name: 'PLAYER 1', coins: 0 },
  settings: { ambience: 0.6, sfx: 0.8, music: 0.35 },
  setup: null,
  playlist: '',
};

function read() {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    return { ...defaults };
  }
}

let data = read();

export const store = {
  get: (k) => data[k],
  set(k, v) {
    data = { ...data, [k]: v };
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch {
      /* private mode: keep in memory */
    }
  },
};
