import '@fontsource/bowlby-one';
import '@fontsource-variable/outfit';
import './ui/style.css';
import { Stage } from './scene/stage.js';
import { Game } from './game.js';
import { Input } from './input.js';
import { Hud } from './ui/hud.js';
import { HostSession, ClientSession, LocalSession } from './net/session.js';
import { audio } from './audio/audio.js';
import { showSettings, showTitle, showSetup, showOnline, showOver, showPause, showNotice, newSetup, clearScreen } from './ui/menus.js';
import { showShop } from './ui/shop.js';
import { profile, dressSeats } from './profile.js';
import { MODES } from './core/rules/index.js';

async function boot() {
  // board numbers and the neon sign are drawn to canvas, so the font must be ready first
  await Promise.race([document.fonts.load('40px "Bowlby One"'), new Promise((r) => setTimeout(r, 2500))]);

  const canvas = document.querySelector('#c');
  const stage = new Stage(canvas);
  const hud = new Hud();
  const input = new Input(canvas);
  const game = new Game(stage, hud, input);
  const onCourse = (id) => game.state === 'idle' && game.preview(id);
  const onMode = (id) => game.state === 'idle' && stage.world.setTarget(MODES[id].target);
  let session = null; // the online room we are in, if any
  let menuOpen = false;

  const idle = () => {
    game.stop();
    stage.showGuide(false);
    stage.setBall(0, 0.1085, 1.6);
    stage.setSkin(profile.myBall());
    stage.showcase = null;
    stage.world.setTarget(null);
    menuOpen = false;
  };
  const leave = () => {
    session?.close();
    session = null;
    idle();
    title();
  };
  const title = () => {
    idle();
    showTitle(local, () => online(), () => showSettings(title), () => showShop(stage, title));
  };
  const play = (setup, s, g) => {
    menuOpen = false;
    clearScreen();
    game.begin(setup, s, g);
  };

  // ---- local ----
  const local = () => {
    const s = newSetup(false);
    const start = (setup) => {
      dressSeats(setup.players, () => true);
      play(setup, new LocalSession());
      game.onOver = (g) => showOver(g, [['MENU', title], ['AGAIN', () => start(setup), true]], game.earned);
    };
    showSetup({ s, onCourse, onMode, onStart: start, onBack: title });
  };

  // ---- online ----
  const online = (code = '', error = '') =>
    showOnline({
      code,
      error,
      onBack: title,
      onHost: async (name) => {
        const lobby = newSetup(true);
        lobby.players[0].name = name;
        try {
          session = await HostSession.create(lobby);
        } catch {
          return online('', 'OFFLINE');
        }
        hostLobby();
      },
      onJoin: async (c, name) => {
        try {
          session = await ClientSession.create(c, name, profile.myBall());
        } catch (e) {
          return online(c, ['FULL', 'PLAYING'].includes(e.message) ? e.message : 'NO ROOM');
        }
        const s = session;
        s.onEnd = () => {
          if (session !== s) return;
          session = null;
          idle();
          showNotice('HOST LEFT', title);
        };
        s.onLobby = (lobby) => {
          idle();
          showSetup({ s: lobby, role: 'client', code: s.code, me: s.me, onCourse, onMode, onBack: leave });
        };
        s.onStart = (setup, g) => {
          play(setup, s, g);
          game.onOver = (over) => showOver(over, [['LEAVE', leave]], game.earned);
        };
        if (s.lobby) s.onLobby(s.lobby);
      },
    });

  const hostLobby = () => {
    const s = session;
    const draw = () => {
      idle();
      showSetup({
        s: s.lobby,
        role: 'host',
        code: s.code,
        me: s.me,
        onChange: () => s._all({ t: 'lobby', lobby: s.lobby }),
        onCourse,
        onMode,
        onBack: leave,
        onStart: start,
      });
    };
    const start = (setup) => {
      s.onLobby = null; // nobody can join mid-match
      dressSeats(setup.players, (p) => p.owner === s.me);
      play(setup, s);
      s.started(game, setup);
      game.onOver = (g) =>
        showOver(
          g,
          [
            ['LOBBY', () => { s.onLobby = draw; s.toLobby(); }],
            ['AGAIN', () => start(JSON.parse(JSON.stringify({ ...setup, players: g.players }))), true],
          ],
          game.earned,
        );
    };
    s.onLobby = draw;
    draw();
  };

  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Escape' || game.state === 'idle' || game.state === 'over') return;
    const close = () => {
      menuOpen = game.paused = false;
      clearScreen();
    };
    if (menuOpen) return close();
    menuOpen = true;
    // an online match keeps running behind the menu
    game.paused = !session;
    audio.roll(0, null);
    const menu = () =>
      showPause([[session ? 'LEAVE' : 'QUIT', session ? leave : title], ['SOUND', () => showSettings(menu)], ['RESUME', close, true]], session ? session.code : 'PAUSED');
    menu();
  });

  document.addEventListener('click', (e) => e.target.closest('button') && audio.play('click'));
  profile.onTrophy = (t) => hud.gain(`${t.icon} ${t.name} +${t.coins}`, 'trophy');

  title();
  stage.cut();
  const join = new URLSearchParams(location.search).get('join');
  if (join) online(join.toUpperCase().slice(0, 4));

  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min(0.25, (now - last) / 1000); // slow machines keep real time instead of playing in slow motion
    last = now;
    if (game.state !== 'idle') stage.showcase = null;
    else {
      stage.tau += dt;
      if (stage.showcase) stage.showcaseShot(dt, stage.showcase === 'side');
      else stage.menuShot(stage.time);
    }
    game.update(dt);
    stage.render(dt, stage.showcase ? 7 : game.state === 'idle' ? 1.5 : game.state === 'roll' ? 6 : 5);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  if (import.meta.env.DEV) window.__bowlseye = { game, stage, session: () => session };
}

boot();
