"""로비 원화에서 게임이 쓰지 않는 칸을 비운다. 그림 크기와 쓰는 픽셀은 바뀌지 않는다.

python tools/trim_sprites.py   → source/*.png 를 제자리에서 줄인다. 여러 번 돌려도 결과가 같다.
원화 전체는 볼트에 있다. 새 직업을 더하면 USED에 template.html의 outfits가 그리는 칸을 적는다.
"""
import os
import struct
import zlib

SOURCE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "source")
MALE, FEMALE = (360, 0, 726, 726), (360, 722, 726, 1448)  # 1086×1448 복장 원화의 가운데 칸(여유 2px)


def novice_boxes():  # noviceFrame()의 머리 여섯 개와 첫 번째 몸 둘
    boxes = []
    for xs, y, seam in (((276, 767, 1260), 12, 180), ((274, 768, 1261), 518, 190)):
        boxes += [(x - 122, y - 8, x + 122, y + seam + 2) for x in xs]
        boxes.append((xs[0] - 122, y + seam - 2, xs[0] + 122, y + 482))
    return boxes


USED = {
    "novice-atlas.png": novice_boxes(),
    "novice-skin.png": [(x - 10, y - 2, x + 10, y + 16) for xs, y in (((276, 767, 1260), 144), ((274, 768, 1261), 646)) for x in xs],
    "swordman-sheet.png": [MALE, FEMALE],
    "mage-front.png": [MALE],
    "mage-female-fit.png": [FEMALE],
    "thief-idle.png": [MALE, FEMALE],
    "acolyte-pixel.png": [MALE, FEMALE],
    "merchant-idle.png": [MALE, FEMALE],
    "archer-idle.png": [MALE],
    "archer-gear.png": [FEMALE],
    "knight-mail.png": [MALE, FEMALE],
}


def paeth(a, b, c):
    p = a + b - c
    pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
    return a if pa <= pb and pa <= pc else b if pb <= pc else c


def read_png(path):
    data = open(path, "rb").read()
    pos, idat = 8, b""
    while pos < len(data):
        size, kind = struct.unpack(">I4s", data[pos:pos + 8])
        body = data[pos + 8:pos + 8 + size]
        if kind == b"IHDR":
            head = struct.unpack(">IIBBBBB", body)
        elif kind == b"IDAT":
            idat += body
        pos += size + 12
    width, height, depth, color, _, _, interlace = head
    assert depth == 8 and color in (2, 6) and not interlace, path
    bpp = 3 if color == 2 else 4
    raw, stride = zlib.decompress(idat), width * bpp
    rows, prev = [], bytearray(stride)
    for y in range(height):
        start = y * (stride + 1)
        mode, row = raw[start], bytearray(raw[start + 1:start + 1 + stride])
        for i in range(stride if mode else 0):
            a = row[i - bpp] if i >= bpp else 0
            b, c = prev[i], prev[i - bpp] if i >= bpp else 0
            row[i] = (row[i] + (a, b, (a + b) // 2, paeth(a, b, c))[mode - 1]) & 255
        rows.append(row)
        prev = row
    return width, height, bpp, rows


def write_png(path, width, height, bpp, rows):
    out, prev = bytearray(), bytearray(width * bpp)
    for row in rows:
        best = None
        for mode in range(5):
            line = bytearray(row)
            for i in range(len(row) if mode else 0):
                a = row[i - bpp] if i >= bpp else 0
                b, c = prev[i], prev[i - bpp] if i >= bpp else 0
                line[i] = (row[i] - (a, b, (a + b) // 2, paeth(a, b, c))[mode - 1]) & 255
            cost = sum(v if v < 128 else 256 - v for v in line)
            if best is None or cost < best[0]:
                best = cost, mode, line
        out.append(best[1])
        out += best[2]
        prev = row
    head = struct.pack(">IIBBBBB", width, height, 8, 2 if bpp == 3 else 6, 0, 0, 0)
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n")
        for kind, body in ((b"IHDR", head), (b"IDAT", zlib.compress(bytes(out), 9)), (b"IEND", b"")):
            f.write(struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body)))


def main():
    for name, boxes in USED.items():
        path = os.path.join(SOURCE, name)
        before = os.path.getsize(path)
        width, height, bpp, rows = read_png(path)
        kept = []
        for y, row in enumerate(rows):
            line = bytearray(len(row))
            for x0, y0, x1, y1 in boxes:
                if y0 <= y < y1:
                    a, b = max(0, x0) * bpp, min(width, x1) * bpp
                    line[a:b] = row[a:b]
            kept.append(line)
        write_png(path, width, height, bpp, kept)
        print(f"{name}: {before:,} → {os.path.getsize(path):,}")


if __name__ == "__main__":
    main()
