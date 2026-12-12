# Elf Escape controls

Hold and steer the on-screen joystick with a mouse or touch, or focus the game and hold
the arrow keys or WASD. The joystick also accepts keyboard input when focused.
Release the control to stop; movement is continuous and walls block or slide the runner.
Use **View full maze** to switch camera views.

Use **Hide as a present** to toggle a disguise for as long as you like, including while
moving. Guards cannot spot a disguised runner, but hiding after a guard spots you
does not stop its chase. Guards look up to three tiles ahead, cannot see through walls,
and pursue at 1.25 times the runner's maximum speed. Some patrol and pause to look
around at corners; others stay in place and scan their surroundings.

The host simulates movement and guards separately for each runner. A disconnected or backgrounded
controller stops automatically after a short timeout. Getting caught returns the runner
to the open start tile of the current stage; reaching the gold exit starts the next
maze and ends any pursuit without resetting the race clock.
