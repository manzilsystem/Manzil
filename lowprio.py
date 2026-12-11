import io
p = 'src/index.template.html'
s = io.open(p, encoding='utf-8').read()
targets = ['js/reports/core/shared.js','js/reports/core/types.js','js/reports/core/filters.js','js/reports/shared/charts.js','js/reports/shared/templates.js','js/reports/shared/comparison.js','js/reports/shared/excel-exporter.js','js/reports/shared/performance.js','js/settings.js','js/subscription-rates.js','js/cashbox.js','js/monthly-close.js','js/owner-reports.js','js/owner-payment-report.js','js/backup.js','js/assistant-groq.js','js/platform/platform-core.js','js/platform/platform-data.js','js/platform/platform-pages.js']
n = 0
for t in targets:
    old = '<script src="%s" defer>' % t
    new = '<script src="%s" defer fetchpriority="low">' % t
    if old in s:
        s = s.replace(old, new); n += 1
    else:
        print('MISS', t)
io.open(p, 'w', encoding='utf-8').write(s)
print('tagged', n)
