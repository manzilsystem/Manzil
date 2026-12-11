import io
p = 'src/index.template.html'
s = io.open(p, encoding='utf-8').read()
old = ('    <link rel="stylesheet" href="css/style-critical.css">\n'
       '    <link rel="stylesheet" href="css/style.css" media="print" data-defer-media>\n'
       '    <script src="js/css-defer.js"></script>\n'
       '    <noscript><link rel="stylesheet" href="css/style.css"></noscript>\n')
new = ('    <link rel="stylesheet" href="css/style-critical.css"> <link rel="stylesheet" href="css/style.css" media="print" data-defer-media> <script src="js/css-defer.js"></script> <noscript><link rel="stylesheet" href="css/style.css"></noscript>\n')
assert s.count(old) == 1, s.count(old)
io.open(p, 'w', encoding='utf-8').write(s.replace(old, new))
print('compacted')
