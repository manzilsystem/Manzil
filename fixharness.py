import io
p='compare.cjs'
s=io.open(p,encoding='utf-8').read()
old="""      let sig = '';
      for (let k = 0; k < cs.length; k++) {
        const prop = cs[k];
        sig += prop + ':' + cs.getPropertyValue(prop) + ';';
      }"""
new="""      const pairs = [];
      for (let k = 0; k < cs.length; k++) {
        const prop = cs[k];
        pairs.push(prop + ':' + cs.getPropertyValue(prop));
      }
      pairs.sort();
      const sig = pairs.join(';');"""
assert s.count(old)==1, 'pattern not found'
io.open(p,'w',encoding='utf-8').write(s.replace(old,new))
print('harness fixed')
