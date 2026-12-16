"""Draws the spell icons in public/spell-icons from tools/spell-icons.txt.

Usage: python tools/build-spell-icons.py path/to/game-icons [output folder]
Needs Pillow, Microsoft Edge, and a copy of https://github.com/game-icons/icons.

Each line of spell-icons.txt is: spell-id | colour | layer; layer; ...
A layer is: name [x y size [rotation]], on a 100 x 100 grid, by default 50 50 100 0.
A name is a line drawing from MOTIFS below, or else a shape from game-icons.
Prefix = fills the shape instead of outlining it, ~ mirrors it.
"""
import io
import math
import re
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image

TOOLS = Path(__file__).parent
SIZE = 128
COLUMNS = 20
EDGE = Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe")

# Light core, main colour, dark tint
COLOURS = {
    "fire": ("#ffedb8", "#ff9326", "#d9480a"),
    "red": ("#ffd6c4", "#ff4b2b", "#a8180f"),
    "acid": ("#fbffc0", "#cfe61e", "#7d960b"),
    "heal": ("#d8fff6", "#2fdcc2", "#0c8a80"),
    "green": ("#ddffe6", "#36dd75", "#0f8a45"),
    "purple": ("#ffe3ff", "#cd5bec", "#7d25a0"),
    "violet": ("#f0e6ff", "#9c74f5", "#5434b8"),
    "storm": ("#e6f1ff", "#4a86ff", "#1d43cf"),
    "cold": ("#e2fcff", "#2ec8f5", "#0c78b5"),
    "arcane": ("#f0fdff", "#86d8ee", "#34849f"),
    "gold": ("#fff5c4", "#ffbe2b", "#b3750a"),
    "holy": ("#ffffd2", "#eddc33", "#a3920f"),
    "tan": ("#fff6e0", "#ffc878", "#a8702c"),
    "pink": ("#ffe3e8", "#ff6a8a", "#b02548"),
    "white": ("#ffffff", "#e8e2d4", "#8f8675"),
}


# ---- Line drawings ----

def circle(x, y, r):
    return f"M{x - r:.1f} {y}a{r} {r} 0 1 0 {2 * r} 0a{r} {r} 0 1 0 {-2 * r} 0Z"


def polar(r, degrees, x=50, y=50):
    angle = math.radians(degrees - 90)
    return f"{x + r * math.cos(angle):.1f} {y + r * math.sin(angle):.1f}"


def rays(inner, outer, count, start=0, span=360, x=50, y=50):
    step = span / (count if span == 360 else count - 1)
    return "".join(f"M{polar(inner, start + i * step, x, y)}L{polar(outer, start + i * step, x, y)}" for i in range(count))


def spiral(x, y, r, turns, start=0, inner=0, direction=1):
    points = [polar(inner + (r - inner) * i / 60, start + direction * 360 * turns * i / 60, x, y) for i in range(61)]
    return "M" + "L".join(points)


def star(points, outer, inner, x=50, y=50, start=0):
    step = 180 / points
    return "M" + "L".join(polar(outer if i % 2 == 0 else inner, start + i * step, x, y) for i in range(points * 2)) + "Z"


def snowflake(r=42, x=50, y=50):
    path = ""
    for i in range(6):
        a = i * 60
        path += f"M{x} {y}L{polar(r, a, x, y)}"
        for d in (0.5, 0.75):
            path += f"M{polar(r * (d + 0.22), a - 18, x, y)}L{polar(r * d, a, x, y)}L{polar(r * (d + 0.22), a + 18, x, y)}"
    return path


def web():
    path = rays(0, 46, 8)
    for r in (16, 28, 39):
        for i in range(8):
            path += f"M{polar(r, i * 45)}Q{polar(r * 0.78, i * 45 + 22.5)} {polar(r, i * 45 + 45)}"
    return path


def waves(ys, left=10, right=90, height=7):
    width = (right - left) / 4
    return "".join(f"M{left} {y}" + "".join(f"q{width / 2:.1f} {-height if i % 2 == 0 else height} {width:.1f} 0" for i in range(4)) for y in ys)


def dome():
    rows = [(84, [8, 29, 50, 71, 92]), (54, [14, 38, 62, 86]), (28, [28, 50, 72])]
    path = "M8 84C4 40 26 12 50 12S96 40 92 84Z"
    for (y1, a), (y2, b) in zip(rows, rows[1:]):
        path += f"M{b[0]} {y2}H{b[-1]}" + "".join(f"M{p} {y1}L{q} {y2}" for i, p in enumerate(a) for q in b[max(0, i - 1):i + 1])
    return path + "M28 28L50 12L72 28M50 28V12"


