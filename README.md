# Bowlseye

Bowling meets darts: roll down a regulation lane, hit the ramp, land on the board.

```
npm install
npm run dev      # play locally
npm test         # rules + board tests
npm run build    # static site in dist/
```

## Layout

- `src/core/` – pure game logic, no rendering: throw physics (`physics.js`), board scoring
  (`board.js`), dart rulesets (`rules/`), the match state machine (`match.js`) and the CPU's
  aim solver (`solver.js`). Deterministic and serialisable, so online play can replay throws.
- `src/scene/` – three.js alley, camera shots and procedural textures.
- `src/ui/` – menus and HUD.
- `src/net/session.js` – the seam where online rooms plug in.
- `src/store.js` – browser-local profile and settings.
- `src/balls.js`, `src/profile.js`, `src/rewards.js`, `src/core/items.js`, `src/ui/shop.js` –
  the shop: balls and their stats, the saved account, coin rewards and trophies, crate items,
  and the shop and designer screens.

## Hosting

Static only. On Cloudflare, connect the repo with build command `npm run build` and
production branch `main`; `wrangler.jsonc` serves `dist/`. Every push to `main` deploys.
