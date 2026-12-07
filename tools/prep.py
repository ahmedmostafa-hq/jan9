#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""تصغير الصور قبل التشفير: raw/ -> photos/ (أقصى بعد 1600px، جودة 85)."""
import sys, os
from PIL import Image, ImageOps

MAX = 1600
Q = 85

def main(raw, out):
    os.makedirs(out, exist_ok=True)
    for name in sorted(os.listdir(raw)):
        if not name.lower().endswith(('.jpg', '.jpeg', '.png', '.webp', '.heic')):
            continue
        src = os.path.join(raw, name)
        try:
            im = Image.open(src)
        except Exception as e:
            print('skip', name, e); continue
        im = ImageOps.exif_transpose(im).convert('RGB')
        im.thumbnail((MAX, MAX), Image.LANCZOS)
        dst = os.path.join(out, os.path.splitext(name)[0] + '.jpg')
        im.save(dst, 'JPEG', quality=Q, optimize=True, progressive=True)
        print('ok', name, '->', os.path.basename(dst), im.size, str(round(os.path.getsize(dst)/1024)) + 'KB')

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
