# Jetrix

Browser space shooter with an offline local leaderboard and an optional test server.

## Local server and ngrok

Use Node.js 22.13 or newer for the server. Node.js 24 LTS is recommended. Install the game and server dependencies separately, then build and serve the game from the repository root.

```sh
npm install
npm ci --prefix server
npm run build
npm run serve:local
```

Open `http://127.0.0.1:4200`. In a second terminal, with ngrok configured for your account, run:

```sh
ngrok http 4200
```

Both players open the same HTTPS ngrok URL. The game, API, and WebSocket use that one origin. The server binds to localhost by default. If using a custom proxy that rewrites the Host header, set `PUBLIC_ORIGIN` to the exact external origin, without a trailing slash.

To serve without co-op:

```sh
COOP_ENABLED=0 npm run serve:local
```

The co-op entry and leaderboard tab disappear and the WebSocket endpoint is disabled. Solo play and the global solo leaderboard still work. A static deployment without this server still supports offline play and the Local leaderboard.

| Environment variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `4200` | HTTP and WebSocket port |
| `HOST` | `127.0.0.1` | Bind address |
| `COOP_ENABLED` | enabled | Set to `0` to disable co-op |
| `JETRIX_DB` | `server/data/jetrix.sqlite` | SQLite file path |
| `PUBLIC_ORIGIN` | same host | External origin, if the proxy changes the Host header |
| `JETRIX_STORE_MODULE` | SQLite | Path to a custom leaderboard adapter module |

## Leaderboards

Local scores stay in the current browser. The server stores Global solo and Global co-op separately. Server-side timestamps are saved with each result. Solo saves locally first, so a network failure does not erase the local score.

The persistence contract lives in `server/sqlite-store.mjs`. An alternative ESM adapter exports an async or synchronous `createStore()` returning:

- `list(mode, limit)` returning ranked rows with `name`, `score`, `wave`, and `completedAt`.
- `save({ id, mode, name, score, wave, completedAt })`, idempotent by `id`.
- Optional `close()` for shutdown.

`list` and `save` can return promises. Set `JETRIX_STORE_MODULE` to switch storage without changing the browser, HTTP routes, or room relay.

This is a test leaderboard. Scores are accepted from the solo browser or from the co-op host. The server checks their shape and rate-limits submissions. Use server-side simulation or replay verification before making it competitive.

## Co-op

From **Co-op**, one pilot creates a room and shares its six-character code. The other joins. The host starts the match and runs the simulation. The server relays the second pilot's controls and sends the host's snapshots to the guest. Both pilots can fly, switch weapons, fire, and collect pickups. Hull, shield, nodes, and score are shared. The host buys team upgrades.

There are two seats in this prototype. The room pauses while either pilot reconnects and keeps their seat for 60 seconds after the server detects disconnection. The guest can also reload the same browser tab during that window. A temporary connection loss on the host side can recover while its tab is open, but reloading the host tab loses the simulation. Leaving the room explicitly ends it.

Finished team runs are saved to Global co-op. The host can select **Play again together** to start a new match in the same room with the same second pilot.
