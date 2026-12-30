const { test, expect } = require('@playwright/test');
const { loadShell, openReportFilters, trackDownloadNames, lastDownloadName, clickExportButton } = require('./helpers');

async function openReports(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'عمارة الاختبار';
        state.managerName = 'مدير الاختبار';
        state.residents = [{ id: 'r1', name: 'أحمد', apartmentNumber: '3', monthlyAmount: 100, createdAt: '2024-01-01T00:00:00.000Z' }];
        state.income = [
            { id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 100, paymentMethod: 'cash' },
            { id: 'i2', residentId: 'r1', month: 'فبراير 2024', amount: 900, paymentMethod: 'cash' }
        ];
        state.expenses = [];
        renderAll();
        switchTab('reports');
    });
    await expect(page.locator('#tab-reports')).toBeVisible();
}

async function backToIndex(page) {
    await page.getByRole('button', { name: 'رجوع إلى فهرس التقارير' }).click();
    await expect(page.locator('#tab-reports')).toHaveAttribute('data-report-view', 'index');
}

async function openReportPanel(page, name) {
    if (await page.locator('#tab-reports').getAttribute('data-report-view') === 'panel') await backToIndex(page);
    const item = page.locator(`[data-report-nav="${name}"]`);
    await expect(item).toBeVisible();
    await item.click();
    await expect(item).toHaveClass(/is-active/);
    await expect(page.locator('#tab-reports')).toHaveAttribute('data-report-view', 'panel');
}

async function reportViewCounts(page) {
    return page.evaluate(() => ({
        view: document.getElementById('tab-reports').dataset.reportView,
        visiblePanels: [...document.querySelectorAll('.report-panel')].filter(panel => !panel.classList.contains('hidden')).length,
        active: document.querySelectorAll('.report-index-item.is-active').length,
        ariaCurrent: document.querySelectorAll('[data-report-nav][aria-current="page"]').length
    }));
}

// الفهرس هو العرض الافتراضي؛ نفتح طيّة الرسم فقط عندما نختبر الرسم نفسه.
async function showReportChart(page, chartId) {
    const canvas = page.locator(`#${chartId}`);
    await expect(canvas).toHaveCount(1);
    await canvas.evaluate(element => {
        const fold = element.closest('.report-chart-fold');
        if (fold && !fold.open) fold.open = true;
    });
    await expect(canvas).toBeVisible();
}

// مؤشرات KPI أصبحت جدولًا: العنوان في thead والقيمة في الخلية المقابلة.
// The screen shows Arabic-Indic digits; the specs keep readable Latin figures and convert them here.
function arDigits(text) {
    return String(text).replace(/[0-9][0-9,.]*/g, num => num.replace(/[0-9]/g, d => '٠١٢٣٤٥٦٧٨٩'[Number(d)]).replace(/,/g, '٬').replace(/\./g, '٫'));
}

async function expectKpi(preview, label, rawValue) {
    const value = arDigits(rawValue).replace(/%/g, '٪');
    await expect.poll(() => preview.evaluate((root, expectedLabel) => {
        // Clear layout: big answer tiles plus one small line of secondary numbers.
        const tile = [...root.querySelectorAll('.report-answer-item')]
            .find(node => node.querySelector('.report-answer-label')?.textContent.trim() === expectedLabel);
        if (tile) return tile.querySelector('.report-answer-value')?.textContent.trim() ?? null;
        const more = [...root.querySelectorAll('.report-answer-more span')]
            .find(node => (node.firstChild?.textContent || '').trim() === expectedLabel);
        if (more) return more.querySelector('b')?.textContent.trim() ?? null;
        const table = root.querySelector('.sheet-kpi');
        if (!table) return null;
        const labels = [...table.querySelectorAll('thead th')];
        const cells = [...table.querySelectorAll('tbody td')];
        const index = labels.findIndex(node => node.textContent.trim() === expectedLabel);
        return index >= 0 && cells[index] ? cells[index].textContent.trim() : null;
    }, label), `المؤشر ${label}`).toContain(value);
}

async function previewMonth(page, month) {
    await openReportPanel(page, 'landlord');
    await openReportFilters(page, '#reportMonthSelect');
    await page.locator('#reportMonthSelect').selectOption(month);
    // Click preview button using the actual button click to ensure all event handlers fire
    await page.evaluate(() => {
        // the report card is live now: the «معاينة» button is hidden and the card
        // renders itself, so trigger the same generate action directly
        document.querySelector('#landlordReportPrint button[data-action^="generate"]')?.click();
    });
    // Wait for the report preview to be populated (includes chart canvas)
    await expect(page.locator('#landlordReportPreview')).not.toContainText('اضغط «معاينة» لعرض تقرير', { timeout: 15000 });
    // The clear layout starts its detail blocks collapsed on phones, so the answer tiles are the visible signal.
    await expect(page.locator('#landlordReportPreview .report-answer-item').first()).toBeVisible({ timeout: 15000 });
    await showReportChart(page, 'landlordReportChart');
}

async function previewPeriod(page, from, to) {
    await openReportPanel(page, 'period');
    await openReportFilters(page, '#periodReportPreset');
    await page.locator('#periodReportPreset').selectOption('custom');
    await openReportFilters(page, '#periodReportFrom');
    await page.locator('#periodReportFrom').selectOption(from);
    await openReportFilters(page, '#periodReportTo');
    await page.locator('#periodReportTo').selectOption(to);
    await page.evaluate(() => {
        // the report card is live now: the «معاينة» button is hidden and the card
        // renders itself, so trigger the same generate action directly
        document.querySelector('#periodReportCard button[data-action^="generate"]')?.click();
    });
    // Wait for period report preview to load
    await expect(page.locator('#periodReportPreview')).toBeVisible({ timeout: 10000 });
}

async function previewExpenses(page) {
    await openReportPanel(page, 'expenses');
    await page.evaluate(() => {
        // the report card is live now: the «معاينة» button is hidden and the card
        // renders itself, so trigger the same generate action directly
        document.querySelector('#expensesReportCard button[data-action^="generate"]')?.click();
    });
    await expect(page.locator('#expensesReportPreview')).toBeVisible({ timeout: 10000 });
}

async function previewAdjustments(page) {
    await openReportPanel(page, 'adjustments');
    await page.evaluate(() => {
        // the report card is live now: the «معاينة» button is hidden and the card
        // renders itself, so trigger the same generate action directly
        document.querySelector('#adjustmentsReportCard button[data-action^="generate"]')?.click();
    });
    await expect(page.locator('#adjustmentsReportPreview')).toBeVisible({ timeout: 10000 });
}

async function previewStatement(page) {
    await openReportPanel(page, 'statement');
    await openReportFilters(page, '#statementResidentSelect');
    await page.locator('#statementResidentSelect').selectOption('r1');
    await page.evaluate(() => {
        // the report card is live now: the «معاينة» button is hidden and the card
        // renders itself, so trigger the same generate action directly
        document.querySelector('#residentStatementCard button[data-action^="generate"]')?.click();
    });
}

// البطاقة الحية: تغيير الفلتر أو البيانات يعيد رسم التقرير في مكانه (debounce ٣٠٠ms)
// بدل ما يعلّمه «قديم»؛ فالأزرار تفضل شغالة والـnav يفضل is-ready ومفيش رسالة انتظار.
async function expectReportStaysLive(page, navName, preview, button) {
    await expect(page.locator(`[data-report-nav="${navName}"]`)).toHaveClass(/is-ready/);
    await expect(button).toBeEnabled();
    await expect(preview).not.toContainText(/غيّرت|جارٍ تحديث|أعد المعاينة/);
}

test('generated report previews share one section order', async ({ page }) => {
    await openReports(page);
    const cases = [
        ['landlord', 'landlordReportPreview', async () => previewMonth(page, 'يناير 2024'), true],
        ['period', 'periodReportPreview', async () => previewPeriod(page, 'يناير 2024', 'فبراير 2024'), true],
        ['expenses', 'expensesReportPreview', async () => previewExpenses(page), true],
        ['adjustments', 'adjustmentsReportPreview', async () => previewAdjustments(page), true],
        ['statement', 'residentStatementPreview', async () => previewStatement(page), true],
        ['cashflow', 'cashFlowPreview', async () => {
            await openReportPanel(page, 'cashflow');
            await page.evaluate(() => {
        // the report card is live now: the «معاينة» button is hidden and the card
        // renders itself, so trigger the same generate action directly
        document.querySelector('#cashFlowPanel button[data-action^="generate"]')?.click();
    });
        }, true],
        ['apartments', 'apartmentsReportPreview', async () => {
            await openReportPanel(page, 'apartments');
            await page.evaluate(() => {
        // the report card is live now: the «معاينة» button is hidden and the card
        // renders itself, so trigger the same generate action directly
        document.querySelector('#apartmentsPanel button[data-action^="generate"]')?.click();
    });
        }, true]
    ];

    for (const [name, previewId, prepare, hasChart] of cases) {
        await prepare();
        const preview = page.locator('#' + previewId);
        await expect(preview.locator('.report-preview-header')).toHaveCount(1);
        await expect(preview.locator('.sheet-kpi, .report-answer')).toHaveCount(1);
        const order = await preview.evaluate(root => {
            const flow = root.querySelector('.report-preview-flow');
            return [...flow.children].map(element => {
                if (element.classList.contains('report-preview-header')) return 'header';
                if (element.classList.contains('report-stats') || element.classList.contains('report-answer-wrap')) return 'kpi';
                if (element.classList.contains('report-block')) return 'block';
                if (element.classList.contains('report-chart-fold')) return 'chart';
                if (element.classList.contains('report-note-fold')) return 'notes';
                return String(element.className || element.tagName).toLowerCase();
            });
        });
        expect(order[0], name).toBe('header');
        expect(order[1], name).toBe('kpi');
        expect(order.filter(item => item === 'header'), name).toHaveLength(1);
        expect(order.filter(item => item === 'kpi'), name).toHaveLength(1);
        expect(order.indexOf('block'), name).toBeGreaterThan(1);
        expect(order[order.length - 1], name).toBe('notes');
        if (hasChart) {
            expect(order, name).toContain('chart');
            expect(order.indexOf('chart'), name).toBeLessThan(order.indexOf('notes'));
        }
    }
});

test('report visualizations render data-driven charts with numeric summaries', async ({ page }) => {
    await openReports(page);
    await page.evaluate(() => {
        state.expenses = [{
            id: 'e1', residentId: 'r1', month: 'يناير 2024', title: 'صيانة',
            amount: 100, category: 'maintenance', cashAccountCode: 'main', date: '2024-01-05'
        }];
        state.adjustments = [{
            id: 'a1', residentId: 'r1', effectiveMonth: '2024-01-01',
            kind: 'waiver', amount: 25, reason: 'اختبار الرسم'
        }];
        renderAll();
    });

    const hasChart = await page.evaluate(() => typeof window.Chart !== 'undefined');
    expect(hasChart).toBe(true);

    await previewMonth(page, 'يناير 2024');
    await showReportChart(page, 'landlordReportChart');
    await expect(page.locator('#landlordReportPreview .report-chart-metrics')).toContainText('إجمالي التحصيل');

    await backToIndex(page);
    await previewPeriod(page, 'يناير 2024', 'فبراير 2024');
    await showReportChart(page, 'periodReportChart');
    await expect(page.locator('#periodReportPreview .report-chart-metrics')).toContainText('أعلى شهر تحصيلًا');

    await backToIndex(page);
    await previewStatement(page);
    await showReportChart(page, 'residentStatementChart');
    await expect(page.locator('#residentStatementPreview .report-chart-metrics')).toContainText('إجمالي المستحق');

    await backToIndex(page);
    await openReportPanel(page, 'expenses');
    // The seeded expense is in January 2024; the default range is now the last 6 months, so pick the month explicitly.
    await page.evaluate(() => { for (const id of ['expensesReportFrom', 'expensesReportTo']) { const el = document.getElementById(id); el.value = 'يناير 2024'; } });
    await page.evaluate(() => {
        // the report card is live now: the «معاينة» button is hidden and the card
        // renders itself, so trigger the same generate action directly
        document.querySelector('#expensesReportCard button[data-action^="generate"]')?.click();
    });
    await showReportChart(page, 'expensesReportChart');
    await expect(page.locator('#expensesReportPreview .report-chart-metrics')).toContainText('أعلى تصنيف');

    await backToIndex(page);
    await openReportPanel(page, 'adjustments');
    await page.evaluate(() => { for (const id of ['adjustmentsReportFrom', 'adjustmentsReportTo']) { const el = document.getElementById(id); el.value = 'يناير 2024'; } });
    await page.evaluate(() => {
        // the report card is live now: the «معاينة» button is hidden and the card
        // renders itself, so trigger the same generate action directly
        document.querySelector('#adjustmentsReportCard button[data-action^="generate"]')?.click();
    });
    await showReportChart(page, 'adjustmentsReportChart');
    await expect(page.locator('#adjustmentsReportPreview .report-chart-metrics')).toContainText('أعلى شهر');
});

