# Present Pop

Present Pop uses the same responsive, near-overhead top-down 3D arena on phones,
tablets, and desktop browsers. All characters remain visible. Gifts occupy
fixed positions in a grid of up to four columns; claiming a gift never collapses
or rearranges the remaining gifts.

## Choosing a present

- Tilt the joystick left/right to move your entire character to the previous/next
  unclaimed gift in reading order. Center the stick before another step, or
  reverse direction. At either end, movement stops rather than wrapping.
- **Previous present** / **Next present** and Left/Right or A/D do the same.
- Tapping a gift moves to it but does not claim it.
- Press **Grab selected present**, or Enter/Space while the arena is focused,
  to confirm. Movement never confirms a choice.

Players choose simultaneously. A highlight is not a reservation: if another
player claims your highlighted gift, your character moves to the next free
gift (or the previous one at the end), and you must confirm again.
After confirmation, your character stays with the chosen gift until the blast.

Each round still allows ten seconds. The host assigns distinct remaining gifts
to anyone who has not confirmed, then runs the three-second confetti blast.
Survivors start with a fresh grid; eliminated players continue spectating.
Scoring, tied eliminations, and reduced-motion effects are unchanged.

Local test mode includes three computer players. They wait six seconds at the
start of every round so you can browse all gifts, then confirm their choices
automatically. The ten-second deadline still applies if you do not confirm;
the game continues automatically even without human input. Hosted multiplayer
does not receive these preview-only wake-up ticks.

The host validates turn, deadline, player eligibility, directional steps, and
the exact highlighted gift on confirmation. Camera and layout do not branch on
mobile detection or viewport width; the shared arena adjusts its aspect ratio.
Its opt-in `topDown` camera looks down at approximately 80 degrees above the
floor, retaining visible 3D gift sides while keeping navigation overhead.
Other games retain their existing cameras.
