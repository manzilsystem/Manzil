import io
p = 'cmp3.cjs'
s = io.open(p, encoding='utf-8').read()
old = "    const pa = A[k].split('|')[2].split(';'), pb = B[k].split('|')[2].split(';');"
new = ("    const sa = A[k].includes('|') ? A[k].split('|')[2] : A[k];\n"
       "    const sb = B[k].includes('|') ? B[k].split('|')[2] : B[k];\n"
       "    const pa = sa.split(';'), pb = sb.split(';');")
assert s.count(old) == 1, 'no match'
s = s.replace(old, new)
old2 = "    samples.push('  ' + k + ' <' + A[k].split('|')[0] + '> ' + d.slice(0,3).join(' | '));"
new2 = "    samples.push('  ' + k + ' ' + d.slice(0,3).join(' | '));"
assert s.count(old2) == 1, 'no match2'
s = s.replace(old2, new2)
io.open(p, 'w', encoding='utf-8').write(s)
print('patched cmp3')
