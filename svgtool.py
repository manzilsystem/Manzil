import re, io, base64, hashlib, sys
s = io.open('icons/manzil-brand.svg', encoding='utf-8').read()
blobs = re.findall(r'base64,([A-Za-z0-9+/=]+)', s)
print('blobs:', len(blobs), [len(b) for b in blobs])
for i,b in enumerate(blobs):
    d = base64.b64decode(b)
    print(i, 'bytes', len(d), 'sha', hashlib.sha256(d).hexdigest()[:12])
    io.open('/tmp/svgfont%d.woff2'%i,'wb').write(d)
chars = set()
for t in re.findall(r'<text[^>]*>([^<]*)</text>', s):
    chars |= set(t)
print('unique chars:', len(chars), ''.join(sorted(chars)))
