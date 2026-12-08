import '@fontsource/bowlby-one';
import '@fontsource-variable/outfit';
import './ui/style.css';
import { Stage } from './scene/stage.js';
import { Game } from './game.js';
import { Input } from './input.js';
import { Hud } from './ui/hud.js';
import { showTitle, showSetup, showOver, showPause, clearScreen } from './ui/menus.js';

async function boot() {
  // board numbers and the neon sign are drawn to canvas, so the font must be ready first
  await Promise.race([document.fonts.load('40px "Bowlby One"'), new Promise((r) => setTimeout(r, 2500))]);

  const canvas = document.querySelector('#c');
  const stage = new Stage(canvas);
  const hud = new Hud();
  const input = new Input(canvas);
  const game = new Game(stage, hud, input);
  let lastSetup = null;

  const title = () => {
    game.stop();
    stage.showGuide(false);
    stage.setBall(0, 0.1085, 1.6);
    showTitle(() => showSetup(start, title));
  };
  const start = (setup) => {
    lastSetup = setup;
    clearScreen();
    game.begin(setup);
  };
  game.onOver = (g) => showOver(g, () => start(lastSetup), title);

  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Escape' || game.state === 'idle' || game.state === 'over') return;
    if (game.paused) {
      game.paused = false;
      clearScreen();
    } else {
      game.paused = true;
      showPause(
        () => {
          game.paused = false;
          clearScreen();
        },
        title,
      );
    }
  });

  title();
  stage.cut();

  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (game.state === 'idle') stage.menuShot(stage.time);
    game.update(dt);
    stage.render(dt, game.state === 'idle' ? 1.5 : game.state === 'roll' ? 6 : 5);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  if (import.meta.env.DEV) window.__bowlseye = { game, stage };
}

boot();
