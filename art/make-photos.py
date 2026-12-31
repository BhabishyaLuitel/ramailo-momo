"""Run after changing art/photos.json or a photo in public/food: python art/make-photos.py (needs Pillow)
Makes the small photos, public/food.js (where the food or glass is) and public/credits.html (who took each photo)."""
import html, json, os, re
from PIL import Image
photos = json.load(open("art/photos.json", encoding="utf8"))
have = {n: p for n, p in photos.items() if os.path.exists(f"public/food/{n}.webp")}
os.makedirs("public/food/small", exist_ok=True)
out = []
for n, p in have.items():
    if not re.match(r"(cc0|cc by(-sa)?( \d\.\d.*)?|public domain.*|pdm.*)$", p["lic"], re.I) or not p.get("page"): raise SystemExit(f"{n}: check the licence and the page")
    Image.open(f"public/food/{n}.webp").convert("RGB").resize((480, 360), Image.LANCZOS).save(f"public/food/small/{n}.webp", quality=80, method=6)
    about = {"steam": p["steam"], "food": p["food"]} if p.get("steam") and p.get("food") else {"glass": p["glass"]} if p.get("glass") else {}
    if p.get("meat"): about["meat"] = True  # never shown for a veg dish
    out.append(f"  {json.dumps(n)}: {json.dumps(about)},")
def write(path, text): open(path, "w", encoding="utf8", newline="\n").write(text)
write("public/food.js", "// Made by art/make-photos.py. food = [x, y, width] of the hot surface; glass = [left, top, right, bottom]; all from 0 to 1.\nexport const FOOD = {\n" + "\n".join(out) + "\n};\n")
e = lambda s: html.escape(str(s or ""))
link = lambda u, t: f'<a href="{e(u)}" rel="noopener">{e(t)}</a>' if re.match("https?://", u or "") else e(t)
title = lambda p: re.sub(r"\.\w{3,4}$", "", p["title"].removeprefix("File:"))
rows = "\n".join(f'<div class="manage row"><img src="/food/small/{n}.webp" alt="" loading="lazy"><div class="grow"><b>{e(n.replace("-", " ").capitalize())}</b><div class="soft">{link(p["page"], title(p))} by {e(p.get("by") or "unknown")}, {link(p.get("licUrl"), p["lic"])}</div></div></div>' for n, p in have.items())
write("public/credits.html", f'''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#e1000f">
<title>Picture credits</title><link rel="icon" href="/icon-192.png"><link rel="stylesheet" href="/style.css">
</head>
<body>
<header class="head"><h1>Picture credits</h1></header>
<main class="page" style="max-width:760px"><p style="margin:16px 0">These photos show the kind of dish, not our own plates. Thank you to the people who share them. We cropped them, resized them and adjusted the light and colour.</p>
{rows}
</main>
</body>
</html>
''')
print(len(have), "photos; missing:", ", ".join(set(photos) - set(have)) or "none")