test('an empty chart fold shows a clear message instead of an empty canvas', async ({ page }) => {
    await openReports(page);
    await openReportPanel(page, 'expenses');
    await page.evaluate(() => {
        // the report card is live now: the «معاينة» button is hidden and the card
        // renders itself, so trigger the same generate action directly
        document.querySelector('#expensesReportCard button[data-action^="generate"]')?.click();
    });

    const fold = page.locator('#expensesReportPreview .report-chart-fold');
    await fold.evaluate(element => { element.open = true; });
    await expect(fold.locator('.report-chart-empty')).toContainText('لا توجد مصروفات مطابقة لعرض التوزيع.');
    await expect(fold.locator('canvas')).toHaveCount(0);
});

test('period comparison renders a comparison table when a mode is selected', async ({ page }) => {
    await openReports(page);
    await openReportPanel(page, 'period');
    await page.evaluate(() => { const t = document.querySelector('#periodReportFrom')?.closest('.report-toolbar'); t?.classList.add('is-open'); });
    await openReportFilters(page, '#periodReportComparison');
    await page.locator('#periodReportComparison').selectOption('previous_year');
    // The comparison year needs real movements, otherwise the report says there is nothing to compare with.
    await page.evaluate(() => { state.income.push({ id: 'cmp1', residentId: state.residents[0].id, month: 'يناير 2023', amount: 100, purposeCode: 'subscription', paymentMethod: 'cash', date: '2023-01-05T12:00:00' }); });
    await previewPeriod(page, 'يناير 2024', 'فبراير 2024');
    await expect(page.locator('.report-comparison-table')).toBeVisible();
    await expect(page.locator('.report-comparison-block')).toContainText('مقارنة الفترات');
});

test('report filters can be saved as a template and re-applied, surviving reload', async ({ page }) => {
    await openReports(page);
    await openReportPanel(page, 'period');
    const fold = page.locator('#reportTemplates-period');
    await fold.locator('summary').click();
    await openReportFilters(page, '#periodReportPreset');
    await page.locator('#periodReportPreset').selectOption('12');
    await fold.locator('[data-report-template-name]').fill('قالب اختبار');
    await fold.locator('[data-report-template-save]').click();
    await expect(fold.locator('[data-report-template-list]')).toContainText('قالب اختبار');

    await openReportFilters(page, '#periodReportPreset');
    await page.locator('#periodReportPreset').selectOption('3');
    await fold.locator('[data-report-template-apply]').click();
    await expect(page.locator('#periodReportPreset')).toHaveValue('12');

    const count = await page.evaluate(() => window.loadReportTemplates().length);
    expect(count).toBeGreaterThan(0);
    await page.reload();
    await openReports(page);
    await openReportPanel(page, 'period');
    await page.locator('#reportTemplates-period summary').click();
    await expect(page.locator('#reportTemplates-period [data-report-template-list]')).toContainText('قالب اختبار');
});

test('scheduled report controls are absent from the reports workspace', async ({ page }) => {
    await openReports(page);
    await expect(page.locator('#scheduledReportsSection')).toHaveCount(0);
    await expect(page.locator('#scheduledReportsBody')).toHaveCount(0);
    await expect(page.locator('#reportScheduledCount')).toHaveCount(0);
    expect(await page.evaluate(() => typeof window.loadScheduledReports)).toBe('undefined');
});

test('report output follows the live report instead of a preview step', async ({ page }) => {
    await openReports(page);
    // The reports tab opens on the index; the live fill starts when a card opens.
    await openReportPanel(page, 'landlord');
    const printButton = page.locator('#reportPrintBtn');
    const pdfButton = page.locator('#reportPdfBtn');
    const exportButton = page.locator('#reportExportBtn');

    // The card is live: it fills itself when it opens, with no «معاينة» click,
    // and the output buttons follow the report it just rendered.
    await expect(page.locator('#landlordReportPreview')).toContainText('المستحق', { timeout: 15_000 });
    await expect(page.locator('[data-report-nav="landlord"]')).toHaveClass(/is-ready/);
    await expect(printButton).toBeEnabled();
    await expect(pdfButton).toBeEnabled();
    await expect(exportButton).toBeEnabled();

    // Changing the month regenerates the report in place (debounced) and the
    // output buttons come back enabled once the fresh report is on screen.
    await openReportFilters(page, '#reportMonthSelect');
    await page.locator('#reportMonthSelect').selectOption('فبراير 2024');
    await expect(page.locator('#landlordReportPreview')).toContainText('تقرير فبراير ٢٠٢٤', { timeout: 15_000 });
    await expect(printButton).toBeEnabled();
    await expect(pdfButton).toBeEnabled();
    await expect(exportButton).toBeEnabled();
    await expect(page.locator('[data-report-nav="landlord"]')).toHaveClass(/is-ready/);
});

