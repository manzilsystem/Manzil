import io
p='compare.cjs'
s=io.open(p,encoding='utf-8').read()
s=s.replace("const c = await snap(b, 'http://127.0.0.1:8124/index.html');","const c = await snap(b, 'http://127.0.0.1:8123/index.html');")
io.open(p,'w',encoding='utf-8').write(s)
print('url set')
