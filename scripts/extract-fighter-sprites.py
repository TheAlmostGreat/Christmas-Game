"""Rebuild selected-character atlases from supplied artwork (requires Pillow)."""

from collections import deque
from pathlib import Path
import argparse

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SHEETS = {name: Image.open(ROOT / f"public/sprites/{name}.png").convert("RGBA")
          for name in ("allsprites", "chrissprites")}
ROWS = [(51, 129), (132, 208), (211, 287), (290, 365), (368, 446),
        (449, 520), (523, 597), (600, 673), (676, 748), (751, 825),
        (828, 904), (907, 1002)]
CATEGORIES = [(178, 302), (440, 619), (622, 746), (748, 899),
              (901, 1123), (1125, 1223), (1225, 1377), (1379, 1532)]
ATLAS = Image.new("RGBA", (200 * 19, 120 * 12))
LOBBY = Image.new("RGBA", (80 * 5, 96 * 12))


def cutout(image):
    """Flood smooth paper gradients without crossing the supplied dark outlines."""
    pixels = image.load()
    width, height = image.size
    colors = list(image.get_flattened_data())
    queue = deque([(x, y) for x in range(width) for y in (0, height - 1)]
                  + [(x, y) for y in range(height) for x in (0, width - 1)])
    queue.extend((x, y) for x in (5, 10, width - 11, width - 6) for y in (5, 10, height - 11, height - 6))
    seen = set()
    while queue:
        x, y = queue.popleft()
        if (x, y) in seen or not (0 <= x < width and 0 <= y < height):
            continue
        seen.add((x, y))
        red, green, blue, _ = pixels[x, y]
        if not (red > 75 and green > 65 and blue > 45 and 0 <= red - green < 65
                and 0 <= green - blue < 65 and red - blue < 110):
            continue
        pixels[x, y] = (0, 0, 0, 0)
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if 0 <= nx < width and 0 <= ny < height:
                neighbor = colors[ny * width + nx]
                if max(abs(a - b) for a, b in zip((red, green, blue), neighbor[:3])) < 32:
                    queue.append((nx, ny))
    return image


def silhouettes(image, isolated=False):
    pixels = image.load()
    remaining = {(x, y) for y in range(image.height) for x in range(image.width)
                 if pixels[x, y][3]}
    boxes = []
    while remaining:
        seed = remaining.pop()
        queue, points = [seed], [seed]
        while queue:
            x, y = queue.pop()
            for point in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                if point in remaining:
                    remaining.remove(point)
                    queue.append(point)
                    points.append(point)
        xs, ys = [p[0] for p in points], [p[1] for p in points]
        if len(points) > 400 and max(xs) - min(xs) > 8:
            box = (min(xs), min(ys), max(xs) + 1, max(ys) + 1)
            if isolated:
                layer = Image.new("RGBA", image.size)
                for point in points:
                    layer.putpixel(point, pixels[point])
                boxes.append((box, layer))
            else:
                boxes.append(box)
    return sorted(boxes, key=lambda item: item[0] if isolated else item)


def frames(image, count):
    """Prefer whole silhouettes; split connected poses at animation-cell boundaries."""
    width = image.width / count
    parts = silhouettes(image, isolated=True)
    if len(parts) == count and all(box[2] - box[0] <= width * 1.6 for box, _ in parts):
        return [layer.crop(box) for box, layer in parts]
    edges = [round(frame * width) for frame in range(count + 1)]
    result = []
    for left, right in zip(edges, edges[1:]):
        cell = image.crop((left, 0, right, image.height))
        boxes = silhouettes(cell)
        if not boxes:
            raise ValueError(f"No character in frame {left}-{right}")
        box = max(boxes, key=lambda item: (item[2] - item[0]) * (item[3] - item[1]))
        result.append(cell.crop(box))
    return result


def running_frames(image):
    """Keep whole disconnected poses even when they cross nominal grid lines."""
    parts = silhouettes(image, isolated=True)
    result = []
    for box, layer in parts[:3]:
        if box[2] - box[0] > image.width / 5 * 1.6:
            break
        result.append(layer.crop(box))
    if not result:
        raise ValueError("No isolated running poses")
    while len(result) < 3:
        result.append(result[-1])
    return result


