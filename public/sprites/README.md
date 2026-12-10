# Selected-character sprites

Both generated atlases use `allsprites.png` for every character except Chris.
**Only Chris's row uses `chrissprites.png`.** These are extracted supplied sprites,
not newly generated character art. Source-sheet paper is removed to transparency.

Rows are Harry, Amber, Andrew, Nina, Chris, Lauren, Mark, Julia B, Julia E, Alex,
Graham and Taylor. `characterSpriteRows` in `LobbyCharacter.tsx` maps persisted
avatar IDs to rows, including both Julias.

## Waiting room

`lobby-characters.png` is 240 x 960, with five 48 x 80 cells per row: standing,
three running poses, then jumping. The lobby scales each cell to 60 x 100.

## Festive Fighters

`fighter-characters.png` is 3040 x 1200, with 19 cells of 160 x 100 per row.
The first five cells contain the same standing, running and jumping poses used
in the lobby. Other columns are jab (5-7), signature/special (8-10), hit (11-12),
fall/KO (13-15), and victory (16-18). Complete signature and victory poses are
held when needed rather than displaying isolated props in place of a character.
Chris uses his alternate signature frames.

Rebuild both atlases with `python scripts/extract-fighter-sprites.py` after
installing Pillow in a development environment. The script records the different
frame grids for the two sources, removes edge-connected paper while preserving
outlined clothing, normalizes character height, and aligns feet to the cell
bottom. No image tooling is needed at runtime.