def lined_figure():
    """A person made of horizontal lines."""
    widths = [(10, 7), (16, 8), (22, 6), (30, 20), (37, 29), (44, 30), (51, 14), (58, 14), (65, 14)]
    path = "".join(f"M{50 - w} {y}H{50 + w}" for y, w in widths)
    return path + "".join(f"M{50 - 16} {y}H46M54 {y}H{50 + 16}" for y in (72, 79, 86, 93))


BOLT = "M58 6L24 54H46L36 94L78 40H54Z"
MAN = circle(50, 18, 9) + "M14 38L40 33H60L86 38L84 46L62 46L63 62L72 94H62L50 68L38 94H28L37 62L38 46L16 46Z"
SWORD = "M50 4L57 16V64H43V16ZM28 64H72V71H28ZM46 71V88H54V71M50 88a5 5 0 1 0 .1 0"
SHIELD = "M50 8C62 17 76 19 88 18C88 56 76 80 50 94C24 80 12 56 12 18C24 19 38 17 50 8Z"
FLAME = "M50 94C26 94 16 78 18 62C20 46 34 40 34 20C46 26 50 36 50 46C56 40 58 24 54 6C76 22 84 46 82 64C80 82 70 94 50 94Z"
CROSS = "M36 12H64V36H88V64H64V88H36V64H12V36H36Z"