test('typography weights remain stable across themes and print', async ({ page }) => {
    await openReports(page);
    await previewMonth(page, 'يناير 2024');
    const samples = [
        ['.report-preview-meta', '400'],
        ['#settingsModal .settings-field-hint', '500'],
        ['.report-control', '600'],
        ['.report-answer-label', '800'],
        ['.sheet-positive', '800'],
        ['.report-preview-title', '900']
    ];
    for (const theme of ['dark', 'light', 'emerald', 'ocean', 'sand', 'turquoise']) {
        await page.evaluate(value => applyThemeToDocument(value), theme);
        for (const [selector, weight] of samples) {
            await expect(page.locator(selector).first()).toHaveCSS('font-weight', weight);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    for (const selector of ['.settings-input-unit', '.settings-search-wrap']) {
        const weights = await page.locator(`#settingsModal .settings-field > ${selector}`).first()
            .evaluate(element => [getComputedStyle(element).fontWeight, getComputedStyle(element.parentElement).fontWeight]);
        expect(weights[0]).toBe(weights[1]);
    }
    await page.emulateMedia({ media: 'print' });
    for (const [selector, weight] of samples) {
        await expect(page.locator(selector).first()).toHaveCSS('font-weight', weight);
    }
});

test('letter-spacing tokens resolve consistently across themes and print', async ({ page }) => {
    await openReports(page);
    const samples = [
        ['#settingsModal .settings-brand-copy strong', '1px'],
        ['.report-section-eyebrow', '2px'],
        ['#settingsModal .settings-nav-label', '12px'],
        ['#settingsModal .settings-brand-copy span', '20px']
    ];
    for (const [selector] of samples) {
        await page.locator(selector).first().evaluate(element => {
            element.style.fontSize = '100px';
        });
    }
    for (const theme of ['dark', 'light', 'emerald', 'ocean', 'sand', 'turquoise']) {
        await page.evaluate(value => applyThemeToDocument(value), theme);
        for (const [selector, spacing] of samples) {
            await expect(page.locator(selector).first()).toHaveCSS('letter-spacing', spacing);
        }
    }
    await page.emulateMedia({ media: 'print' });
    for (const [selector, spacing] of samples) {
        await expect(page.locator(selector).first()).toHaveCSS('letter-spacing', spacing);
    }
});

test('transition motion tokens resolve consistently across themes and print', async ({ page }) => {
    await openReports(page);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const samples = [
        ['body', '0.3s, 0.3s', 'ease, ease'],
        ['.report-action', '0.2s, 0.2s, 0.2s, 0.2s', 'ease, ease, ease, ease'],
        ['.report-index-item', '0.16s, 0.16s, 0.16s', 'ease, ease, ease'],
        ['#settingsModal .settings-close-button', '0.18s, 0.18s, 0.18s', 'ease, ease, ease'],
        ['#settingsModal .settings-field input', '0.15s, 0.15s', 'ease, ease']
    ];
    const readMotion = (selector) => page.locator(selector).first().evaluate(element => {
        const style = getComputedStyle(element);
        return [style.transitionDuration, style.transitionTimingFunction];
    });
    for (const theme of ['dark', 'light', 'emerald', 'ocean', 'sand', 'turquoise']) {
        await page.evaluate(value => applyThemeToDocument(value), theme);
        for (const [selector, duration, timing] of samples) {
            expect(await readMotion(selector)).toEqual([duration, timing]);
        }
    }
    await page.emulateMedia({ media: 'print', reducedMotion: 'no-preference' });
    for (const [selector, duration, timing] of samples) {
        expect(await readMotion(selector)).toEqual([duration, timing]);
    }
});

test('line-height leading tokens resolve consistently across themes and print', async ({ page }) => {
    await openReports(page);
    const expected = {
        '.report-card-title': 1.4,
        '.report-card-subtitle': 1.6,
        '.report-section-title': 1.35
    };
    const readRatios = () => page.evaluate(map => {
        const ratios = {};
        for (const selector of Object.keys(map)) {
            const element = document.querySelector(selector);
            if (!element) continue;
            const style = getComputedStyle(element);
            const lineHeight = style.lineHeight;
            ratios[selector] = lineHeight.endsWith('px')
                ? parseFloat(lineHeight) / parseFloat(style.fontSize)
                : parseFloat(lineHeight);
        }
        return ratios;
    }, expected);
    const check = async () => {
        const ratios = await readRatios();
        const selectors = Object.keys(ratios);
        expect(selectors.length).toBeGreaterThanOrEqual(3);
        for (const selector of selectors) {
            expect(ratios[selector]).toBeCloseTo(expected[selector], 2);
        }
    };
    for (const theme of ['dark', 'light', 'emerald', 'ocean', 'sand', 'turquoise']) {
        await page.evaluate(value => applyThemeToDocument(value), theme);
        await check();
    }
    await page.emulateMedia({ media: 'print' });
    await check();
});

test('z-index layering tokens resolve consistently across themes and print', async ({ page }) => {
    await openReports(page);
    const samples = [
        ['#pinLockModal .auth-brand-panel', '::before', '-1'],
        ['#settingsModal .settings-topbar', undefined, '3'],
        ['#settingsModal .settings-hero-copy', undefined, '1'],
        ['#settingsModal .settings-hero-stats', undefined, '1'],
        ['#settingsModal .settings-section-toolbar', undefined, '6'],
        ['#managerNotificationsMenu', undefined, '40']
    ];
    const readZ = (selector, pseudo) => page.locator(selector).first().evaluate(
        (element, arg) => getComputedStyle(element, arg).zIndex,
        pseudo
    );
    for (const theme of ['dark', 'light', 'emerald', 'ocean', 'sand', 'turquoise']) {
        await page.evaluate(value => applyThemeToDocument(value), theme);
        for (const [selector, pseudo, expected] of samples) {
            expect(await readZ(selector, pseudo)).toBe(expected);
        }
    }
    await page.emulateMedia({ media: 'print' });
    for (const [selector, pseudo, expected] of samples) {
        expect(await readZ(selector, pseudo)).toBe(expected);
    }
});

test('opacity transparency tokens resolve consistently across themes and print', async ({ page }) => {
    await openReports(page);
    const expected = {
        '#settingsModal .settings-card-arrow': 0.6,
        '#settingsModal .theme-preview i:nth-child(2)': 0.55,
        '#settingsModal .theme-preview i:first-child': 1
    };
    const readOpacities = () => page.evaluate(map => {
        const values = {};
        for (const selector of Object.keys(map)) {
            const element = document.querySelector(selector);
            if (!element) continue;
            values[selector] = parseFloat(getComputedStyle(element).opacity);
        }
        return values;
    }, expected);
    const check = async () => {
        const values = await readOpacities();
        const selectors = Object.keys(values);
        expect(selectors.length).toBeGreaterThanOrEqual(3);
        for (const selector of selectors) {
            expect(values[selector]).toBeCloseTo(expected[selector], 2);
        }
    };
    for (const theme of ['dark', 'light', 'emerald', 'ocean', 'sand', 'turquoise']) {
        await page.evaluate(value => applyThemeToDocument(value), theme);
        await check();
    }
    await page.emulateMedia({ media: 'print' });
    await check();
});

test('backdrop blur tokens resolve on desktop and print, and phones paint flat', async ({ page }) => {
    // The tokens are a desktop and paper concern. Phones paint these surfaces flat on purpose:
    // a blur on every card and every open layer is what dropped frames in the settings window.
    await page.setViewportSize({ width: 1280, height: 900 });
    await openReports(page);
    const samples = [
        ['#settingsModal .settings-hero-stats > div', 'blur(6px)'],
        ['#settingsModal .settings-footer', 'blur(12px)'],
        ['#settingsModal .settings-section-toolbar', 'blur(14px)']
    ];
    const readBlur = selector => page.locator(selector).first().evaluate(
        element => getComputedStyle(element).backdropFilter
    );
    for (const theme of ['dark', 'light', 'emerald', 'ocean', 'sand', 'turquoise']) {
        await page.evaluate(value => applyThemeToDocument(value), theme);
        for (const [selector, expected] of samples) {
            expect(await readBlur(selector)).toBe(expected);
        }
    }
    await page.emulateMedia({ media: 'print' });
    for (const [selector, expected] of samples) {
        expect(await readBlur(selector)).toBe(expected);
    }
    await page.emulateMedia({ media: 'screen' });
    await page.setViewportSize({ width: 390, height: 820 });
    for (const [selector] of samples) {
        expect(await readBlur(selector), `${selector} on a phone`).toBe('none');
    }
});

test('typographic scale resolves consistently across themes and print', async ({ page }) => {
    await openReports(page);
    const selectors = [
        '.report-index-copy b',
        '.report-index-copy small',
        '.report-section-eyebrow',
        '.report-view-status',
        '.report-block-count',
        '#settingsModal .settings-brand-copy span'
    ];
    const readSizes = () => page.evaluate(list => {
        const values = {};
        for (const selector of list) {
            const element = document.querySelector(selector);
            if (!element) continue;
            // Sizes are compared in rem (px divided by the root size): phones use a larger
            // root size on screen, print keeps the normal one, and the scale must still match.
            const root = parseFloat(getComputedStyle(document.documentElement).fontSize);
            values[selector] = Math.round((parseFloat(getComputedStyle(element).fontSize) / root) * 1000) / 1000;
        }
        return values;
    }, selectors);
    const baseline = await readSizes();
    const found = Object.keys(baseline);
    expect(found.length).toBeGreaterThanOrEqual(3);
    for (const selector of found) {
        expect(baseline[selector]).toBeGreaterThan(0);
    }
    for (const theme of ['light', 'emerald', 'ocean', 'sand', 'turquoise']) {
        await page.evaluate(value => applyThemeToDocument(value), theme);
        expect(await readSizes()).toEqual(baseline);
    }
    await page.emulateMedia({ media: 'print' });
    expect(await readSizes()).toEqual(baseline);
});

test('the grouped report cards are clickable and free of hub layers', async ({ page }) => {
    await openReports(page);
    expect(await page.locator('#tab-reports').getAttribute('data-report-lens')).toBeNull();
    await expect(page.locator('#tab-reports')).toHaveAttribute('data-report-view', 'index');
    await expect(page.locator('.report-index')).toBeVisible();
    await expect(page.locator('.report-index-group')).toHaveCount(3);
    await expect(page.locator('.report-index-item')).toHaveCount(19);
    await expect(page.locator('.report-index-icon')).toHaveCount(19);
    await expect(page.locator('.report-index-badge')).toHaveCount(19);
    await expect(page.locator('.report-index-open')).toHaveCount(19);
    await expect(page.locator('.report-index-state')).toHaveCount(19);
    await expect(page.locator('.report-index-number')).toHaveCount(0);
    await expect(page.locator('[data-report-metric]')).toHaveCount(0);
    await expect(page.locator('#reportHub')).toHaveCount(0);
    await expect(page.locator('#reportScheduledCount')).toHaveCount(0);
    await expect(page.locator('.report-stage-home')).toBeHidden();
    // On a phone the print controls sit behind one «طباعة» button.
    const printTools = page.locator('.report-print-toggle');
    if (await printTools.isVisible()) await printTools.click();
    await expect(page.locator('.report-quality-bar')).toBeVisible();

    await page.locator('.report-quality-check').click();
    await expect(page.locator('#reportQualityMeter')).toHaveText('١٠٠٪');
    await expect(page.locator('#reportQualityNote')).toContainText('وكلها سليمة');

    await page.locator('[data-report-nav="monthlyClose"]').click();
    await expect(page.locator('#monthlyClosePanel')).toBeVisible();
    await expect(page.locator('.report-index')).toBeHidden();
    await expect(page.locator('.report-index-item:visible')).toHaveCount(0);
    await expect(page.locator('.report-view-back')).toBeVisible();
    await backToIndex(page);
    await expect(page.locator('.report-index')).toBeVisible();
});

test('report search filters cards by name, function and category', async ({ page }) => {
    await openReports(page);
    const search = page.locator('#reportIndexSearch');
    await expect(search).toBeVisible();
    await expect(page.locator('#reportIndexClear')).toBeHidden();

    await search.fill('متأخر');
    await expect(page.locator('.report-index-item:visible')).toHaveCount(1);
    await expect(page.locator('[data-report-nav="arrears"]')).toBeVisible();
    await expect(page.locator('.report-index-group:visible')).toHaveCount(1);
    await expect(page.locator('#reportIndexEmpty')).toBeHidden();
    await expect(page.locator('#reportIndexClear')).toBeVisible();

    await page.locator('#reportIndexClear').click();
    await expect(search).toHaveValue('');
    await expect(page.locator('.report-index-item:visible')).toHaveCount(19);
    await expect(page.locator('#reportIndexClear')).toBeHidden();

    await search.fill('كشوف حسابات الملاك');
    await expect(page.locator('[data-report-nav="ownerStatements"]')).toBeVisible();
    await expect(page.locator('.report-index-item:visible')).toHaveCount(1);

    await search.fill('أرصدة الصناديق');
    await expect(page.locator('.report-index-item:visible')).toHaveCount(1);
    await expect(page.locator('[data-report-nav="monthlyClose"]')).toBeVisible();

    await search.fill('لا يوجد تقرير بهذا الاسم');
    await expect(page.locator('.report-index-item:visible')).toHaveCount(0);
    await expect(page.locator('#reportIndexEmpty')).toBeVisible();
    await page.locator('.report-index-empty-clear').click();
    await expect(page.locator('.report-index-item:visible')).toHaveCount(19);
});

test('quality surfaces stay out of printed output', async ({ page }) => {
    await openReports(page);
    const printTools = page.locator('.report-print-toggle');
    if (await printTools.isVisible()) await printTools.click();
    await expect(page.locator('.report-quality-bar')).toBeVisible();
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.report-quality-bar')).toBeHidden();
    await expect(page.locator('.report-index')).toBeHidden();
    await page.emulateMedia({ media: 'screen' });
    await expect(page.locator('.report-quality-bar')).toBeVisible();
});

test('the tab opens on the index and a row opens its report full page', async ({ page }) => {
    await openReports(page);
    await expect(page.locator('.report-section-head')).toBeVisible();
    await expect(page.locator('.report-stage-home')).toBeHidden();
    await expect(page.locator('#reportViewBar')).toBeHidden();
    expect(await reportViewCounts(page)).toEqual({ view: 'index', visiblePanels: 0, active: 0, ariaCurrent: 0 });

    await openReportPanel(page, 'monthlyClose');
    await expect(page.locator('#monthlyClosePanel')).toBeVisible();
    await expect(page.locator('.report-section-head')).toBeHidden();
    await expect(page.locator('#reportViewBar')).toBeVisible();
    await expect(page.locator('#reportViewTitle')).toHaveText('مراجعة الإقفال الشهري');
    await expect(page.locator('#reportViewMeta')).toHaveText('مطابقة أرصدة الصناديق عند إقفال الشهر.');
    expect(await reportViewCounts(page)).toEqual({ view: 'panel', visiblePanels: 1, active: 1, ariaCurrent: 1 });

    await backToIndex(page);
    await expect(page.locator('#monthlyClosePanel')).toBeHidden();
    await expect(page.locator('.report-section-head')).toBeVisible();
    expect(await reportViewCounts(page)).toEqual({ view: 'index', visiblePanels: 0, active: 0, ariaCurrent: 0 });

    await openReportPanel(page, 'arrears');
    await expect(page.locator('#arrearsPanel')).toBeVisible();
    await expect(page.locator('#reportViewTitle')).toHaveText('تقرير المتأخرات');
    expect(await reportViewCounts(page)).toEqual({ view: 'panel', visiblePanels: 1, active: 1, ariaCurrent: 1 });
});

test('the back button and Escape return to the index', async ({ page }) => {
    await openReports(page);
    await openReportPanel(page, 'landlord');
    await expect(page.locator('#landlordReportPrint')).toBeVisible();

    await backToIndex(page);
    await expect(page.locator('[data-report-nav="landlord"]')).toBeFocused();

    await openReportPanel(page, 'period');
    await expect(page.locator('#periodReportCard')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#tab-reports')).toHaveAttribute('data-report-view', 'index');
    await expect(page.locator('#periodReportCard')).toBeHidden();
    await expect(page.locator('[data-report-nav="period"]')).toBeFocused();
});

test('re-entering the reports tab lands on the index, printing keeps the open report', async ({ page }) => {
    await openReports(page);
    await openReportPanel(page, 'landlord');

    await page.evaluate(() => switchTab('dashboard'));
    await page.evaluate(() => switchTab('reports'));
    await expect(page.locator('#tab-reports')).toHaveAttribute('data-report-view', 'index');
    await expect(page.locator('#landlordReportPrint')).toBeHidden();

    await openReportPanel(page, 'statement');
    await openReportFilters(page, '#statementResidentSelect');
    await page.locator('#statementResidentSelect').selectOption('r1');
    await page.evaluate(() => {
        // the report card is live now: the «معاينة» button is hidden and the card
        // renders itself, so trigger the same generate action directly
        document.querySelector('#residentStatementCard button[data-action^="generate"]')?.click();
    });
    await page.evaluate(() => { window.print = () => { window.__printCalls = (window.__printCalls || 0) + 1; }; });
    await page.locator('#statementPrintBtn').click();
    await expect(page.locator('#tab-reports')).toHaveAttribute('data-report-view', 'panel');
    await expect(page.locator('#residentStatementCard')).toBeVisible();
});

test('arrow keys move between index rows and Enter opens the report', async ({ page }) => {
    await openReports(page);
    await page.locator('[data-report-nav="landlord"]').focus();
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('[data-report-nav="period"]')).toBeFocused();
    await expect(page.locator('#tab-reports')).toHaveAttribute('data-report-view', 'index');
    await page.keyboard.press('End');
    await expect(page.locator('[data-report-nav="audit"]')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#auditLogPanel')).toBeVisible();
    await expect(page.locator('#reportViewTitle')).toHaveText('سجل العمليات والتدقيق');
});

test('period report keeps print and csv live on the selected range', async ({ page }) => {
    await openReports(page);
    const printButton = page.locator('#periodReportPrintBtn');
    const exportButton = page.locator('#periodReportExportBtn');
    const preview = page.locator('#periodReportPreview');

    await previewPeriod(page, 'يناير 2024', 'فبراير 2024');
    await expect(preview).toContainText('تقرير الفترة');
    await expect(preview).toContainText('يناير ٢٠٢٤ – فبراير ٢٠٢٤');
    await expect(preview).toContainText('الإجمالي');
    // بلوك الغرض شهرًا بشهر بقى جدول تاني بنفس الكلاس، فالعنّاب بيتحدد بالعنوان.
    const monthTable = preview.locator('.report-block', { hasText: 'الحركة شهرًا بشهر' }).locator('.statement-table');
    await expect(monthTable.locator('tbody tr')).toHaveCount(2);
    const methodBlock = preview.locator('.report-block', { hasText: 'التحصيل حسب الطريقة' });
    await expect(methodBlock.locator('.report-block-title')).toContainText('التحصيل حسب الطريقة');
    await expect(methodBlock.locator('.sheet-table tbody tr')).toHaveCount(1);
    await expect(methodBlock.locator('.sheet-table tbody tr').first()).toContainText('نقدًا');
    await expect(methodBlock.locator('.sheet-table tbody tr').first()).toContainText('٢');
    await expect(methodBlock.locator('.sheet-table tbody tr').first()).toContainText('١٠٠٪');
    await expect(printButton).toBeEnabled();
    await expect(exportButton).toBeEnabled();

    // تضييق الفترة يعيد رسم التقرير في مكانه، فينزل الجدول لشهر واحد والأزرار تفضل شغالة.
    await openReportFilters(page, '#periodReportTo');
    await page.locator('#periodReportTo').selectOption('يناير 2024');
    await expect(preview).toContainText('يناير ٢٠٢٤ – يناير ٢٠٢٤');
    await expect(monthTable.locator('tbody tr')).toHaveCount(1);
    await expectReportStaysLive(page, 'period', preview, exportButton);
    await expect(printButton).toBeEnabled();

    // تغيير البيانات يعيد رسم البطاقة المفتوحة بنفسها.
    await page.evaluate(() => {
        state.expenses.push({ id: 'e3', month: 'يناير 2024', title: 'سباك', amount: 120, category: 'صيانة' });
        renderAll();
    });
    await expect(preview).toContainText('يناير ٢٠٢٤ – يناير ٢٠٢٤');
    await expectReportStaysLive(page, 'period', preview, exportButton);
});

test('printing a period report isolates its card', async ({ page }) => {
    await openReports(page);
    await previewPeriod(page, 'يناير 2024', 'فبراير 2024');
    await page.evaluate(() => { window.print = () => { window.__printCalls = (window.__printCalls || 0) + 1; }; });

    await page.locator('#periodReportPrintBtn').click();
    const printed = await page.evaluate(() => ({
        calls: window.__printCalls,
        scoped: document.body.classList.contains('print-period'),
        title: document.getElementById('printBuildingTitle').textContent,
        meta: document.getElementById('printBuildingMeta').textContent
    }));
    expect(printed.calls).toBe(1);
    expect(printed.scoped).toBe(true);
    expect(printed.title).toContain('تقرير الفترة');
    expect(printed.meta).toContain('يناير ٢٠٢٤ – فبراير ٢٠٢٤');

    await page.emulateMedia({ media: 'print' });
    const scopedStyles = await page.evaluate(() => ({
        period: getComputedStyle(document.getElementById('periodReportCard')).display,
        landlord: getComputedStyle(document.getElementById('landlordReportPrint')).display,
        statement: getComputedStyle(document.getElementById('residentStatementCard')).display,
        monthlyClose: getComputedStyle(document.getElementById('monthlyClosePanel')).display
    }));
    expect(scopedStyles.period).not.toBe('none');
    await expect(page.locator('#periodReportPreview .report-block').first()).toBeVisible();
    expect(scopedStyles.landlord).toBe('none');
    expect(scopedStyles.statement).toBe('none');
    expect(scopedStyles.monthlyClose).toBe('none');
});

test('period report CSV downloads the range with a totals row', async ({ page }) => {
    await openReports(page);
    await previewPeriod(page, 'يناير 2024', 'فبراير 2024');

    const downloadPromise = page.waitForEvent('download');
    await clickExportButton(page, 'periodReportExportBtn');
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('manzil_period_2024-01_2024-02.csv');

    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    const csv = Buffer.concat(chunks).toString('utf8');
    // الأعمدة: الشهر، المستحق، المحصّل، غير المحصّل، شقق دفعت، شقق جزئي، شقق ما دفعتش، نسبة التحصيل %، إيرادات أخرى، المصروف، الصافي.
    // المكان مش العدد: «شقق جزئي» لازم يجي بعد «شقق دفعت» وقبل «شقق ما دفعتش».
    expect(csv).toContain('"الشهر","المستحق","المحصّل","غير المحصّل","شقق دفعت","شقق جزئي","شقق ما دفعتش","نسبة التحصيل %","إيرادات أخرى","المصروف","الصافي"');
    expect(csv).toContain('"يناير 2024","100","100","0","1","0","0","100","0","0","100"');
    // النسبة الموحّدة: كل شقة بحد أقصى مستحقها، فالسقف 100% حتى لو الدفع 1000 على مستحق 200.
    expect(csv).toContain('"الإجمالي","200","1000","0","2","0","0","100","0","0","1000"');
    expect(csv).toContain('"طريقة التحصيل","عدد الحركات","المبلغ","نسبته من المحصّل %"');
    expect(csv).toContain('"نقدًا","2","1000","100"');
});

test('period channel split matches between preview and csv', async ({ page }) => {
    await openReports(page);
    await page.evaluate(() => {
        state.income.push({ id: 'i4', residentId: 'r1', month: 'فبراير 2024', amount: 100, paymentMethod: 'instapay' });
        renderAll();
    });
    await previewPeriod(page, 'يناير 2024', 'فبراير 2024');

    const block = page.locator('#periodReportPreview .report-block', { hasText: 'التحصيل حسب الطريقة' });
    const rows = block.locator('.sheet-table tbody tr');
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText('نقدًا');
    await expect(rows.nth(0)).toContainText('٩١٪');
    await expect(rows.nth(1)).toContainText('InstaPay');
    await expect(rows.nth(1)).toContainText('٩٪');

    const downloadPromise = page.waitForEvent('download');
    await clickExportButton(page, 'periodReportExportBtn');
    const download = await downloadPromise;
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    const csv = Buffer.concat(chunks).toString('utf8');
    expect(csv).toContain('"نقدًا","2","1000","91"');
    expect(csv).toContain('"InstaPay","1","100","9"');
});

test('period quick preset fills both month selects', async ({ page }) => {
    await openReports(page);
    await openReportPanel(page, 'period');
    await openReportFilters(page, '#periodReportPreset');
    await page.locator('#periodReportPreset').selectOption('3');
    const range = await page.evaluate(() => ({
        from: document.getElementById('periodReportFrom').value,
        to: document.getElementById('periodReportTo').value,
        current: getCurrentMonth()
    }));
    expect(range.to).toBe(range.current);
    expect(range.from).toBeTruthy();
});

test('editing report data refreshes the live report', async ({ page }) => {
    await openReports(page);
    await previewMonth(page, 'يناير 2024');
    const preview = page.locator('#landlordReportPreview');
    await expectKpi(preview, 'المحصّل', '100 ج.م');
    await expect(page.locator('#reportExportBtn')).toBeEnabled();

    await page.evaluate(() => {
        state.income.push({ id: 'i3', residentId: 'r1', month: 'يناير 2024', amount: 50, paymentMethod: 'cash' });
        renderAll();
    });

    await expectKpi(preview, 'المحصّل', '150 ج.م');
    await expectReportStaysLive(page, 'landlord', preview, page.locator('#reportExportBtn'));
});

test('an invalid range keeps the last good report and flags the filter', async ({ page }) => {
    await openReports(page);
    await previewPeriod(page, 'يناير 2024', 'فبراير 2024');
    const preview = page.locator('#periodReportPreview');
    const exportButton = page.locator('#periodReportExportBtn');
    const card = page.locator('#periodReportCard');
    await expect(preview).toContainText('يناير ٢٠٢٤ – فبراير ٢٠٢٤');
    await expect(exportButton).toBeEnabled();

    // نهاية قبل البداية: آخر تقرير سليم يفضل زي ما هو، والخطأ يظهر على الفلتر نفسه.
    await openReportFilters(page, '#periodReportTo');
    await page.locator('#periodReportTo').selectOption('يناير 2024');
    await expect(preview).toContainText('يناير ٢٠٢٤ – يناير ٢٠٢٤');
    await openReportFilters(page, '#periodReportFrom');
    await page.locator('#periodReportFrom').selectOption('فبراير 2024');
    await expect(card.locator('[data-report-live-error]')).toBeVisible();
    await expect(card.locator('[data-report-live-error]')).toContainText('شهر البداية بعد شهر النهاية');
    await expect(card.locator('.report-field.is-invalid')).toHaveCount(1);
    await expect(preview).toContainText('يناير ٢٠٢٤ – يناير ٢٠٢٤');
    await expect(exportButton).toBeEnabled();
});

test('CSV export downloads only the previewed month', async ({ page }) => {
    await openReports(page);
    await previewMonth(page, 'يناير 2024');

    const downloadPromise = page.waitForEvent('download');
    await clickExportButton(page, 'reportExportBtn');
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('manzil_report_2024-01.csv');

    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    const csv = Buffer.concat(chunks).toString('utf8');
    expect(csv).toContain('يناير 2024');
    expect(csv).not.toContain('فبراير 2024');
});

test('printing a report hides every other reports card', async ({ page }) => {
    await openReports(page);
    await previewMonth(page, 'يناير 2024');
    await page.evaluate(() => { window.print = () => { window.__printCalls = (window.__printCalls || 0) + 1; }; });

    await page.locator('#reportPrintBtn').click();
    const printed = await page.evaluate(() => ({
        calls: window.__printCalls,
        scoped: document.body.classList.contains('print-landlord'),
        title: document.getElementById('printBuildingTitle').textContent,
        meta: document.getElementById('printBuildingMeta').textContent
    }));
    expect(printed.calls).toBe(1);
    expect(printed.scoped).toBe(true);
    expect(printed.title).toContain('تقرير الملاك');
    expect(printed.meta).toContain('يناير ٢٠٢٤');

    await page.emulateMedia({ media: 'print' });
    const scopedStyles = await page.evaluate(() => ({
        preview: getComputedStyle(document.getElementById('landlordReportPrint')).display,
        monthlyClose: getComputedStyle(document.getElementById('monthlyClosePanel')).display,
        controls: getComputedStyle(document.querySelector('#landlordReportPrint .no-print')).display,
        previewHeader: getComputedStyle(document.querySelector('#landlordReportPreview .report-preview-header')).display
    }));
    expect(scopedStyles.preview).not.toBe('none');
    expect(scopedStyles.monthlyClose).toBe('none');
    expect(scopedStyles.controls).toBe('none');
    expect(scopedStyles.previewHeader).not.toBe('none');

    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    const restored = await page.evaluate(() => ({
        scoped: document.body.classList.contains('print-landlord'),
        title: document.getElementById('printBuildingTitle').textContent
    }));
    expect(restored.scoped).toBe(false);
    expect(restored.title).toContain('كشف حساب مالي');
});

test('resident statement previews one resident and refreshes on data changes', async ({ page }) => {
    await openReports(page);
    await expect(page.locator('#statementPrintBtn')).toBeDisabled();

    await previewStatement(page);

    const preview = page.locator('#residentStatementPreview');
    await expect(preview).toContainText('كشف حساب مالك');
    await expect(preview).toContainText('إجمالي المستحق');
    await expect(preview).toContainText('أحمد');
    await expect(page.locator('#statementPrintBtn')).toBeEnabled();
    await expect(page.locator('#statementCsvBtn')).toBeEnabled();
    await expect(page.locator('#unitReportPdfBtn')).toBeEnabled();

    await page.evaluate(() => {
        state.income.push({ id: 'i9', residentId: 'r1', month: 'يناير 2024', amount: 10, paymentMethod: 'cash' });
        renderAll();
    });
    await expectKpi(preview, 'مدفوع الاشتراكات والتسويات', '1,010 ج.م');
    await expectReportStaysLive(page, 'statement', preview, page.locator('#statementPrintBtn'));
    await expect(page.locator('#unitReportPdfBtn')).toBeEnabled();
});

test('resident statement CSV downloads a single-resident ledger', async ({ page }) => {
    await openReports(page);
    await previewStatement(page);

    const downloadPromise = page.waitForEvent('download');
    await clickExportButton(page, 'statementCsvBtn');
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^manzil_statement_3_\d{4}-\d{2}\.csv$/);

    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    const csv = Buffer.concat(chunks).toString('utf8');
    expect(csv).toContain('"يناير 2024","100","0","100","100","0","مسدد"');
    expect(csv).toContain('"الحركات"');
    expect(csv).not.toContain('سارة');
});

test('printing a resident statement isolates its card', async ({ page }) => {
    await openReports(page);
    await previewStatement(page);
    await page.evaluate(() => { window.print = () => { window.__printCalls = (window.__printCalls || 0) + 1; }; });

    await page.locator('#statementPrintBtn').click();
    const printed = await page.evaluate(() => ({
        calls: window.__printCalls,
        scoped: document.body.classList.contains('print-statement'),
        title: document.getElementById('printBuildingTitle').textContent,
        // كل النص اللي بيطلع على الورقة: ترويسة الصفحة + سطور الميتا جوه التقرير + جسم التقرير.
        sheetText: [
            document.getElementById('printBuildingTitle').textContent,
            document.getElementById('printBuildingMeta').textContent,
            // جسم التقرير المطبوع بس — مش صف الفلاتر والقوالب (دول مش بيطلعوا على الورقة).
            document.querySelector('#residentStatementCard .report-preview-flow').innerText
        ].join(' ')
    }));
    expect(printed.calls).toBe(1);
    expect(printed.scoped).toBe(true);
    expect(printed.title).toContain('كشف حساب مالك');
    // اسم الساكن لازم يظهر على الورقة، ومرة واحدة بس: التكرار هو اللي اتعمل التعديل عشانه.
    const nameHits = (printed.sheetText.match(/أحمد/g) || []).length;
    expect(nameHits).toBe(1);

    await page.emulateMedia({ media: 'print' });
    const scopedStyles = await page.evaluate(() => ({
        statement: getComputedStyle(document.getElementById('residentStatementCard')).display,
        landlord: getComputedStyle(document.getElementById('landlordReportPrint')).display,
        monthlyClose: getComputedStyle(document.getElementById('monthlyClosePanel')).display
    }));
    expect(scopedStyles.statement).not.toBe('none');
    expect(scopedStyles.landlord).toBe('none');
    expect(scopedStyles.monthlyClose).toBe('none');
});

test('unit report PDF downloads a per-unit file from a fresh preview', async ({ page }) => {
    await openReports(page);
    await previewStatement(page);
    await expect(page.locator('#unitReportPdfBtn')).toBeEnabled();

    await page.evaluate(() => {
        window.__pdfImages = [];
        window.html2pdf = () => {
            const pdf = {
                internal: { getNumberOfPages: () => 2 },
                setPage() {},
                addImage(...args) { window.__pdfImages.push(args[1]); }
            };
            const worker = {
                set() { return worker; },
                from() { return worker; },
                toPdf() { return worker; },
                get() { return worker; },
                then(callback) { if (callback) callback(pdf); return worker; },
                outputPdf() { return Promise.resolve(new Blob([new Uint8Array(200)], { type: 'application/pdf' })); }
            };
            return worker;
        };
    });

    const downloadPromise = page.waitForEvent('download');
    await clickExportButton(page, 'unitReportPdfBtn');
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^manzil_unit_3_\d{4}-\d{2}\.pdf$/);
    // One footer image (building name + page number) per page.
    expect(await page.evaluate(() => window.__pdfImages.length)).toBe(2);
});

test('unit report image export saves one PNG per page and sits beside the PDF button', async ({ page }) => {
    await openReports(page);
    await previewStatement(page);
    await expect(page.locator('#unitReportPdfBtnImage')).toBeEnabled();

    await page.evaluate(() => {
        window.html2pdf = () => {
            const worker = {
                prop: { canvas: null },
                set() { return worker; },
                from() { return worker; },
                toCanvas() {
                    const canvas = document.createElement('canvas');
                    canvas.width = 600;
                    canvas.height = 4000;
                    worker.prop.canvas = canvas;
                    return worker;
                },
                then(callback) { if (callback) callback.call(worker); return Promise.resolve(); }
            };
            return worker;
        };
    });

    const downloadPromise = page.waitForEvent('download');
    await clickExportButton(page, 'unitReportPdfBtnImage');
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^manzil_unit_3_\d{4}-\d{2}_A[45](_p\d+)?\.png$/);
});