def place(image, column, row, scale, center=None, max_height=96, fit_width=False):
    bounds = image.getbbox()
    if not bounds:
        raise ValueError(f"Empty sprite at row {row}, column {column}")
    if center is None:
        center = (bounds[0] + bounds[2]) / 2
    scale = min(scale, max_height / (bounds[3] - bounds[1]))
    if fit_width:
        scale = min(scale, 130 / max(1, bounds[2] - center), 66 / max(1, center - bounds[0]))
    cropped = image.crop(bounds)
    cropped = cropped.resize((round(cropped.width * scale), round(cropped.height * scale)),
                             Image.Resampling.LANCZOS)
    cell = Image.new("RGBA", (200, 120))
    cell.alpha_composite(cropped, (round(68 + (bounds[0] - center) * scale), 120 - cropped.height))
    ATLAS.alpha_composite(cell, (column * 200, row * 120))
    if column < 5:
        LOBBY.alpha_composite(cell.crop((28, 24, 108, 120)), (column * 80, row * 96))

def special_frames(image, row):
    """Isolate overlapping signature silhouettes instead of clipping at grid lines."""
    poses = {
        0: [((0,), 26), ((1,), 69), ((2,), 126)],
        1: [((0,), 28), ((1,), 104), ((2,), 167)],
        2: [((0,), 27), ((1,), 117), ((1,), 117)],
        3: [((0,), 31), ((1,), 121), ((1,), 121)],
        5: [((0,), 29), ((1,), 137), ((1,), 137)],
        6: [((0,), 39), ((1,), 138), ((1,), 138)],
        7: [((0,), 30), ((1,), 77), ((2,), 136)],
        8: [((0,), 31), ((1,), 100), ((2, 3), 153)],
        9: [((0, 1), 31), ((2,), 160), ((2,), 160)],
        10: [((0,), 31), ((0, 1), 31), ((0, 2), 31)],
        11: [((0,), 32), ((1,), 83), ((1,), 83)],
    }[row]
    parts = silhouettes(image, isolated=True)
    result = []
    for indices, center in poses:
        combined = Image.new("RGBA", image.size)
        for index in indices:
            box, layer = parts[index]
            offset = (67 - box[0], 0) if row == 10 and index else (0, 0)
            combined.alpha_composite(layer, offset)
        result.append((combined, center))
    return result


def build_atlases():
    for row, (top, bottom) in enumerate(ROWS):
        # Only Chris uses the alternate sheet, whose frame grid differs slightly.
        chris = row == 4
        source = SHEETS["chrissprites" if chris else "allsprites"]
        if chris:
            top, bottom = 363, 440
            categories = [(176, 304), (440, 616), (618, 744), (747, 896),
                          (898, 1126), (1129, 1226), (1229, 1384), (1388, 1530)]
        else:
            categories = CATEGORIES
        images = [cutout(source.crop((left, top, right, bottom))) for left, right in categories]
        idle = frames(images[0], 3)[0]
        scale = 80 / idle.height
        place(idle, 0, row, scale, max_height=80)
        running = running_frames(images[1])
        for frame in range(3):
            place(running[frame], 1 + frame, row, scale, max_height=80)
        place(frames(images[2], 3)[1], 4, row, scale, max_height=80)
        for start, category, count in [(5, 3, 3), (11, 5, 2)]:
            poses = frames(images[category], count)
            for frame in range(count):
                place(poses[frame], start + frame, row, scale)
        for frame, (left, right) in enumerate([(0, 46), (46, 88), (85, images[6].width)]):
            image = images[6].crop((left, 0, right, images[6].height))
            place(image, 13 + frame, row, scale)
        victory = images[7].crop((0, 0, 46, images[7].height))
        for frame in range(3):
            place(victory, 16 + frame, row, scale)
        if chris:
            specials = [(907, 961, 930), (961, 1012, 985), (1012, 1126, 1039)]
            for frame, (left, right, center) in enumerate(specials):
                place(images[4].crop((left - 898, 0, right - 898, bottom - top)),
                      8 + frame, row, scale, center - left, fit_width=True)
        else:
            for frame, (pose, center) in enumerate(special_frames(images[4], row)):
                place(pose, 8 + frame, row, scale, center, fit_width=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fighter-only", action="store_true", help="Leave the waiting-room atlas unchanged.")
    args = parser.parse_args()
    build_atlases()
    ATLAS.quantize(colors=256, method=Image.Quantize.FASTOCTREE).save(
        ROOT / "public/sprites/fighter-characters.png", optimize=True)
    if not args.fighter_only:
        LOBBY.quantize(colors=256, method=Image.Quantize.FASTOCTREE).save(
            ROOT / "public/sprites/lobby-characters.png", optimize=True)
