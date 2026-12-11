import re, io, json
src = io.open('css/style.css', encoding='utf-8').read()
i = 0; n = len(src); out = []
while i < n:
    if src.startswith('/*', i):
        j = src.find('*/', i+2)
        if j == -1: break
        i = j + 2; continue
    out.append(src[i]); i += 1
clean = ''.join(out)
blocks = []; i = 0; n = len(clean)
while i < n:
    while i < n and clean[i] in ' \t\r\n': i += 1
    if i >= n: break
    start = i
    j = clean.find('{', i)
    if j == -1: break
    static_at = clean[i] == '@' and re.match(r'@(font-face|keyframes|import|charset|page|layer)', clean[i:i+12])
    depth = 0; k = j
    while k < n:
        if clean[k] == '{': depth += 1
        elif clean[k] == '}':
            depth -= 1
            if depth == 0: break
        k += 1
    text = clean[start:k+1]
    if static_at:
        blocks.append({'kind':'at-static','text':text})
    elif clean[i] == '@':
        inner = text[text.index('{')+1:-1]
        sels = [m.group(1).strip() for m in re.finditer(r'([^{}]+)\{', inner)]
        blocks.append({'kind':'at-cond','prelude':text[:text.index('{')].strip(),'sels':sels,'text':text})
    else:
        blocks.append({'kind':'rule','sel':text[:text.index('{')].strip(),'text':text})
    i = k+1
print('blocks', len(blocks), 'bytes', sum(len(b['text']) for b in blocks), 'of', len(clean))
io.open('/tmp/css-blocks2.json','w',encoding='utf-8').write(json.dumps(blocks, ensure_ascii=False))
