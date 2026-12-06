# -*- coding: utf-8 -*-
from pathlib import Path
from collections import deque
import numpy as np
from PIL import Image, ImageEnhance, ImageFilter

SRC = Path(__file__).resolve().parent
BACKUP = SRC / "原图"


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


def background_mask(rgb):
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
    bg_small = (1 - prod).astype(np.uint8)
    mask = Image.fromarray(bg_small * 255, "L").resize((w, h), Image.BILINEAR)
    mask = mask.filter(ImageFilter.GaussianBlur(radius=1.2))
    return np.asarray(mask).astype(np.float32) / 255.0


def enhance_board(im):
    im = ImageEnhance.Color(im).enhance(1.06)
    im = ImageEnhance.Contrast(im).enhance(1.1)
    im = ImageEnhance.Sharpness(im).enhance(1.15)
    im = ImageEnhance.Brightness(im).enhance(1.03)
    return im


def process(src_path, dst_path):
    src = Image.open(src_path).convert("RGB")
    rgb = np.asarray(src)
    bg = background_mask(rgb)
    product = np.clip(1.0 - bg, 0, 1)
    board = np.asarray(enhance_board(src)).astype(np.float32)
    white = np.full_like(board, 255.0)
    out = board * product[..., None] + white * (1.0 - product[..., None])
    Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), "RGB").save(
        dst_path, "JPEG", quality=94, optimize=True, subsampling=0
    )


def main():
    files = sorted(BACKUP.glob("*.jpg"))
    if not files:
        raise SystemExit("missing originals in 原图")
    for f in files:
        process(f, SRC / f.name)
        print("ok", f.name)


if __name__ == "__main__":
    main()
