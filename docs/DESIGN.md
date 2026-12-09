# Design and architecture

Noxxaz is an isometric scrolling shooter in the tradition of the early
1980s fortress games: a fighter flies diagonally across floating
fortresses, and altitude matters as much as left and right. It has two
parts:

* a **Go server** (`cmd/noxxaz`, `internal/...`): one static binary that
  serves the web client (embedded), keeps the Top 10 tables and confines
  itself with Landlock, seccomp, and dropped capabilities;
* a **browser client** (`web/`): plain ES modules, no framework and no
  build step. A small isometric engine draws flat-shaded low-poly models
  on a Canvas 2D, and Web Audio synthesises the music and the sound
  effects.

```
 ┌───────────── browser ─────────────┐          ┌──────── noxxaz (Go) ─────────┐
 │ main.js  screens, loop, HUD       │  GET /   │ embedded web/ (gzip + ETag)  │
 │ game.js  simulation (no DOM)      │◄─────────┤ CSP and security headers     │
 │ world.js levels → boxes, entities │          │                              │
 │ render.js + iso.js + mesh/models  │  /api/*  │ config · round tokens        │
 │ audio.js + music.js  (Web Audio)  ├─────────►│ scores (HMAC, plausibility)  │
 │ input.js keys, pads, touch        │          │ data/scores.json, round.key  │
 │ settings.js (localStorage)        │          │ Landlock · seccomp · no caps │
 └───────────────────────────────────┘          └──────────────────────────────┘
```

