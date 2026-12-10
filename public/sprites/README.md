
# Lobby characters

`lobby-characters.png` is a transparent atlas extracted from the supplied
`chrissprites.png`, not newly generated character art. The sheet background and
disconnected neighboring sprite fragments have been removed.

The atlas is 240 x 960 pixels, with five 48 x 80 cells per row: standing,
three running frames, then jumping. Rows follow the source sheet: Harry, Amber,
Andrew, Nina, Chris, Lauren, Mark, Julia B, Julia E, Alex, Graham, Taylor.
`LobbyCharacter.tsx` maps persisted avatar IDs to these rows; the lobby stylesheet
scales cells to 60 x 100 and animates only the three running frames.

Source crop bounds (exclusive right/bottom): frame columns 178-220, 442-483,
483-519, 519-552, 662-703; row bounds 44-120, 123-198, 202-279, 283-359,
363-440, 445-517, 522-597, 602-672, 678-743, 749-823, 829-907, 913-1000.
Each extracted figure is centered horizontally and aligned to the cell bottom.
