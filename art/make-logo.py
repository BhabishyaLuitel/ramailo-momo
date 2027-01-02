"""Only needed if the logo changes. Cuts art/logo/logo.jpg into moving parts for the app: python art/make-logo.py
Needs Pillow, numpy and opencv-python. The outlines in cut.py and plate.py were traced by hand for this exact picture."""
import json, os, shutil, subprocess, sys
from PIL import Image, ImageDraw
work = "art/logo/work"; os.makedirs(work, exist_ok=True); shutil.copy("art/logo/logo.jpg", work + "/src.jpg")
for step in ("cut.py", "plate.py"): subprocess.run([sys.executable, os.path.abspath("art/logo/" + step)], cwd=work, check=True, stdout=subprocess.DEVNULL)
os.makedirs("public/logo", exist_ok=True)
css = "/* Made by art/make-logo.py: where each part of the logo sits, in percent. */\n"
for name, (x, y, w, h) in json.load(open(work + "/L/pos.json")).items():
    im = Image.open(f"{work}/L/{name}.png"); s = 1 if name[0] in "ms" else .72
    im.resize((max(1, round(w * s)), max(1, round(h * s))), Image.LANCZOS).save(f"public/logo/{name}.webp", quality=86, method=6)
    at = f"left: {x / 12.54:.3f}%; top: {y / 12.54:.3f}%; width: {w / 12.54:.3f}%; height: {h / 12.54:.3f}%"
    css += f".logo .l-{name} {{ {at}; background-image: url(/logo/{name}.webp); }}\n"
    if name == "banner": css += f".logo .l-shine {{ {at}; -webkit-mask: url(/logo/banner.webp) 0 0 / 100% 100%; mask: url(/logo/banner.webp) 0 0 / 100% 100%; }}\n"
open("public/logo/parts.css", "w", newline="\n").write(css)
# The still logo with see-through corners, and the app icons.
S = Image.open("art/logo/logo.jpg").convert("RGBA"); W = S.width
m = Image.new("L", (W * 2, W * 2), 0); d = ImageDraw.Draw(m); d.ellipse((8, 6, W * 2 - 16, W * 2 - 18), fill=255)
d.polygon([(2 * a, 2 * b) for a, b in [(97, 920), (101, 955), (106, 1000), (1142, 999), (1150, 955), (1150, 900)]], fill=255); S.putalpha(m.resize((W, W), Image.LANCZOS))
S.resize((560, 560), Image.LANCZOS).save("public/logo/still.webp", quality=88, method=6)
for n in (192, 512): S.resize((n, n), Image.LANCZOS).quantize(200, method=Image.Quantize.FASTOCTREE).save(f"public/icon-{n}.png")
mask = Image.new("RGBA", (512, 512), "#5e0704"); mask.alpha_composite(S.resize((404, 404), Image.LANCZOS), (54, 54)); mask.convert("RGB").quantize(200).save("public/icon-mask.png")
shutil.rmtree(work)
