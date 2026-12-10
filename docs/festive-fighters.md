# Festive Fighters

A two-player side-view duel using the supplied player-selected character sprites.
Choose **Try games > Festive Fighters** for a local match against a computer, or
start it in a hosted lobby with exactly two connected players. Late arrivals watch;
reconnecting players keep their fighter. A missing player becomes idle rather
than continuing to move or attack.

After a three-second countdown, each fighter has 100 health and 60 seconds.
Knocking out a rival ends the match immediately. At timeout the most health
remaining wins; equal health or simultaneous knockouts draw. The standard
tournament placement scoring is awarded once, at the end.

| Action | Keyboard | Touch |
| --- | --- | --- |
| Move | Left/Right or A/D | Hold Left/Right |
| Jump | Up, W or Space | Jump |
| Jab | J | Hold Jab |
| Character special | K | Hold Special |
| Block | Down, S or L | Hold Block |

Jabs have a short wind-up, deal 8 damage within 88 world units and recover faster.
Specials deal 15 damage within 120 units, but have a longer wind-up and recovery.
Each swing hits at most once. Blocking prevents damage from the front while
grounded, but prevents movement and attacks. Attacks and hit-stun also restrict
movement. Jump over a rival to change sides or evade their attack height; jumping
requires releasing and pressing again. Specials use each character's signature
artwork but are close-range attacks, not simulated projectiles.

## Movement and networking

Movement shares `stepLobbyBody` with the waiting room: fixed 60 Hz simulation,
220 units/second horizontal speed, the same gravity and jump impulse. Fighters
cannot walk through one another on the ground, and stay within the arena.
The host resolves combat and consumes no more than one queued input per fighter
per simulation tick, with bounded catch-up after delays. Clients send compact,
sequenced batches every 100 ms and on input changes, retaining unacknowledged
inputs. Duplicate resends are discarded; gaps, invalid inputs and oversized
queues are rejected.

Local input is predicted immediately and reconciled with host acknowledgements,
replaying remaining commands and decaying small visual corrections. Rivals use
the lobby's buffered interpolation. Prediction stops after 180 unacknowledged
ticks and displays a waiting message instead of simulating indefinitely.
Combat, health and results remain host-authoritative; latency can affect close
hits. The host clock determines the countdown and timeout. Like other hosted
games, the host tab must remain running.

The arena follows both fighters and fits narrow portrait screens. Touch buttons
support simultaneous movement/attack and release on cancellation, lost capture,
window blur or visibility changes. Keyboard-focusable controls also support
Space/Enter. No WebGL or external image service is needed. See
`public/sprites/README.md` for sprite extraction and regeneration.
