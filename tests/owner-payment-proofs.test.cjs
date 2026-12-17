const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

const storageMigration = read('supabase/migrations/20261207150000_owner_payment_proof_storage.sql');
const decisionMigration = read('supabase/migrations/20261207151000_owner_payment_decision_notification.sql');
const supabase = read('js/supabase.js');
const access = read('js/access.js');
const ownerReports = read('js/owner-reports.js');
const ownerForm = read('js/owner-payment-report.js');
const app = read('js/app.js');
const html = read('index.html');
const template = read('src/index.template.html');

test('the proof images live in our own private bucket, not on WhatsApp', () => {
    assert.match(storageMigration, /insert into storage\.buckets/);
    assert.match(storageMigration, /'owner-payment-proofs'/);
    assert.match(storageMigration, /,\s*false,\s*5242880,/);
    assert.match(storageMigration, /on conflict \(id\) do nothing/);
    assert.match(supabase, /const OWNER_PAYMENT_PROOF_BUCKET = 'owner-payment-proofs'/);
    assert.match(supabase, /const OWNER_PAYMENT_PROOF_MAX_BYTES = 5 \* 1024 \* 1024/);
});

test('only the owner writes into their own apartment folder, and only the manager can read it back', () => {
    assert.match(storageMigration, /create policy owner_payment_proofs_insert on storage\.objects/);
    assert.match(storageMigration, /create policy owner_payment_proofs_select on storage\.objects/);
    // A subquery over residents would bind `name` to the resident's own name column, so the check
    // lives in one private function that takes uuids only.
    assert.match(storageMigration, /create or replace function private\.owner_owns_resident\(p_building_id uuid, p_resident_id uuid\)/);
    assert.match(storageMigration, /r\.user_id = \(select auth\.uid\(\)\)/);
    assert.match(storageMigration, /r\.building_id = p_building_id/);
    assert.match(storageMigration, /r\.id = p_resident_id/);
    assert.match(storageMigration, /private\.owner_owns_resident\(\(\(storage\.foldername\(name\)\)\[1\]\)::uuid, \(\(storage\.foldername\(name\)\)\[2\]\)::uuid\)/);
    assert.match(storageMigration, /private\.is_building_manager\(\(\(storage\.foldername\(name\)\)\[1\]\)::uuid\)/);
    // A non-uuid folder must not blow up the policy.
    assert.match(storageMigration, /~ '\^\[0-9a-fA-F-\]\{36\}\$'/);
    assert.doesNotMatch(storageMigration, /to anon/i);
    assert.match(storageMigration, /-- ROLLBACK/);
    assert.doesNotMatch(storageMigration, /alter table|drop table|drop column/i);
});

