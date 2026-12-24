"""Cuts the maps' easter eggs out of the map art, so they can move.

Each piece becomes two small pictures in docs/eggs/: the figure itself
(<name>.webp) and what the map would look like without it
(<name>-behind.webp). (A face that only vanishes needs just the second.) Where each goes is written to `art` in
src/data/eggs.json. Run it again only if a map picture or an outline below
changes, then run `node build.js`:

    pip install opencv-contrib-python-headless numpy
    python source-assets/easter-eggs/cut.py [name ...]
"""
import json
import sys
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
DOCS = ROOT / 'docs'
DATA = ROOT / 'src/data/eggs.json'
MAPS = {
    'main': 'MAP_Druskenvald.jpeg',
    'wickermoor': 'MAP_Wickermoor_Hollow.jpeg',
    'village': 'MAP_Wickermoor_Village.webp',
}
AROUND = {'crow': 34}  # how much map is looked at to paint what's behind it; 70 if not given

# name: (map, origin and size of the square the outline is drawn in, how to
# find the figure in it, outlines). Outlines are in 640ths of that square, and
# loose: 'grab' finds the figure's edge inside them, 'ink' takes the dark
# lines, 'outline' takes everything.
PIECES = {
    'wolf': ('main', (100, 500, 420), 'grab', [[(85, 140), (120, 90), (190, 35), (345, 85), (390, 220), (425, 240), (415, 330), (450, 380), (390, 455), (290, 420), (285, 480), (332, 500), (330, 535), (258, 535), (232, 400), (195, 340), (62, 322), (48, 290), (60, 190)]]),
    'crow': ('main', (320, 1150, 300), 'grab', [[(105, 50), (240, 60), (330, 225), (420, 160), (560, 178), (625, 295), (480, 322), (370, 345), (365, 450), (280, 458), (240, 390), (100, 440), (10, 420), (15, 350), (55, 325), (15, 285), (30, 235), (150, 230), (170, 190)]]),
    'jester': ('main', (200, 1380, 320), 'outline', [[(273, 271), (281, 285), (266, 300), (257, 330), (297, 318), (301, 295), (318, 293), (317, 320), (301, 341), (303, 394), (325, 360), (357, 353), (385, 366), (406, 341), (412, 292), (428, 299), (447, 329), (428, 339), (394, 369), (391, 401), (361, 425), (389, 461), (389, 489), (357, 503), (311, 501), (276, 512), (255, 513), (253, 535), (243, 566), (220, 563), (206, 528), (211, 471), (181, 468), (167, 443), (140, 440), (88, 425), (88, 385), (120, 385), (160, 412), (176, 411), (199, 399), (227, 408), (223, 366), (213, 350), (160, 353), (160, 343), (220, 336), (244, 309), (262, 278)]]),
    'owl': ('main', (2635, 165, 100), 'outline', [[(222, 83), (162, 156), (140, 265), (142, 308), (169, 338), (225, 351), (311, 331), (325, 278), (361, 205), (398, 252), (381, 292), (371, 398), (358, 490), (331, 517), (265, 530), (229, 550), (166, 537), (99, 510), (63, 477), (53, 431), (73, 298), (113, 199), (166, 132)]]),
    'skull': ('main', (2560, 420, 330), 'outline', [[(26, 232), (25, 255), (33, 278), (53, 293), (70, 301), (99, 318), (109, 358), (136, 411), (156, 464), (169, 510), (192, 537), (245, 596), (265, 619), (285, 616), (288, 583), (305, 537), (282, 490), (298, 450), (295, 404), (315, 378), (301, 344), (265, 331), (255, 311), (265, 301), (311, 292), (344, 262), (363, 232), (351, 235), (318, 268), (252, 268), (229, 278), (205, 311), (207, 341), (182, 358), (159, 292), (136, 272), (113, 272), (73, 268), (56, 273), (41, 255)]]),
    'beast': ('main', (1620, 860, 160), 'grab', [[(90, 195), (130, 125), (230, 95), (325, 115), (368, 205), (350, 240), (280, 245), (160, 245), (120, 215)], [(410, 210), (460, 200), (468, 138), (488, 140), (482, 220), (440, 222)]]),
    'hat': ('main', (2600, 1050, 360), 'outline', [[(389, 80), (415, 68), (470, 68), (492, 85), (480, 128), (492, 145), (490, 180), (465, 192), (440, 180), (418, 168), (365, 162), (357, 140), (368, 122), (395, 128)]]),
    'dog': ('wickermoor', (2250, 1740, 220), 'grab', [[(148, 80), (180, 105), (245, 65), (298, 75), (292, 150), (265, 180), (298, 260), (290, 305), (283, 412), (130, 420), (20, 405), (3, 345), (80, 335), (135, 290), (165, 170), (148, 130)]]),
    'spider': ('wickermoor', (1370, 1700, 90), 'ink', [[(75, 290), (170, 130), (260, 135), (420, 215), (500, 335), (480, 450), (340, 420), (200, 400)]]),
    'rose': ('wickermoor', (1060, 1640, 300), 'grab', [[(212, 100), (240, 72), (305, 82), (348, 165), (300, 202), (220, 185)]]),
    'bat-1': ('wickermoor', (400, 1380, 180), 'ink', [[(150, 200), (190, 215), (245, 345), (355, 330), (355, 360), (235, 410), (165, 320)]]),
    'bat-2': ('wickermoor', (400, 1380, 180), 'ink', [[(228, 140), (325, 160), (270, 212)]]),
    'bat-3': ('wickermoor', (400, 1380, 180), 'ink', [[(345, 75), (410, 85), (380, 125)]]),
    'bat-4': ('wickermoor', (400, 1380, 180), 'ink', [[(335, 275), (370, 220), (395, 275)]]),
    'bat-5': ('wickermoor', (400, 1380, 180), 'ink', [[(125, 455), (205, 485), (155, 500)]]),
    'bat-6': ('wickermoor', (400, 1380, 180), 'ink', [[(130, 540), (190, 550), (185, 575), (130, 562)]]),
    'treeface': ('wickermoor', (1660, 1530, 80), 'face', [[(188, 355), (216, 355), (216, 412), (188, 412)], [(254, 355), (281, 355), (281, 412), (254, 412)], [(193, 443), (258, 443), (262, 518), (190, 518)]]),
    'mourner': ('wickermoor', (2110, 1230, 80), 'grab', [[(115, 145), (200, 100), (330, 150), (300, 230), (280, 290), (330, 490), (260, 520), (200, 500), (165, 460), (190, 370), (165, 300), (175, 235), (215, 215), (245, 170)]]),
    'compass': ('village', (1080, 40, 300), 'ink', 118),
    'swing': ('village', (435, 1080, 70), 'ink', [[(290, 135), (380, 125), (340, 280), (362, 320), (340, 362), (300, 358), (288, 320), (315, 270)]]),
    'sign': ('village', (700, 1335, 60), 'outline', [[(290, 210), (290, 268), (365, 238), (365, 172), (385, 172), (385, 230), (415, 200), (428, 262), (412, 350), (290, 420), (252, 300), (282, 272), (278, 212)]]),
    'gate': ('village', (360, 535, 80), 'ink', [[(193, 270), (228, 190), (330, 120), (400, 130), (468, 240), (470, 490), (332, 560), (190, 630)]]),
    'gate-left': ('village', (360, 535, 80), 'ink', [[(193, 270), (228, 190), (330, 140), (334, 560), (190, 630)]]),
    'gate-right': ('village', (360, 535, 80), 'ink', [[(332, 120), (400, 130), (468, 240), (470, 490), (332, 560)]]),
}
# Cords and beads: extra lines for a piece, each as points and a width.
STRINGS = {
    'skull': [([(180, 86), (178, 126)], 16), ([(178, 126), (186, 205)], 9), ([(186, 205), (136, 278)], 9), ([(186, 205), (246, 275)], 9), ([(58, 298), (62, 431)], 3), ([(325, 278), (339, 480)], 3), ([(58, 344), (58, 345)], 17), ([(63, 441), (63, 442)], 26), ([(328, 344), (328, 345)], 20), ([(338, 437), (339, 457)], 17), ([(321, 447), (351, 414)], 8)],
}
# Drawn lines whose background is a pattern, better copied than smoothed over.
PATCHED = {'spider'}
# Two halves of the piece named here: both leave the same thing behind.
HALF_OF = {'gate-left': 'gate', 'gate-right': 'gate'}