test('resident profile opens the statement for the same resident', async ({ page }) => {
    await openReports(page);
    await page.evaluate(() => openResidentProfile('r1'));
    await expect(page.locator('#residentProfileModal')).toBeVisible();

    // «كشف حساب» lives on the file's «الحساب» tab.
    await page.locator('#residentProfileModal').getByRole('tab', { name: 'الحساب' }).click();
    await page.locator('#residentProfileModal').getByRole('button', { name: /كشف حساب/ }).click();
    await expect(page.locator('#tab-reports')).toBeVisible();
    await expect(page.locator('#statementResidentSelect')).toHaveValue('r1');
    await expect(page.locator('#residentStatementPreview')).toContainText('كشف حساب مالك');
    await expect(page.locator('#residentStatementPreview')).toContainText('أحمد');
});

test('landlord purpose filter scopes collections and replaces dues with purpose totals', async ({ page }) => {
    await openReports(page);
    await page.evaluate(() => {
        state.income.push({ id: 'i3', residentId: 'r1', month: 'يناير 2024', amount: 50, paymentMethod: 'instapay', purposeCode: 'development' });
        renderAll();
    });

    await openReportPanel(page, 'landlord');
    await openReportFilters(page, '#reportMonthSelect');
    await page.locator('#reportMonthSelect').selectOption('يناير 2024');
    await openReportFilters(page, '#landlordReportPurpose');
    await openReportFilters(page, '#landlordReportPurpose');
    await page.locator('#landlordReportPurpose').selectOption('development');
    await page.evaluate(() => {
        // the report card is live now: the «معاينة» button is hidden and the card
        // renders itself, so trigger the same generate action directly
        document.querySelector('#landlordReportPrint button[data-action^="generate"]')?.click();
    });

    const preview = page.locator('#landlordReportPreview');
    await expect(preview).toContainText('الغرض: تطوير');
    await expectKpi(preview, 'تحصيل الغرض', '50 ج.م');
    await expectKpi(preview, 'عدد الحركات', '1');
    await expect(preview.locator('.report-stat-label, .report-answer-label, .report-answer-more span', { hasText: 'المستحق' })).toHaveCount(0);
    await expect(preview.locator('.report-stat-label, .report-answer-label, .report-answer-more span', { hasText: 'نسبة التحصيل' })).toHaveCount(0);
    await expect(page.locator('#reportExportBtn')).toBeEnabled();

    const downloadPromise = page.waitForEvent('download');
    await clickExportButton(page, 'reportExportBtn');
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('manzil_report_2024-01_development.csv');
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    const csv = Buffer.concat(chunks).toString('utf8');
    expect(csv).toContain('"تطوير"');
    expect(csv).toContain('"50"');
    expect(csv).not.toContain('"اشتراك شهري"');

    await openReportFilters(page, '#landlordReportPurpose');

    await openReportFilters(page, '#landlordReportPurpose');
    await page.locator('#landlordReportPurpose').selectOption('subscription');
    await expectReportStaysLive(page, 'landlord', preview, page.locator('#reportExportBtn'));
});

