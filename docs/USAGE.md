# Usage

* [Playing](#playing)
* [Running the server](#running-the-server)
* [Configuration](#configuration)
* [HTTP API](#http-api)
* [Logs and signals](#logs-and-signals)

## Playing

Open the server's address in a browser (`http://localhost:8080` with the
defaults). Pick a difficulty on the title screen and press **Play**, or
choose any unlocked level under **Levels**.

![Flying through the Ember Foundry](images/fortress.jpg)

You fly a fighter diagonally across floating fortresses, seen in an
isometric projection. The course scrolls on its own; you steer left and
right and **climb or dive**. Altitude is what the game is about: walls,
force fields and gun fire all come at particular heights, and a flat
screen hides how high anything is. These help you read it:

* **The altimeter** (left edge) shows your height. When a wall or force
  field is coming, its openings are drawn on the altimeter as bright
  windows: line your marker up with one.
* **The shadow** under the ship sits on the floor straight below you, and
  the dashed **altitude post** joins the two. Where the shadow is, is where
  you are over the ground.
* **The aim line** shows where your shots will go; it ends in an **X** on
  whatever they would hit, and **lock brackets** close around a target in
  the line of fire. A red X means a wall is in the way.

Each level has three or four parts:

1. **Fortress**: walls with gaps at different heights, electric fields
   between pylons, pillars, mazes, turret nests, missile silos, radar dishes,
   parked planes and fuel depots. Flying into a wall or a field costs a
   ship.
2. **Open space**: no floor, no walls. Fighter squadrons, homing drones,
   drifting mines and asteroids at every height.
3. **Fortress** again, harder.
4. On every fourth level, a **colossus**: a giant robot that blocks the
   way, fires spreads and homing missiles, and can be hurt only in its
   glowing core. The fight ends when it falls.

![The Glacier King](images/boss.jpg)

**Fuel** drains all the time. Shoot the striped **fuel tanks** to refill
(+32). The fuel gauge flashes and an alarm plays when it runs low; at
empty the ship falls out of the sky. The drain slows during a boss fight.

Losing a ship puts you back at the last checkpoint, lined up with the
opening of the next wall. For the next 2.6 seconds the ship blinks and
nothing can hurt it, not even walls and fields: use the time to get your
bearings. When the last ship is gone the game is over and your
score goes to the Top 10 if it is good enough. Clear level 24 to win.

![Open space](images/space.jpg)

### Scoring

| Target | Points |
|--------|-------:|
| mine, missile, silo | 100–150 |
| asteroid, homing missile | 150 |
| turret | 200 |
| fuel tank, drone | 300 |
| fighter | 400 |
| parked plane | 500 |
| field generator (also switches its field off) | 800 |
| radar dish | 1000 |
| colossus | 10000 |
| level clear | 1000 + 250 × level + 20 × fuel left |
| perfect level (no ship lost) | +2500 |

Every value is multiplied by the difficulty's score factor. An extra ship
is awarded every 30000 + 10000 × score factor points: every 35000 at super
easy, 40000 at normal, 60000 at insane.

### Difficulties

| | Speed | Enemy fire | Enemy armour | Fuel drain | Wall gaps | Ships | Score |
|---|---:|---:|---:|---:|---:|---:|---:|
| Super Easy | 78 % | 35 % | 70 % | 45 % | 150 % | +2 | ×0.5 |
| Easy | 88 % | 60 % | 85 % | 70 % | 125 % | +1 | ×0.75 |
| Normal | 100 % | 100 % | 100 % | 100 % | 100 % | 0 | ×1 |
| Hard | 112 % | 135 % | 120 % | 120 % | 90 % | 0 | ×1.5 |
| Super Hard | 124 % | 175 % | 145 % | 140 % | 82 % | −1 | ×2 |
| Insane | 138 % | 230 % | 180 % | 165 % | 74 % | −2 | ×3 |

Ships are added to `startLives` (default 3; at least 1). Enemy aim, bullet
speed, density and boss armour scale the same way. Each difficulty has its
own Top 10.

### Levels

24 levels in six worlds of four. Each world has its own palette, floor,
walls, music key and tempo, and ends with a colossus.

| World | Levels | Colossus | Novelty |
|-------|--------|----------|---------|
| Iron Citadel | 1–4 | Iron Colossus | walls, turrets, force fields |
| Ember Foundry | 5–8 | Molten Warden | missile silos, field generators |
| Glacier Bastion | 9–12 | Glacier King | stacked fences, pillar forests |
| Verdant Hive | 13–16 | Hive Mother | homing drones, mazes, mines |
| Neon Grid | 17–20 | Grid Tyrant | fighter formations, everything faster |
| Void Throne | 21–24 | Noxxaz Colossus | all of it, little fuel |

Levels are generated from a fixed seed, so a level is the same every
time you play it. Reaching a level unlocks it in the **Levels** screen
(stored in the browser); the server's `unlockAll` opens all of them.

![Level select](images/levels.jpg)

### Controls

| Action | Keyboard | Gamepad | Touch |
|--------|----------|---------|-------|
| steer left / right | ← → or A D | left stick, D-pad | left stick |
| climb / dive | ↑ ↓ or W S | left stick, D-pad | left stick |
| fire | Space or J | A, X, RB, RT | FIRE button |
| pause | P or Esc | Start | ❚❚ button |
| music on/off | M | Y | ♪ button |

Up climbs by default; *Invert climb* in the settings flips it. Hold fire
for continuous shots, or turn on *Autofire*. Menus work with the arrow keys
and Enter, the gamepad (D-pad, A, B) or touch. Gamepads rumble on hits.

On phones and tablets the touch controls appear automatically: a virtual
stick on the left half of the screen and a fire button on the right.

![Phone layout](images/phone.jpg)

### Top 10

Each difficulty has its own table, kept by the server. When a game ends
with a score that makes the table, you are asked for a name (remembered for
next time). The Top 10 screen has a tab per difficulty.

### Settings

Settings are stored in the browser (`localStorage`), per device.

* **Controls**: key bindings (two keys per action; click a key and press
  the new one, *Reset keys* restores the defaults), invert climb,
  autofire, touch controls (auto, on, off).
* **Display**: theme (*World colours* uses each world's palette;
  *Classic arcade*, *Neon night*, *Outrun sunset*, *Arctic*, *Crimson*,
  *Monochrome* and *High contrast* restyle every world), ship colour,
  graphics quality (auto, low, medium, high), aim line, altitude post,
  space grid, screen shake, HUD size.
* **Audio**: music, sound effects, music and effects volume.

![Settings](images/settings.jpg)

The server sets the starting values (`defaultDifficulty`, `defaultTheme`,
`quality`, `music`, `sounds`); players can change them.

## Running the server

```bash
make build                 # → bin/noxxaz (static, client embedded)
./bin/noxxaz                # http://localhost:8080/
./bin/noxxaz -port 9000     # another port
./bin/noxxaz -h             # every option
```

The binary has no run-time dependencies: copy it anywhere and run it. It
creates its data directory (`./data` by default) for the high scores.

Common setups:

```bash
# HTTPS on 8443 with a self-signed certificate
scripts/gen-selfsigned.sh -o certs localhost
./bin/noxxaz -port 8443 -tls-cert certs/fullchain.pem -tls-key certs/privkey.pem

# HTTPS on 443, HTTP on 80 redirecting to it and answering ACME challenges
sudo ./bin/noxxaz -port 443 -redirect-port 80 -user noxxaz \
     -tls-cert /etc/noxxaz/tls/fullchain.pem -tls-key /etc/noxxaz/tls/privkey.pem \
     -acme-webroot /var/lib/noxxaz-acme -data-dir /var/lib/noxxaz

# behind a reverse proxy (nginx, Caddy, Traefik) on the same host
./bin/noxxaz -listen 127.0.0.1 -port 8080 -trusted-proxies 127.0.0.1/32,::1/128

# development: serve web/ from disk, all levels unlocked, debug log
make dev
```

For a permanent installation as a hardened service see
[INSTALL.md](INSTALL.md).

## Configuration

Every option can be given in four ways. Later sources override earlier ones:

1. the built-in **defaults**,
2. a **JSON file** given with `-config FILE` (or `NOXXAZ_CONFIG=FILE`),
3. **environment variables** `NOXXAZ_*`,
4. **command line flags**.

```bash
noxxaz -config /etc/noxxaz/noxxaz.json                  # file
NOXXAZ_PORT=9000 noxxaz -config /etc/noxxaz/noxxaz.json  # env overrides the file
noxxaz -config /etc/noxxaz/noxxaz.json -port 9001       # flag overrides both
noxxaz -config /etc/noxxaz/noxxaz.json -print-config    # show the result
noxxaz -config /etc/noxxaz/noxxaz.json -check-config    # validate and exit
```

Formats:

* durations: Go syntax, for example `500ms`, `10s`, `5m`, `1h30m`;
* booleans: `true`/`false` (also `1`/`0`); a bare flag such as
  `-unlock-all` means true, and `-landlock=false` turns an option off;
* lists (`trustedProxies`, `frameAncestors`): JSON arrays in the file,
  comma-separated in flags and environment variables.

In the JSON file, unknown fields are errors (typos do not go unnoticed),
and relative paths are resolved against the file's directory.
[`configs/noxxaz.json`](../configs/noxxaz.json) is a complete example for
HTTPS; [`configs/noxxaz-plain.json`](../configs/noxxaz-plain.json) a minimal
one for plain HTTP.

### Options

| Flag | JSON field | Environment | Default | Description |
|------|------------|-------------|---------|-------------|
| `-listen` | `listen` | `NOXXAZ_LISTEN` |  | address to listen on (empty = all interfaces) |
| `-port` | `port` | `NOXXAZ_PORT` | `8080` | TCP port (HTTP, or HTTPS when a certificate is configured) |
| `-data-dir` | `dataDir` | `NOXXAZ_DATA_DIR` | `data` | directory for the high scores |
| `-static-dir` | `staticDir` | `NOXXAZ_STATIC_DIR` |  | serve the web client from this directory instead of the embedded copy |
| `-log-level` | `logLevel` | `NOXXAZ_LOG_LEVEL` | `info` | debug, info, warn or error |
| `-log-format` | `logFormat` | `NOXXAZ_LOG_FORMAT` | `text` | text or json |
| `-access-log` | `accessLog` | `NOXXAZ_ACCESS_LOG` | `false` | log every HTTP request |
| `-trusted-proxies` | `trustedProxies` | `NOXXAZ_TRUSTED_PROXIES` |  | comma separated CIDRs whose X-Forwarded-* headers are trusted |
| `-frame-ancestors` | `frameAncestors` | `NOXXAZ_FRAME_ANCESTORS` |  | comma separated origins allowed to embed the game in a frame |
| `-read-timeout` | `readTimeout` | `NOXXAZ_READ_TIMEOUT` | `10s` | HTTP read timeout |
| `-write-timeout` | `writeTimeout` | `NOXXAZ_WRITE_TIMEOUT` | `30s` | HTTP write timeout |
| `-idle-timeout` | `idleTimeout` | `NOXXAZ_IDLE_TIMEOUT` | `2m0s` | HTTP keep-alive idle timeout |
| `-shutdown-timeout` | `shutdownTimeout` | `NOXXAZ_SHUTDOWN_TIMEOUT` | `10s` | grace period for open requests on shutdown |
| `-max-header-bytes` | `maxHeaderBytes` | `NOXXAZ_MAX_HEADER_BYTES` | `16384` | maximum size of request headers |
| `-tls-cert` | `tls.certFile` | `NOXXAZ_TLS_CERT` |  | PEM certificate (chain) file; enables HTTPS |
| `-tls-key` | `tls.keyFile` | `NOXXAZ_TLS_KEY` |  | PEM private key file |
| `-redirect-port` | `tls.redirectPort` | `NOXXAZ_REDIRECT_PORT` | `0` | plain HTTP port that redirects to HTTPS and answers ACME challenges (0 = off) |
| `-public-port` | `tls.publicPort` | `NOXXAZ_PUBLIC_PORT` | `0` | HTTPS port clients use, for redirects, when port forwarding maps it to port (0 = port) |
| `-acme-webroot` | `tls.acmeWebroot` | `NOXXAZ_ACME_WEBROOT` |  | directory with .well-known/acme-challenge/ (certbot --webroot) |
| `-hsts` | `tls.hsts` | `NOXXAZ_HSTS` | `true` | send Strict-Transport-Security over HTTPS |
| `-tls-reload-interval` | `tls.reloadInterval` | `NOXXAZ_TLS_RELOAD_INTERVAL` | `5m0s` | how often to check the certificate files for changes (0 = only on SIGHUP) |
| `-user` | `hardening.user` | `NOXXAZ_USER` |  | when started as root: user to switch to after binding |
| `-group` | `hardening.group` | `NOXXAZ_GROUP` |  | when started as root: group to switch to (default: the user's group) |
| `-no-new-privs` | `hardening.noNewPrivs` | `NOXXAZ_NO_NEW_PRIVS` | `true` | set PR_SET_NO_NEW_PRIVS |
| `-drop-caps` | `hardening.dropCapabilities` | `NOXXAZ_DROP_CAPS` | `true` | drop all Linux capabilities after binding |
| `-landlock` | `hardening.landlock` | `NOXXAZ_LANDLOCK` | `true` | confine file system and network access with Landlock |
| `-seccomp` | `hardening.seccomp` | `NOXXAZ_SECCOMP` | `true` | install the seccomp system call filter |
| `-strict-hardening` | `hardening.strict` | `NOXXAZ_STRICT_HARDENING` | `false` | refuse to start if a hardening layer is unavailable |
| `-max-file-size` | `hardening.maxFileSize` | `NOXXAZ_MAX_FILE_SIZE` | `67108864` | RLIMIT_FSIZE in bytes (0 = unchanged) |
| `-scores-per-table` | `scores.perTable` | `NOXXAZ_SCORES_PER_TABLE` | `10` | entries kept per difficulty |
| `-min-round` | `scores.minRound` | `NOXXAZ_MIN_ROUND` | `3s` | shortest accepted round |
| `-max-round` | `scores.maxRound` | `NOXXAZ_MAX_ROUND` | `6h0m0s` | how long a round token stays valid |
| `-points-per-second` | `scores.pointsPerSecond` | `NOXXAZ_POINTS_PER_SECOND` | `1200` | plausibility bound for scores |
| `-rate-limit` | `rateLimit.perMinute` | `NOXXAZ_RATE_LIMIT` | `30` | API writes per minute and client address |
| `-rate-burst` | `rateLimit.burst` | `NOXXAZ_RATE_BURST` | `10` | burst size of the rate limit |
| `-title` | `game.title` | `NOXXAZ_TITLE` | `Noxxaz` | title shown in the browser |
| `-default-difficulty` | `game.defaultDifficulty` | `NOXXAZ_DEFAULT_DIFFICULTY` | `normal` | super-easy, easy, normal, hard, super-hard, insane |
| `-default-theme` | `game.defaultTheme` | `NOXXAZ_DEFAULT_THEME` | `auto` | auto, classic, neon, sunset, arctic, crimson, mono, contrast |
| `-quality` | `game.quality` | `NOXXAZ_QUALITY` | `auto` | default graphics quality: auto, low, medium, high |
| `-attract-mode` | `game.attractMode` | `NOXXAZ_ATTRACT_MODE` | `true` | demo flight behind the title screen |
| `-unlock-all` | `game.unlockAll` | `NOXXAZ_UNLOCK_ALL` | `false` | make every level selectable from the start |
| `-music` | `game.music` | `NOXXAZ_MUSIC` | `true` | background music on by default |
| `-sounds` | `game.sounds` | `NOXXAZ_SOUNDS` | `true` | sound effects on by default |
| `-start-lives` | `game.startLives` | `NOXXAZ_START_LIVES` | `3` | ships at the start of a run (1–9; the difficulty adds or removes some) |

Action flags (command line only):

| Flag | Effect |
|------|--------|
| `-config FILE` | read the JSON configuration file (also `NOXXAZ_CONFIG`) |
| `-check-config` | validate the configuration (including the certificate and the data directory) and exit |
| `-print-config` | print the effective configuration as JSON and exit |
| `-version` | print the version and exit |
| `-h` | list all options |

Notes on some options:

* **`trustedProxies`**: only requests from these networks may set the
  client address with `X-Forwarded-For` (used for the rate limit and the
  log). Set it when a reverse proxy or the arcade launcher is in front;
  leave it empty otherwise.
* **`frameAncestors`**: origins that may show the game in an `<iframe>`, for
  example `https://arcade.example.com`. The default allows only the game's
  own origin.
* **`hardening.*`**: see [SECURITY.md](SECURITY.md). All layers are on by
  default. `user`/`group` only matter when the server is started as root.
* **`scores.minRound`, `scores.pointsPerSecond`**: the plausibility checks
  for submitted scores. The defaults suit the game; raise
  `pointsPerSecond` only if you change the scoring.

## HTTP API

All responses are JSON. Write requests (`POST`) must send
`Content-Type: application/json`, come from the game's own origin, stay
under 4 KiB and are rate limited per client (`rateLimit`). Errors look like
`{"error": "unknown difficulty"}`.

### `GET /healthz`

`200 ok` while the server runs. For load balancers, systemd and the arcade
launcher.

### `GET /api/config`

The options the client needs:

```json
{"title":"Noxxaz","version":"1.0.0","levels":24,"perTable":10,
 "difficulties":["super-easy","easy","normal","hard","super-hard","insane"],
 "defaultDifficulty":"normal","defaultTheme":"auto","quality":"auto",
 "attractMode":true,"unlockAll":false,"music":true,"sounds":true,"startLives":3}
```

### `GET /api/scores?difficulty=D&limit=N`

One Top list. `D` is a difficulty, or `all` for every difficulty merged and
sorted by score; `limit` cuts the list (default: `perTable`, with `all`
six times that).

```json
{"difficulty":"insane","scores":[
  {"name":"Hero","score":191500,"level":24,"difficulty":"insane",
   "kills":143,"accuracy":71,"completed":true,"date":"2026-12-09T14:41:31Z"}]}
```

### `GET /api/scores/tables`

All lists at once: `{"difficulties":[...],"tables":{"easy":[...],...}}`.

### `POST /api/round`

Called by the client when a round starts.

```json
→ {"difficulty":"normal","level":1}
← {"token":"…"}
```

### `POST /api/scores`

Called when a round ends.

```json
→ {"name":"Ada","score":12345,"level":7,"difficulty":"normal",
   "kills":38,"accuracy":64,"completed":false,"token":"…"}
← 201 {"accepted":true,"rank":3,"difficulty":"normal","scores":[…]}
```

`rank` is the 1-based position, or 0 with status 200 when the score did not
make the list. `completed` (the player destroyed the last colossus, level 24) is left out
when false. A missing, reused, expired or foreign token, or an
implausible score, is answered with `422`; a bad name or difficulty with
`400`; too many requests with `429`.

## Logs and signals

The server logs to standard error, as text or JSON (`logFormat`), at
`logLevel`. `accessLog` adds one line per request. Start-up logs the
effective listeners, the certificate and every hardening layer applied or
skipped.

| Signal | Effect |
|--------|--------|
| `SIGHUP` | reload the TLS certificate and key (no connections are dropped) |
| `SIGINT`, `SIGTERM` | graceful shutdown: stop accepting, finish open requests (`shutdownTimeout`) |

The exit code is `0` after a normal shutdown and `1` on any error (bad
option or configuration, port in use, unreadable certificate, a hardening
layer missing with `strict`); the reason is printed on standard error.