test('the upload path is <building>/<resident>/<file>, the shape the RPC validates', () => {
    const pathLine = supabase.match(/const path = buildingId \+ '\/' \+ residentId \+ '[^;]+;/);
    assert.ok(pathLine, 'upload path must be built from building and resident ids');
    assert.match(supabase, /\.from\(OWNER_PAYMENT_PROOF_BUCKET\)\s*\n?\s*\.upload\(path, file, \{ contentType: type \|\| 'image\/jpeg', upsert: false, cacheControl: '3600' \}\)/);
    // The RPC only accepts a photo path under the building's own folder.
    const rpcMigration = read('supabase/migrations/20261202130000_owner_payment_reports.sql');
    assert.match(rpcMigration, /trim\(p_photo_path\) not like \(p_building_id::text \|\| '\/%'\)/);
    assert.match(supabase, /p_photo_path: photoPath \|\| null/);
});

test('the owner form uploads the photo first, then records the report with its path', () => {
    const submit = ownerForm.slice(ownerForm.indexOf('async function submitOwnerPaymentReport'));
    const uploadAt = submit.indexOf('await uploadOwnerPaymentProof(');
    const rpcAt = submit.indexOf('await recordOwnerPaymentReport(');
    assert.ok(uploadAt > -1 && rpcAt > uploadAt, 'the photo must land before the report is recorded');
    assert.match(submit, /note: note \|\| null,\s*\n\s*photoPath/);
    assert.match(submit, /if \(!upload\.ok\) \{ setOwnerReportFormError\(ownerReportFormErrorText\(upload\.reason\)\); return; \}/);
});

test('the photo is optional and a failed upload never records a half report', () => {
    assert.match(ownerForm, /const file = photoInput\?\.files && photoInput\.files\[0\] \? photoInput\.files\[0\] : null;/);
    assert.match(ownerForm, /let photoPath = null;/);
    assert.match(ownerForm, /too_large: 'الصورة أكبر من ٥ ميجا/);
    assert.match(ownerForm, /unsupported_type: 'الملف لازم يكون صورة/);
    // Nothing is recorded until the upload succeeded.
    const beforeRpc = ownerForm.slice(ownerForm.indexOf('let photoPath = null;'), ownerForm.indexOf('const result = await recordOwnerPaymentReport('));
    assert.ok(!/recordOwnerPaymentReport/.test(beforeRpc));
});

test('the owner reports the amount and month from inside the app, and the WhatsApp message is only an option', () => {
    const cta = access.slice(access.indexOf('class="ow-cta"'), access.indexOf('${ownerArrearsHtml}'));
    assert.match(cta, /data-action="openOwnerPaymentReport"/);
    assert.match(cta, /بلّغ المدير بدفعة دفعتها/);
    assert.match(cta, /data-action="reportOwnerPaymentFromButton"/);
    assert.match(cta, /أو ابعت رسالة واتساب للمدير/);
    // The in-app button is the primary one, and it only exists when money is due;
    // WhatsApp stays the quiet alternative.
    assert.match(cta, /remainingThisMonth > 0 \|\| previousArrears > 0 \? `<button type="button" data-on="click" data-action="openOwnerPaymentReport"/);
    assert.match(cta, /class="ow-btn ow-btn-main"/);
    assert.match(cta, /class="ow-btn ow-btn-quiet ow-btn-wa"/);
});

test('the report form asks for amount, month, note and the proof image', () => {
    for (const id of ['ownerReportAmount', 'ownerReportMonth', 'ownerReportNote', 'ownerReportPhoto', 'ownerReportSubmit']) {
        assert.match(html, new RegExp(`id="${id}"`), `${id} must exist in the shipped page`);
    }
    assert.match(html, /data-action="submitOwnerPaymentReport"/);
    assert.match(html, /data-action="closeOwnerPaymentReport"/);
    assert.match(html, /accept="image\/jpeg,image\/png,image\/webp,image\/heic,image\/heif"/);
    assert.match(template, /@include modals\.html/);
    assert.match(html, /js\/owner-payment-report\.js\?v=/);
});

test('the month list offers only months with money due, plus a no-month choice', () => {
    assert.match(access, /const reportMonthChoices = \[\];/);
    assert.match(access, /reportMonthChoices\.push\(\{ key: currentMonthKeyForReport, label: month, amount: remainingThisMonth \}\)/);
    assert.match(access, /reportMonthChoices\.push\(\{ key, label: item\.month, amount: Number\(item\.amount\) \|\| 0 \}\)/);
    assert.match(ownerForm, /<option value=""\$\{selected \? '' : ' selected'\}>من غير شهر محدد<\/option>/);
});

test('the owner sees the status of every report, including the reason when it is rejected', () => {
    assert.match(ownerForm, /pending: \{ label: 'بانتظار مراجعة المدير'/);
    assert.match(ownerForm, /accepted: \{ label: 'اتقبل'/);
    assert.match(ownerForm, /rejected: \{ label: 'اترفض'/);
    assert.match(ownerForm, /السبب: ' \+ reason/);
    assert.match(ownerForm, /ownerPaymentReportsSectionHtml/);
    assert.match(access, /ownerPaymentReportsSectionHtml\(\{ sectionHead, panelAttrs, sectionOpen \}\)/);
    assert.match(supabase, /if \(currentUserRole === 'owner' && typeof loadOwnerPaymentReportsForOwner === 'function'\) \{\s*\n\s*await loadOwnerPaymentReportsForOwner\(\);/);
});

test('the manager sees the proof image in the queue and can open it full size', () => {
    assert.match(ownerReports, /const photoPath = String\(report\?\.photo_path \|\| ''\)\.trim\(\);/);
    assert.match(ownerReports, /data-action="openOwnerReportPhoto"/);
    assert.match(ownerReports, /data-owner-proof="\$\{esc\(photoPath\)\}"/);
    assert.match(ownerReports, /function openOwnerReportPhoto\(path\)/);
    assert.match(ownerReports, /function closeOwnerReportPhoto\(\)/);
    assert.match(html, /id="ownerReportPhotoModal"/);
    for (const action of ['openOwnerPaymentReport', 'closeOwnerPaymentReport', 'submitOwnerPaymentReport', 'ownerReportPhotoPicked', 'openOwnerReportPhoto', 'closeOwnerReportPhoto']) {
        assert.match(app, new RegExp(`'${action}',`), `${action} must be in DELEGATED_ACTIONS`);
    }
});

test('a decision on a report notifies the owner inside the app, with the reason', () => {
    assert.match(decisionMigration, /create trigger owner_payment_reports_notify_decision/);
    assert.match(decisionMigration, /after update of status on public\.owner_payment_reports/);
    assert.match(decisionMigration, /select r\.user_id into v_user/);
    assert.match(decisionMigration, /'owner_report_decision:' \|\| new\.id::text/);
    assert.match(decisionMigration, /'بلاغ دفعتك اتقبل'/);
    assert.match(decisionMigration, /'بلاغ دفعتك اترفض'/);
    assert.match(decisionMigration, /coalesce\(': ' \|\| v_reason, ''\)/);
    assert.match(decisionMigration, /when others then/);
    assert.match(decisionMigration, /-- ROLLBACK/);
    // Additive: no table or column change, and the existing kind values are untouched.
    assert.doesNotMatch(decisionMigration, /alter table|add column|drop column/i);
    assert.match(decisionMigration, /kind = 'payment'/);
});

test('the decision notification names the month the way the app does', () => {
    assert.match(decisionMigration, /array\['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'\]/);
    assert.match(decisionMigration, /v_month ~ '\^\[0-9\]\{4\}-\(0\[1-9\]\|1\[0-2\]\)\$'/);
});

test('the owner decision notification rides the existing push pipeline', () => {
    const pushTrigger = read('supabase/migrations/20261126053000_notifications_push_trigger.sql');
    assert.match(pushTrigger, /after insert on public\.notifications/);
    // A notification row is all the pipeline needs: the decision trigger writes one.
    assert.match(decisionMigration, /insert into public\.notifications/);
    assert.match(decisionMigration, /'payment',/);
    // The device-level on/off switch removes the subscription, so a muted user gets no push.
    assert.match(read('js/push.js'), /await pushDeleteSubscriptionRow\(subscription\.endpoint\)/);
});

test('the decision notification never blocks the manager decision', () => {
    const body = decisionMigration.slice(decisionMigration.indexOf('begin'), decisionMigration.indexOf('revoke all on function'));
    const insertAt = body.indexOf('insert into public.notifications');
    const guardAt = body.indexOf('exception');
    assert.ok(insertAt > -1 && guardAt > insertAt, 'the insert must sit inside the guarded block');
    assert.match(decisionMigration, /security definer/);
    assert.match(decisionMigration, /set search_path = ''/);
});

test('the form validates the amount and month before anything leaves the device', () => {
    const submit = ownerForm.slice(ownerForm.indexOf('async function submitOwnerPaymentReport'));
    assert.match(submit, /if \(!Number\.isFinite\(amount\) \|\| amount <= 0\)/);
    assert.match(submit, /if \(monthKey && !\/\^\\d\{4\}-\\d\{2\}\$\/\.test\(monthKey\)\)/);
    assert.match(submit, /if \(rounded > 1000000\)/);
    // Arabic-Indic digits typed on a phone are accepted.
    assert.match(submit, /toLatinDigits/);
});

test('a server refusal is explained in Arabic instead of a raw code', () => {
    for (const code of ['too_many_pending', 'no_manager', 'not_owner', 'invalid_amount_precision', 'note_too_long']) {
        assert.match(ownerForm, new RegExp(`${code}: '`), `${code} needs an Arabic message`);
    }
    assert.match(ownerForm, /function ownerReportFormErrorText\(reason\)/);
});

test('the proof image loads as a blob, so the private bucket stays private', () => {
    assert.match(supabase, /\.from\(OWNER_PAYMENT_PROOF_BUCKET\)\.download\(String\(path\)\)/);
    assert.match(ownerReports, /URL\.createObjectURL\(blob\)/);
    // The page CSP allows blob: images and the Supabase origin for fetches; no public URL is used.
    assert.match(html, /img-src 'self' data: blob:/);
    assert.match(html, /connect-src 'self' https:\/\/musvcrkljccubwbcrtjs\.supabase\.co/);
    assert.doesNotMatch(ownerReports, /getPublicUrl/);
    assert.doesNotMatch(ownerForm, /getPublicUrl/);
});

test('the owner report form is wired into the CSP dispatcher only through data attributes', () => {
    const modal = html.slice(html.indexOf('id="ownerPaymentReportModal"'), html.indexOf('id="ownerReportPhotoModal"'));
    assert.doesNotMatch(modal, /onclick=|onsubmit=|onchange=/);
    assert.match(modal, /data-on="submit" data-action="submitOwnerPaymentReport"/);
    assert.match(modal, /data-on="change" data-action="ownerReportPhotoPicked"/);
    assert.match(modal, /min-h-11/);
});

test('the owner report section renders without a server round trip', () => {
    const sandbox = {
        state: { ownerPaymentReports: [] },
        fmtNum: value => String(value),
        fmtMoney: value => `${String(value)} ج.م`,
        fmtMoneyExact: value => String(value),
        esc: value => String(value),
        arabicCount: (n, forms) => (n === 1 ? forms.one : forms.many),
        monthKeyToLabel: key => key,
        ownerPortalDate: iso => String(iso).slice(0, 10),
        document: undefined
    };
    const ctx = vm.createContext(sandbox);
    vm.runInContext(ownerForm, ctx, { filename: 'js/owner-payment-report.js' });
    const empty = vm.runInContext('ownerPaymentReportsSectionHtml({ sectionHead: () => "", panelAttrs: () => "" })', ctx);
    assert.match(empty, /ow-sec-reports/);
    assert.match(empty, /لما تبلّغ المدير بدفعة/);

    sandbox.state.ownerPaymentReports = [{
        id: 'r1', amount: 200, month: '2026-12', status: 'rejected',
        decision_reason: 'مفيش تحويل', photo_path: 'b/r/p.jpg', created_at: '2026-12-07T10:00:00Z', note: 'إنستاباي'
    }];
    const rejected = vm.runInContext('ownerPaymentReportsSectionHtml({ sectionHead: () => "", panelAttrs: () => "" })', ctx);
    assert.match(rejected, /اترفض/);
    assert.match(rejected, /مفيش تحويل/);
    assert.match(rejected, /data-owner-proof="b\/r\/p\.jpg"/);
    assert.match(rejected, /إنستاباي/);
});