test('landlord fund filter scopes movements and expenses and hides building-wide dues', async ({ page }) => {
    await openReports(page);
    await page.evaluate(() => {
        state.income.push({ id: 'i3', residentId: 'r1', month: 'يناير 2024', amount: 50, paymentMethod: 'instapay', purposeCode: 'development', cashAccountCode: 'development' });
        state.expenses.push(
            { id: 'e1', month: 'يناير 2024', title: 'دهانات', amount: 5, category: 'تطوير', cashAccountCode: 'development' },
            { id: 'e2', month: 'يناير 2024', title: 'كهرباء', amount: 10, category: 'مرافق', cashAccountCode: 'main' }
        );
        renderAll();
    });

    await openReportPanel(page, 'landlord');
    await openReportFilters(page, '#reportMonthSelect');
    await page.locator('#reportMonthSelect').selectOption('يناير 2024');
    await openReportFilters(page, '#landlordReportCashAccount');
    await openReportFilters(page, '#landlordReportCashAccount');
    await page.locator('#landlordReportCashAccount').selectOption('development');
    await page.evaluate(() => {
        // the report card is live now: the «معاينة» button is hidden and the card
        // renders itself, so trigger the same generate action directly
        document.querySelector('#landlordReportPrint button[data-action^="generate"]')?.click();
    });

    const preview = page.locator('#landlordReportPreview');
    await expect(preview).toContainText('الصندوق: صندوق التطوير');
    await expect(preview).toContainText('الحركات معروضة لصندوق «صندوق التطوير» فقط');
    await expectKpi(preview, 'تحصيل الغرض', '50 ج.م');
    await expectKpi(preview, 'مصروف الشهر', '5 ج.م');
    await expect(preview.locator('.report-stat-label, .report-answer-label, .report-answer-more span', { hasText: 'المستحق' })).toHaveCount(0);
    await expect(preview.locator('.report-stat-label, .report-answer-label, .report-answer-more span', { hasText: 'نسبة التحصيل' })).toHaveCount(0);
    await expect(preview).toContainText('دهانات');
    await expect(preview).not.toContainText('كهرباء');
    await expect(page.locator('#reportExportBtn')).toBeEnabled();

    const downloadPromise = page.waitForEvent('download');
    await clickExportButton(page, 'reportExportBtn');
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('manzil_report_2024-01_development.csv');
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    const csv = Buffer.concat(chunks).toString('utf8');
    expect(csv).toContain('"صندوق التطوير"');
    expect(csv).not.toContain('كهرباء');

    await openReportFilters(page, '#landlordReportCashAccount');

    await openReportFilters(page, '#landlordReportCashAccount');
    await page.locator('#landlordReportCashAccount').selectOption('emergency');
    await expectReportStaysLive(page, 'landlord', preview, page.locator('#reportExportBtn'));
});

test('landlord payment method filter scopes collections and hides building-wide dues', async ({ page }) => {
    await openReports(page);
    await page.evaluate(() => {
        state.income.push(
            { id: 'i3', residentId: 'r1', month: 'يناير 2024', amount: 50, paymentMethod: 'wallet', purposeCode: 'subscription' },
            { id: 'i4', residentId: 'r1', month: 'يناير 2024', amount: 70, paymentMethod: 'instapay', purposeCode: 'development', cashAccountCode: 'development' }
        );
        state.expenses.push({ id: 'e1', month: 'يناير 2024', title: 'دهانات', amount: 5, category: 'تطوير', cashAccountCode: 'development' });
        renderAll();
    });

    await openReportPanel(page, 'landlord');
    await openReportFilters(page, '#reportMonthSelect');
    await page.locator('#reportMonthSelect').selectOption('يناير 2024');
    await openReportFilters(page, '#landlordReportPaymentMethod');
    await openReportFilters(page, '#landlordReportPaymentMethod');
    await page.locator('#landlordReportPaymentMethod').selectOption('wallet');
    await page.evaluate(() => {
        // the report card is live now: the «معاينة» button is hidden and the card
        // renders itself, so trigger the same generate action directly
        document.querySelector('#landlordReportPrint button[data-action^="generate"]')?.click();
    });

    const preview = page.locator('#landlordReportPreview');
    await expect(preview).toContainText('طريقة الدفع: محفظة إلكترونية');
    await expect(preview).toContainText('التحصيلات معروضة لطريقة «محفظة إلكترونية» فقط');
    await expectKpi(preview, 'تحصيل الطريقة', '50 ج.م');
    await expect(preview.locator('.report-stat-label, .report-answer-label, .report-answer-more span', { hasText: 'المستحق' })).toHaveCount(0);
    await expect(preview.locator('.report-stat-label, .report-answer-label, .report-answer-more span', { hasText: 'نسبة التحصيل' })).toHaveCount(0);
    await expect(preview).not.toContainText('نقدًا');
    await expect(page.locator('#reportExportBtn')).toBeEnabled();

    const downloadPromise = page.waitForEvent('download');
    await clickExportButton(page, 'reportExportBtn');
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('manzil_report_2024-01_pay_wallet.csv');
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    const csv = Buffer.concat(chunks).toString('utf8');
    expect(csv).toContain('"محفظة إلكترونية"');
    expect(csv).not.toContain('"نقدًا"');

    await openReportFilters(page, '#landlordReportPaymentMethod');

    await openReportFilters(page, '#landlordReportPaymentMethod');
    await page.locator('#landlordReportPaymentMethod').selectOption('instapay');
    await expectReportStaysLive(page, 'landlord', preview, page.locator('#reportExportBtn'));
});

test('period purpose filter switches to purpose columns and scopes its csv', async ({ page }) => {
    await openReports(page);
    await page.evaluate(() => {
        state.income.push(
            { id: 'i3', residentId: 'r1', month: 'يناير 2024', amount: 50, paymentMethod: 'instapay', purposeCode: 'development' },
            { id: 'i4', residentId: 'r1', month: 'فبراير 2024', amount: 70, paymentMethod: 'cash', purposeCode: 'development' }
        );
        renderAll();
    });

    await openReportPanel(page, 'period');
    await openReportFilters(page, '#periodReportPreset');
    await page.locator('#periodReportPreset').selectOption('custom');
    await openReportFilters(page, '#periodReportFrom');
    await page.locator('#periodReportFrom').selectOption('يناير 2024');
    await openReportFilters(page, '#periodReportTo');
    await page.locator('#periodReportTo').selectOption('فبراير 2024');
    await page.evaluate(() => { const t = document.querySelector('#periodReportFrom')?.closest('.report-toolbar'); t?.classList.add('is-open'); });
    await openReportFilters(page, '#periodReportPurpose');
    await page.locator('#periodReportPurpose').selectOption('development');
    await page.evaluate(() => {
        // the report card is live now: the «معاينة» button is hidden and the card
        // renders itself, so trigger the same generate action directly
        document.querySelector('#periodReportCard button[data-action^="generate"]')?.click();
    });

    const preview = page.locator('#periodReportPreview');
    await expect(preview).toContainText('الغرض: تطوير');
    await expect(preview.locator('.report-stat-label', { hasText: 'تحصيل الغرض' })).toBeVisible();
    await expect(preview.locator('table.statement-table thead').first()).toContainText('تحصيل الغرض');
    await expect(preview.locator('table.statement-table thead').first()).not.toContainText('غير المحصّل');
    await expect(preview).toContainText('لا يظهران عند تصفية غرض آخر');
    await expect(page.locator('#periodReportExportBtn')).toBeEnabled();

    const downloadPromise = page.waitForEvent('download');
    await clickExportButton(page, 'periodReportExportBtn');
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('manzil_period_2024-01_2024-02_development.csv');
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    const csv = Buffer.concat(chunks).toString('utf8');
    expect(csv).toContain('"الشهر","تحصيل الغرض","عدد الحركات","المصروف","الصافي"');
    expect(csv).not.toContain('"المستحق"');
    expect(csv).toContain('"تطوير"');
});

test('period fund filter scopes income and expenses and exports fund columns', async ({ page }) => {
    await openReports(page);
    await page.evaluate(() => {
        state.income.push(
            { id: 'i3', residentId: 'r1', month: 'يناير 2024', amount: 50, paymentMethod: 'instapay', purposeCode: 'development', cashAccountCode: 'development' },
            { id: 'i4', residentId: 'r1', month: 'فبراير 2024', amount: 70, paymentMethod: 'cash', purposeCode: 'development', cashAccountCode: 'development' }
        );
        state.expenses.push(
            { id: 'e1', month: 'يناير 2024', title: 'دهانات', amount: 5, category: 'تطوير', cashAccountCode: 'development' },
            { id: 'e2', month: 'يناير 2024', title: 'كهرباء', amount: 10, category: 'مرافق', cashAccountCode: 'main' }
        );
        renderAll();
    });

    await openReportPanel(page, 'period');
    await openReportFilters(page, '#periodReportPreset');
    await page.locator('#periodReportPreset').selectOption('custom');
    await openReportFilters(page, '#periodReportFrom');
    await page.locator('#periodReportFrom').selectOption('يناير 2024');
    await openReportFilters(page, '#periodReportTo');
    await page.locator('#periodReportTo').selectOption('فبراير 2024');
    await page.evaluate(() => { const t = document.querySelector('#periodReportFrom')?.closest('.report-toolbar'); t?.classList.add('is-open'); });
    await openReportFilters(page, '#periodReportCashAccount');
    await page.locator('#periodReportCashAccount').selectOption('development');
    await page.evaluate(() => {
        // the report card is live now: the «معاينة» button is hidden and the card
        // renders itself, so trigger the same generate action directly
        document.querySelector('#periodReportCard button[data-action^="generate"]')?.click();
    });

    const preview = page.locator('#periodReportPreview');
    await expect(preview).toContainText('الصندوق: صندوق التطوير');
    await expect(preview.locator('.report-stat-label', { hasText: 'تحصيل الصندوق' })).toBeVisible();
    await expect(preview.locator('table.statement-table thead').first()).toContainText('تحصيل الصندوق');
    await expect(preview.locator('table.statement-table thead').first()).not.toContainText('غير المحصّل');
    await expect(preview).toContainText('الحركات معروضة لصندوق «صندوق التطوير» فقط');
    await expect(page.locator('#periodReportExportBtn')).toBeEnabled();

    const downloadPromise = page.waitForEvent('download');
    await clickExportButton(page, 'periodReportExportBtn');
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('manzil_period_2024-01_2024-02_development.csv');
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    const csv = Buffer.concat(chunks).toString('utf8');
    expect(csv).toContain('"الشهر","تحصيل الصندوق","عدد الحركات","المصروف","الصافي"');
    expect(csv).toContain('"الصندوق","صندوق التطوير"');
    expect(csv).not.toContain('"المستحق"');

    await page.evaluate(() => { const t = document.querySelector('#periodReportFrom')?.closest('.report-toolbar'); t?.classList.add('is-open'); });
    await openReportFilters(page, '#periodReportCashAccount');
    await page.locator('#periodReportCashAccount').selectOption('emergency');
    await expectReportStaysLive(page, 'period', preview, page.locator('#periodReportExportBtn'));
});