* [Repository layout](#repository-layout)
* [Server](#server)
* [Client](#client)
* [World and coordinates](#world-and-coordinates)
* [The isometric projection](#the-isometric-projection)
* [Depth ordering](#depth-ordering)
* [Meshes and shading](#meshes-and-shading)
* [Reading altitude](#reading-altitude)
* [Simulation](#simulation)
* [Levels](#levels)
* [Rendering and effects](#rendering-and-effects)
* [Audio and music](#audio-and-music)
* [Input](#input)
* [Responsive layout](#responsive-layout)
* [Arcade launcher integration](#arcade-launcher-integration)
* [Tests](#tests)

## Repository layout

| Path | Contents |
|------|----------|
| `cmd/noxxaz` | `main`: configuration, start-up order, signals |
| `internal/config` | defaults, JSON file, environment, flags, validation |
| `internal/server` | HTTP handlers, static files, headers, TLS, rate limit |
| `internal/scores` | Top 10 store, round tokens, plausibility checks |
| `internal/harden` | Landlock, seccomp, capabilities, rlimits, user switch |
| `web/` | the client (embedded into the binary by `web/embed.go`) |
| `test/web` | Node tests for the game logic, level layout, depth sort and music |
| `configs/` | example configuration files |
| `deploy/` | systemd units, SELinux and AppArmor policies, arcade catalog entry and cover |
| `scripts/` | certificates (self-signed, Let's Encrypt), install, arcade |
| `docs/` | this documentation and screenshots |

## Server

### Start-up order

The order matters for security: everything that needs privileges or wide
file system access happens first, then the process locks itself down,
then it starts serving.

1. **Configuration.** Defaults, then the JSON file (`-config` or
   `NOXXAZ_CONFIG`), then `NOXXAZ_*` environment variables, then command line
   flags. Unknown JSON fields are errors, so typos do not go unnoticed.
   Relative paths in the file are resolved against the file's directory.
2. **Score store.** Opens (or creates) `scores.json` and the HMAC key
   `round.key` in the data directory.
3. **TLS.** Loads and checks the certificate, if configured.
4. **Listeners.** Opens the main socket and, optionally, the plain HTTP
   redirect socket. Ports below 1024 need `CAP_NET_BIND_SERVICE` only for
   this step.
5. **Hardening** (`internal/harden`). Applied to every thread of the Go
   runtime (`syscall.AllThreadsSyscall`), see [SECURITY.md](SECURITY.md).
6. **Serve** until SIGINT/SIGTERM, then shut down gracefully
   (`shutdownTimeout`). SIGHUP reloads the certificate.

### HTTP

* `net/http` with the Go 1.22 method-aware `ServeMux`; no third-party web
  framework. The only dependency is `golang.org/x/sys`.
* Strict timeouts (`readTimeout`, `writeTimeout`, `idleTimeout`) and a
  header size limit protect against slow-loris clients.
* **Static files** are embedded with `go:embed`. At start-up every asset is
  gzip-compressed once in memory and gets a strong ETag, so requests cost a
  map lookup. Fonts are cached for a week; everything else is `no-cache`
  and revalidated by ETag (a 304 costs one round trip), so a new version
  is picked up at once. `-static-dir` serves a
  directory from disk instead, for development.
* **Security headers** on every response: a strict Content Security Policy
  (no inline script or style, `connect-src 'self'`, `object-src 'none'`,
  `base-uri 'none'`, configurable `frame-ancestors`), `X-Content-Type-Options`,
  `Referrer-Policy: no-referrer`, `Cross-Origin-Resource-Policy`,
  `Permissions-Policy`, `X-Frame-Options` (unless frame ancestors are
  configured) and HSTS over HTTPS.
* **TLS**: TLS 1.2 or newer, modern AEAD cipher suites, X25519MLKEM768 (post-quantum hybrid), X25519
  and P-256 key exchange. The
  certificate lives in a `CertHolder` used by `GetCertificate`; it is
  reloaded on SIGHUP and when the files' modification time changes
  (`tls.reloadInterval`). A broken new certificate is logged and the old one
  keeps working.
* **Redirect listener** (`tls.redirectPort`): answers
  `/.well-known/acme-challenge/` from `tls.acmeWebroot` (for certbot's webroot
  mode) and redirects everything else to HTTPS (301).

### API

| Method and path | Purpose |
|-----------------|---------|
| `GET /healthz` | liveness probe, `ok` |
| `GET /api/config` | game options for the client (title, defaults, levels, version) |
| `GET /api/scores?difficulty=D&limit=N` | one Top list; `difficulty=all` merges all six |
| `GET /api/scores/tables` | all lists at once |
| `POST /api/round` | starts a round, returns a single-use token |
| `POST /api/scores` | submits a finished round |

Details and examples are in [USAGE.md](USAGE.md#http-api).

### High scores and cheating

A browser game cannot prove a score is honest: the player controls the
client. The server therefore aims to make casual cheating (editing a request
in the developer tools, replaying requests, scripting thousands of
submissions) pointless while keeping the format simple.

* `POST /api/round` returns a token: `base64(difficulty, level, issue time,
  random nonce) + HMAC-SHA256` with a key that never leaves the data
  directory. It is not stored server-side.
* `POST /api/scores` must present a valid, unexpired token (`maxRound`) for
  the same difficulty. Every nonce is accepted once (the store remembers
  the nonces of live tokens), so a submission cannot be replayed.
* Plausibility: the round must have lasted at least `minRound`, the score
  must be below `5000 + pointsPerSecond × duration`, and the level, kill
  count and accuracy must be in range.
* Names are normalised (spaces trimmed and collapsed) and must be 1–16
  letters, digits, spaces, `-`, `_` or `.`; anything else is rejected.
* Writes need `Content-Type: application/json`, a same-origin `Origin` /
  `Sec-Fetch-Site`, a body under 4 KiB, and they are rate limited per client
  address (token bucket; `X-Forwarded-For` is only trusted from
  `trustedProxies`).
* The store keeps the top `perTable` entries per difficulty and writes
  `scores.json` atomically (temporary file, fsync, rename), so a crash never
  leaves a half-written file.

## Client

The client is about 185 KB of plain JavaScript, CSS and HTML (60 KB
gzipped) plus the bundled fonts. It loads no third-party code, no images
(except the favicon) and no audio files: models, skies, music and sounds
are all generated.

| Module | Responsibility |
|--------|----------------|
| `main.js` | controller: boot, screens (title, levels, Top 10, settings, help, pause, game over), main loop, HUD and altimeter, event → sound/effect mapping, attract mode, menu navigation |
| `game.js` | the simulation: ship, shots, enemies and their AI, bosses, collisions, fuel, checkpoints, scoring, the autopilot; emits events and never touches the DOM |
| `world.js` | turns a level description into floors, solid boxes, force fields, entities, decals and altitude hints |
| `levels.js` | six worlds (palettes, music, chunk weights) and 24 levels |
| `iso.js` | the isometric projection and the depth sort |
| `mesh.js` | mesh builder (boxes, cylinders, lofts, icosahedra), flat shading, mesh drawing |
| `models.js` | the ship, enemies, buildings and colossus as meshes |
| `render.js` | everything in the canvas: background, floors, sorted scene, shadows, overlays, particles |
| `difficulty.js` | the six difficulty settings |
| `themes.js` | global themes and ship colours |
| `audio.js` | Web Audio engine and synthesised sound effects |
| `music.js` | procedural composer and look-ahead sequencer |
| `input.js` | remappable keyboard, gamepads, touch stick and fire button |
| `settings.js` | settings and progress in `localStorage` |
| `api.js` | the JSON API client |
| `arcade.js` | detection of and exit to the arcade launcher |
| `rng.js` | seeded random numbers (mulberry32): levels and tunes are the same every time |

The main loop runs on `requestAnimationFrame`. The simulation advances in
fixed steps of 1/120 s (frame time capped at 100 ms, so a stalled tab does
not fast-forward); rendering then reads the state directly. The game
pushes events (`shot`, `hit`, `explode`, `die`, `fuel`, `lowfuel`,
`boss`, `bosshit`, `clear`, `gameover`, …) into a queue that `main.js`
drains once per frame and turns into sounds, rumble, particles, banners
and HUD updates. Because `game.js` knows nothing about the browser, the
Node tests run it headless, and the title screen's attract mode is just a
game flown by the autopilot.

## World and coordinates

The world is a long strip:

* **x** is lateral, 0 to `W` = 12 (the width of a fortress deck);
* **y** is the flight direction; the camera (`camY`) scrolls along it;
* **z** is altitude, 0 (the deck) to `ZMAX` = 8. Fortress walls are
  `WALL_H` = 8.7 high, so nothing flies over them: you go through a gap.

Everything that collides or is drawn in the scene is an axis-aligned box
`{x0, x1, y0, y1, z0, z1}`: wall segments, pillars, force fields,
enemies, the ship, shots. That keeps collisions simple (box against box,
with swept tests for fast shots) and gives the depth sort what it needs.
Solids are bucketed by y so a lookup only checks the few boxes near a
point.

## The isometric projection

A world point maps to the screen as

```
sx = ax + S · (Lx·x + Fx·(y − camY))
sy = ay + S · (Ly·x + Fy·(y − camY) − Zh·z)
```

with the lateral axis L pointing down-right, the forward axis F up-right
and z straight up. On a wide screen the angles approach the classic 2:1
isometric look (F 30° above the horizontal, L 28° below). On tall screens
F turns steeper (up to 62°) and L flatter, so a portrait phone still sees
far enough down the course. `View.resize` then picks the scale `S` and the
origin so that the deck, a margin, the full flying height and a distance
ahead that also depends on the aspect ratio fit the viewport. There is no
perspective: parallel lines stay parallel and sizes do not change with
distance, which is what makes altitude hard to read (and why the game
draws help for it, below).

## Depth ordering

This is the tricky part of any isometric game with height. A z-buffer is
not available on a Canvas 2D, and sorting by a single key (for example
`x − y + z`) fails as soon as objects of different sizes overlap: a long
wall and a small ship next to it, or a ship above a wall's top edge.

Noxxaz draws the floor first (it is always behind everything) and then
sorts the scene's boxes with a **pairwise "is behind" relation and a
topological sort** (`iso.js`):

1. Every item has its world box and its screen rectangle (`View.rect`,
   the bounding box of the projected corners).
2. Only items whose screen rectangles **overlap** can hide each other, so
   only those pairs are compared. With a few hundred items on screen this
   is cheap.
3. For an overlapping pair, `behind(a, b)` tests the three axes in turn.
   If the boxes are separated along x, the one with the smaller x is
   behind (the viewer looks from +x). Separated along y, the one farther
   ahead is behind. Separated along z, the lower one is behind. Boxes do
   not overlap in all three axes unless they intersect; then the centres
   are compared along the view vector (+x, −y, +z).
4. Each "a is behind b" becomes an edge, and a depth-first topological
   sort emits the items back to front. Items are pre-sorted by the rough
   key first, so the result is stable from frame to frame, and the rare
   cycle (three long boxes overlapping each other like a pinwheel) is
   broken at the item reached first instead of flickering.

Large structures are split into boxes that keep this correct: a wall with
a gap is a wall below and a wall above the gap, a maze is a set of short
walls, and the colossus is one box covering its whole body. Shadows,
floor decals and the aim line are drawn in passes that do not take part
in the sort: shadows right after the floor, the aim line and lock
brackets after the scene.

## Meshes and shading

Models are built in code (`mesh.js`, `models.js`) from boxes, cylinders,
lofted cross-sections and icosahedra. Every face gets a normal (Newell's
method) and a colour role (hull, glass, metal, engine, enemy, …) that the
current palette resolves to a colour. Drawing a mesh:

1. rotate (yaw, pitch, roll) and scale the vertices, translate them to
   the object's position and project them;
2. drop faces turned away from the viewer (back-face culling against the
   view vector);
3. sort the remaining faces of that one mesh by depth (painter's
   algorithm is enough within a convex-ish model);
4. fill each face with its colour shaded by a fixed light
   (`ambient + diffuse · max(0, n·L)`), cached per colour and intensity.

Hits flash a model white for a moment; the ship's engine flames, glows
and the force fields' lightning are drawn as additive sprites.

## Reading altitude

Isometric games are notoriously hard to read in height. Noxxaz combines
several cues:

* **Ground shadow** straight below the ship and every flying object,
  drawn on the deck (or not at all over open space).
* **Altitude post**: a dashed line from the ship down to its shadow.
* **Altimeter**: a vertical gauge with the ship's height. The next wall
  or field's openings are projected onto it as windows (`hints` from
  `world.js`), so the player sees whether the current height will pass.
* **Aim line** with an impact marker and lock brackets: the shot travels
  straight ahead at the ship's height, and the marker lands on whatever
  it will hit.
* Walls have lit edges and panel lines so their top height reads clearly,
  and the camera never rotates.

## Simulation

`game.js` holds the whole game state. One step:

1. **Ship**: speed eases to the level's cruise speed; the input sets the
   lateral and vertical velocity, with smoothing, bank and pitch for the
   look. The ship stays within the deck and `[0.3, ZMAX]`.
2. **Shots** move with a swept test against solids, fields, entities and
   the colossus's core, so fast shots never tunnel through thin walls.
3. **Entities** update by type: turrets track and lead the ship; silos
   launch missiles that climb; fighters fly formations; drones home in;
   mines drift; asteroids tumble; radar dishes spin; the colossus walks
   along with the camera, fires spreads and homing missiles and only
   takes damage in its core. Dead dynamic entities are pruned
   periodically.
4. **Enemy bullets** move and hit the ship's box.
5. **Collisions** of the ship with solids, live fields and entities cost a
   ship. The ship respawns at the last checkpoint, lined up with the
   opening of the next obstacle, and is a blinking ghost for 2.6 s: nothing
   hits it, and it does not turn solid again while inside a wall or field.
   That rules out chains of deaths right after a crash.
6. **Fuel** drains (slower in boss fights); fuel tanks refill it.
7. **Scoring**, extra ships, level clear and game over.

`computeAim` casts the line of fire once a frame for the overlays and the
autopilot. `pilot()` is the autopilot used by the attract mode and the
tests: it aims for the window of the current and next obstacle and
fires at what is in line.

## Levels

`levels.js` describes 24 levels in six worlds. A level is a **plan**:
fortress (`F`), open space (`S`) and boss (`B`) segments with lengths that
grow with the world. `world.js` fills each fortress segment with
**chunks** chosen by the world's weights from a seeded generator: open
decks with turrets and tanks, walls with gaps, low walls, fences with
optional field generators, fuel depots, silo fields, airfields, radar
stations, mazes and pillar forests. Space segments get squadrons, mine
fields, asteroid belts and drone swarms. Difficulty scales gap sizes,
enemy density, armour, fire rates and speeds. The checks in the tests
make sure every wall and field leaves a window the ship fits through on
every difficulty.

Checkpoints are placed at segment starts and periodically within
segments; the boss arena stops the scroll (`bossStop`) until the colossus
falls.

## Rendering and effects

`render.js` draws one frame:

1. **Background**: a vertical gradient sky, two nebulae and a planet with
   rings (cached to an off-screen canvas per world), three parallax star
   layers and twinkles.
2. **Floors**: the fortress deck as a slab with side faces, tiles, vents,
   seams, running lights, decals (runway marks, hazard stripes, landing
   pads, boss arenas) and scorch marks. Over open space, a faint grid
   helps reading motion.
3. **Shadows** of the ship and flying entities.
4. **The sorted scene**: walls with panel lines, trim, hazard stripes and
   lights; fields as animated lightning between their pylons; entities
   and the colossus as meshes; the ship with engine flames; shots and
   bullets as glowing streaks.
5. **Overlays**: aim line, impact marker, lock brackets.
6. **Particles** (`FX`): sparks, glows, smoke, debris, shock rings,
   floating score text, with additive blending.

Quality settings (low, medium, high) cap the device pixel ratio at 1,
1.5 and 2. *Auto* lowers the resolution when frames take too long and
raises it again when there is headroom.

## Audio and music

`audio.js` synthesises every sound effect with oscillators, noise buffers,
filters and envelopes: lasers, enemy fire, explosions of several sizes,
the fuel pickup, the low-fuel alarm, force field zaps, the boss alarm,
extra ship, level clear, menu clicks. Effects are panned by the source's
lateral position.

`music.js` composes a tune for every level from the level's seed and the
world's root note, mode (minor, dorian, phrygian, harmonic minor), tempo,
lead sound and flavour: a chord progression, a bass line, an arpeggio and
a lead melody, plus drum patterns. A look-ahead scheduler (25 ms timer,
140 ms horizon) plays it with sample-accurate timing. The **intensity**
follows the action: sparse on the title screen, fuller over the
fortress, driving in open space, and with a kick on every beat and the lead
throughout in the boss fight.

## Input

`input.js` merges three sources into one `{x, z, fire}` state:

* **Keyboard** with remappable bindings (two keys per action); bindings
  are matched on `KeyboardEvent.code`, so they follow the physical key on
  any layout.
* **Gamepads** through the Gamepad API (standard mapping): stick and
  D-pad steer, A, X, RB and RT fire, Start pauses, Y toggles the music;
  menus navigate with the D-pad, A and B. Hits and deaths rumble the pad.
* **Touch**: a floating virtual stick on the left half of the screen and a
  fire button on the right, shown automatically on touch devices.

## Responsive layout

The canvas fills the window; its backing store follows the device pixel
ratio (capped by the quality setting). The HUD, menus and touch controls
are HTML over the canvas, sized from a unit `--u` derived from the
viewport (`clamp()` on `vmin`), so they scale from a phone to a TV.
Media queries rearrange the HUD for portrait phones, and screens 2200
pixels and wider (TVs) get a larger unit for couch distance. The focused
menu item glows, so the menus are usable with a gamepad alone. The projection itself adapts to the aspect ratio
(see above). Safe-area insets keep the HUD clear of notches.

## Arcade launcher integration

Noxxaz runs standalone, and it fits
[arcadelauncher](https://github.com/rom/arcadelauncher) without changes:

* **Start**: the launcher starts the binary with `-listen`, `-port` and
  `-data-dir` (see `deploy/arcade/catalog-entry.json`) and waits for
  `/healthz`.
* **In the frame**: `arcade.js` detects the frame (or `?arcade` in the
  URL) and adds a **Back to arcade** entry to the title, pause and game
  over screens. The game reads gamepads itself (`nativeGamepad`).
* **Exit**: *Back to arcade* posts `{source: 'arcade-bridge', type:
  'exit'}` to the launcher's origin, the same message the launcher's
  bridge script sends when the player holds Esc. Opened in its own tab, it
  goes back in the history instead.
* **Scores**: `GET /api/scores?difficulty=all` feeds the Hall of Fame;
  the bridge sees each `POST /api/scores` and refreshes it at once.

See [ARCADE.md](ARCADE.md) for setting it up.

## Tests

* `go test ./...`: configuration precedence and validation, score store,
  tokens and plausibility, HTTP handlers and headers, and the sandbox (in
  a child process).
* `node --test test/web/*.test.mjs`: the game logic headless: 24 levels
  and six difficulties exist; levels are deterministic; every wall and
  field leaves a window the ship fits through; the autopilot finishes
  early levels; walls, fuel and the boss core behave; extra ships; scores
  stay within the server's plausibility bound; the depth sort orders
  boxes correctly; the projection keeps the deck on screen from phones
  to TVs; every level has its own tune.

`make test` runs `gofmt`, `go vet` and both suites.
