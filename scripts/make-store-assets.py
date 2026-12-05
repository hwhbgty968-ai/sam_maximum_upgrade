# Makes the Microsoft Store tile images from the desktop app icon (run before building the Store package).
from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parent.parent / "desktop"
icon = Image.open(root / "build" / "icon.png").convert("RGBA")
out = root / "build" / "appx"
out.mkdir(parents=True, exist_ok=True)
for name, (w, h) in {"StoreLogo": (50, 50), "Square44x44Logo": (44, 44), "Square150x150Logo": (150, 150), "Wide310x150Logo": (310, 150)}.items():
    for scale in (1, 2):
        W, H = w * scale, h * scale
        side = round(min(W, H) * (0.8 if min(w, h) > 60 else 1.0))
        tile = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        tile.alpha_composite(icon.resize((side, side), Image.LANCZOS), ((W - side) // 2, (H - side) // 2))
        tile.save(out / (f"{name}.png" if scale == 1 else f"{name}.scale-200.png"))
print("Store tiles written to", out)