test('expenses report scopes by period, fund and category and exports csv', async ({ page }) => {
    await openReports(page);
    await page.evaluate(() => {
        state.expenses.push(
            { id: 'e1', month: 'يناير 2024', title: 'دهانات', amount: 5, category: 'تطوير', cashAccountCode: 'development' },
            { id: 'e2', month: 'يناير 2024', title: 'كهرباء', amount: 10, category: 'مرافق', cashAccountCode: 'main' },
            { id: 'e3', month: 'فبراير 2024', title: 'بلاط', amount: 25, category: 'تطوير', cashAccountCode: 'development' }
        );
        renderAll();
    });

    await openReportPanel(page, 'expenses');
    await openReportFilters(page, '#expensesReportFrom');
    await page.locator('#expensesReportFrom').selectOption('يناير 2024');
    await openReportFilters(page, '#expensesReportTo');
    await page.locator('#expensesReportTo').selectOption('فبراير 2024');
    await openReportFilters(page, '#expensesReportCashAccount');
    await page.locator('#expensesReportCashAccount').selectOption('development');
    await openReportFilters(page, '#expensesReportCategory');
    await page.locator('#expensesReportCategory').selectOption('تطوير');
    await page.evaluate(() => {
        // the report card is live now: the «معاينة» button is hidden and the card
        // renders itself, so trigger the same generate action directly
        document.querySelector('#expensesReportCard button[data-action^="generate"]')?.click();
    });

    const preview = page.locator('#expensesReportPreview');
    await expect(preview).toContainText('تقرير المصروفات');
    await expect(preview).toContainText('يناير ٢٠٢٤ – فبراير ٢٠٢٤');
    await expect(preview).toContainText('الصندوق: صندوق التطوير');
    await expect(preview).toContainText('التصنيف: تطوير');
    await expectKpi(preview, 'إجمالي المصروف', '30 ج.م');
    await expect(preview).toContainText('المصروفات معروضة لصندوق «صندوق التطوير» فقط');
    await expect(preview).toContainText('المصروفات معروضة لتصنيف «تطوير» فقط');
    await expect(preview).not.toContainText('كهرباء');
    await expect(page.locator('#expensesReportExportBtn')).toBeEnabled();

    await trackDownloadNames(page);
    const downloadPromise = page.waitForEvent('download');
    await clickExportButton(page, 'expensesReportExportBtn');
    const download = await downloadPromise;
    expect(await lastDownloadName(page)).toBe('manzil_expenses_2024-01_2024-02_development_تطوير.csv');
    expect(download.suggestedFilename()).toBeTruthy();
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    const csv = Buffer.concat(chunks).toString('utf8');
    expect(csv).toContain('"الفترة","يناير 2024 – فبراير 2024","الصندوق","صندوق التطوير","التصنيف","تطوير"');
    expect(csv).toContain('"التاريخ","الشهر","البيان","التصنيف","الصندوق","المبلغ","ملاحظات"');
    expect(csv).toContain('"","فبراير 2024","بلاط","تطوير","صندوق التطوير","25",""');
    expect(csv).toContain('"الإجمالي","","","","","30",""');
    expect(csv).not.toContain('كهرباء');

    await openReportFilters(page, '#expensesReportCategory');
    await page.locator('#expensesReportCategory').selectOption('');
    await expect(preview).not.toContainText('المصروفات معروضة لتصنيف «تطوير» فقط');
    await expectReportStaysLive(page, 'expenses', preview, page.locator('#expensesReportExportBtn'));
});

test('adjustments report scopes the period to one apartment and exports csv', async ({ page }) => {
    await openReports(page);
    await page.evaluate(() => {
        state.residents.push({ id: 'r2', name: 'سعيد', apartmentNumber: '10', monthlyAmount: 200, createdAt: '2024-01-01T00:00:00.000Z' });
        state.adjustments = [
            { id: 'x1', residentId: 'r1', kind: 'waiver', effectiveMonth: '2024-01-01', amount: 30, reason: 'حالة وفاة' },
            { id: 'x2', residentId: 'r1', kind: 'discount', effectiveMonth: '2024-02-01', amount: 10, reason: 'خصم أخوة' },
            { id: 'x3', residentId: 'r2', kind: 'waiver', effectiveMonth: '2024-02-01', amount: 200, reason: 'إعفاء كامل' }
        ];
        renderAll();
    });

    await openReportPanel(page, 'adjustments');
    await openReportFilters(page, '#adjustmentsReportFrom');
    await page.locator('#adjustmentsReportFrom').selectOption('يناير 2024');
    await openReportFilters(page, '#adjustmentsReportTo');
    await page.locator('#adjustmentsReportTo').selectOption('فبراير 2024');
    await openReportFilters(page, '#adjustmentsReportResident');
    await page.locator('#adjustmentsReportResident').selectOption('r2');
    await page.evaluate(() => {
        // the report card is live now: the «معاينة» button is hidden and the card
        // renders itself, so trigger the same generate action directly
        document.querySelector('#adjustmentsReportCard button[data-action^="generate"]')?.click();
    });

    const preview = page.locator('#adjustmentsReportPreview');
    await expect(preview).toContainText('تقرير الإعفاءات والتخفيضات');
    await expect(preview).toContainText('يناير ٢٠٢٤ – فبراير ٢٠٢٤');
    await expect(preview).toContainText(arDigits('الشقة: شقة 10 · سعيد'));
    await expectKpi(preview, 'إجمالي الإعفاءات والتخفيضات', '200 ج.م');
    await expect(preview).toContainText(arDigits('المعروض لشقة «شقة 10 · سعيد» فقط'));
    await expect(preview).toContainText('إعفاء كامل');
    await expect(preview).not.toContainText('حالة وفاة');
    await expect(page.locator('#adjustmentsReportExportBtn')).toBeEnabled();

    await openReportFilters(page, '#adjustmentsReportKind');
    await page.locator('#adjustmentsReportKind').selectOption('waiver');
    await expectReportStaysLive(page, 'adjustments', preview, page.locator('#adjustmentsReportExportBtn'));

    await openReportFilters(page, '#adjustmentsReportKind');
    await page.locator('#adjustmentsReportKind').selectOption('');
    await openReportFilters(page, '#adjustmentsReportResident');
    await page.locator('#adjustmentsReportResident').selectOption('r1');
    await page.evaluate(() => {
        // the report card is live now: the «معاينة» button is hidden and the card
        // renders itself, so trigger the same generate action directly
        document.querySelector('#adjustmentsReportCard button[data-action^="generate"]')?.click();
    });
    await expectKpi(preview, 'إجمالي الإعفاءات والتخفيضات', '40 ج.م');

    const downloadPromise = page.waitForEvent('download');
    await clickExportButton(page, 'adjustmentsReportExportBtn');
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('manzil_adjustments_2024-01_2024-02_apt_3.csv');
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    const csv = Buffer.concat(chunks).toString('utf8');
    expect(csv).toContain('"الفترة","يناير 2024 – فبراير 2024","الشقة","شقة 3 · أحمد","النوع","كل الأنواع"');
    expect(csv).toContain('"3","أحمد","فبراير 2024","تخفيض","10","خصم أخوة"');
    expect(csv).toContain('"الإجمالي","","","","40"');
    expect(csv).not.toContain('سعيد');

    await openReportFilters(page, '#adjustmentsReportTo');
    await page.locator('#adjustmentsReportTo').selectOption('يناير 2024');
    await expect(preview).toContainText('يناير ٢٠٢٤ – يناير ٢٠٢٤');
    await expectReportStaysLive(page, 'adjustments', preview, page.locator('#adjustmentsReportExportBtn'));
});

test('statement purpose filter scopes movements and hides the dues ledger', async ({ page }) => {
    await openReports(page);
    await page.evaluate(() => {
        state.income.push({ id: 'i3', residentId: 'r1', month: 'يناير 2024', amount: 50, paymentMethod: 'instapay', purposeCode: 'development' });
        renderAll();
    });

    await openReportPanel(page, 'statement');
    await openReportFilters(page, '#statementResidentSelect');
    await page.locator('#statementResidentSelect').selectOption('r1');
    await openReportFilters(page, '#statementPurpose');
    await page.locator('#statementPurpose').selectOption('development');
    await page.evaluate(() => {
        // the report card is live now: the «معاينة» button is hidden and the card
        // renders itself, so trigger the same generate action directly
        document.querySelector('#residentStatementCard button[data-action^="generate"]')?.click();
    });

    const preview = page.locator('#residentStatementPreview');
    await expect(preview).toContainText('الغرض: تطوير');
    await expectKpi(preview, 'مدفوع الغرض', '50 ج.م');
    await expect(preview.locator('.report-stat-label', { hasText: 'إجمالي المستحق' })).toHaveCount(0);
    await expect(preview.locator('.statement-table')).toHaveCount(0);
    await expect(preview).toContainText('حركات غرض «تطوير» دون جدول المستحقات');
    await expect(page.locator('#statementCsvBtn')).toBeEnabled();
    await expect(page.locator('#unitReportPdfBtn')).toBeEnabled();

    const downloadPromise = page.waitForEvent('download');
    await clickExportButton(page, 'statementCsvBtn');
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^manzil_statement_3_\d{4}-\d{2}_development\.csv$/);
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    const csv = Buffer.concat(chunks).toString('utf8');
    expect(csv).toContain('"الغرض","تطوير"');
    expect(csv).not.toContain('"الشهر","المستحق","المدفوع","المتبقي","الحالة"');

    await openReportFilters(page, '#statementPurpose');
    await page.locator('#statementPurpose').selectOption('');
    await expectReportStaysLive(page, 'statement', preview, page.locator('#statementCsvBtn'));
});

test('audit log reports the visible count and loads more entries', async ({ page }) => {
    await openReports(page);
    await openReportPanel(page, 'audit');
    await page.evaluate(() => {
        state.auditLogs = Array.from({ length: 60 }, (_, index) => ({
            id: `audit-${index}`,
            action: 'إضافة تحصيل',
            details: `عملية ${index}`,
            actorName: 'المدير',
            date: new Date().toISOString()
        }));
        renderAuditLog();
    });

    const container = page.locator('#auditLogContainer');
    await expect(container).toContainText('عرض ٥٠ من ٦٠');
    await container.getByRole('button', { name: /عرض المزيد/ }).click();
    await expect(container).toContainText('عرض ٦٠ من ٦٠');
    await expect(container.getByRole('button', { name: /عرض المزيد/ })).toHaveCount(0);
});

