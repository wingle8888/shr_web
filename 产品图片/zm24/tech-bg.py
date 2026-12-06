# -*- coding: utf-8 -*-
from pathlib import Path
from collections import deque
import numpy as np
from PIL import Image, ImageEnhance, ImageFilter, ImageDraw

SRC = Path(__file__).resolve().parent
BACKUP = SRC / "原图"
SITE = Path(__file__).resolve().parents[2] / "images"
ASSETS = Path(r"C:\Users\Administrator\.cursor\projects\e\assets")
OUT_W, OUT_H = 1280, 960
BGS = {
    "empty": ASSETS / "zm24-bg-empty.png",
    "glow": ASSETS / "zm24-bg-glow.png",
}
# Front LCD shots use empty studio; back PCB shots use glow ring.
BG_FOR = {
    "1.jpg": "empty",
    "2.jpg": "glow",
    "3.jpg": "empty",
    "4.jpg": "glow",
    "5.jpg": "empty",
}


def flood_from_border(cand):
    h, w = cand.shape
    vis = np.zeros((h, w), dtype=np.uint8)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if cand[y, x] and not vis[y, x]:
                vis[y, x] = 1
                q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if cand[y, x] and not vis[y, x]:
                vis[y, x] = 1
                q.append((y, x))
    while q:
        y, x = q.popleft()
        for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
            if 0 <= ny < h and 0 <= nx < w and cand[ny, nx] and not vis[ny, nx]:
                vis[ny, nx] = 1
                q.append((ny, nx))
    return vis


def dilate(mask, times):
    out = mask.astype(np.uint8)
    for _ in range(times):
        pad = np.pad(out, 1)
        out = (
            pad[1:-1, 1:-1]
            | pad[:-2, 1:-1]
            | pad[2:, 1:-1]
            | pad[1:-1, :-2]
            | pad[1:-1, 2:]
        ).astype(np.uint8)
    return out


def connected_components(binary):
    h, w = binary.shape
    labels = np.zeros((h, w), dtype=np.int32)
    groups = []
    current = 0
    for y in range(h):
        for x in range(w):
            if not binary[y, x] or labels[y, x]:
                continue
            current += 1
            q = deque([(y, x)])
            labels[y, x] = current
            pixels = [(y, x)]
            while q:
                cy, cx = q.popleft()
                for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                    if 0 <= ny < h and 0 <= nx < w and binary[ny, nx] and not labels[ny, nx]:
                        labels[ny, nx] = current
                        q.append((ny, nx))
                        pixels.append((ny, nx))
            groups.append(pixels)
    return groups


def erode(mask, times):
    return (1 - dilate((1 - mask.astype(np.uint8)), times)).astype(np.uint8)


def recover_protrusions(orig_prod, lum):
    """Keep white USB / plastic housings that stick out into the table."""
    annulus = dilate(orig_prod, 22) & (1 - orig_prod)
    white = annulus & (lum >= 135)
    core = erode(white.astype(np.uint8), 5)
    keep = np.zeros_like(orig_prod, dtype=np.uint8)
    for pixels in connected_components(core):
        n = len(pixels)
        if n < 8 or n > 700:
            continue
        for y, x in pixels:
            keep[y, x] = 1
    return dilate(keep, 6) & annulus


def product_alpha(rgb):
    h, w, _ = rgb.shape
    work_w = 360
    work_h = max(1, int(round(h * work_w / w)))
    small = np.asarray(Image.fromarray(rgb).resize((work_w, work_h), Image.BILINEAR)).astype(np.int16)
    border = np.concatenate(
        [
            small[:6].reshape(-1, 3),
            small[-6:].reshape(-1, 3),
            small[:, :6].reshape(-1, 3),
            small[:, -6:].reshape(-1, 3),
        ]
    )
    ref = np.median(border, axis=0)
    dist = np.max(np.abs(small - ref), axis=2)
    lum = small.mean(axis=2)
    cand = (dist <= 78) & (lum >= 95)
    bg_small = flood_from_border(cand)
    prod = (1 - bg_small).astype(np.uint8)
    orig_prod = prod.copy()
    for _ in range(3):
        pad = np.pad(prod, 1)
        prod = (
            pad[1:-1, 1:-1]
            | pad[:-2, 1:-1]
            | pad[2:, 1:-1]
            | pad[1:-1, :-2]
            | pad[1:-1, 2:]
        ).astype(np.uint8)
    grown = prod & (1 - orig_prod)
    keep = grown & ((dist > 42) | (lum < 130))
    prod = orig_prod | keep
    prod = prod | recover_protrusions(orig_prod, lum)
    mask = Image.fromarray(prod * 255, "L").resize((w, h), Image.BILINEAR)
    mask = mask.filter(ImageFilter.GaussianBlur(radius=1.1))
    return np.asarray(mask).astype(np.float32) / 255.0


