# Christmas Game Night

A browser-only tournament app with host-owned scores. The host opens a lobby and shares its code. Players join using a display name and character avatar; their browser remembers both and creates a persistent random UUID. The two Julia placeholders are identified as Julia 1 and Julia 2. Character art will be added later. The host randomly picks a registered game, starts and ends each game, and can edit scores between games.

Different games award points according to their own rules; the total is cumulative.

- **Ice Bump**: a 2–12 player 3D rink seen from behind your own penguin, with ice floes, igloos and rippling water under a sky that follows your local time of day (blue by day, golden at sunrise and sunset, moonlit at night). Bigger groups start on a much larger rink. Pull back like a slingshot (drag away from where you want to go) and release to lock in your direction and power. Launches resolve together when the 15-second countdown ends, or immediately once every penguin still on the ice has locked in; players who did not lock a move stay still. Every penguin's launch arrow is shown for one second before they slide. Penguins 5+ reuse the four colours with hats, scarves and patterned roster markers. Penguins flap their wings faster the closer they are to the edge. The rink shrinks after each slide and the last penguin standing wins. Local test mode fills the rink with 11 computer penguins. Use the sliders and **Lock move** as a keyboard alternative.
- **Chameleon**: four players receive a category and word list, but only three learn the secret word. Everyone submits a one-word clue, discusses, and votes for the Chameleon. A tied vote or a wrong accusation wins the Chameleon five points. If caught, the Chameleon gets one guess: a correct guess wins five points; otherwise each other player wins five points. For a local interface test, choose **Try games** then **Chameleon**; three computer players fill the remaining seats.
- **Merry Mug Match**: 2–12 players adjust an elf's eyes, nose and smile to match a target. Lock your face and wait for everyone to finish; the closest match wins five points, or tied winners earn two each. Local test mode includes three computer players.
- **Present Pop**: 2–12 players take turns opening presents, hoping to avoid a confetti surprise. The last player standing wins five points. A present is chosen automatically if a turn times out; local test mode includes three computer players.
- **Gingerbread Slice**: 2–12 players divide into two teams and take turns choosing the ends of three cuts through gingerbread. The team that divides the shapes most evenly wins five points each; tied teams earn two each. Local test mode includes three computer players.
- **Solstice Sled**: 2–12 players race from a snowy mountain into a lantern-lit sky. Choose a lane each leg, use ramps for stunt boosts, and avoid collisions. Missing choices coast automatically; the top three finishers earn five, three, and two points, with one for others. Local test mode includes five computer players.
- **Jingle Jump**: 2–12 players jump a swinging garland on the host's signal. A missed jump eliminates you; the last standing wins five points, while ties earn two. Local test mode includes three computer players. Network delay can affect timing.
- **Workshop Wander**: 2–12 players race through three floors, pushing toy crates out of their way. The first to finish wins five points. At the 90-second limit the highest floor wins, with distance to its doorway breaking ties; remaining ties earn two points each. Reset a floor if a crate gets stuck. Local test mode includes three computer players.
- **Garland Gauntlet**: 2–12 players split into two teams and jump or duck under a rotating garland. The team with the higher surviving fraction wins five points each; ties earn two. Local test mode includes three computer players. Timing is decided by the host and may be affected by network delay.
- **Penguin Parade**: 2–12 players race across ice, changing lanes to avoid waves of penguins. A collision or missed choice costs that step. First to 12 wins five points; ties earn two. If nobody finishes after 24 waves, the furthest players win. Local test mode includes five computer players.