MOTIFS = {
    "cross": CROSS,
    "cracked-cross": CROSS + "M64 12L52 34L60 46L46 54L54 70L44 88M12 50L30 44L46 54M60 46L74 54L88 46",
    "flared-cross": "M38 10H62C60 26 60 40 60 40S74 40 90 38V62C74 60 60 60 60 60S60 74 62 90H38C40 74 40 60 40 60S26 60 10 62V38C26 40 40 40 40 40S40 26 38 10Z",
    "slash": "M12 12L88 88",
    "star8": "M50 6V94M6 50H94M20 20L80 80M80 20L20 80",
    "sparkle": "M50 10L56 44L90 50L56 56L50 90L44 56L10 50L44 44Z",
    "plus": "M50 14V86M14 50H86",
    "burst": star(9, 46, 22),
    "burst6": star(6, 46, 18),
    "rays": rays(33, 46, 12),
    "rays-long": rays(22, 47, 14),
    "rays-wide": rays(28, 48, 16),
    "rays-top": rays(37, 48, 5, -60, 120, 50, 62),
    "rays-down": "M50 6V30M30 8L24 30M70 8L76 30",
    "fan": "M50 4L16 92M50 4L38 92M50 4L62 92M50 4L84 92",
    "beams-corner": rays(14, 62, 5, 185, 80, 92, 6),
    "ring": circle(50, 50, 44),
    "ring-in": circle(50, 50, 33),
    "disc": circle(50, 50, 15),
    "dashes": "".join(f"M{polar(44, a)}A44 44 0 0 1 {polar(44, a + 34)}" for a in range(0, 360, 60)),
    "bolt": BOLT,
    "bolts": "M50 46L26 10L34 34L10 22L44 54ZM56 46L88 8L82 34L94 36L60 56ZM48 58L10 90L34 84L30 94L56 64ZM60 60L92 82L74 80L82 94L54 66Z",
    "zigzag": "M6 84L34 74L24 62L54 54L46 42L84 22M14 94L44 82L36 72L66 62L58 50L88 34",
    "drop": "M50 8C64 32 76 48 76 64A26 26 0 0 1 24 64C24 48 36 32 50 8Z",
    "ripple": "M28 80a22 8 0 1 0 44 0M12 80a38 14 0 1 0 76 0",
    "chevrons": "M14 10L34 34L14 56L34 88M36 10L58 34L36 56L58 88M60 10L82 34L60 56L82 88",
    "fog": "M42 12H58M34 24H66M28 36H72M22 48H78M18 60H82M12 72H88M8 84H92",
    "smoke": "M26 8C14 22 40 30 26 46S38 62 28 70M50 6C38 20 64 28 50 44S62 60 52 68M74 8C62 22 88 30 74 46S86 62 76 70",
    "puddle": "M14 84C10 72 26 72 32 76C38 66 62 66 66 76C76 70 90 74 86 84C80 96 22 96 14 84Z",
    "triskele": "".join(spiral(x, y, 19, 1.6, a, 2) for x, y, a in ((50, 26, 180), (27, 68, 60), (73, 68, 300))) + "M50 45V50M50 50L42 55M50 50L58 55",
    "spiral": spiral(50, 50, 42, 2.6, 0, 3),
    "spiral-ring": spiral(50, 50, 33, 3, 0, 2) + circle(50, 50, 43),
    "thorn-spiral": spiral(50, 50, 34, 2.6, 0, 3) + rays(37, 48, 12),
    "swirl": spiral(50, 50, 42, 1.4, 40, 10) + spiral(50, 50, 42, 1.4, 160, 10) + spiral(50, 50, 42, 1.4, 280, 10),
    "frame": "M10 10H90V90H10ZM10 34L34 10M66 10L90 34M90 66L66 90M34 90L10 66",
    "box": "M4 16H96M4 84H96M16 4V96M84 4V96",
    "scan": "M8 28H26V8M74 8V28H92M92 72H74V92M26 92V72H8",
    "door": "M22 92V42C22 22 34 10 50 10S78 22 78 42V92Z",
    "doors": "M14 94V44C14 20 30 6 50 6S86 20 86 44V94ZM28 94V48C28 30 38 20 50 20S72 30 72 48V94M41 94V52C41 40 45 34 50 34S59 40 59 52V94",
    "eye": "M4 52C20 28 36 20 50 20S80 28 96 52C80 74 64 82 50 82S20 74 4 52Z",
    "iris": circle(50, 51, 18),
    "pupil": circle(50, 51, 6),
    "iris-rays": rays(8, 22, 12, 0, 360, 50, 51),
    "lashes": "M10 34C24 62 76 62 90 34M16 46L6 58M28 55L20 72M42 59L39 78M58 59L61 78M72 55L80 72M84 46L94 58",
    "crescent": "M62 10A42 42 0 1 0 90 66A36 36 0 0 1 62 10Z",
    "snow": snowflake(),
    "shards": "M24 92L12 50L26 22L38 50ZM50 92L40 38L54 6L64 40ZM76 92L64 56L78 30L90 58Z",
    "icicles": "M4 12H96M10 12L17 44L24 12M24 12L33 70L42 12M42 12L50 40L57 12M57 12L67 84L76 12M76 12L83 48L90 12",
    "ice-wall": waves([], 0, 0) + "M6 8L14 34L22 12L30 44L40 14L48 38L58 8L66 42L76 14L84 36L94 10M6 40L14 62L24 44L32 76L42 48L52 70L60 42L70 74L78 46L86 66L94 42M6 70L14 92L24 78L34 94L46 80L56 94L66 78L76 94L86 76L94 92",
    "flame": FLAME,
    "flame-ring": "M30 88A34 34 0 1 1 70 88M22 52C12 40 18 26 24 18C26 28 32 28 34 34M44 25C38 14 46 8 52 2C54 12 60 16 58 25M72 33C76 26 80 26 82 14C90 26 92 40 80 50",
    "flames": "M8 92C2 66 20 56 16 34C28 44 28 56 30 62C38 46 34 26 44 6C54 26 50 40 58 52C62 42 62 34 70 24C70 44 94 62 90 92M28 92C26 78 36 74 38 62C44 72 46 78 44 92M58 92C56 80 62 76 66 66C72 78 72 84 70 92",
    "spikes": "M6 92L14 40L26 78L30 22L44 74L52 6L60 74L74 24L76 78L88 42L94 92",
    "shield": SHIELD,
    "waves": waves((24, 41, 58, 75), 8, 92, 14),
    "waves2": waves((40, 60), 6, 94, 16),
    "wave-low": waves((78, 91), 8, 92, 10),
    "wind": "M6 36H62C80 36 82 14 66 14C56 14 54 24 60 28M6 50H82C98 50 98 30 84 30M6 64H66C84 64 84 88 68 88C58 88 56 78 62 74",
    "heart": "M50 90C20 66 8 50 8 32C8 8 40 4 50 28C60 4 92 8 92 32C92 50 80 66 50 90Z",
    "jar": "M32 8H68V16C68 22 64 24 64 28C80 38 82 56 74 70L68 92H32L26 70C18 56 20 38 36 28C36 24 32 22 32 16Z",
    "flask": "M36 10C42 14 42 18 42 24V38L14 80C12 88 16 92 24 92H76C84 92 88 88 86 80L58 38V24C58 18 58 14 64 10M30 58H70",
    "hourglass": "M18 8H82M18 92H82M26 8C26 34 44 42 44 50S26 66 26 92M74 8C74 34 56 42 56 50S74 66 74 92M38 30H62M34 84L50 70L66 84",
    "web": web(),
    "link": "M8 50a14 10 0 1 0 28 0a14 10 0 1 0-28 0M28 50H72M64 50a14 10 0 1 0 28 0a14 10 0 1 0-28 0",
    "question": "M34 32C34 12 66 12 66 32C66 48 50 46 50 64M50 76V82",
    "head": "M50 8C76 8 82 28 80 44C90 44 88 62 78 62C74 80 62 92 50 92S26 80 22 62C12 62 10 44 20 44C18 28 24 8 50 8Z",
    "bust": circle(50, 28, 17) + "M14 94C14 66 28 54 50 54S86 66 86 94",
    "target": "M50 4V36M50 64V96M4 50H36M64 50H96" + "".join(f"M{polar(38, a)}A38 38 0 0 1 {polar(38, a + 60)}" for a in (15, 105, 195, 285)),
    "dome": dome(),
    "sword": SWORD,
    "man": MAN,
    "lined-man": lined_figure(),
    "arrow": "M8 92L76 24M50 14L90 10L86 50ZM8 92L10 70M8 92L30 90M20 80L22 58M20 80L42 78",
    "arrow-down": "M50 6V64M28 60H72L50 94Z",
    "arrow-up": "M50 6L86 46H64V92H36V46H14Z",
    "arrows-v": "M50 2L70 16M50 2L30 16M50 14L70 28M50 14L30 28M50 98L70 84M50 98L30 84M50 86L70 72M50 86L30 72",
    "arrows-4": "M50 2L60 14H40ZM50 98L60 86H40ZM2 50L14 40V60ZM98 50L86 40V60Z",
    "rays3": "M14 6L34 46M42 66L52 88M46 6L58 32M64 46L86 94M78 10L90 36M10 40L20 60M26 72L34 90",
    "streaks": "M22 22H74M34 41H86M14 60H64M28 79H80",
    "ground": "M8 92H92",
    "diamond": "M50 8L78 50L50 92L22 50Z",
    "rune": "M50 6V94M50 24L80 50L50 76L20 50ZM20 50L6 36M20 50L6 64M80 50L94 36M80 50L94 64",
    "glyph": "M50 12V88M12 50H88M50 12L60 24L50 36L40 24ZM50 88L60 76L50 64L40 76ZM12 50L24 40L36 50L24 60ZM88 50L76 40L64 50L76 60ZM10 10L32 18L24 24L28 34ZM90 10L68 18L76 24L72 34ZM10 90L32 82L24 76L28 66ZM90 90L68 82L76 76L72 66Z",
    "pentagon-cage": "M50 4L92 26V74L50 96L8 74V26ZM50 4V96M8 26L92 74M92 26L8 74",
    "bars": "M14 10H86V90H14ZM32 10V90M50 10V90M68 10V90",
    "stones": "M10 92L16 40L30 12L42 30L38 92M38 60L52 34L62 48V92M62 60L70 16L84 10L92 50L90 92",
    "bricks": "M8 16H92V88H8ZM8 40H92M8 64H92M36 16V40M66 16V40M22 40V64M52 40V64M80 40V64M36 64V88M66 64V88",
    "prism": "M50 10L88 82H12ZM2 52L34 44M64 40L98 28M67 47L98 44M71 54L98 60",
    "bubbles": circle(34, 62, 24) + circle(70, 34, 18) + circle(76, 76, 11),
    "mountain": "M4 88L34 26L50 56L64 34L96 88ZM24 46L34 52L44 44",
    "crack": "M50 4L40 28L58 42L38 60L54 74L46 96M40 28L14 22M58 42L88 34M38 60L10 70M54 74L86 82",
    "swords-orbit": "M50 4L55 14V34H45V14ZM38 34H62M4 50L14 45H34V55H14ZM34 38V62M50 96L55 86V66H45V86ZM38 66H62M96 50L86 45H66V55H86ZM66 38V62",
    "infinity": "M50 50C36 22 8 26 8 50S36 78 50 50S92 26 92 50S64 78 50 50Z",
    "tent": "M50 10L92 88H8ZM50 10V4M50 44L66 88H34Z",
    "disc3d": "M6 54a44 16 0 1 0 88 0a44 16 0 1 0-88 0M6 54C10 76 90 76 94 54",
    "ladder": "M36 4C30 30 42 60 34 96M66 4C60 30 72 60 64 96M35 22H65M36 42H67M37 62H67M35 82H66",
    "orbit": "M50 50m-46 0a46 17 0 1 0 92 0a46 17 0 1 0-92 0",
    "triangle": "M50 8L94 86H6Z",
    "trace": "M28 8L42 28L28 50L14 28ZM28 18L34 28L28 40L22 28ZM74 8L88 28L74 50L60 28ZM74 18L80 28L74 40L68 28ZM50 44L66 68L50 94L34 68ZM50 56L57 68L50 82L43 68Z",
    "petals": "".join(f"M50 50C{polar(30, a - 26)} {polar(47, a - 16)} {polar(46, a)}S{polar(30, a + 26)} 50 50" for a in range(0, 360, 45)),
    "skull": "M50 8C78 8 90 26 88 48C87 60 80 64 75 69V90H25V69C20 64 13 60 12 48C10 26 22 8 50 8ZM26 46L45 53L38 64L27 60ZM74 46L55 53L62 64L73 60ZM50 64L44 74H56ZM38 90V80M50 90V82M62 90V80",
    "dart": "M8 92L36 46L92 8L54 64Z",
    "fletch": "M6 34L88 58M88 58L60 30M88 58L48 76M58 49L36 22M58 49L24 62",
    "lasso": "M6 22C30 -4 78 8 66 34S12 50 24 74S84 92 92 64S62 40 56 56",
    "brambles": "".join(f"M{x} 94L{x + 9} 64L{x + 7} 42L{x + 20} 6M{x + 5} 78L{x - 5} 68M{x + 9} 60L{x + 20} 56M{x + 8} 46L{x - 4} 38M{x + 13} 26L{x + 24} 24" for x in (8, 37, 66)),
    "cloud": "M24 76C4 76 2 50 22 48C20 26 46 16 58 34C74 26 90 40 84 54C100 58 96 76 80 76Z",
    "ankh": "M50 46C26 30 30 6 50 6S74 30 50 46ZM50 46V94M22 54H78",
    "bell": "M50 14C70 14 74 32 76 54C78 70 84 76 90 80H10C16 76 22 70 24 54C26 32 30 14 50 14ZM50 14V4M41 80a9 12 0 0 0 18 0",
    "bolt-arrow": "M8 6L42 18L32 32L62 42L52 56L72 68M88 48L94 94L48 88Z",
}


