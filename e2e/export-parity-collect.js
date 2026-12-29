// Collects every export and WhatsApp output the app builds from one fixed data set, so a test can
// compare them with the pinned snapshot (e2e/fixtures/export-main-snapshot.json).
async function collectOutputs(page) {
    const res = await page.evaluate(async () => {
 window.currentUserRole='manager';document.body.classList.remove('session-locked','modal-open','owner-mode');document.getElementById('pinLockModal')?.classList.add('hidden');document.getElementById('appSplash')?.remove();
 const cap=[];window.__cap=cap;
 window.downloadCsv=(f,rows)=>cap.push(['csv',JSON.stringify(rows)]);
 window.exportReportExcel=(f,sheets)=>cap.push(['xlsx',JSON.stringify(sheets)]);
 window.exportReportWithDetailExcel=(f,t,s,d,m)=>cap.push(['xlsx2',JSON.stringify([t,s,d,m])]);
 window.open=u=>{cap.push(['open',decodeURIComponent(String(u).split('?text=')[1]||String(u))]);return null};
 window.toast=()=>{};window.confirm=()=>true;
 // js/assistant.js بيتحمّل عند الطلب، فبنستنّاه قبل أي إخراج بيطلع منه.
 if(typeof manzilLoadAssistant==='function')await manzilLoadAssistant();
 state.buildingName='عمارة النور';state.managerName='محمد عادل';state.defaultSubscription=150;
 const now=new Date();const labels=[];for(let i=5;i>=0;i--){const d=new Date(now.getFullYear(),now.getMonth()-i,1);labels.push(monthsNames[d.getMonth()]+' '+d.getFullYear());}
 const keys=[];for(let i=5;i>=0;i--){const d=new Date(now.getFullYear(),now.getMonth()-i,1);keys.push(d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-05');}
 state.residents=['أحمد سمير','سعيد علي','منى حسن','خالد يوسف','هبة مصطفى'].map((n,i)=>({id:'r'+i,name:n,apartmentNumber:String(i+1),monthlyAmount:150+i*10,phone:'01012345'+(100+i),createdAt:new Date(now.getFullYear(),now.getMonth()-6,1).toISOString()}));
 state.income=[];let k=0;state.residents.forEach((r,i)=>labels.forEach((m,j)=>{if((i+j)%3!==0)state.income.push({id:'i'+(k++),residentId:r.id,month:m,amount:150+i*10-(j%2?25:0),date:keys[j],purposeCode:'subscription',cashAccountCode:'main',paymentMethod:['cash','bank_transfer','instapay'][j%3],notes:''})}));
 state.expenses=[];labels.forEach((m,j)=>['كهرباء','نظافة','صيانة'].forEach((c,x)=>state.expenses.push({id:'e'+j+x,month:m,title:c+' '+j,amount:100+j*(x?10:60)*(j==5?9:1),category:c,date:keys[j],cashAccountCode:'main'})));
 state.adjustments=[{id:'a1',residentId:'r1',kind:'waiver',effectiveMonth:keys[2].slice(0,7)+'-01',amount:50,reason:'حالة'}];
 renderAll();
 const names=['LandlordReport','PeriodReport','CollectionsReport','ExpensesReport','AdjustmentsReport','ResidentStatement','AnnualSummaryReport','CashForecastReport','CollectionCurveReport','CashFlowReport','ApartmentsReport','PayerBehaviorReport','ExpenseVarianceReport','PaymentMethodsReport'];
 const exps={LandlordReport:['exportToCSV'],PeriodReport:['exportPeriodReportCsv','exportPeriodReportExcel'],CollectionsReport:['exportCollectionsCsv','exportCollectionsExcel'],ExpensesReport:['exportExpensesReportCsv','exportExpensesReportExcel'],AdjustmentsReport:['exportAdjustmentsReportCsv','exportAdjustmentsReportExcel'],ResidentStatement:['exportResidentStatementCsv'],AnnualSummaryReport:['exportAnnualSummaryCsv','exportAnnualSummaryExcel'],CashForecastReport:['exportCashForecastCsv','exportCashForecastExcel'],CollectionCurveReport:['exportCollectionCurveCsv','exportCollectionCurveExcel'],CashFlowReport:['exportCashFlowCsv','exportCashFlowExcel'],ApartmentsReport:['exportApartmentsCsv','exportApartmentsExcel'],PayerBehaviorReport:['exportPayerBehaviorCsv','exportPayerBehaviorExcel'],ExpenseVarianceReport:['exportExpenseVarianceCsv','exportExpenseVarianceExcel'],PaymentMethodsReport:['exportPaymentMethodsCsv','exportPaymentMethodsExcel']};
 const res={};
 const run=async(label,fn)=>{cap.length=0;try{await fn()}catch(e){cap.push(['err',String(e.message).slice(0,80)])}res[label]=cap.slice()};
 // pick the first resident for statement
 const sel=document.getElementById('statementResidentSelect');if(sel&&sel.options.length>1)sel.value=sel.options[1].value;
 for(const n of names){await run('gen-'+n,async()=>{await window['generate'+n]();await new Promise(r=>setTimeout(r,300))});for(const e of exps[n]){await run(e,async()=>{await window[e]()})}}
 await run('arrears-csv',async()=>{await exportArrearsCSV()});await run('arrears-xlsx',async()=>{await exportArrearsExcel()});
 await run('wa-reminder',async()=>{sendWhatsAppReminder('r0')});
 await run('wa-receipt',async()=>{sendIncomeReceiptOnWhatsApp('i0')});
 await run('wa-assistant-arrears',async()=>{assistantShareArrearsWhatsApp()});
 await run('wa-notice',async()=>{applyNoticeTemplate('monthly_sub');res.noticeInput=document.getElementById('noticeInput').value;});
 await run('wa-bulk',async()=>{buildArrearsReport().residents.map(buildArrearsReminderMessage).filter(Boolean).forEach(m=>cap.push(['msg',decodeURIComponent(m.url.split('?text=')[1])]))});
 let blob='';const OB=window.Blob;window.Blob=class{constructor(parts,o){blob+=parts.join('');}};URL.createObjectURL=()=>'blob:x';URL.revokeObjectURL=()=>{};window.setTimeout=(f)=>0;
 await run('backup',async()=>{exportJSON();});window.Blob=OB;res.backup_blob=blob;

        // Documents that leave the app: capture the exact HTML each PDF export renders.
        const pdfHtml = [];
        window.ensurePdfLibrary = async () => {};
        window.loadReportPdfFonts = async () => {};
        window.renderReportRootToPdfBlob = async (root) => { pdfHtml.push(root.innerHTML); return null; };
        const pdfExports = ['exportLandlordReportPdf', 'exportPeriodReportPdf', 'exportExpensesReportPdf', 'exportAdjustmentsReportPdf',
            'exportResidentStatementPdf', 'exportUnitReportPdf', 'exportAnnualSummaryPdf', 'exportCashForecastPdf', 'exportCollectionCurvePdf',
            'exportCashFlowPdf', 'exportApartmentsPdf', 'exportPayerBehaviorPdf', 'exportExpenseVariancePdf', 'exportPaymentMethodsPdf',
            'exportArrearsPdf', 'exportAuditLogPdf', 'exportOperatingProfitPdf', 'exportOwnerStatementsPdf', 'exportCollectionsPdf'];
        for (const name of pdfExports) {
            pdfHtml.length = 0;
            await run('pdf-' + name, async () => { await window[name](); cap.push(['html', pdfHtml.join('\n#####\n')]); });
        }
        const mcRow = (n) => ({ opening_balance: 1000 * n, income: 1234.5 * n, expenses: 321 * n, transfers_in: 50 * n, transfers_out: 25 * n, net_movement: 938.5 * n, closing_balance: 1938.5 * n });
        const mcData = { month: '2026-11', time_zone: 'Africa/Cairo', reconciled: true, accounts: { main: mcRow(1), development: mcRow(2), emergency: mcRow(3) },
            totals: { opening_balance: 6000, income: 7407, expenses: 1926, transfers_in: 300, transfers_out: 150, net_movement: 5481, closing_balance: 11631 } };
        monthlyCloseLastReport = { data: mcData, buildingId: activeBuildingId, monthKey: '2026-11-01' };
        pdfHtml.length = 0;
        await run('pdf-monthlyClose', async () => { await exportMonthlyClosePdf(); cap.push(['html', pdfHtml.join('\n#####\n')]); });
        await run('xlsx-monthlyClose', async () => { await exportMonthlyCloseExcel(); });
        await run('xlsx-cashbox', async () => { const sel = document.getElementById('cashboxSummaryMonth'); if (sel) sel.value = 'نوفمبر 2026'; exportCashboxExcel(); });
        await run('receipt-document', async () => {
            const payments = state.income.filter(item => item.residentId === 'r0').slice(0, 2);
            // The receipt document embeds its face by absolute URL (it is written into a blank window),
            // so the origin is stripped here: the snapshot must not depend on the host it was taken on.
            cap.push(['html', buildReceiptDocument({ id: 'rc1', payments }, state.residents[0], 'manager')
                .replace(/(?:https?:)?\/\/[^/'"\s)]+/g, '')]);
        });

        return res;
    });
    return JSON.parse(JSON.stringify(res).replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z/g, 'TS'));
}
// Freeze the clock so month labels in the fixed data set never drift away from the snapshot.
async function freezeClock(page) {
    page.__clockFrozen = true;
    await page.addInitScript(() => {
        const fixed = new Date('2026-11-30T12:00:00').getTime();
        const RealDate = Date;
        class FrozenDate extends RealDate {
            constructor(...args) { if (args.length) super(...args); else super(fixed); }
            static now() { return fixed; }
        }
        window.Date = FrozenDate;
    });
}
module.exports = { collectOutputs, freezeClock };