The requested starting inspirations map to **Merry Mug Match** (Face Lift), **Jingle Jump** (Hot Rope Jump), **Present Pop** (Bowser's Big Blast), **Gingerbread Slice** (Prime Cut), **Garland Gauntlet** (Burnstile), **Workshop Wander** (Hotel Goomba), and **Penguin Parade** (Penguin Panic). **Solstice Sled** was separately requested as an adaptation of Rosalina's Radical Race from [TheGamer's ranked list](https://www.thegamer.com/mario-party-best-mini-games-ranked/). These are original Christmas-themed interpretations, not a complete adaptation of that list.

Ice Bump and the eight new games require 2–12 connected players; Chameleon requires exactly four. Teams, roles, and turn order are assigned randomly when the host starts a game. Players joining after one of these games starts wait for the next game. If the selected game needs a different player count, use **Shuffle game**. If a participant disconnects, they can rejoin with their original browser identity; otherwise the host can end the round.

### Holiday Rooms

Select **Holiday Rooms** explicitly from the host's game selector. This original, in-person social deduction game needs 6–24 connected players and a non-playing host. Players joining after the host starts the game must wait for the next one; a disconnected player can reconnect with the same browser identity. Everyone must move physically to their assigned room and speak in person.

The host sets 1–5 rounds, an optional advisory timer, the number of travelers exchanged, permitted card sharing (color, full role, either, or neither), and whether room leaders are elected by a strict majority or named by the host. Players can talk and bluff regardless of the sharing setting. The sharing buttons display only the chosen information for showing another player in person; players must respect the host's rules, since nothing prevents someone from showing their private card or screen by other means.

Roles and rooms are randomly dealt when the game starts. Roughly half the players receive unique roles, including Santa and the Holiday Spoiler; the rest are ordinary team members. The green Festive team wins if Santa and the Spoiler finish in different rooms, and the red Mischief team wins if they finish together. Special roles have a private secondary objective shown on their card. Each winning team member earns one point, and each player who completes their secondary objective earns one extra point, even if their team loses.

In each non-final round, each room chooses a leader. Voters can change votes; a new strict majority replaces the leader and clears that room's traveler selections. Leaders select the specified number of players from their own room, including themselves if desired. Once both rooms have made their selections, the host exchanges those players and starts the next round; everyone moves to their new room. There is no exchange after the final round. The host manually reveals the results and awards points, then ends the game. The timer never advances rounds automatically.

To test without a lobby, choose **Try games → Holiday Rooms**. Choose 6–24 local players, restart, and switch the **Viewing as** selector between the host and each player to perform their actions on one device. The test uses the same rules and temporary scores, but switching perspectives exposes every player's card, so it is for testing rather than private play.

Ice Bump's countdown and collisions run on the host. Clients estimate the host's clock from received messages, so network delay can affect the displayed countdown; the host decides when moves close. Keep its browser tab open: background throttling can delay the countdown, and a disconnected player submits no new move. A WebGL-capable browser is required for the arena.

To try any registered game without a lobby server, open the app and choose **Try games**. Select a game to play locally, restart it, or choose another. Four-player game previews fill the other seats with computer players. Test scores are temporary and never modify the saved tournament scoreboard. The selection covers use code-drawn art.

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

Implement `GamePlugin` from `src/tournament/types.ts` and register it in `src/tournament/games.ts`. A plugin creates a serializable round, adds or handles players who join during a round, validates and applies player actions on the host, returns points for the actor and optionally awards for other players, and supplies its player-facing React component. Keep game-specific art and assets with the plugin. State and actions travel over an ordered WebRTC data channel; never trust a player to submit their own score. Round state is sent to every player by default. Games with secrets must implement `playerRound` to produce a separate, redacted view for each player, including spectators; the host retains the complete state.

Player-facing game components receive the lobby player, including the selected `avatarId`, when available. The ID is stable across reconnects; restored scores created before avatars were introduced may have a null avatar until the player joins again.

Registered games appear in local test mode unless marked `manualOnly`. The test mode uses the plugin's normal round creation, player view, and action/scoring logic. Games declaring a fixed `playerCount` must also provide `previewBotAction` so the local player can test with computer opponents. Holiday Rooms is excluded from the random game rotation and has a dedicated local multi-player test instead of computer opponents.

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
