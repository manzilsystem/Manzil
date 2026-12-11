import hashlib, os, re, sys

d = '/downloads/manzil/fonts/fontawesome'
css_path = os.path.join(d, 'all.min.css')
css = open(css_path, encoding='utf-8').read()
for f in sorted(os.listdir(d)):
    if not f.endswith('.woff2'):
        continue
    h = hashlib.sha256(open(os.path.join(d, f), 'rb').read()).hexdigest()[:10]
    css = re.sub(r'(url\(\./' + re.escape(f) + r'\?v=)[0-9a-f]+(\))', r'\g<1>' + h + r'\g<2>', css)
    print(f, h, os.path.getsize(os.path.join(d, f)))
open(css_path, 'w', encoding='utf-8').write(css)
print('css updated')
