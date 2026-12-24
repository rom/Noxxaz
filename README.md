# Noxxaz

An isometric scrolling shooter in the tradition of the classic fortress
raids of the early 1980s. Fly diagonally across floating fortresses,
thread gaps in walls and force fields **by altitude**, shoot fuel tanks to
stay in the air, duel fighter squadrons in open space and topple a giant
colossus at the end of every world.

The game runs in any modern browser, on a phone, a tablet, a desktop or a
TV. One static, hardened **Go** binary serves it and keeps the Top 10.

![Ember Foundry](docs/images/fortress.jpg)

| | |
|---|---|
| ![Title screen with attract mode](docs/images/title.jpg) | ![The Glacier King](docs/images/boss.jpg) |
| *Title screen, with a demo flight behind it* | *A colossus ends every world: hit its glowing core* |
| ![Open space](docs/images/space.jpg) | ![Level select](docs/images/levels.jpg) |
| *Open space between the fortresses* | *24 levels in six worlds* |
| ![Settings](docs/images/settings.jpg) | <img src="docs/images/phone.jpg" alt="Phone, portrait, with touch controls" height="300"> |
| *Remappable keys, themes, ship colours, quality* | *Phones: virtual stick and fire button* |

## Features

* **Isometric 3D with real depth ordering**: flat-shaded low-poly models
  on Canvas 2D, sorted with a pairwise "is behind" test and a topological
  sort, so a ship above a wall, beside it or under a force field is always
  drawn right. The projection adapts to the screen's shape.
* **Altitude you can read**: ground shadows, an altitude post, an
  altimeter that shows the openings of the next wall, and an aim line that
  marks what your shots will hit.
* **24 levels in six worlds** (Iron Citadel, Ember Foundry, Glacier
  Bastion, Verdant Hive, Neon Grid, Void Throne), each with its own
  palette, structures and enemy mix, and **its own procedurally composed
  music** that follows the action. Six bosses.
* **Enemies**: turrets that lead their shots, missile silos, radar dishes,
  field generators, fighters in formation, homing drones, mines, asteroids
  and the colossi with spreads and homing missiles.
* **Six difficulties**: Super Easy, Easy, Normal, Hard, Super Hard,
  Insane, each with its own **Top 10**.
* **Effects**: explosions with debris, sparks, smoke and shock rings,
  force field lightning, engine flames, hit flashes, screen shake, parallax
  star fields, nebulae and ringed planets.
* **Synthesised sound**: lasers, explosions, alarms, pickups, panned by
  position. No audio files.
* **Settings**: remappable keys (two per action), invert climb, autofire,
  gamepads with rumble, touch controls, eight themes, six ship colours,
  quality presets with automatic resolution scaling, volumes.
* **English and Swedish**: follows the browser, or pick a flag in the top
  right corner.
* **Responsive**: phones and tablets in landscape or portrait, desktops,
  and large TV screens; notch-safe; installable as a web app.
* **Go server**: one static binary with the client embedded; configure it
  with flags, `NOXXAZ_*` environment variables or a JSON file (port, TLS,
  data directory, defaults, limits and more).
* **Hardened**: Landlock, seccomp, dropped capabilities, `no_new_privs`,
  rlimits, a locked-down systemd unit, SELinux and AppArmor policies,
  strict CSP, signed round tokens and plausibility checks for scores.
* **TLS**: scripts for self-signed and Let's Encrypt certificates, hot
  reload, HTTP→HTTPS redirect with ACME webroot.
* **Arcade ready**: drops straight into
  [arcadelauncher](https://github.com/rom/arcadelauncher), starts on
  demand and exits back to the lobby.

## Quick start

Needs Go 1.24+ and `make`.

```bash
make build
./bin/noxxaz
```

Then open <http://localhost:8080>. Other ports and options:

```bash
./bin/noxxaz -port 9000
./bin/noxxaz -h
```

HTTPS with a self-signed certificate:

```bash
scripts/gen-selfsigned.sh -o certs localhost
./bin/noxxaz -port 8443 -tls-cert certs/fullchain.pem -tls-key certs/privkey.pem
```

Install as a hardened systemd service (as root):

```bash
make build && sudo scripts/install.sh -c -e
```

## How to play

| | Keyboard | Gamepad | Touch |
|---|---|---|---|
| Steer | ← → or A D | left stick, D-pad | virtual stick |
| Climb / dive | ↑ ↓ or W S | left stick, D-pad | virtual stick |
| Fire | Space or J | A, X, RB, RT | FIRE button |
| Pause | P or Esc | Start | ❚❚ |
| Music | M | Y | ♪ |

Fly through the openings in walls and force fields: the altimeter on the
left shows where they are. Shoot fuel tanks before the fuel runs out, and
hit the colossus in its glowing core. Full rules, scoring and the level
list are in [docs/USAGE.md](docs/USAGE.md).

## Documentation

* [docs/USAGE.md](docs/USAGE.md): playing, controls, settings, every
  configuration option, the HTTP API
* [docs/INSTALL.md](docs/INSTALL.md): building, systemd, TLS certificates
  (self-signed and Let's Encrypt), reverse proxies, SELinux and AppArmor
* [docs/DESIGN.md](docs/DESIGN.md): architecture, the isometric
  projection and depth ordering, simulation, rendering, audio and music
* [docs/SECURITY.md](docs/SECURITY.md): the hardening layers in detail
* [docs/ARCADE.md](docs/ARCADE.md): running Noxxaz in the arcade launcher

## Development

```bash
make dev    # serve web/ from disk, all levels unlocked, debug log
make test   # gofmt, go vet, Go tests, Node tests for the game logic
make help   # all targets
```

Add `?debug` to the URL to get the game object as `window.nox` in the
browser console.

## Licence

GPL-3.0, see [LICENSE](LICENSE). The bundled fonts (Orbitron, Inter) are
under the SIL Open Font License; see `web/fonts/`.
