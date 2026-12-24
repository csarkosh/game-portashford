#!/usr/bin/env python3
"""Colour statistics of the stills and each one beside its live picture.

Usage: python3 -I tools/redhunt/stills.py <dir> <live-reference-dir>

Reads <dir>/<view>.png (every picture the stills tool took), writes <dir>/stats.json ({ view: { luma, r, g, b } }, means over the picture on
0-255, luma = 0.2126 r + 0.7152 g + 0.0722 b on the sRGB values as stored) and <dir>/beside/<view>.png (the view at left, its paired live
picture at right, both labelled). A view with no pair in PAIRS (`gate-side`, `gate-mill`, `gate-lodge`, `mark-near`, `shortcut-out`, `fence-corner`) gets statistics only.
"""
import json
import os
import sys

from PIL import Image, ImageDraw, ImageStat

# The one table: a view's name and the live game's picture it is judged against.
PAIRS = {
    "start": "03-first-view.png",
    "tower-10": "14-toward-tower-3s.png",
    "glade-out": "05-turn-2.png",
    "path-mid": "06-turn-3.png",
    "path-deep": "10-walk-15s.png",
    "site-gate": "09-walk-10s.png",
    "site-in": "20-walk-01.png",
    "church-19": "03-first-view.png",
    "church-10": "14-toward-tower-3s.png",
    "phone-1": "16-at-tower.png",
    "hunt-8s": "20-hunt-03.png",
    "sexton-near": "20-hunt-04.png",
    "gate-well": "19-walk-06.png",
    "pole-near": "03-first-view.png",
}
# The names of the pictures the stills tool writes: the views and the hunt's two. `stills.mjs` reads this list from here.
NAMES = ["start", "tower-10", "glade-out", "path-mid", "path-deep", "site-gate", "site-in", "church-19", "church-10", "phone-1", "gate-side", "gate-mill", "gate-well", "gate-lodge", "pole-near", "mark-near", "shortcut-out", "fence-corner", "hunt-start", "hunt-8s", "sexton-near"]
LABEL_H = 28
WIDTH = 960  # each picture of a pair is scaled to this wide


def stats_of(img):
    r, g, b = ImageStat.Stat(img.convert("RGB")).mean
    return {
        "luma": round(0.2126 * r + 0.7152 * g + 0.0722 * b, 2),
        "r": round(r, 2),
        "g": round(g, 2),
        "b": round(b, 2),
    }


def labelled(img, text):
    h = round(img.height * WIDTH / img.width)
    out = Image.new("RGB", (WIDTH, h + LABEL_H), (0, 0, 0))
    out.paste(img.convert("RGB").resize((WIDTH, h), Image.LANCZOS), (0, LABEL_H))
    ImageDraw.Draw(out).text((8, 8), text, fill=(255, 255, 255))
    return out


def main(argv):
    if len(argv) == 2 and argv[1] == "--names":
        print("\n".join(NAMES))
        return 0
    if len(argv) != 3:
        print("usage: stills.py <dir> <live-reference-dir>", file=sys.stderr)
        return 2
    out_dir, live_dir = argv[1], argv[2]
    # Only the pictures the stills tool writes (`NAMES`); any other file in the folder is not measured or paired.
    names = [n for n in NAMES if os.path.exists(os.path.join(out_dir, n + ".png"))]
    stats = {}
    os.makedirs(os.path.join(out_dir, "beside"), exist_ok=True)
    for name in names:
        mine = Image.open(os.path.join(out_dir, name + ".png"))
        stats[name] = stats_of(mine)
        if mine.size != (1280, 720):
            print("%s is %dx%d, not 1280x720" % (name, mine.width, mine.height), file=sys.stderr)
            return 1
        pair = PAIRS.get(name)
        if pair is None:
            continue
        live = Image.open(os.path.join(live_dir, pair))
        left = labelled(mine, name + "  (rebuilt, luma %.1f)" % stats[name]["luma"])
        right = labelled(live, pair + "  (live, luma %.1f)" % stats_of(live)["luma"])
        both = Image.new("RGB", (left.width + right.width, max(left.height, right.height)), (0, 0, 0))
        both.paste(left, (0, 0))
        both.paste(right, (left.width, 0))
        both.save(os.path.join(out_dir, "beside", name + ".png"))
    with open(os.path.join(out_dir, "stats.json"), "w") as f:
        json.dump(stats, f, indent=2)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
