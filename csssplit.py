import re, io, json
src = io.open('css/style.css', encoding='utf-8').read()
i = 0; n = len(src); blocks = []
def skip_ws(i):
    while i < n and src[i] in ' \t\r\n': i += 1
    return i
while i < n:
    i = skip_ws(i)
    if i >= n: break
    start = i
    if src.startswith('@media', i) or src.startswith('@supports', i):
        # find matching braces
        j = src.index('{', i); depth = 0; k = j
        while k < n:
            if src[k] == '{': depth += 1
            elif src[k] == '}':
                depth -= 1
                if depth == 0: break
            k += 1
        blocks.append(('at', src[start:k+1], start, k+1))
        i = k + 1
    elif src.startswith('@', i):
        # @font-face / @keyframes / @import etc: to matching } or ;
        j = src.find('{', i); semi = src.find(';', i)
        if semi != -1 and (j == -1 or semi < j):
            blocks.append(('at', src[start:semi+1], start, semi+1)); i = semi+1
        else:
            depth = 0; k = j
            while k < n:
                if src[k] == '{': depth += 1
                elif src[k] == '}':
                    depth -= 1
                    if depth == 0: break
                k += 1
            blocks.append(('at', src[start:k+1], start, k+1)); i = k+1
    else:
        j = src.index('{', i); depth = 0; k = j
        while k < n:
            if src[k] == '{': depth += 1
            elif src[k] == '}':
                depth -= 1
                if depth == 0: break
            k += 1
        blocks.append(('rule', src[start:k+1], start, k+1)); i = k+1
print('blocks:', len(blocks), 'rule blocks:', sum(1 for b in blocks if b[0]=='rule'))
sels = []
for kind, text, s, e in blocks:
    if kind == 'rule':
        sel = text.split('{',1)[0].strip()
        sels.append({'sel': sel, 'bytes': len(text.encode()), 'kind': 'rule'})
    else:
        sels.append({'sel': None, 'bytes': len(text.encode()), 'kind': 'at', 'text': text})
io.open('/tmp/css-blocks.json','w',encoding='utf-8').write(json.dumps(sels, ensure_ascii=False))
tot = sum(s['bytes'] for s in sels)
print('total bytes accounted:', tot, 'file:', len(src.encode()))