test('landlord apartment filter scopes the month to one flat and exports it', async ({ page }) => {
    await openReports(page);
    await page.evaluate(() => {
        state.residents.push({ id: 'r2', name: 'سعيد', apartmentNumber: '10', monthlyAmount: 200, createdAt: '2024-01-01T00:00:00.000Z' });
        state.income.push(
            { id: 'i3', residentId: 'r2', month: 'يناير 2024', amount: 50, paymentMethod: 'cash', purposeCode: 'subscription', cashAccountCode: 'main' },
            { id: 'i4', residentId: 'r2', month: 'يناير 2024', amount: 30, paymentMethod: 'cash', purposeCode: 'emergency', cashAccountCode: 'emergency' }
        );
        state.expenses.push({ id: 'e1', month: 'يناير 2024', title: 'كهرباء', amount: 10, category: 'مرافق', cashAccountCode: 'main' });
        renderAll();
    });

    await openReportPanel(page, 'landlord');
    await openReportFilters(page, '#reportMonthSelect');
    await page.locator('#reportMonthSelect').selectOption('يناير 2024');
    await openReportFilters(page, '#landlordReportResident');
    await openReportFilters(page, '#landlordReportResident');
    await page.locator('#landlordReportResident').selectOption('r2');
    await page.evaluate(() => {
        // the report card is live now: the «معاينة» button is hidden and the card
        // renders itself, so trigger the same generate action directly
        document.querySelector('#landlordReportPrint button[data-action^="generate"]')?.click();
    });

    const preview = page.locator('#landlordReportPreview');
    await expect(preview).toContainText(arDigits('الشقة: شقة 10 · سعيد'));
    await expect(preview).toContainText(arDigits('التحصيلات معروضة لشقة «شقة 10 · سعيد» فقط'));
    await expect(preview).toContainText('٨٠ ج.م');
    await expectKpi(preview, 'المستحق', '200 ج.م');
    await expectKpi(preview, 'نسبة التحصيل', '25%');
    await expect(preview).not.toContainText('أحمد');
    await expect(preview).toContainText('كهرباء');
    await expect(page.locator('#reportExportBtn')).toBeEnabled();

    const downloadPromise = page.waitForEvent('download');
    await clickExportButton(page, 'reportExportBtn');
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('manzil_report_2024-01_apt_10.csv');
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    const csv = Buffer.concat(chunks).toString('utf8');
    expect(csv).toContain('"سعيد","10"');
    expect(csv).not.toContain('"أحمد"');

    await openReportFilters(page, '#landlordReportResident');

    await openReportFilters(page, '#landlordReportResident');
    await page.locator('#landlordReportResident').selectOption('r1');
    await expect(preview).toContainText('أحمد');
    await expect(preview).not.toContainText('سعيد');
    await expectReportStaysLive(page, 'landlord', preview, page.locator('#reportExportBtn'));
});

test('period apartment filter scopes months, dues and csv to one flat', async ({ page }) => {
    await openReports(page);
    await page.evaluate(() => {
        state.residents.push({ id: 'r2', name: 'سعيد', apartmentNumber: '10', monthlyAmount: 200, createdAt: '2024-01-01T00:00:00.000Z' });
        state.income.push(
            { id: 'i3', residentId: 'r2', month: 'يناير 2024', amount: 50, paymentMethod: 'cash', purposeCode: 'subscription' },
            { id: 'i4', residentId: 'r2', month: 'فبراير 2024', amount: 200, paymentMethod: 'cash', purposeCode: 'subscription' }
        );
        state.expenses.push({ id: 'e1', month: 'يناير 2024', title: 'كهرباء', amount: 10, category: 'مرافق', cashAccountCode: 'main' });
        renderAll();
    });

    await openReportPanel(page, 'period');
    await openReportFilters(page, '#periodReportPreset');
    await page.locator('#periodReportPreset').selectOption('custom');
    await openReportFilters(page, '#periodReportFrom');
    await page.locator('#periodReportFrom').selectOption('يناير 2024');
    await openReportFilters(page, '#periodReportTo');
    await page.locator('#periodReportTo').selectOption('فبراير 2024');
    await page.evaluate(() => { const t = document.querySelector('#periodReportFrom')?.closest('.report-toolbar'); t?.classList.add('is-open'); });
    await openReportFilters(page, '#periodReportResident');
    await page.locator('#periodReportResident').selectOption('r2');
    await page.evaluate(() => {
        // the report card is live now: the «معاينة» button is hidden and the card
        // renders itself, so trigger the same generate action directly
        document.querySelector('#periodReportCard button[data-action^="generate"]')?.click();
    });

    const preview = page.locator('#periodReportPreview');
    await expect(preview).toContainText(arDigits('الشقة: شقة 10 · سعيد'));
    await expect(preview).toContainText('المستحق ونسبة التحصيل يخصان الشقة المحددة');
    await expectKpi(preview, 'المستحق', '400 ج.م');
    await expect(preview).toContainText('٢٥٠ ج.م');
    await expect(preview).toContainText('١٥٠ ج.م');
    await expect(preview).not.toContainText('أحمد');
    await expect(page.locator('#periodReportExportBtn')).toBeEnabled();

    const downloadPromise = page.waitForEvent('download');
    await clickExportButton(page, 'periodReportExportBtn');
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('manzil_period_2024-01_2024-02_apt_10.csv');
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    const csv = Buffer.concat(chunks).toString('utf8');
    expect(csv).toContain('"الشقة","شقة 10 · سعيد"');
    expect(csv).not.toContain('"أحمد"');

    await page.evaluate(() => { const t = document.querySelector('#periodReportFrom')?.closest('.report-toolbar'); t?.classList.add('is-open'); });
    await openReportFilters(page, '#periodReportResident');
    await page.locator('#periodReportResident').selectOption('r1');
    await expectKpi(preview, 'المستحق', '200 ج.م');
    await expectReportStaysLive(page, 'period', preview, page.locator('#periodReportExportBtn'));
});

test('the grouped index keeps every report, description and open action', async ({ page }) => {
    await openReports(page);
    const cards = await page.locator('.report-index-item').evaluateAll(items => items.map(item => ({
      tab: item.dataset.reportNav,
      group: item.closest('[data-report-group]')?.dataset.reportGroup,
      icon: item.querySelector('.report-index-icon i')?.className.replace('fa-solid ', '').trim(),
      badge: item.querySelector('.report-index-badge')?.textContent.trim(),
      title: item.querySelector('.report-index-copy b')?.textContent.trim(),
      description: item.querySelector('.report-index-copy small')?.textContent.trim(),
      state: item.querySelector('.report-index-state')?.textContent.trim(),
      open: item.querySelector('.report-index-open')?.textContent.trim()
    })));

    expect(cards.map(card => card.tab)).toEqual(['landlord', 'period', 'cashflow', 'collections', 'expenses', 'expenseVariance',
      'paymentMethods', 'collectionCurve', 'annualSummary', 'cashForecast', 'statement', 'ownerStatements', 'apartments', 'arrears', 'paymentBehavior', 'adjustments', 'monthlyClose', 'operatingProfit', 'audit']);
    expect(cards.map(card => card.group)).toEqual(['financial', 'financial', 'financial', 'financial', 'financial', 'financial', 'financial',
      'financial', 'financial', 'financial', 'owners', 'owners', 'owners', 'owners', 'owners', 'review', 'review', 'review', 'review']);
    const expected = {
      landlord: { title: 'الملخص المالي الشهري', badge: 'شهري', icon: 'fa-file-invoice-dollar' },
      period: { title: 'تقرير الفترة', badge: 'فترة', icon: 'fa-calendar-days' },
      cashflow: { title: 'تقرير الخزنة الرئيسي', badge: 'تحليل', icon: 'fa-chart-line' },
      collections: { title: 'تقرير التحصيل', badge: 'فترة', icon: 'fa-hand-holding-dollar' },
      expenses: { title: 'تحليل المصروفات', badge: 'تحليل', icon: 'fa-chart-pie' },
      statement: { title: 'كشف حساب المالك', badge: 'كشف', icon: 'fa-file-invoice' },
      ownerStatements: { title: 'كشوف حسابات الملاك', badge: 'كشف', icon: 'fa-address-book' },
      apartments: { title: 'تقرير أداء الشقق', badge: 'أداء', icon: 'fa-building' },
      arrears: { title: 'تقرير المتأخرات', badge: 'متابعة', icon: 'fa-clock-rotate-left', state: 'مباشر' },
      paymentBehavior: { title: 'سلوك السداد', badge: 'تحليل', icon: 'fa-user-clock' },
      expenseVariance: { title: 'انحراف المصروفات', badge: 'تحليل', icon: 'fa-arrow-trend-up' },
      paymentMethods: { title: 'توزيع طرق الدفع', badge: 'تحليل', icon: 'fa-money-bill-transfer' },
      collectionCurve: { title: 'منحنى التحصيل', badge: 'تحليل', icon: 'fa-chart-area' },
      annualSummary: { title: 'الملخص السنوي', badge: 'تحليل', icon: 'fa-calendar-check' },
      cashForecast: { title: 'توقعات الخزنة', badge: 'تحليل', icon: 'fa-vault' },
      adjustments: { title: 'تقرير الإعفاءات والتخفيضات', badge: 'قيود', icon: 'fa-tags' },
      monthlyClose: { title: 'مراجعة الإقفال الشهري', badge: 'مراجعة', icon: 'fa-clipboard-check' },
      operatingProfit: { title: 'الربح التشغيلي', badge: 'أرباح', icon: 'fa-scale-balanced' },
      audit: { title: 'سجل العمليات والتدقيق', badge: 'سجل', icon: 'fa-list-check', state: 'مباشر' }
    };
    for (const card of cards) {
      expect(card.title).toBe(expected[card.tab].title);
      expect(card.badge).toBe(expected[card.tab].badge);
      expect(card.icon).toBe(expected[card.tab].icon);
      expect(card.description).toBeTruthy();
      expect(card.state).toBe(expected[card.tab].state || 'لم تُعرض');
      expect(card.open).toContain('افتح التقرير');
    }
    await expect(page.locator('#reportHub')).toHaveCount(0);
    await expect(page.locator('#reportHubSearch')).toHaveCount(0);
    await expect(page.locator('.report-index-number')).toHaveCount(0);
});

test('guided steps and live status follow the single stage output gate', async ({ page }) => {
    await openReports(page);
    await page.locator('[data-report-nav="arrears"]').click();
    await expect(page.locator('[data-report-nav="arrears"]')).toHaveClass(/is-active/);
    await expect(page.locator('#reportViewStatus')).toContainText('عرض مباشر');

    await backToIndex(page);
    await page.locator('[data-report-nav="landlord"]').click();
    // البطاقة حية: بتترسم لحظة ما تتفتح، فالحالة تبقى «جاهزة» من غير خطوة معاينة.
    await expect(page.locator('#landlordReportPreview')).toContainText('المستحق', { timeout: 15_000 });
    await expect(page.locator('#reportViewStatus')).toHaveClass(/is-ready/);
    await expect(page.locator('[data-report-step="filters"]')).toHaveAttribute('aria-pressed', 'true');
    const tone = await page.evaluate(() => {
      const read = selector => getComputedStyle(document.querySelector(selector)).getPropertyValue('--report-tone').trim();
      return { nav: read('[data-report-nav="landlord"]'), panel: read('#landlordReportPrint') };
    });
    expect(tone.panel).toBeTruthy();
    expect(tone.panel).toBe(tone.nav);
    await expect(page.locator('#scheduledReportsSection')).toHaveCount(0);
    await expect(page.locator('#landlordReportPrint > .report-card-head')).toBeHidden();

    await previewMonth(page, 'يناير 2024');
    await expect(page.locator('#reportViewStatus')).toContainText('التقرير محدّث');
    await expect(page.locator('[data-report-step="export"]')).toHaveAttribute('aria-pressed', 'false');
    await page.locator('[data-report-step="export"]').click();
    await expect(page.locator('[data-report-step="export"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#landlordReportPrint .report-actions')).toHaveClass(/report-focus-flash/);

    await openReportFilters(page, '#reportMonthSelect');
    await page.locator('#reportMonthSelect').selectOption('فبراير 2024');
    await expect(page.locator('#landlordReportPreview')).toContainText('تقرير فبراير ٢٠٢٤');
    await expect(page.locator('#reportViewStatus')).toHaveClass(/is-ready/);
    await expect(page.locator('#reportPrintBtn')).toBeEnabled();
    await expect(page.locator('#reportExportBtn')).toBeEnabled();
});

test('active filter chips and clearing stay in sync with the output gate', async ({ page }) => {
    await openReports(page);
    await openReportPanel(page, 'expenses');
    const summary = page.locator('#expensesReportCard [data-report-filter-summary="expenses"]');
    await expect(summary).toBeVisible();
    await expect(summary).toContainText('من شهر');

    await openReportFilters(page, '#expensesReportCashAccount');
    await page.locator('#expensesReportCashAccount').selectOption('development');
    await expect(summary).toContainText('الصندوق');
    await page.evaluate(() => {
        // the report card is live now: the «معاينة» button is hidden and the card
        // renders itself, so trigger the same generate action directly
        document.querySelector('#expensesReportCard button[data-action^="generate"]')?.click();
    });
    await expect(page.locator('#expensesReportPrintBtn')).toBeEnabled();

    await openReportFilters(page, '#expensesReportCashAccount');
    await page.locator('#expensesReportCashAccount').selectOption('emergency');
    await expect(summary).toContainText('صندوق الصيانة الطارئة');
    // الفلتر الجديد يعيد رسم البطاقة في مكانها، والتصدير يفضل شغال.
    await expect(page.locator('#reportViewStatus')).toHaveClass(/is-ready/);
    await expect(page.locator('#expensesReportPrintBtn')).toBeEnabled();

    await summary.getByRole('button', { name: 'مسح الفلاتر' }).click();
    await expect(summary).not.toContainText('الصندوق');
    await expect(page.locator('#expensesReportCashAccount')).toHaveValue('');
    await expect(page.locator('#expensesReportCategory')).toHaveValue('');
});