def read_shapes(folder):
    """Maps shape names to files. Lorc and Delapouite first, then the others."""
    shapes = {}
    for author in ["lorc", "delapouite", *sorted(p.name for p in folder.iterdir() if p.is_dir())]:
        for file in (folder / author).glob("*.svg"):
            shapes.setdefault(file.stem, file)
    return shapes


def read_icons():
    icons = {}
    for line in (TOOLS / "spell-icons.txt").read_text("utf-8").splitlines():
        if line.strip() and not line.startswith("#"):
            spell, colour, layers = (part.strip() for part in line.split("|"))
            assert spell not in icons, f"{spell} is listed twice"
            icons[spell] = (colour, [layer.split() for layer in layers.split(";")])
    return icons


def draw_layer(layer, colours, shapes, used):
    name, *numbers = layer
    filled, mirrored, name = "=" in name, "~" in name, name.lstrip("=~")
    x, y, size, rotation = [float(n) for n in numbers] + [50, 50, 100, 0][len(numbers):]
    light, main, dark = colours
    if name in MOTIFS:
        data, box = [MOTIFS[name]], 100
    else:
        file = shapes[name]
        used.add(file.parent.name)
        data, box = re.findall(r'<path[^>]*?\bd="([^"]+)"', file.read_text("utf-8")), 512
        data = [d for d in data if not d.startswith("M0 0h512v512H0z")]
    scale = size / box
    paths = "".join(f'<path d="{d}"/>' for d in data)
    # Keeps the line width the same for every size.
    width = 1 / scale
    transform = f'translate({x} {y}) rotate({rotation}) scale({-scale if mirrored else scale} {scale}) translate({-box / 2} {-box / 2})'
    if filled:
        return (f'<g transform="{transform}" fill="{light}" stroke="{main}" stroke-width="{1.6 * width}">{paths}</g>',
                f'<g transform="{transform}" fill="{main}" stroke="{main}" stroke-width="{3 * width}">{paths}</g>')
    fill = "none" if name in MOTIFS else dark
    return (f'<g transform="{transform}" fill="{fill}" fill-opacity=".28" stroke="{main}" stroke-width="{4.2 * width}">{paths}</g>'
            f'<g transform="{transform}" fill="none" stroke="{light}" stroke-width="{1.7 * width}">{paths}</g>',
            f'<g transform="{transform}" fill="none" stroke="{main}" stroke-width="{7 * width}">{paths}</g>')


