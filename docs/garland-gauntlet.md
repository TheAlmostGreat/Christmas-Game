# Garland Gauntlet

Garland Gauntlet is jumping-only. Players remain in their randomly assigned spots on four ice floes; tournament teams do not affect those assignments. There is deliberately no movement joystick. Last player standing wins.

- Touch or press the arena to jump immediately, without waiting to lift your finger. Moving your finger after pressing does not cancel that jump.
- The large **Jump** button is always displayed over the arena for active players, on desktop and mobile, including during the countdown and recovery (when it is disabled).
- Focus the arena or Jump button and press **Space**, **Up**, or **W**. The button also supports standard keyboard/assistive-technology activation. Holding a key does not repeat jumps.
- Wait for the synchronized five-second countdown. Jumps last 0.9 seconds; another jump is available after 1.1 seconds.
- The garland starts at one revolution per 12 seconds and continuously accelerates.

The host alone accepts jump times, enforces recovery, checks the entire swept garland arc, and decides eliminations and rankings. Clients send only `{ jump: true }`; movement and client-supplied jump timestamps cannot move players or backdate protection. Network delay still affects when the host receives a jump.

Previously arena taps were recognized only on pointer release, and even a small drag turned a jump into movement. There was no joystick in the arena renderer, its keyboard handler only moved players, and the separate Jump button sat below the arena and long instructions. Garland now handles primary pointer presses directly at its own arena boundary, independent of WebGL setup and drag recognition, and positions its button over the arena. Other games' shared arena controls are unchanged.
