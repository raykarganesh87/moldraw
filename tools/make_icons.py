"""Builds the Android launcher icons from assets/icon.png (square PNG, 1024x1024 recommended).
Run after `npx cap add android`. To change the logo, replace assets/icon.png and push."""
import os, shutil, sys
from PIL import Image, ImageDraw

SRC = os.path.join(os.path.dirname(__file__), '..', 'assets', 'icon.png')
RES = os.path.join(os.path.dirname(__file__), '..', 'android', 'app', 'src', 'main', 'res')
SIZES = {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}

if not os.path.isdir(RES):
    sys.exit('android/app/src/main/res not found - run "npx cap add android" first')
src = Image.open(SRC).convert('RGBA')
adaptive = os.path.join(RES, 'mipmap-anydpi-v26')
if os.path.isdir(adaptive):
    shutil.rmtree(adaptive)  # remove the default adaptive icon so ours is used
for dpi, px in SIZES.items():
    folder = os.path.join(RES, 'mipmap-' + dpi)
    os.makedirs(folder, exist_ok=True)
    sq = src.resize((px, px), Image.LANCZOS)
    sq.save(os.path.join(folder, 'ic_launcher.png'))
    big = px * 4
    mask = Image.new('L', (big, big), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, big - 1, big - 1), fill=255)
    mask = mask.resize((px, px), Image.LANCZOS)
    rnd = Image.new('RGBA', (px, px), (0, 0, 0, 0))
    rnd.paste(sq, (0, 0), mask)
    rnd.save(os.path.join(folder, 'ic_launcher_round.png'))
print('Launcher icons written from', os.path.abspath(SRC))
