# Selected-character sprites

Both generated atlases use `allsprites.png` for every character except Chris.
**Only Chris's row uses `chrissprites.png`.** These are extracted supplied sprites,
not newly generated character art. Source-sheet paper is removed to transparency.

Rows are Harry, Amber, Andrew, Nina, Chris, Lauren, Mark, Julia B, Julia E, Alex,
Graham and Taylor. `characterSpriteRows` in `LobbyCharacter.tsx` maps persisted
avatar IDs to rows, including both Julias.

## Waiting room

`lobby-characters.png` is 400 x 1152, with five 80 x 96 cells per row: standing,
three running poses, then jumping. The lobby scales each cell to 100 x 120.

## Festive Fighters

`fighter-characters.png` is 3800 x 1440, with 19 cells of 200 x 120 per row.
The first five cells contain the same standing, running and jumping poses used
in the lobby. Other columns are jab (5-7), signature/special (8-10), hit (11-12),
fall/KO (13-15), and victory (16-18). Complete signature and victory poses are
held when needed rather than displaying isolated props in place of a character.
Signature silhouettes are isolated before compositing: adjacent source poses can
overlap horizontally, and their cells are not equally spaced. Each character now
advances through its available signature poses (including Harry's money bag).
Graham retains his body alongside the dogs, and Julia E retains the thrown laptop.
Wide signatures are fitted to the sprite cell. Chris uses his alternate signature
frames.

Rebuild both atlases with `python scripts/extract-fighter-sprites.py` after
installing Pillow in a development environment. The script records the different
frame grids for the two sources, removes edge-connected paper while preserving
outlined clothing, normalizes character height, and aligns feet to the cell
bottom. Poses are isolated where possible to avoid clipping them at grid lines;
when adjacent running poses are inseparable, the last isolated pose is held.
No image tooling is needed at runtime.

Use `python scripts/extract-fighter-sprites.py --fighter-only` to update just the
fighter atlas, preserving the waiting-room atlas. With Pillow installed, run
`python -m unittest discover -s scripts -p 'test_fighter_sprites.py'` to validate
visible, changing signature poses and overlapping-frame extraction.