def enhance_board(im):
    im = ImageEnhance.Color(im).enhance(1.08)
    im = ImageEnhance.Contrast(im).enhance(1.12)
    im = ImageEnhance.Sharpness(im).enhance(1.18)
    im = ImageEnhance.Brightness(im).enhance(1.04)
    return im


def bbox_from_alpha(alpha, thresh=0.18):
    ys, xs = np.where(alpha > thresh)
    if len(xs) == 0:
        h, w = alpha.shape
        return 0, 0, w, h
    pad = int(round(max(alpha.shape) * 0.03))
    x0 = max(0, int(xs.min()) - pad)
    y0 = max(0, int(ys.min()) - pad)
    x1 = min(alpha.shape[1], int(xs.max()) + 1 + pad)
    y1 = min(alpha.shape[0], int(ys.max()) + 1 + pad)
    return x0, y0, x1, y1


def load_bg(kind, w, h):
    path = BGS[kind]
    bg = Image.open(path).convert("RGB")
    scale = max(w / bg.size[0], h / bg.size[1])
    nw, nh = max(1, int(bg.size[0] * scale)), max(1, int(bg.size[1] * scale))
    bg = bg.resize((nw, nh), Image.LANCZOS)
    x = (nw - w) // 2
    y = (nh - h) // 2
    return bg.crop((x, y, x + w, y + h))


def make_shadow(alpha_img, size, offset=(12, 22)):
    shadow = Image.new("L", size, 0)
    blurred = alpha_img.filter(ImageFilter.GaussianBlur(radius=18))
    shadow.paste(blurred, offset)
    shadow = ImageEnhance.Brightness(shadow).enhance(0.55)
    return shadow


def cyan_rim(alpha_img):
    glow = alpha_img.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(radius=7))
    a = np.asarray(glow).astype(np.float32)
    core = np.asarray(alpha_img).astype(np.float32)
    rim = np.clip(a - core * 0.85, 0, 255)
    return Image.fromarray(rim.astype(np.uint8), "L")


def composite(src_path, dst_path, site_path, kind):
    src = Image.open(src_path).convert("RGB")
    rgb = np.asarray(src)
    alpha = product_alpha(rgb)
    x0, y0, x1, y1 = bbox_from_alpha(alpha)
    board = enhance_board(src.crop((x0, y0, x1, y1)))
    a_crop = Image.fromarray((alpha[y0:y1, x0:x1] * 255).astype(np.uint8), "L")
    board_rgba = board.convert("RGBA")
    board_rgba.putalpha(a_crop)

    canvas_w, canvas_h = OUT_W, OUT_H
    max_h = int(canvas_h * 0.88)
    max_w = int(canvas_w * 0.62)
    bw, bh = board_rgba.size
    scale = min(max_w / bw, max_h / bh)
    nw, nh = max(1, int(bw * scale)), max(1, int(bh * scale))
    board_rgba = board_rgba.resize((nw, nh), Image.LANCZOS)
    a_scaled = board_rgba.split()[-1]

    x = (canvas_w - nw) // 2
    y = (canvas_h - nh) // 2 - 6

    bg = load_bg(kind, canvas_w, canvas_h).convert("RGBA")
    overlay = Image.new("RGBA", (canvas_w, canvas_h), (4, 10, 22, 36))
    bg = Image.alpha_composite(bg, overlay)

    shadow = make_shadow(a_scaled, (canvas_w, canvas_h), offset=(x + 10, y + 18))
    shadow_layer = Image.new("RGBA", (canvas_w, canvas_h), (0, 0, 0, 0))
    shadow_rgb = Image.new("RGB", (canvas_w, canvas_h), (0, 0, 0))
    shadow_layer.paste(shadow_rgb, (0, 0))
    shadow_layer.putalpha(shadow)
    out = Image.alpha_composite(bg, shadow_layer)

    glow_rgba = Image.new("RGBA", (canvas_w, canvas_h), (46, 230, 255, 0))
    glow_a = Image.new("L", (canvas_w, canvas_h), 0)
    rim = cyan_rim(a_scaled)
    glow_a.paste(rim, (x - 2, y - 2))
    glow_a = glow_a.filter(ImageFilter.GaussianBlur(radius=6))
    glow_a = ImageEnhance.Brightness(glow_a).enhance(0.55)
    glow_rgba.putalpha(glow_a)
    out = Image.alpha_composite(out, glow_rgba)

    out.paste(board_rgba, (x, y), board_rgba)
    final = out.convert("RGB")
    final.save(dst_path, "JPEG", quality=93, optimize=True, subsampling=0)
    SITE.mkdir(parents=True, exist_ok=True)
    final.save(site_path, "JPEG", quality=93, optimize=True, subsampling=0)


def main():
    files = sorted(BACKUP.glob("*.jpg"))
    if not files:
        raise SystemExit("missing originals in 原图")
    for f in files:
        kind = BG_FOR.get(f.name, "empty")
        local = SRC / f.name
        site = SITE / f"zm24-{f.stem}.jpg"
        composite(f, local, site, kind)
        print("ok", f.name, "->", site.name, kind)


if __name__ == "__main__":
    main()
