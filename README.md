# Crazy Mini Christmas

A browser-only tournament app with host-owned scores. The landing menu offers a standard lobby, a Jeopardy lobby, or local freeplay, with hosting controls under each lobby option. Players join using a display name and lobby code, without character selection; standard lobbies reuse a saved avatar or assign a default. Their browser remembers the name and creates a persistent random UUID. The host chooses or randomly picks a registered game and can edit standard scores between games.

Between games, players gather in the North Pole waiting room behind score podiums. Each player's selected portrait appears above the room on their own screen; the room uses the supplied pixel character sprites with standing, running, and jumping poses. Move with the arrow keys or A/D, jump with Up, W, or Space, or use the on-screen controls. Players can jump onto one another. Each player follows their own character; the host watches the room. When a game finishes, results and updated scores appear for 10 seconds before everyone returns to the lobby automatically. The host can still end an unfinished game without awarding points.

The host can build a **Planned game order** in the lobby, including repeated games, and reorder or remove entries between rounds. The first entry is up next; starting and finishing or ending it advances the list. The host still starts each game and sets up any fighter matches. When the list is empty, random selection and manual game selection resume. The order lives in the current host session and is not restored with saved scores.

Lobby movement renders on animation frames, independently of network snapshots. Your own character predicts fixed 60 Hz input ticks immediately, then replays only unacknowledged ticks against the host's authoritative state. Other players use a 100 ms snapshot buffer and at most 100 ms of extrapolation to absorb network jitter. The camera and characters use the same rendered positions, rather than combining camera jumps with CSS position transitions. Compact input batches repeat unacknowledged ticks every 50 ms and on input changes, so a quick tap survives packet coalescing. Prediction history is bounded to three seconds during a connection outage; the host limits simulation by elapsed time and settles idle airborne players.

The host pairs players into tournament teams on the leaderboard before either team earns points; each team has at most two players and everyone starts solo. First through sixth place earn 6, 5, 4, 3, 2 and 1 points; later places earn zero. Festive Fighters instead awards 1 point to each winner and 0 to losers. Ties share the same competition rank, so two tied for first both earn 6 and the next place earns 4 in the standard scoring games. Individual results add to the player's tournament team; in team games each tournament team on a side receives that side's points once, not once per partner. Gingerbread Slice keeps tournament partners on the same side and needs at least two tournament teams. Scores and assignments are saved on the host device; teams that have earned points cannot be changed. Ending an unfinished round awards nothing.

Between games the host can select **Conclude tournament** to show the final team standings and celebrating characters in the waiting room. Exactly two tied solo players or two tied two-player teams can select **Fight?** if all participants are connected. One player on each side accepts and fights first; if a fighter is knocked out, their teammate enters. At the 60-second timeout, remaining health includes any unused teammate. The winning team earns 1 point; a draw earns neither side points and can be replayed. Ties involving more than two standings, mixed side sizes, or larger teams do not offer a fight.

The 3D party games use Three.js arenas with blocky characters and portrait markers. Ice Bump uses character-inspired penguins. Teammates and opponents occupy the same 3D scene. A WebGL-capable browser is required; rendering failures are displayed rather than replaced with a 2D game.

Every game has a Christmas environment: snowy forests for Chameleon; textured ice for Ice Bump, Garland Gauntlet, Penguin Parade, Ice Chipper, and Penguin Whack; a red-and-cream tiled kitchen for Gingerbread Slice; a festive village for Present Pop and Christmas Kaboom; and a snowy mountain slope for Solstice Sled. Arena surroundings include snow-capped pines, kitchen counters, village houses, or lanterns. Textures are drawn locally without external assets. Each round has a deterministic 40% chance of decorative snowfall shared across clients; it never intercepts controls and is disabled for reduced-motion preferences.

