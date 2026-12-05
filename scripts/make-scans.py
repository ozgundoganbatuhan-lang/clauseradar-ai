#!/usr/bin/env python3
"""Make "scanned" test fixtures from the fictional export sample: a phone-photo-like PNG (slight rotation, grey
paper, noise) and an image-only 2-page PDF (no text layer). Used by the OCR e2e test.
Usage: python3 -I scripts/make-scans.py"""
import random, textwrap
from PIL import Image, ImageDraw, ImageFilter, ImageFont

random.seed(7)
FONT = ImageFont.truetype('/System/Library/Fonts/Supplemental/Times New Roman.ttf', 30)
lines_src = open('samples/export-distribution.txt').read().splitlines()

def page(lines, rotate=0.0, noise=True):
    W, H = 1700, 2200  # ~200 dpi Letter
    img = Image.new('L', (W, H), 236)
    d = ImageDraw.Draw(img)
    y = 120
    for ln in lines:
        for part in (textwrap.wrap(ln, 92) or ['']):
            d.text((130, y), part, font=FONT, fill=25)
            y += 40
        if y > H - 150:
            break
    if noise:
        px = img.load()
        for _ in range(60000):
            x, yy = random.randrange(W), random.randrange(H)
            px[x, yy] = max(0, min(255, px[x, yy] + random.randint(-60, 40)))
    img = img.filter(ImageFilter.GaussianBlur(0.6))
    if rotate:
        img = img.rotate(rotate, expand=False, fillcolor=236, resample=Image.BICUBIC)
    return img

half = len(lines_src) // 2
p1, p2 = page(lines_src[:half], 0.8), page(lines_src[half:], -0.6)
p1.save('samples/scanned/export-distribution-photo.png', optimize=True)
p1.convert('RGB').save('samples/scanned/export-distribution-scan.pdf', save_all=True, append_images=[p2.convert('RGB')], resolution=200)
print('ok')
