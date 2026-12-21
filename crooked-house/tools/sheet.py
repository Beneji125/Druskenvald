# Contact sheet: python3 tools/sheet.py out.jpg shot1 shot2 ... (names in shots/)
import sys
from PIL import Image, ImageDraw
out, names = sys.argv[1], sys.argv[2:]
ims = [Image.open(f'shots/{n}.png').convert('RGB') for n in names]
W, H = ims[0].size; cols = 2; rows = (len(ims) + 1) // 2
c = Image.new('RGB', (W * cols, H * rows), (20, 20, 20)); d = ImageDraw.Draw(c)
for i, (n, im) in enumerate(zip(names, ims)):
    x, y = (i % cols) * W, (i // cols) * H
    c.paste(im, (x, y)); d.text((x + 8, y + 6), n, fill=(255, 255, 0))
c.save(out, quality=88)