def draw_icon(number, colour, layers, shapes, used):
    colours = COLOURS[colour]
    sharp, glow = zip(*(draw_layer(layer, colours, shapes, used) for layer in layers))
    return f"""<svg viewBox="0 0 100 100"><defs>
<filter id="s{number}" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".055 .08" numOctaves="4" seed="{number % 7 + 3}"/><feDiffuseLighting surfaceScale="5" diffuseConstant="1" lighting-color="#7a6350"><feDistantLight azimuth="235" elevation="50"/></feDiffuseLighting></filter>
<radialGradient id="v{number}" r=".72"><stop offset=".3" stop-color="#0a0706" stop-opacity=".35"/><stop offset="1" stop-color="#0a0706" stop-opacity=".88"/></radialGradient>
<radialGradient id="b{number}"><stop offset="0" stop-color="{colours[1]}" stop-opacity=".3"/><stop offset="1" stop-color="{colours[2]}" stop-opacity="0"/></radialGradient>
<filter id="f{number}" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="3"/></filter></defs>
<rect width="100" height="100" filter="url(#s{number})"/><rect width="100" height="100" fill="url(#v{number})"/><rect width="100" height="100" fill="url(#b{number})"/>
<g transform="translate(10 10) scale(.8)" stroke-linejoin="round" stroke-linecap="round"><g opacity=".75" filter="url(#f{number})">{"".join(glow)}</g>{"".join(sharp)}</g></svg>"""