def figure_alpha(region, inside, how):
    """0-255: how much of each pixel is the figure."""
    if how in ('outline', 'face'):
        return cv2.GaussianBlur(inside, (3, 3), 0)
    if how == 'ink':
        grey = cv2.cvtColor(region, cv2.COLOR_BGR2GRAY).astype(np.float32)
        paper = cv2.medianBlur(grey.astype(np.uint8), 0x1f).astype(np.float32)
        paper = np.maximum(paper, np.median(grey[inside > 0]))
        dark = np.clip((paper - grey - 14) / 50, 0, 1)
        return (dark * inside).astype(np.uint8)
    # A guess from the outline, then what grabCut makes of it.
    mask = np.where(inside > 0, cv2.GC_PR_FGD, cv2.GC_BGD).astype(np.uint8)
    core = cv2.erode(inside, np.ones((3, 3), np.uint8), iterations=max(2, int(inside.any(0).sum() * 0.06)))
    mask[core > 0] = cv2.GC_FGD
    cv2.grabCut(region, mask, None, np.zeros((1, 65)), np.zeros((1, 65)), 6, cv2.GC_INIT_WITH_MASK)
    found = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
    # Only what hangs together with the figure.
    n, labels, stats, _ = cv2.connectedComponentsWithStats(cv2.dilate(found, np.ones((3, 3), np.uint8)))
    keep = np.isin(labels, [i for i in range(1, n) if stats[i, cv2.CC_STAT_AREA] > 60])
    return cv2.GaussianBlur(np.where(keep, found, 0).astype(np.uint8), (3, 3), 0)


