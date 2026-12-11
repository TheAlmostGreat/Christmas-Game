# Festive Fighters

A two-player side-view duel using the supplied player-selected character sprites.
Choose **Try games > Festive Fighters** for a local match against a computer, or
start it in a hosted lobby with exactly two connected players. Late arrivals watch;
reconnecting players keep their fighter. A missing player becomes idle rather
than continuing to move or attack.

After a three-second countdown, each fighter has 100 health and 60 seconds.
Knocking out a rival ends the match immediately. At timeout the most health
remaining wins; equal health or simultaneous knockouts draw. The winner earns
1 tournament point and the loser earns 0. In a normal draw, both tied winners
earn 1 point. Points are awarded once, at the end of the round.

After the host concludes the tournament, two tied solo players or two tied
two-player tournament teams can select **Fight?** in the waiting room. All
members must be connected; one player from each side accepts and fights first.
When a fighter is knocked out, their teammate enters with full health. Both
teams can substitute, including on simultaneous knockouts; the fight ends when
a side has no fighters left. At the 60-second timeout, each side's remaining
health includes any unused teammate. Equal totals draw. Everyone can watch;
reserves cannot control a fighter until they enter. The winning tournament team
earns 1 point once. A drawn or manually ended tiebreak awards no points, so
the tied sides may fight again. Ties involving more than two standings, mixed
side sizes, or larger teams do not offer a fight.

The arcade HUD has mirrored red-and-white candy-cane health bars, character
portraits at the outer ends, and a central K.O. timer. Damage empties each bar
from its portrait toward the timer; numeric health and accessible meters show
the same host-authoritative value.

| Action | Keyboard | Touch |
| --- | --- | --- |
| Move | Left/Right or A/D | Drag the arcade joystick left/right |
| Jump | Up, W or Space | Joystick up (including diagonals), or Jump |
| Jab | J | Hold Jab |
| Character special | K | Hold Special |
| Block | Down, S or L | Joystick down, or hold Block |

Jabs have a short wind-up, deal 8 damage within 88 world units and recover faster.
Specials deal 15 damage within 120 units, but have a longer wind-up and recovery.
Each swing hits at most once. Blocking prevents damage from the front while
grounded, but prevents movement and attacks. Attacks and hit-stun also restrict
movement. Jump over a rival to change sides or evade their attack height; jumping
requires releasing and pressing again. Specials use each character's signature
artwork but are close-range attacks, not simulated projectiles.
Every character uses the same combat timing: jab starts dealing damage after
5 simulation ticks (about 83 ms), special after 10 (about 167 ms). Specials
intentionally recover more slowly than jabs, not more slowly for any character.
Quick attack taps survive between animation frames, and taps made during
recovery or brief hit-stun are buffered for up to 46 ticks. A buffered special
takes priority over a held jab; holding buttons continues repeating attacks.
Range, blocking, and hit-stun still apply.

Signature artwork advances through the supplied character poses. Harry's money
bag, Amber's bat, and other signature effects no longer reuse the first source
silhouette for the whole attack. Separate props retain their caster where needed;
wide effects are fitted inside the sprite cell rather than clipping the character.
The plugin reads `players[].avatarId` for both fighters, so a host can supply
per-match character selections without changing their lobby avatars.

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

The arena follows both fighters and fits narrow portrait screens. The arcade
panel has a captured-pointer joystick with a neutral dead zone and independent
round Jab, Special, and Block buttons. Hold the stick with one finger and attack
with another; releasing one finger or key never releases another input source.
Inputs release on cancellation, lost capture, window blur or visibility changes.
Visible movement buttons retain accessible alternatives to dragging, and all
keyboard-focusable buttons support Space/Enter. No WebGL or external image service is needed. See
`public/sprites/README.md` for sprite extraction and regeneration.

Validate with `node_modules/.bin/vitest run src/tournament/festiveFighters.test.tsx
src/tournament/fighterControls.test.ts` and, with Pillow installed,
`python -m unittest discover -s scripts -p 'test_fighter_sprites.py'`.
