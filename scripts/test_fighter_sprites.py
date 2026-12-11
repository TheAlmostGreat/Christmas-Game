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
                    cells = [atlas.crop((column * 200, row * 120, (column + 1) * 200, (row + 1) * 120))
                             for column in range(8, 11)]
                    self.assertTrue(all(cell.getbbox() for cell in cells))
                    self.assertGreater(len({cell.tobytes() for cell in cells}), 1)
                    self.assertTrue(all(sum(cell.getchannel("A").histogram()[128:]) > 500 for cell in cells))
        harry = [SPRITES.ATLAS.crop((column * 200, 0, (column + 1) * 200, 120)).tobytes()
                 for column in range(8, 11)]
        self.assertEqual(len(set(harry)), 3)

    def test_alex_poses_keep_the_full_silhouette_in_both_atlases(self):
        top, bottom = SPRITES.ROWS[9]
        source = SPRITES.cutout(SPRITES.SHEETS["allsprites"].crop((440, top, 619, bottom)))
        poses = SPRITES.running_frames(source)
        self.assertEqual([pose.width for pose in poses],
                         [box[2] - box[0] for box in SPRITES.silhouettes(source)[:3]])
        idle = SPRITES.frames(SPRITES.cutout(SPRITES.SHEETS["allsprites"].crop((178, top, 302, bottom))), 3)[0]
        for atlas, width, height in ((SPRITES.ATLAS, 200, 120), (SPRITES.LOBBY, 80, 96),
                                      (Image.open(ROOT / "public/sprites/fighter-characters.png").convert("RGBA"), 200, 120),
                                      (Image.open(ROOT / "public/sprites/lobby-characters.png").convert("RGBA"), 80, 96)):
            for column, pose in enumerate([idle, *poses]):
                with self.subTest(width=width, column=column):
                    box = atlas.crop((column * width, 9 * height, (column + 1) * width, 10 * height)).getbbox()
                    self.assertIsNotNone(box)
                    self.assertAlmostEqual(box[2] - box[0], round(pose.width * 80 / idle.height), delta=1)
                    self.assertGreater(box[0], 0)
                    self.assertLess(box[2], width)

    def test_overlapping_amber_frames_do_not_include_the_previous_bat(self):
        top, bottom = SPRITES.ROWS[1]
        source = SPRITES.cutout(SPRITES.SHEETS["allsprites"].crop((901, top, 1123, bottom)))
        middle, _ = SPRITES.special_frames(source, 1)[1]
        self.assertEqual(middle.getpixel((80, 10))[3], 0)
        self.assertGreater(sum(middle.getchannel("A").histogram()[128:]), 500)


if __name__ == "__main__":
    unittest.main()
