from PIL import Image, ImageDraw, ImageFont
import os

SCALE = [48, 72, 96, 144, 192]
DIRS = ["mipmap-mdpi", "mipmap-hdpi", "mipmap-xhdpi", "mipmap-xxhdpi", "mipmap-xxxhdpi"]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "res")


def make(s):
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    r = int(s * 0.22)
    d.rounded_rectangle([0, 0, s - 1, s - 1], radius=r, fill=(11, 15, 18, 255))

    # 三根上升的 K 线柱
    base = s * 0.80
    bw = s * 0.115
    xs = [s * 0.20, s * 0.42, s * 0.64]
    hs = [s * 0.26, s * 0.40, s * 0.54]
    greens = [(0, 120, 78, 255), (0, 170, 108, 255), (0, 200, 110, 255)]
    for x, h, c in zip(xs, hs, greens):
        d.rounded_rectangle([x, base - h, x + bw, base], radius=int(s * 0.02), fill=c)

    # 上升折线
    pts = [(s * 0.20, s * 0.40), (s * 0.42, s * 0.30), (s * 0.64, s * 0.20), (s * 0.84, s * 0.13)]
    d.line(pts, fill=(255, 255, 255, 235), width=max(2, int(s * 0.028)), joint="curve")

    font = None
    for p in [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
        "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
    ]:
        if os.path.exists(p):
            try:
                font = ImageFont.truetype(p, int(s * 0.17))
                break
            except Exception:
                pass
    if font:
        d.text((s * 0.50, s * 0.905), "OKX", font=font, fill=(0, 200, 110, 255), anchor="mm")
    return img


def main():
    for size, sub in zip(SCALE, DIRS):
        folder = os.path.join(OUT, sub)
        os.makedirs(folder, exist_ok=True)
        make(size).save(os.path.join(folder, "ic_launcher.png"))
        print("wrote", sub, size)


if __name__ == "__main__":
    main()
