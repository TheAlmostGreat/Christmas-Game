# Christmas Game Night

A browser-only tournament app with host-owned scores. The host opens a lobby and shares its code. Players join using a display name and character avatar; their browser remembers both and creates a persistent random UUID. The two Julia placeholders are identified as Julia 1 and Julia 2. Character art will be added later. The host randomly picks a registered game, starts and ends each game, and can edit scores between games.

The included games are Holiday Quiz and 2048. In 2048, each player gets a separate board: use the arrow keys, the on-screen arrows, or swipe the board. Merge equal tiles to score their combined value; after reaching 2048 you can keep playing. The host ends the game when everyone is ready. Different games award points according to their own rules; the total is cumulative.

To try any registered game without a lobby server, open the app and choose **Try games**. Select a game to play locally, restart it, or choose another. Test scores are temporary and never modify the saved tournament scoreboard.

## Run locally

Use the Node version required by the root `package.json` (currently Node 26.14 or newer).

```sh
npm ci
npm --prefix server ci
npm --prefix server start
```

In another terminal:

```sh
npm start
```

Open `http://localhost:3000/` in the host and player browsers. The server defaults to port 3001 and accepts `http://localhost:3000` as a frontend origin. For other local origins set `FRONTEND_ORIGINS` on the server and `VITE_LOBBY_API_URL` on the frontend. `crypto.randomUUID()` and WebRTC require HTTPS or a trustworthy localhost origin.

## Deployment

### GitHub Pages

In the repository's **Settings → Pages**, select **GitHub Actions** as the source. The **Deploy GitHub Pages** workflow builds and publishes the site on pushes to `main`; it can also be started from the **Actions** tab. It obtains the correct base path from the Pages configuration, including for a custom domain.

To build the static site manually:

```sh
BASE_PATH=/Christmas-Game/ npm run build:Prod
```

Publish the contents of `out/client/` to GitHub Pages. Use `/` as `BASE_PATH` for a custom domain or user site at the origin root. The current app uses a single route, so it does not depend on GitHub Pages supporting SPA route rewrites. `VITE_LOBBY_API_URL` overrides the production endpoint if needed. The server URL and ICE configuration are embedded at build time; rebuild after changing them.

### Azure lobby server

The **Build lobby server ZIP** workflow runs on server changes to `main` and can also be started manually from the **Actions** tab. Open a successful run and download the `christmas-game-lobby-server.zip` artifact. The ZIP contains `package.json`, `package-lock.json`, `src/`, and production `node_modules/` at its root; it does not deploy anything automatically.

Deploy that ZIP as a Node application to Azure App Service. The configured production endpoint is `https://alex-christmas-game-fbbvfeevhzcngeg2.westcentralus-01.azurewebsites.net`. If `SCM_DO_BUILD_DURING_DEPLOYMENT` was previously enabled, set it to `false` to use the packaged dependencies without rebuilding. Set `FRONTEND_ORIGINS` to the exact HTTPS origin of the GitHub Pages site, for example `https://thealmostgreat.github.io`. Separate multiple allowed origins with commas; do not include paths or trailing slashes. The app starts with `npm start` and listens on App Service's `PORT`.

The server is an **in-memory signaling service**, not a scoreboard database. Use one App Service instance: restarts, deployments, or scaling out interrupt open lobbies. A host must create a new lobby after interruption; saved scores can be restored on the same browser and device, or explicitly discarded by choosing **Start fresh**. Host scores and player IDs are stored in browser local storage, which can be cleared or unavailable in private browsing; it is not a backup. Keep the host tab open during play.

WebRTC sends game actions and scores directly between each player and the host. A public STUN server is configured by default. Some networks require a TURN relay; configure `VITE_ICE_SERVERS` at build time as a JSON array, for example `[{"urls":"stun:example.org:3478"},{"urls":"turn:example.org:3478","username":"...","credential":"..."}]`. Anything embedded in a frontend build is public, so use appropriately scoped, short-lived TURN credentials rather than a long-lived secret. Without a usable direct route or relay, players cannot connect.

Lobby codes grant access to a casual party room; they are not user authentication. The server uses per-connection tokens, CORS allowlisting, bounded message sizes, and temporary rooms, but should be placed behind appropriate rate limiting and monitoring before public deployment. Do not use it to store sensitive information.

## Add a game

Implement `GamePlugin` from `src/tournament/types.ts` and register it in `src/tournament/games.ts`. A plugin creates a serializable round, adds players who join during a round, validates and applies player actions on the host, returns the points to add to the tournament score, and supplies its player-facing React component. Keep game-specific art and assets with the plugin. State and actions travel over an ordered WebRTC data channel; never trust a player to submit their own score.

Player-facing game components receive the lobby player, including the selected `avatarId`, when available. The ID is stable across reconnects; restored scores created before avatars were introduced may have a null avatar until the player joins again.

Registered games automatically appear in local test mode. The test mode uses the plugin's normal round creation, player view, and action/scoring logic with one local player; games should support a single player if they are to be playable there.

Follow the [shared art style guide](docs/art/style-guide.md) for future home page and game visuals.

The host randomly selects a game when creating a lobby and after each game; **Shuffle game** picks another registered game before play starts. Each game is responsible for defining its own scoring and what constitutes completion.

## Checks

```sh
npm --prefix server test
npx vitest run src/tournament
npm run typecheck
npm run build:Prod
```

This app deliberately does not install a service worker: an active network connection and a running host are required, and ordinary browser storage provides the requested persistence.
