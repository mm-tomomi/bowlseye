// Message pipes for a room. A link is { send(obj), onData, onClose, close() }.
//
// 'peer'  - WebRTC data channels through the public PeerJS broker (what players use)
// 'local' - BroadcastChannel between tabs of one browser (tests and offline development)
const PREFIX = 'bowlseye-v1-';
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export const kind = () => (new URLSearchParams(location.search).get('net') === 'local' ? 'local' : 'peer');
export const randomCode = () => Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');

function link() {
  return { send() {}, close() {}, onData: null, onClose: null, closed: false };
}

// ---- PeerJS ----
async function peerHost(onLink) {
  const { Peer } = await import('peerjs');
  for (let tries = 0; tries < 5; tries++) {
    const code = randomCode();
    const peer = new Peer(PREFIX + code);
    const ok = await new Promise((res, rej) => {
      peer.once('open', () => res(true));
      peer.once('error', (e) => (e.type === 'unavailable-id' ? res(false) : rej(e)));
    });
    if (!ok) {
      peer.destroy();
      continue;
    }
    peer.on('connection', (c) => c.on('open', () => onLink(wrap(c))));
    peer.on('disconnected', () => peer.reconnect());
    return { code, close: () => peer.destroy() };
  }
  throw new Error('no code');
}

async function peerJoin(code) {
  const { Peer } = await import('peerjs');
  const peer = new Peer();
  return new Promise((res, rej) => {
    const fail = (e) => {
      peer.destroy();
      rej(e);
    };
    const timer = setTimeout(() => fail(new Error('timeout')), 12000);
    peer.once('error', fail);
    peer.once('open', () => {
      const c = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
      c.once('open', () => {
        clearTimeout(timer);
        const l = wrap(c);
        const close = l.close;
        l.close = () => {
          close();
          peer.destroy();
        };
        res(l);
      });
    });
  });
}

function wrap(c) {
  const l = link();
  l.send = (m) => c.open && c.send(m);
  l.close = () => c.close();
  c.on('data', (m) => l.onData?.(m));
  const end = () => {
    if (l.closed) return;
    l.closed = true;
    l.onClose?.();
  };
  c.on('close', end);
  c.on('error', end);
  return l;
}

// ---- BroadcastChannel ----
function localHost(onLink) {
  const code = randomCode();
  const ch = new BroadcastChannel(PREFIX + code);
  const links = new Map();
  ch.onmessage = ({ data: m }) => {
    if (m.to !== 'host') return;
    if (m.k === 'hello') {
      const l = link();
      l.send = (d) => ch.postMessage({ to: m.from, k: 'data', d });
      l.close = () => {
        ch.postMessage({ to: m.from, k: 'bye' });
        links.delete(m.from);
      };
      links.set(m.from, l);
      ch.postMessage({ to: m.from, k: 'hello' });
      onLink(l);
    } else if (m.k === 'data') links.get(m.from)?.onData?.(m.d);
    else if (m.k === 'bye') {
      links.get(m.from)?.onClose?.();
      links.delete(m.from);
    }
  };
  return {
    code,
    close() {
      links.forEach((l) => l.close());
      ch.close();
    },
  };
}

function localJoin(code) {
  const ch = new BroadcastChannel(PREFIX + code);
  const me = Math.random().toString(36).slice(2);
  const l = link();
  l.send = (d) => ch.postMessage({ to: 'host', from: me, k: 'data', d });
  l.close = () => {
    if (l.closed) return;
    l.closed = true;
    ch.postMessage({ to: 'host', from: me, k: 'bye' });
    ch.close();
  };
  window.addEventListener('pagehide', () => l.close());
  return new Promise((res, rej) => {
    const timer = setTimeout(() => rej(new Error('timeout')), 1500);
    ch.onmessage = ({ data: m }) => {
      if (m.to !== me) return;
      if (m.k === 'hello') {
        clearTimeout(timer);
        res(l);
      } else if (m.k === 'data') l.onData?.(m.d);
      else if (m.k === 'bye') l.onClose?.();
    };
    ch.postMessage({ to: 'host', from: me, k: 'hello' });
  });
}

export const openRoom = (onLink) => (kind() === 'local' ? localHost(onLink) : peerHost(onLink));
export const joinRoom = (code) => (kind() === 'local' ? localJoin(code) : peerJoin(code));
