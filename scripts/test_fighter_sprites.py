"""Focused sprite regressions; run with python -m unittest discover -s scripts -p 'test_fighter_sprites.py'."""

import importlib.util
from pathlib import Path
import unittest

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("fighter_sprites", ROOT / "scripts/extract-fighter-sprites.py")
SPRITES = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(SPRITES)


class FighterSpriteTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        SPRITES.build_atlases()

    def test_every_character_has_visible_and_changing_signature_art(self):
        for atlas in (SPRITES.ATLAS, Image.open(ROOT / "public/sprites/fighter-characters.png").convert("RGBA")):
            for row in range(12):
                with self.subTest(row=row):
                    cells = [atlas.crop((column * 160, row * 100, (column + 1) * 160, (row + 1) * 100))
                             for column in range(8, 11)]
                    self.assertTrue(all(cell.getbbox() for cell in cells))
                    self.assertGreater(len({cell.tobytes() for cell in cells}), 1)
                    self.assertTrue(all(sum(cell.getchannel("A").histogram()[128:]) > 500 for cell in cells))
        harry = [SPRITES.ATLAS.crop((column * 160, 0, (column + 1) * 160, 100)).tobytes()
                 for column in range(8, 11)]
        self.assertEqual(len(set(harry)), 3)

    def test_overlapping_amber_frames_do_not_include_the_previous_bat(self):
        top, bottom = SPRITES.ROWS[1]
        source = SPRITES.cutout(SPRITES.SHEETS["allsprites"].crop((901, top, 1123, bottom)))
        middle, _ = SPRITES.special_frames(source, 1)[1]
        self.assertEqual(middle.getpixel((80, 10))[3], 0)
        self.assertGreater(sum(middle.getchannel("A").histogram()[128:]), 500)


if __name__ == "__main__":
    unittest.main()
