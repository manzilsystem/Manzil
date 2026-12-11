import re, io, base64, subprocess, sys
from fontTools.ttLib import TTFont
s = io.open('icons/manzil-brand.svg', encoding='utf-8').read()
text = ''.join(sorted(set(''.join(re.findall(r'<text[^>]*>([^<]*)</text>', s)))))
print('subset text:', repr(text))
out = {}
for i in (0, 1):
    src = '/tmp/svgfont%d.woff2' % i
    f = TTFont(src)
    name = f['name']
    fam = name.getDebugName(1); sub = name.getDebugName(2); full = name.getDebugName(4)
    wt = f['OS/2'].usWeightClass
    print(i, 'family=', fam, '| sub=', sub, '| weight=', wt, '| glyphs=', f['maxp'].numGlyphs, '| bytes=', len(io.open(src,'rb').read()))
    dst = '/tmp/svgfont%d.sub.woff2' % i
    subprocess.run([sys.executable, '-m', 'fontTools.subset', src, '--text=' + text,
                    '--flavor=woff2', '--output-file=' + dst,
                    '--layout-features=*', '--no-hinting' if False else '--hinting'], check=True)
    b = io.open(dst,'rb').read()
    print('   subset bytes=', len(b), 'saved=', len(io.open(src,'rb').read())-len(b))
    out[i] = b
# rebuild svg
new = s
blobs = re.findall(r'base64,([A-Za-z0-9+/=]+)', s)
for i in (0,1):
    old_b64 = blobs[i]
    new_b64 = base64.b64encode(out[i]).decode()
    new = new.replace(old_b64, new_b64, 1)
io.open('/tmp/manzil-brand.subset.svg','w',encoding='utf-8').write(new)
print('old svg bytes=', len(s.encode()), 'new svg bytes=', len(new.encode()))
