# Solstice Sled

Two to twelve players compete for presents on a shared 3D snowy slope for 90 seconds. Use the analog joystick, hold the arrow keys or WASD, or use the on-screen steering buttons, to move left, right, uphill and downhill. The slope steadily carries sleds downhill; ride over a gold ramp while moving downhill to launch into the air and collect floating presents. Trees and blue ice cause a temporary spinout. Each present is awarded only once, to the nearest sled in range. The most presents wins; equal totals tie.

The host runs the fixed-step simulation, validates steering input, resolves hazards, jumps and pickups, and emits placements once at the deadline. Steering expires if a player disconnects or stops sending input, so their sled coasts downhill. New arrivals spectate until the next round. Local preview has five computer sleds. The game uses Three.js and owns its scene and stylesheet; it needs no external art assets.

The local sled is predicted with the same fixed-step physics as the host and smoothly reconciled with authoritative snapshots. Remote sleds are interpolated, and the camera follows smoothly. Only the host decides pickups and scores.