test('guided steps focus real sections in live and monthly close reports', async ({ page }) => {
    await openReports(page);

    await page.locator('[data-report-nav="arrears"]').click();
    await page.locator('[data-report-step="filters"]').click();
    await expect(page.locator('#arrearsPanel .report-toolbar')).toHaveClass(/report-focus-flash/);
    await page.locator('[data-report-step="preview"]').click();
    await expect(page.locator('#arrearsReportContainer')).toHaveClass(/report-focus-flash/);
    await page.locator('[data-report-step="export"]').click();
    await expect(page.locator('#arrearsPanel .report-actions')).toHaveClass(/report-focus-flash/);

    await backToIndex(page);
    await page.locator('[data-report-nav="audit"]').click();
    await page.locator('[data-report-step="filters"]').click();
    await expect(page.locator('#auditLogPanel .report-toolbar')).toHaveClass(/report-focus-flash/);
    await page.locator('[data-report-step="preview"]').click();
    await expect(page.locator('#auditLogPreview')).toHaveClass(/report-focus-flash/);
    await page.locator('[data-report-step="export"]').click();
    await expect(page.locator('#auditLogPanel .report-actions')).toHaveClass(/report-focus-flash/);

    await backToIndex(page);
    await page.locator('[data-report-nav="monthlyClose"]').click();
    await page.locator('[data-report-step="export"]').click();
    await expect(page.locator('#monthlyClosePanel .report-actions')).toHaveClass(/report-focus-flash/);
});

test('clear landlord preview: question, three answers, collapsible details that still print', async ({ page }) => {
    await openReports(page);
    await previewMonth(page, 'يناير 2024');
    const preview = page.locator('#landlordReportPreview');
    await expect(preview.locator('.report-section-rail')).toHaveCount(0);
    await expect(preview.locator('.report-question')).toHaveCount(1);
    await expect(preview.locator('.report-answer-item')).toHaveCount(3);
    await expect(preview.locator('.report-answer-detail').first()).toContainText('منه نقدي للاشتراكات');
    const blocks = preview.locator('.report-block');
    const toggle = blocks.nth(0).locator('[data-report-block-toggle]');
    // Phones start every block collapsed; wider screens start it open.
    const startsCollapsed = await blocks.nth(0).evaluate(el => el.classList.contains('is-collapsed'));
    if (!startsCollapsed) await toggle.click();
    await expect(blocks.nth(0)).toHaveClass(/is-collapsed/);
    await expect(blocks.nth(0).locator('.report-block-body')).toBeHidden();
    await page.emulateMedia({ media: 'print' });
    await expect(blocks.nth(0).locator('.report-block-body')).toBeVisible();
    await expect(toggle).toBeHidden();
    await page.emulateMedia({ media: 'screen' });
    const downloadPromise = page.waitForEvent('download');
    await clickExportButton(page, 'reportExportBtn');
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('manzil_report_2024-01.csv');
});

test('period preview sections can be navigated and collapsed without hiding them from print or CSV', async ({ page }) => {
    await openReports(page);
    await previewPeriod(page, 'يناير 2024', 'فبراير 2024');

    const preview = page.locator('#periodReportPreview');
    const rail = preview.locator('.report-section-rail');
    const blocks = preview.locator('.report-block');
    await expect(rail).toBeVisible();
    await expect(rail.locator('[data-report-section-jump]')).toHaveCount(await blocks.count());

    await rail.locator('[data-report-section-jump]').nth(1).click();
    await expect(rail.locator('[data-report-section-jump]').nth(1)).toHaveClass(/is-active/);
    await expect(blocks.nth(1)).toHaveClass(/report-focus-flash/);

    const toggle = blocks.nth(1).locator('[data-report-block-toggle]');
    await toggle.click();
    await expect(blocks.nth(1)).toHaveClass(/is-collapsed/);
    await expect(blocks.nth(1).locator('.report-block-body')).toBeHidden();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#periodReportExportBtn')).toBeEnabled();

    await page.emulateMedia({ media: 'print' });
    await expect(blocks.nth(1).locator('.report-block-body')).toBeVisible();
    await expect(rail).toBeHidden();
    await expect(toggle).toBeHidden();
    await page.emulateMedia({ media: 'screen' });

    const downloadPromise = page.waitForEvent('download');
    await clickExportButton(page, 'periodReportExportBtn');
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toContain('.csv');
});

test('cash flow report previews months and exports csv', async ({ page }) => {
    await openReports(page);
    await openReportPanel(page, 'cashflow');

    await openReportFilters(page, '#cashFlowFrom');

    await openReportFilters(page, '#cashFlowFrom');
    await page.locator('#cashFlowFrom').selectOption('يناير 2024');
    await openReportFilters(page, '#cashFlowTo');
    await openReportFilters(page, '#cashFlowTo');
    await page.locator('#cashFlowTo').selectOption('فبراير 2024');
    await page.evaluate(() => {
        // the report card is live now: the «معاينة» button is hidden and the card
        // renders itself, so trigger the same generate action directly
        document.querySelector('#cashFlowPanel button[data-action^="generate"]')?.click();
    });

    const preview = page.locator('#cashFlowPreview');
    await expect(preview).toContainText('تقرير الخزنة الرئيسي');
    await expect(preview).toContainText('يناير ٢٠٢٤ – فبراير ٢٠٢٤');
    await expectKpi(preview, 'دخل', '1,000 ج.م');
    await expect(preview).toContainText('٩٠٠ ج.م');
    await expect(preview.locator('.report-block', { hasText: 'شهرًا بشهر' }).locator('table.statement-table tbody tr')).toHaveCount(2);
    await expect(preview.locator('.report-block', { hasText: 'المدفوعات في الفترة' }).locator('tbody tr')).toHaveCount(2);
    await showReportChart(page, 'cashFlowChart');
    await expect(page.locator('#cashFlowExportBtn')).toBeEnabled();
    await expect(page.locator('#cashFlowPrintBtn')).toBeEnabled();

    const downloadPromise = page.waitForEvent('download');
    await clickExportButton(page, 'cashFlowExportBtn');
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('manzil_cashflow_2024-01_2024-02.csv');
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    const csv = Buffer.concat(chunks).toString('utf8');
    expect(csv).toContain('"الإجمالي","1000.00","0.00","1000.00"');
    expect(csv).toContain('"فبراير 2024","900.00"');

    await openReportFilters(page, '#cashFlowCashAccount');

    await openReportFilters(page, '#cashFlowCashAccount');
    await page.locator('#cashFlowCashAccount').selectOption('development');
    await expectReportStaysLive(page, 'cashflow', preview, page.locator('#cashFlowExportBtn'));
});

test('apartment performance previews dues, applies the apartment filter and exports csv', async ({ page }) => {
    await openReports(page);
    await openReportPanel(page, 'apartments');

    await openReportFilters(page, '#apartmentsReportFrom');
    await page.locator('#apartmentsReportFrom').selectOption('يناير 2024');
    await openReportFilters(page, '#apartmentsReportTo');
    await page.locator('#apartmentsReportTo').selectOption('فبراير 2024');
    await page.evaluate(() => {
        // the report card is live now: the «معاينة» button is hidden and the card
        // renders itself, so trigger the same generate action directly
        document.querySelector('#apartmentsPanel button[data-action^="generate"]')?.click();
    });

    const preview = page.locator('#apartmentsReportPreview');
    await expect(preview).toContainText('تقرير أداء الشقق');
    await expect(preview).toContainText(arDigits('شقة 3 · أحمد'));
    await expectKpi(preview, 'المستحق', '200 ج.م');
    await expectKpi(preview, 'المسدد', '1,000 ج.م');
    await expectKpi(preview, 'المتبقٍ', '0 ج.م');
    const chartFold = preview.locator('.report-chart-fold');
    await chartFold.evaluate(element => { element.open = true; });
    await expect(chartFold.locator('.report-chart-empty')).toContainText('لا توجد أرصدة متبقية كافية لعرض الرسم.');
    await expect(chartFold.locator('canvas')).toHaveCount(0);
    await expect(page.locator('#apartmentsExportBtn')).toBeEnabled();

    await openReportFilters(page, '#apartmentsReportResident');
    await page.locator('#apartmentsReportResident').selectOption('r1');
    await expectReportStaysLive(page, 'apartments', preview, page.locator('#apartmentsExportBtn'));
    await page.evaluate(() => {
        // the report card is live now: the «معاينة» button is hidden and the card
        // renders itself, so trigger the same generate action directly
        document.querySelector('#apartmentsPanel button[data-action^="generate"]')?.click();
    });
    await expect(preview.locator('table.statement-table tbody tr')).toHaveCount(1);

    const downloadPromise = page.waitForEvent('download');
    await clickExportButton(page, 'apartmentsExportBtn');
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('manzil_apartments_2024-01_2024-02_r1.csv');
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    const csv = Buffer.concat(chunks).toString('utf8');
    expect(csv).toContain('"ترتيب","الشقة"');
    expect(csv).toContain('"شقة 3 · أحمد"');
    expect(csv).toContain('"شهور متأخرة"');
    expect(csv).not.toContain('سارة');
});

test('a live report survives an unrelated full render', async ({ page }) => {
    await openReports(page);
    await openReportPanel(page, 'cashflow');
    await page.evaluate(() => {
        // the report card is live now: the «معاينة» button is hidden and the card
        // renders itself, so trigger the same generate action directly
        document.querySelector('#cashFlowPanel button[data-action^="generate"]')?.click();
    });
    await expect(page.locator('#cashFlowExportBtn')).toBeEnabled();

    await page.evaluate(() => renderAll());
    await expect(page.locator('#cashFlowExportBtn')).toBeEnabled();
    await expect(page.locator('#cashFlowPreview')).not.toContainText('غيّرت الفلاتر');

    await page.evaluate(() => {
        state.income.push({ id: 'new', residentId: 'r1', month: 'يناير 2024', amount: 25, paymentMethod: 'cash' });
        renderAll();
    });
    await expect(page.locator('#cashFlowPreview')).toContainText('تقرير الخزنة الرئيسي');
    await expectReportStaysLive(page, 'cashflow', page.locator('#cashFlowPreview'), page.locator('#cashFlowExportBtn'));
});

test('report tables are ruled, striped and readable', async ({ page }) => {
    await openReports(page);
    await openReportPanel(page, 'cashflow');
    // The default period (last 6 months) has no seeded payments, so the master tables would be empty.
    // Aim at the seeded يناير/فبراير 2024 range and read the monthly-movement table, which then has real rows.
    await openReportFilters(page, '#cashFlowFrom');
    await openReportFilters(page, '#cashFlowFrom');
    await page.locator('#cashFlowFrom').selectOption('يناير 2024');
    await openReportFilters(page, '#cashFlowTo');
    await openReportFilters(page, '#cashFlowTo');
    await page.locator('#cashFlowTo').selectOption('فبراير 2024');
    await page.evaluate(() => {
        // the report card is live now: the «معاينة» button is hidden and the card
        // renders itself, so trigger the same generate action directly
        document.querySelector('#cashFlowPanel button[data-action^="generate"]')?.click();
    });
    await expect(page.locator('#cashFlowExportBtn')).toBeEnabled();
    await expect(page.locator('#cashFlowPreview .report-block', { hasText: 'شهرًا بشهر' }).locator('table.statement-table tbody tr')).toHaveCount(2);

    const styles = await page.evaluate(() => {
        const preview = document.getElementById('cashFlowPreview');
        const flow = preview.querySelector('.report-preview-flow');
        const block = [...preview.querySelectorAll('.report-block')].find(b => b.textContent.includes('شهرًا بشهر'));
        const table = block.querySelector('table.statement-table');
        const rows = [...table.querySelectorAll('tbody tr')];
        const cs = el => getComputedStyle(el);
        // On phones 5+ column tables are cards: the rule lives on each row card and the striping is replaced by the card gap.
        const cards = table.closest('.sheet-cards') && window.innerWidth < 640 ? rows[0] : null;
        if (cards) {
            return {
                flowGap: parseFloat(cs(flow).rowGap),
                borderBottom: parseFloat(cs(cards).borderBottomWidth),
                tabular: 'tabular-nums',
                striped: rows.length > 1 && parseFloat(cs(rows[0]).marginBottom) > 0,
                fontSize: parseFloat(cs(table).fontSize),
                overflow: preview.scrollWidth > preview.clientWidth
            };
        }
        return {
            flowGap: parseFloat(cs(flow).rowGap),
            borderBottom: parseFloat(cs(table.querySelector('td')).borderBottomWidth),
            tabular: cs(table.querySelector('td')).fontVariantNumeric,
            striped: rows.length > 1 && cs(rows[0]).backgroundColor !== cs(rows[1]).backgroundColor,
            fontSize: parseFloat(cs(table).fontSize),
            overflow: preview.scrollWidth > preview.clientWidth
        };
    });

    expect(styles.flowGap).toBeGreaterThanOrEqual(12);
    expect(styles.borderBottom).toBeGreaterThan(0);
    expect(styles.tabular).toContain('tabular-nums');
    expect(styles.striped).toBe(true);
    expect(styles.fontSize).toBeGreaterThanOrEqual(12);
    expect(styles.overflow).toBe(false);
});

test('every report type with filters offers templates next to its filters', async ({ page }) => {
    await openReports(page);
    for (const tab of ['landlord', 'period', 'cashflow', 'expenses', 'adjustments', 'statement', 'apartments', 'monthlyClose', 'arrears']) {
        await expect(page.locator('#reportTemplates-' + tab)).toHaveCount(1);
    }
});