- **Ice Bump**: a 2–12 player 3D rink seen from behind your own penguin, with ice floes, igloos and rippling water under a sky that follows your local time of day (blue by day, golden at sunrise and sunset, moonlit at night). Bigger groups start on a much larger rink. Pull back like a slingshot (drag away from where you want to go) and release to lock in your direction and power. Launches resolve together when the 15-second countdown ends, or immediately once every penguin still on the ice has locked in; players who did not lock a move stay still. Every penguin's launch arrow is shown for one second before they slide. Penguins 5+ reuse the four colours with hats, scarves and patterned roster markers. Penguins flap their wings faster the closer they are to the edge. The rink shrinks after each slide and the last penguin standing wins. Local test mode fills the rink with 11 computer penguins. Use the sliders and **Lock move** as a keyboard alternative.
- **Chameleon**: four players receive a category and word list, but only three learn the secret word. Everyone submits a one-word clue, discusses, and votes for the Chameleon. A tied vote or a wrong accusation lets the Chameleon win; if caught, the Chameleon gets one guess to steal the win. Winners tie for first, losers share the next rank. For a local interface test, choose **Try games** then **Chameleon**; three computer players fill the remaining seats.
- **Present Pop**: 2–12 players share a top-down 3D arena and have 10 seconds to grab one gift each. Tilt the joystick left or right to move your character to the next available present, then confirm with **Grab selected present**. Arrow keys, buttons, and tapping a gift are also supported. Once everyone chooses or time expires, unclaimed gifts are assigned automatically and some explode with confetti, Christmas phrases, and tumbling ragdoll knockouts. After a three-second blast, survivors return to a fresh pile; at least one player is eliminated per round and a survivor is guaranteed. The last survivor wins, with simultaneous knockouts tied in reverse elimination order; local test mode includes three computer players.
- **Gingerbread Slice**: 2–12 players divide into two sides, each split into fixed cutting pairs (with a solo cutter when needed). Each side sees only its current cutters, who start to one side and independently move opposite ends of a cutting line around an asymmetric dancing gingerbread figure, steak, and Santa's sack. Both sides cut at once; each cut resolves when everyone locks or after 15 seconds, using the current line if time runs out. An animated leaderboard shows each player's average and latest cut accuracy between cuts (100% is a perfect half). Pairs rotate until every pair on a side has cut equally often; the pair with the best average accuracy wins. Cutters steer their endpoint with an on-screen joystick (touch, mouse, or keyboard) or by dragging/tapping the table; any requested spot is projected onto the band around the food, and endpoints cannot come closer than 4 units. A solo cutter can switch which endpoint they hold. Local test mode includes three computer players.
- **Solstice Sled**: 2–12 riders compete for presents on a shared 3D snowy slope. Push the joystick forward to accelerate downhill, back to brake without reversing, and left or right to steer; release to coast to a stop. Ramps launch sleds toward aerial presents; trees and ice patches cause spinouts. Local test mode includes five computer players. See [sledding rules](docs/solstice-sled.md).
- **Elf Escape**: 2–12 players each run through their own copy of the same three 3D mazes. After a three-second countdown, find the gold exit in an 11×11 maze without guards, a 17×17 maze with three slowly patrolling elves, then a complex 23×23 maze with seven elves. Hold the joystick, arrow keys, or WASD to move continuously; switch between a following camera and the full-maze overview. Contact with an elf restarts only the current stage with a brief safe spawn period; completed stages stay complete and the total clock keeps running. Everyone finishes before results are awarded, ranked by the lowest total time in seconds to two decimal places; equal hundredths tie. Stage splits and finished runners' times appear below the maze. Host-authoritative timing can be affected by network delay; the host can end an unfinished race without awarding points. Local test mode includes three computer runners.
- **Garland Gauntlet**: 2–12 players compete individually on four ice floes. Everyone stays in place and jumps over a rotating, accelerating garland using the Jump button, a touch on the arena, or Space, Up, or W. A ten-second countdown precedes play; jumps last 0.9 seconds with a short recovery. The host resolves collisions and the last player standing wins. Local test mode includes eleven computer players. See [Garland controls](docs/garland-gauntlet.md).
- **Penguin Parade**: 2–12 players start on the right of a shared 3D ice floe, with penguins, including giants, entering from the left. Steer with the joystick, arrow keys, or arena gestures to avoid being pushed off. The rush becomes faster and denser every five seconds. The round ends after 60 seconds or when one player remains; survivors tie for first, followed by eliminated players in survival-time order. Rendering resolution adapts on slower devices without dropping below CSS-pixel resolution. Local test mode includes five computer players.
- **Ice Chipper**: 2–12 players each see only their own jagged iceberg, floating in open water, from a first-person view, with their character portrait in the corner of the screen. Tap anywhere on the scene (or press Space or Enter while it has focus) to swing a pickaxe in your character's sleeve; each tap dents the ice where you hit it and sends shards flying. An iceberg takes 400 taps. There is no meter, percentage or chip count during play; the iceberg only shrinks as you chip it. Percentages appear only on the final leaderboard. After a three-second countdown a 60-second clock starts; the first player to smash their iceberg wins immediately, and everyone else ranks by the percentage of ice left (ties share a rank). If time runs out, the least ice left wins. Clients send cumulative tap counts a few times a second; the host accepts at most 15 taps per second since the start, so network delay can decide a very close finish. Local test mode includes five computer players.
- **Penguin Whack**: 2–12 players whack at the same 6×6 grid of holes in an ice floe, with icebergs and a floating Christmas tree behind. The view looks down across the floe while keeping some perspective. After a three-second countdown, penguins in Santa hats pop up for 0.75 seconds and players' character portraits for one second during a 45-second round. Two percent of penguins are golden, stay up for 0.5 seconds and are worth +3 points; other penguins are worth +1. Hitting a portrait costs 1 point. Each target goes to the first player whose swing the host accepts, so not everyone scores, and a swing is allowed every 0.25 seconds. Everyone's swings appear as rings in their player colour. More players means more penguins and portraits, and both appear faster as the round goes on. Everyone derives the same pop-up schedule from the round seed. Swings are time-stamped with the estimated host clock and accepted up to half a second late to absorb network delay. Arrow keys move a target and Space or Enter swings. Highest score wins; equal scores tie. Local test mode includes five computer players.
- **Festive Fighters**: side-view duels with smooth movement and jumping, an arcade-style joystick, and attack buttons. Use your character's supplied sprites to jab, perform a close-range signature special, block, and jump over your rival. A knockout or the most health after 60 seconds decides the result; equal health draws. The host creates one or more matches, assigning two connected players and their characters to each, then starts all matches together. Each player enters only their assigned duel; nonparticipants and late arrivals remain in the moving lobby. Match characters do not replace saved lobby avatars. All duels must finish before combined placements award tournament points: winners share first place, and losers share the next competition rank. Keyboard and simultaneous touch controls are supported. Local test mode includes one computer opponent. See [controls and networking](docs/festive-fighters.md).