def main():
    shapes = read_shapes(Path(sys.argv[1]))
    output = Path(sys.argv[2]) if len(sys.argv) > 2 else TOOLS.parent / "public" / "spell-icons"
    icons = read_icons()
    unknown = {layer[0].lstrip("=~") for _, layers in icons.values() for layer in layers} - MOTIFS.keys() - shapes.keys()
    if unknown:
        sys.exit(f"Unknown shapes: {', '.join(sorted(unknown))}")

    used = set()
    drawings = [draw_icon(i, *icon, shapes, used) for i, icon in enumerate(icons.values())]
    rows = math.ceil(len(icons) / COLUMNS)
    page = (f'<!DOCTYPE html><style>*{{margin:0}}body{{display:grid;grid-template-columns:repeat({COLUMNS},{SIZE}px);background:#000}}'
            f'svg{{width:{SIZE}px;height:{SIZE}px;display:block}}</style>{"".join(drawings)}')

    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
        html, png = Path(folder, "icons.html"), Path(folder, "icons.png")
        html.write_text(page, "utf-8")
        subprocess.run([str(EDGE), "--headless=new", "--disable-gpu", "--hide-scrollbars", f"--user-data-dir={folder}/profile",
                        f"--window-size={COLUMNS * SIZE},{rows * SIZE}", f"--screenshot={png}", html.as_uri()],
                       check=True, capture_output=True, timeout=180)
        sheet = Image.open(io.BytesIO(png.read_bytes())).convert("RGB")

    output.mkdir(parents=True, exist_ok=True)
    for old in output.glob("*.webp"):
        old.unlink()
    for i, spell in enumerate(icons):
        left, top = i % COLUMNS * SIZE, i // COLUMNS * SIZE
        sheet.crop((left, top, left + SIZE, top + SIZE)).save(output / f"{spell}.webp", quality=82, method=6)
    total = sum(f.stat().st_size for f in output.glob("*.webp"))
    print(f"{len(icons)} icons, {total // 1024} KB, shapes by: {', '.join(sorted(used))}")


if __name__ == "__main__":
    main()