def cut(name, art):
    key, (ox, oy, size), how, outlines = PIECES[name]
    image = cv2.imread(str(DOCS / MAPS[key]))
    H, W = image.shape[:2]
    inside = np.zeros((H, W), np.uint8)
    if isinstance(outlines, int):
        cv2.circle(inside, (ox + size // 2 - 9, oy + size // 2 - 4), outlines, 255, -1)
    else:
        for line in outlines:
            points = np.array([(ox + x * size / 640, oy + y * size / 640) for x, y in line])
            cv2.fillPoly(inside, [np.round(points).astype(np.int32)], 255)
    for line, width in STRINGS.get(name, []):
        points = np.array([(ox + x * size / 640, oy + y * size / 640) for x, y in line])
        cv2.polylines(inside, [np.round(points).astype(np.int32)], False, 255, max(1, round(width * size / 640)))
    x, y, w, h = cv2.boundingRect(inside)
    around = AROUND.get(name, 70)
    x0, y0 = max(0, x - around), max(0, y - around)
    x1, y1 = min(W, x + w + around), min(H, y + h + around)
    region, inside = image[y0:y1, x0:x1], inside[y0:y1, x0:x1]
    alpha = figure_alpha(region, inside, how)

    # What's behind: the figure painted over with the art around it.
    hole = cv2.dilate(np.where(alpha > 12, 255, 0).astype(np.uint8), np.ones((3, 3) if how == 'face' else (5, 5), np.uint8))
    if name == 'gate':
        # Bars this close together: take the paper seen between them.
        paper = cv2.morphologyEx(region, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
        behind = (cv2.GaussianBlur(paper, (9, 9), 0) * (0.84, 0.91, 0.93)).astype(np.uint8)
    elif how == 'face' or (how == 'ink' and name not in PATCHED):
        behind = cv2.inpaint(region, hole, 4, cv2.INPAINT_TELEA)
    else:
        lab = cv2.cvtColor(region, cv2.COLOR_BGR2Lab)
        behind = np.zeros_like(lab)
        cv2.setRNGSeed(4)
        cv2.xphoto.inpaint(lab, 255 - hole, behind, cv2.xphoto.INPAINT_SHIFTMAP)
        # It can leave a few pixels empty.
        empty = cv2.dilate((behind.max(axis=2) == 0).astype(np.uint8), np.ones((5, 5), np.uint8))
        behind = cv2.inpaint(cv2.cvtColor(behind, cv2.COLOR_Lab2BGR), empty, 3, cv2.INPAINT_TELEA)
    cover = cv2.GaussianBlur(cv2.dilate(hole, np.ones((3, 3), np.uint8)), (5, 5), 0)

    def save(file, picture, see_through):
        bx, by, bw, bh = cv2.boundingRect((see_through > 0).astype(np.uint8))
        rgba = np.dstack([picture, see_through])[by:by + bh, bx:bx + bw]
        cv2.imwrite(str(DOCS / 'eggs' / file), rgba, [cv2.IMWRITE_WEBP_QUALITY, 88])
        return [int(x0 + bx), int(y0 + by), int(bw), int(bh)]

    art[name] = {}
    if how != 'face' and name not in HALF_OF.values():
        art[name]['figure'] = save(f'{name}.webp', region, alpha)
    if name not in HALF_OF:
        art[name]['behind'] = save(f'{name}-behind.webp', behind, cover)


if __name__ == '__main__':
    data = json.loads(DATA.read_text())
    for piece in sys.argv[1:] or PIECES:
        cut(piece, data['EGG_ART'])
    lines = ',\n'.join(f'    {json.dumps(k)}: {json.dumps(v)}' for k, v in data['EGG_ART'].items())
    eggs = ',\n'.join(f'    {json.dumps(e, ensure_ascii=False)}' for e in data['EGGS'])
    DATA.write_text(f'{{\n  "EGGS": [\n{eggs}\n  ],\n  "EGG_ART": {{\n{lines}\n  }}\n}}\n')
