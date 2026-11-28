# Genera un RAR 4 "almacenado" (sin compresión) — formato documentado por RARLAB.
import sys, struct, zlib, os
out, files = sys.argv[1], sys.argv[2:]
def blk(typ, flags, body, add=b''):
    size = 7 + len(body)
    h = struct.pack('<BHH', typ, flags, size) + body
    return struct.pack('<H', zlib.crc32(h) & 0xFFFF) + h + add
data = b'Rar!\x1a\x07\x00'
data += blk(0x73, 0, struct.pack('<HI', 0, 0))
for f in files:
    raw = open(f, 'rb').read()
    name = os.path.basename(f).encode('utf-8')
    body = struct.pack('<IIBIIBBHI', len(raw), len(raw), 2, zlib.crc32(raw) & 0xFFFFFFFF,
                       0x5B7C0000, 20, 0x30, len(name), 0x20) + name
    data += blk(0x74, 0x8000, body, raw)
data += blk(0x7B, 0x4000, b'')
open(out, 'wb').write(data)