The party-game inspirations include **Present Pop** (Bowser's Big Blast), **Gingerbread Slice** (Prime Cut), and **Garland Gauntlet** (Burnstile). **Penguin Parade** uses continuous survival waves, while **Solstice Sled** is competitive downhill present collecting. These are original Christmas-themed interpretations.

The host can choose which connected players compete in the next game; everyone is selected by default. Only selected players receive the briefing and enter the game, and everyone else waits in the lobby. If a selected player disconnects during the briefing, select the roster again.

The multiplayer mini-games support 2–32 connected players. Up to 12 players use the original arena; larger rosters are automatically divided into up to four balanced instances, with 32 players playing in four groups of eight. Standard tournament partners stay together. Each instance awards its own placement points, so every instance's winner earns the full first-place award. Results are scored once, after all instances finish, and displayed separately. The host can recall everyone early without awarding any points, including when another instance has already finished.

Festive Fighters offers automatic pairing for an even roster up to 32, including four instances of four duels at 32 players, alongside its existing manual match setup. For an odd roster, use manual setup and leave one player waiting. Secret Santa, Christmas Kaboom (Holiday Rooms), and Chameleon retain their existing player limits and are not split into instances. Players joining after a mini-game starts wait for the next game. Disconnected players can rejoin with their original browser identity; otherwise the host can end the round.

### Jeopardy lobby

Create a Jeopardy lobby from its landing-menu option. Players enter only their name and lobby code and are randomly assigned to the smallest of four teams: red, blue, green, and orange. Teams receive distinct random festive names; a full 32-player roster has eight players per team. Reconnecting players keep their assignments. This mode shows a team scoreboard and central board instead of the moving waiting room. Its scores are separate from saved standard tournaments.

The host selects a category/value cell to show the question full-screen, clicks the question or **Reveal answer**, and records correct or wrong team responses. Correct responses add the clue value, wrong responses deduct it, and each team can be scored only once per clue. The red corner X closes the clue. Round one uses 100–500 point clues, round two doubles them, and the host advances to Final Jeopardy. Teams lock one wager before seeing the final question, then one teammate submits their team's text answer. The host closes submissions and manually marks each answer correct or wrong before finishing.

Each board has one randomly selected **Christmas off** instead of a normal clue. The host sees its location for both rounds and a star on the board; players do not see its location until it is selected. Selecting it announces the event to everyone. The host identifies the question chooser, selects up to seven other connected players and a mini-game, and runs it verbally in an external meeting; no in-app meeting or digital mini-game is launched for this event. After finishing, the host awards or deducts the clue value on the board and closes the cell. The host can also cancel the event without points.

The host can replace an unplayed category using **Paste a Jeopardy category**. Select the round and category, then paste six lines: a category name followed by five `question | answer` lines in ascending point order. Blank lines are ignored. Each question must be at most 400 characters and each answer at most 200; an invalid paste leaves the board unchanged. Replacing a category preserves its point values and Christmas off location.

The host can also launch normal digital mini-games between questions. Their usual placement awards become team points at 100 times the value (6 becomes 600, 5 becomes 500, and so on; a fighter win becomes 100). All instances contribute to their players' teams. The host panel can end an unfinished mini-game and recall everyone to the board without scoring.

### Christmas Kaboom

Select **Christmas Kaboom** explicitly from the host's game selector. This original, in-person social deduction game needs 6–24 connected players and a non-playing host. Players joining after the host starts the game must wait for the next one; a disconnected player can reconnect with the same browser identity. Everyone must move physically to their assigned room and speak in person.

The host sets 1–5 rounds, an optional advisory timer, the number of travelers exchanged, permitted card sharing (color, full role, either, or neither), and whether room leaders are elected by a strict majority or named by the host. Players can talk and bluff regardless of the sharing setting. Each player sees a colored role card with their team objective and any personal goal. The sharing buttons show either a color-only card or the full role card for showing another player in person; players must respect the host's rules, since nothing prevents someone from showing their private card or screen by other means.

Roles and rooms are randomly dealt when the game starts. The number of unique roles is three quarters of the players, rounded down, capped at 12. These include Santa and the Holiday Spoiler; the remaining unique roles are randomly chosen from five specials per team, alternating Festive then Mischief. The rest are ordinary team members. Teams are as evenly sized as possible, with an extra Festive player for odd counts. The green Festive team wins if Santa and the Spoiler finish in different rooms, and the red Mischief team wins if they finish together. Special roles have a private secondary objective shown on their card, for bragging rights. Winning players tie for first and losing players share the next rank.

In each non-final round, each room chooses a leader. Voters can change votes; a new strict majority replaces the leader and clears that room's traveler selections. Leaders select the specified number of players from their own room, including themselves if desired. Once both rooms have made their selections, the host exchanges those players and starts the next round; everyone moves to their new room. There is no exchange after the final round. The host manually reveals the results and awards points; the lobby returns automatically after the results display. The timer never advances rounds automatically.

To test without a lobby, choose **Try games → Christmas Kaboom**. Choose 6–24 local players, restart, and switch the **Viewing as** selector between the host and each player to perform their actions on one device. The test uses the same rules and temporary scores, but switching perspectives exposes every player's card, so it is for testing rather than private play.

### Secret Santa

Select **Secret Santa** from the host's game selector for 3–24 players and a non-playing host. Each player submits a private word or short phrase and receives another player's prompt. Everyone has 90 seconds to draw it with a black marker. Once time is up, everyone sees the anonymous drawings and takes turns giving a spoken clue in the displayed order. Each player guesses who drew every drawing except their own.

Each correct guess earns one round point, unless every guess is correct, in which case that player's guess points are zero. The author of each prompt tied for the most correct guesses also earns one point, provided at least one guess was correct. Round scores determine the usual tournament placements and points. The game requires a hosted lobby; late arrivals wait for the next game and disconnected players can rejoin with their original browser identity.

Ice Bump's countdown and collisions run on the host. Clients estimate the host's clock from received messages, so network delay can affect the displayed countdown; the host decides when moves close. Keep its browser tab open: background throttling can delay the countdown, and a disconnected player submits no new move. A WebGL-capable browser is required for the arena.

To try any registered game without a lobby server, open the app and choose **Try games**. Select a game to play locally, restart it, or choose another. Previews fill the other seats with computer players. Test scores are temporary and never modify the saved tournament scoreboard. The selection covers use code-drawn art.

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

Open `http://localhost:3000/` in the host and player browsers. The server defaults to port 3001 and accepts `http://localhost:3000` as a frontend origin. For other local origins set `FRONTEND_ORIGINS` on the server and `VITE_LOBBY_API_URL` on the frontend. `crypto.randomUUID()` requires HTTPS or a trustworthy localhost origin.

## Deployment

### GitHub Pages

In the repository's **Settings → Pages**, select **GitHub Actions** as the source. The **Deploy frontend and relay** workflow tests and builds both artifacts from the same commit. Pull requests only build and test. On pushes to `main` (or a manual run on `main`), it deploys the relay first, waits for `/api/health` to report that exact commit, and only then publishes the matching Pages artifact. Production runs are serialized and use the existing `github-pages` environment protection. A failed relay deployment or revision check leaves the frontend unpublished. It obtains the correct base path from the Pages configuration, including for a custom domain.

To build the static site manually:

```sh
BASE_PATH=/Christmas-Game/ npm run build:Prod
```

Publish the contents of `out/client/` to GitHub Pages. Use `/` as `BASE_PATH` for a custom domain or user site at the origin root. The current app uses a single route, so it does not depend on GitHub Pages supporting SPA route rewrites. `VITE_LOBBY_API_URL` overrides the production endpoint if needed. The server URL is embedded at build time; rebuild after changing it.

### Azure lobby server

For coordinated production releases, configure these in **Settings → Environments → github-pages** (repository-level values are also supported):

| Kind | Name | Value |
| --- | --- | --- |
| Variable | `AZURE_WEBAPP_NAME` | The existing App Service resource name for the relay URL in `.github/workflows/pages.yml`. |
| Secret | `AZURE_WEBAPP_PUBLISH_PROFILE` | That App Service's downloaded publish profile. Never commit it or paste it into a PR. SCM publishing must be permitted by your Azure policy. |

The workflow uses the same relay URL when building the frontend and checking readiness. Missing Azure configuration fails the deployment before either service is published. Both production deployments are restricted to `main`; merge the PR before releasing, rather than deploying a PR branch or relaxing environment protections.

The **Build lobby server ZIP** workflow remains available manually from the **Actions** tab for recovery or a manual deployment. It packages the selected commit but does not deploy anything. Open a successful run and download the `christmas-game-lobby-server.zip` artifact. Both workflows stamp `deploymentRevision` in the packaged `package.json`; `/api/health` returns it as `revision`. The ZIP contains `package.json`, `package-lock.json`, `src/`, and production `node_modules/` at its root.

Deploy that ZIP as a Node application to Azure App Service. The configured production endpoint is `https://alex-christmas-game-fbbvfeevhzcngeg2.westcentralus-01.azurewebsites.net`. If `SCM_DO_BUILD_DURING_DEPLOYMENT` was previously enabled, set it to `false` to use the packaged dependencies without rebuilding. Set `FRONTEND_ORIGINS` to the exact HTTPS origin of the GitHub Pages site, for example `https://thealmostgreat.github.io`. Separate multiple allowed origins with commas; do not include paths or trailing slashes. The app starts with `npm start` and listens on App Service's `PORT`.

The server is an **in-memory message relay**, not a scoreboard database. Use one App Service instance: restarts, deployments, or scaling out interrupt open lobbies. A host must create a new lobby after interruption; saved scores can be restored on the same browser and device, or explicitly discarded by choosing **Start fresh**. Host scores and player IDs are stored in browser local storage, which can be cleared or unavailable in private browsing; it is not a backup. Keep the host tab open during play.

Game actions and state travel through authenticated HTTPS requests to the relay. Browsers receive messages over a server-sent event stream and automatically fall back to 25-second long polling if streaming is unavailable or stalls. Network delay and server load still affect responsiveness. The server must be updated before deploying the matching frontend. Existing WebRTC clients can continue using the signaling endpoints until they reload, but lobbies must not mix WebRTC and HTTPS clients.

Deploy the matching frontend and relay for the batched lobby movement protocol, and reload all host/player tabs together. Shared snapshots use one host request per broadcast instead of one per player; secret game states still use their per-player views. The relay keeps only the latest unconsumed input batch per player and latest complete state per recipient, while preserving ordered game actions and leave notifications. This prevents replaceable movement traffic from filling a 50-player room's mailbox. State snapshots are sent at up to 20 Hz and replaceable updates are coalesced separately from ordered game actions. High network latency and a backgrounded host remain limits.

For twelve-player games, lightweight optimizations retain this architecture: the host only rewrites saved scores when persisted player fields change, and the relay caches message byte sizes and maintains mailbox totals instead of reserializing queued messages for every delivery. Existing mailbox limits, ordered actions and private player views are unchanged.

Lobby codes grant access to a casual party room; they are not user authentication. The server uses per-connection tokens, CORS allowlisting, bounded message sizes, and temporary rooms, but should be placed behind appropriate rate limiting and monitoring before public deployment. Do not use it to store sensitive information.

## Add a game

Implement `GamePlugin` from `src/tournament/types.ts` and register it in `src/tournament/games.ts`. A plugin creates a serializable round, adds or handles players who join during a round, validates and applies player actions on the host, and emits `placements` exactly once on completion: ordered tie groups containing competitors, each competitor a player-ID array. A team competitor includes all its players; individual competitors contain one ID. The host converts placements into tournament points. Keep game-specific art and assets with the plugin. State and actions travel through the HTTPS relay; never trust a player to submit their own score. Round state is sent to every player by default. Games with secrets must implement `playerRound` to produce a separate, redacted view for each player, including spectators; the host retains the complete state.

Player-facing game components receive the lobby player, including the selected `avatarId`, when available. The ID is stable across reconnects; restored scores created before avatars were introduced may have a null avatar until the player joins again.

Registered games appear in local test mode unless marked `manualOnly`. The test mode uses the plugin's normal round creation, player view, and action/scoring logic. Games declaring a fixed `playerCount` must also provide `previewBotAction` so the local player can test with computer opponents. Christmas Kaboom is excluded from the random game rotation and has a dedicated local multi-player test instead of computer opponents.

Follow the [shared art style guide](docs/art/style-guide.md) for future home page and game visuals.

Without a planned order, the host randomly selects a game when creating a lobby and after each game; **Shuffle game** picks another registered game before play starts. Each game defines performance ranking and completion; tournament scoring is shared.

## Checks

```sh
npm --prefix server test
npx vitest run src/tournament
npm run typecheck
npm run build:Prod
```

This app deliberately does not install a service worker: an active network connection and a running host are required, and ordinary browser storage provides the requested persistence.
