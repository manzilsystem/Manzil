// @ts-check
// عم عبده — Groq bridge. The deterministic engine in assistant.js computes
// every number and every permission decision first. Groq only rephrases an
// approved read-only answer; it never invents data or executes an action.
// The key lives in a Supabase Edge Function (production) or the local dev
// proxy (localhost). The browser never sees the Groq host or the key.

// Every read-only answer the engine can produce is rephrased. Anything that asks for a
// confirmation or performs a change stays out: those words must stay exactly as the engine
// wrote them. Missing an intent here means the manager gets the raw card, which reads stiff.
const ASSISTANT_GROQ_ALLOWED_IDS = new Set([
    'summary', 'executive', 'change_alerts', 'income', 'expenses', 'cashbox',
    'arrears', 'adjustments', 'recent', 'resident', 'building', 'reports',
    'comparison', 'payment_breakdown', 'top_expenses', 'compound',
    'my_bill', 'my_receipts', 'my_due_date', 'payment_methods',
    'my_notifications', 'notices', 'my_adjustments', 'my_apartment',
    // Informational answers that used to fall back to the raw card.
    'app_guide', 'help', 'greeting', 'knowledge', 'backup', 'manager_tasks',
    'morning_brief', 'last_payment', 'month_unpaid', 'month_receipts',
    'collection_status', 'expected_collection', 'fully_paid',
    'arrears_aged', 'arrears_months', 'complaint', 'contact',
    'thanks', 'who_are_you', 'today_income', 'upcoming_dues',
    'window_expenses', 'payments_above', 'resident_receipts', 'settings', 'subscriptions',
    'owner_scope', 'why'
]);

// Each answer is rephrased on its own, so the model cannot know what it said last time.
// The turn counter lets the function rotate openings and shapes instead of guessing.
let assistantGroqStyleTurn = 0;

// «وكمان شقة ١؟» و«ليه؟» و«طب الشهر اللي فات؟» مش بتتفهم لوحدها. آخر تلات أسئلة بتروح مع
// السؤال الجديد، ومعاها آخر رد، عشان الصياغة تكمّل الكلام بدل ما تبدأ من الأول.
const assistantGroqRecentTurns = [];
let assistantGroqLastReply = '';

function assistantGroqRememberTurn(question, answerId) {
    assistantGroqRecentTurns.push({ question: String(question || '').slice(0, 200), answerId: String(answerId || '') });
    while (assistantGroqRecentTurns.length > 3) assistantGroqRecentTurns.shift();
}

function assistantGroqHistory() {
    return assistantGroqRecentTurns.map(turn => ({ question: turn.question, answerId: turn.answerId }));
}

const ASSISTANT_GROQ_FUNCTION_PATH = '/functions/v1/assistant-groq';

function assistantGroqIsLocalHost(hostname) {
    return /^(?:localhost|127\.0\.0\.1|\[::1\])$/i.test(String(hostname || ''));
}

// A plain static server on localhost (the e2e fixture, for example) has no
// /api/groq routes. Probing it would only produce a console 404. The dev proxy
// injects a marker into its HTML, and the default port is accepted as a
// fallback for older copies of the dev server.
function assistantGroqUseLocalProxy() {
    const location = globalThis.location;
    if (!assistantGroqIsLocalHost(location?.hostname)) return false;
    if (globalThis.manzilGroqDevProxy === true) return true;
    return String(location?.port || '') === '8787';
}

function assistantGroqCanRewrite(answer) {
    return Boolean(answer && typeof answer === 'object'
        && ASSISTANT_GROQ_ALLOWED_IDS.has(answer.id)
        && typeof answer.html === 'string' && answer.html.trim());
}

// أ/ is the written abbreviation for أستاذ in both chat text and speech.
function assistantGroqExpandAbbreviations(value) {
    return String(value || '').replace(/أ\s*\/\s*/g, 'أستاذ ').replace(/\s+/g, ' ').trim();
}

// The answer is a card of label/value rows. Reading it with textContent ran the labels and
// numbers together ("ج.مشقق", "٢عدد"), so the rewriter had to guess where a value ended.
// Each row goes on its own line, lists and notes keep their own shape, and the share
// buttons (actions, not facts) stay out.
function assistantGroqPlainText(html, doc) {
    const holder = doc.createElement('div');
    holder.innerHTML = String(html || '');
    const all = selector => (typeof holder.querySelectorAll === 'function'
        ? Array.from(holder.querySelectorAll(selector))
        : []);
    const text = node => (node && typeof node.textContent === 'string' ? node.textContent : '');
    const lines = [];
    all('.assistant-row').forEach(row => {
        const label = text(row.querySelector ? row.querySelector('span') : null).replace(/\s+/g, ' ').trim();
        const value = text(row.querySelector ? row.querySelector('strong') : null).replace(/\s+/g, ' ').trim();
        const line = label && value ? `${label}: ${value}` : (label || value);
        if (line) lines.push(line);
    });
    all('li').forEach(item => {
        const line = text(item).replace(/\s+/g, ' ').trim();
        if (line) lines.push(`- ${line}`);
    });
    all('.assistant-note').forEach(note => {
        const line = text(note).replace(/\s+/g, ' ').trim();
        if (line) lines.push(`ملاحظة: ${line}`);
    });
    if (!lines.length) return assistantGroqExpandAbbreviations(holder.textContent).slice(0, 5000);
    return lines.map(line => assistantGroqExpandAbbreviations(line)).filter(Boolean).join('\n').slice(0, 5000);
}

function assistantGroqEscape(value) {
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function assistantGroqEndpoint() {
    const hostname = globalThis.location && globalThis.location.hostname;
    if (assistantGroqIsLocalHost(hostname)) {
        return assistantGroqUseLocalProxy() ? { local: true, url: '' } : null;
    }
    const config = /** @type {{ url?: string } | undefined} */ (globalThis.manzilSupabaseConfig);
    const base = typeof config?.url === 'string' ? config.url.trim().replace(/\/+$/, '') : '';
    if (!base) return null;
    return { local: false, url: base + ASSISTANT_GROQ_FUNCTION_PATH };
}

// إعادة الصياغة ما بتحقنش أرقام ولا ادعاءات سداد. المحرك هو اللي بيحسب كل رقم، فأي رد فيه
// رقم مش موجود في كارت المحرك، أو بيقول «مفيش متأخرات» / «الكل سدد» والأرقام بتقول غير كده،
// بيترمي ونعرض كارت المحرك زي ما هو.
const ASSISTANT_GROQ_CLAIM_NO_ARREARS = /مفيش\s+(?:أي\s+)?(?:شقق?\s+|حد\s+|واحد\s+)?(?:عليها\s+|عليه\s+|عليهم\s+|فيه\s+)?(?:متأخرات|مستحقات|مديونيات)|لا\s+توجد\s+(?:متأخرات|مستحقات)|مفيش\s+حد\s+متأخر/;
const ASSISTANT_GROQ_CLAIM_ALL_PAID = /(?:^|\s)(?:ال)?كل(?:هم|ه|ها)?\s+(?:سدد|سددوا|دفعوا|دفعت)|كل\s+الشقق\s+سددت|تم\s+السداد\s+بالكامل/;

function assistantGroqLatinDigits(value) {
    return String(value ?? '')
        .replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
        .replace(/[۰-۹]/g, digit => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)));
}

function assistantGroqNumbersIn(value) {
    return assistantGroqLatinDigits(value).match(/\d+(?:[.,]\d+)?/g) || [];
}

/** أول مبلغ بعد كلمة معيّنة، بالأرقام اللاتينية. */
function assistantGroqAmountAfter(text, wordPattern) {
    const latin = assistantGroqLatinDigits(text);
    const match = new RegExp(`(?:${wordPattern})[^\\d]{0,24}?(\\d+(?:[.,]\\d+)?)`).exec(latin);
    if (!match) return null;
    const amount = Number(String(match[1]).replace(/[٬,]/g, ''));
    return Number.isFinite(amount) ? amount : null;
}

/** أول مبلغ قبل كلمة معيّنة («٢٠٠ مدفوع»). */
function assistantGroqAmountBefore(text, wordPattern) {
    const latin = assistantGroqLatinDigits(text);
    const match = new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*(?:ج\\.م|جنيه)?\\s*(?:${wordPattern})`).exec(latin);
    if (!match) return null;
    const amount = Number(String(match[1]).replace(/[٬,]/g, ''));
    return Number.isFinite(amount) ? amount : null;
}

/** هل فيه مبلغ موجب بعد واحدة من الكلمات دي في نص المحرك؟ */
function assistantGroqHasPositiveAfter(text, wordPattern) {
    const latin = assistantGroqLatinDigits(text);
    const regex = new RegExp(`(?:${wordPattern})[^\\d]{0,24}?(\\d+(?:[.,]\\d+)?)`, 'g');
    let match;
    while ((match = regex.exec(latin))) {
        const amount = Number(String(match[1]).replace(/[٬,]/g, ''));
        if (Number.isFinite(amount) && amount > 0) return true;
    }
    return false;
}

/** هل الصياغة الجديدة مسموحة على أرقام المحرك؟ false معناها نعرض كارت المحرك. */
function assistantGroqRewriteSupported(content, facts) {
    const rewrite = String(content || '');
    const factsText = String(facts || '');
    if (!rewrite || !factsText) return true;
    // ١) مفيش رقم مخترع: كل رقم في الرد لازم يكون موجود في كارت المحرك.
    const factNumbers = new Set(assistantGroqNumbersIn(factsText));
    if (assistantGroqNumbersIn(rewrite).some(number => !factNumbers.has(number))) return false;
    // ٢) «مدفوع ٢٠٠» والشقة ما دفعتش: الرقم مش أكبر من اللي المحرك قاله.
    // «مدفوع ٢٠٠» و«٢٠٠ مدفوع»: الرقم ممكن ييجي قبل الكلمة أو بعدها.
    const claimedPaidValues = [assistantGroqAmountAfter(rewrite, 'مدفوع'), assistantGroqAmountBefore(rewrite, 'مدفوع')]
        .filter(value => value !== null);
    if (claimedPaidValues.length) {
        const factPaid = assistantGroqAmountAfter(factsText, 'مدفوع');
        const claimedPaid = Math.max(...claimedPaidValues);
        if (factPaid === null ? claimedPaid > 0 : claimedPaid > factPaid) return false;
    }
    // ٣) «مفيش متأخرات» والكارت فيه متأخرات موجبة.
    if (ASSISTANT_GROQ_CLAIM_NO_ARREARS.test(rewrite)
        && assistantGroqHasPositiveAfter(factsText, 'متأخرات|متبقي|لم تسدد')) return false;
    // ٤) «الكل سدد» والكارت فيه متبقي.
    if (ASSISTANT_GROQ_CLAIM_ALL_PAID.test(rewrite)
        && assistantGroqHasPositiveAfter(factsText, 'متبقي|لم تسدد|مستحق')) return false;
    return true;
}

async function assistantGroqAuthHeaders(endpoint) {
    const headers = { Accept: 'application/json' };
    if (endpoint.local) return headers;
    try {
        const client = /** @type {any} */ (typeof supabaseClient !== 'undefined'
            ? supabaseClient : globalThis.supabaseClient);
        const session = client?.auth?.getSession ? await client.auth.getSession() : null;
        const token = String(session?.data?.session?.access_token || '');
        if (token) headers.Authorization = `Bearer ${token}`;
    } catch (error) {
        // The function will answer 401 and the caller falls back to local.
    }
    return headers;
}

async function assistantGroqPost(endpoint, payload, localPath) {
    const headers = { ...await assistantGroqAuthHeaders(endpoint), 'Content-Type': 'application/json' };
    const response = await fetch(endpoint.local ? localPath : endpoint.url, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload)
    });
    if (!response.ok) return null;
    try {
        return await response.json();
    } catch (error) {
        return null;
    }
}

function assistantGroqMarkLocalStatus(doc, enabled) {
    if (!enabled) return;
    const note = doc.querySelector('.assistant-head-copy > p');
    if (!note) return;
    const textNode = [...note.childNodes].find(node => node.nodeType === 3);
    if (textNode) textNode.nodeValue = ' متاح الآن · صياغة Groq محلية';
}

const assistantGroqConfiguredEndpoint = (typeof document !== 'undefined' && typeof fetch === 'function')
    ? assistantGroqEndpoint()
    : null;

if (assistantGroqConfiguredEndpoint) {
    const endpoint = assistantGroqConfiguredEndpoint;
    const installHook = () => {
        globalThis.assistantGroqAnswer = async function assistantGroqAnswer(text, localAnswer) {
            if (!assistantGroqCanRewrite(localAnswer)) return null;
            const facts = assistantGroqPlainText(localAnswer.html, document);
            if (!facts) return null;
            const role = typeof currentUserRole !== 'undefined' ? currentUserRole : 'manager';
            const data = await assistantGroqPost(endpoint, {
                action: 'chat',
                answerId: localAnswer.id,
                question: assistantGroqExpandAbbreviations(text).slice(0, 1000),
                facts,
                role,
                styleTurn: assistantGroqStyleTurn++,
                history: assistantGroqHistory(),
                lastReply: assistantGroqLastReply.slice(0, 160)
            }, '/api/groq/chat').catch(() => null);
            if (!data) return null;
            const content = typeof data.content === 'string'
                ? assistantGroqExpandAbbreviations(data.content) : '';
            if (!content || content.length > 4000) return null;
            // فحص بعد الصياغة: الرد اللي بيخترع رقم أو بيدّعي سداد مش موجود في أرقام المحرك
            // بيترمي، والكارت الأصلي هو اللي بيتعرض.
            if (!assistantGroqRewriteSupported(content, facts)) return null;
            // Only an answered turn becomes context: a failed rewrite must not teach the next
            // reply that a question was already handled.
            assistantGroqRememberTurn(text, localAnswer.id);
            assistantGroqLastReply = content;
            return {
                id: localAnswer.id,
                title: localAnswer.title,
                html: `<p class="assistant-groq-text">${assistantGroqEscape(content).replace(/\n/g, '<br>')}</p>`,
                followUps: localAnswer.followUps,
                suggestionsLine: localAnswer.suggestionsLine,
                source: 'groq'
            };
        };

        // الجو: الأرقام بتيجي من مصدر الطقس في الدالة، والكارت بيتبني هنا بالشكل المعتاد.
        // لو المصدر وقع بنقول مش قادرين، ومفيش أي رقم مخترع.
        globalThis.assistantWeatherAnswer = async function assistantWeatherAnswer(localAnswer) {
            const place = String(localAnswer && localAnswer.weatherPlace || '').slice(0, 60);
            const period = localAnswer && localAnswer.weatherPeriod === 'tomorrow' ? 'tomorrow' : 'today';
            const data = await assistantGroqPost(endpoint, { action: 'weather', place, period }, '/api/groq/weather').catch(() => null);
            const row = (label, value) => `<div class="assistant-row"><span>${assistantGroqEscape(label)}</span><strong>${assistantGroqEscape(value)}</strong></div>`;
            const degree = value => (typeof value === 'number' ? Math.round(value) + '°' : '—');
            if (!data || data.error) {
                const reason = data && data.error === 'place_not_found'
                    ? 'مش لاقي المكان ده. جرّب اسم مدينة أو بلد أقرب.'
                    : 'مش قادر أجيب الجو دلوقتي. جرّب تاني بعد شوية.';
                return { id: 'weather', title: localAnswer.title, html: `<p class="assistant-note">${reason}</p>` };
            }
            const day = period === 'tomorrow' ? data.tomorrow || {} : data.today || {};
            const placeName = String(data.place || (localAnswer && localAnswer.weatherPlace) || '');
            const rows = [];
            if (period === 'today' && typeof data.now === 'number') rows.push(row('دلوقتي', degree(data.now)));
            rows.push(row(period === 'tomorrow' ? 'بكرة: أعلى' : 'النهارده: أعلى', degree(day.max)));
            rows.push(row(period === 'tomorrow' ? 'بكرة: أقل' : 'النهارده: أقل', degree(day.min)));
            if (typeof day.rain === 'number') rows.push(row('احتمال المطر', Math.round(day.rain) + '٪'));
            return {
                id: 'weather',
                title: placeName ? `الجو · ${placeName}` : 'الجو',
                html: `<p class="assistant-answer-subtitle">${assistantGroqEscape(period === 'tomorrow' ? 'بكرة' : 'النهارده')}</p>${rows.join('')}`
            };
        };

        // إحداثيات المدينة من Nominatim، بتتنده وقت حفظ الإعدادات لما المدينة تتغير.
        globalThis.assistantGeocodeCity = async function assistantGeocodeCity(city) {
            const name = String(city || '').trim().slice(0, 60);
            if (!name) return null;
            const data = await assistantGroqPost(endpoint, { action: 'geocode', city: name }, '/api/groq/geocode').catch(() => null);
            const latitude = Number(data && data.latitude);
            const longitude = Number(data && data.longitude);
            if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
            return { latitude, longitude };
        };

        // أماكن حقيقية من OpenStreetMap حوالين إحداثيات البرج (Nominatim للإحداثيات وOverpass
        // للأماكن). لو الخدمة وقعت أو رجعت فاضية بنرجّع null، فالرد المحلي (لينك البحث) بيفضل
        // زي ما هو من غير أي رسالة خطأ للمستخدم.
        // بنستنى بيانات المبنى (الإحداثيات) لو السؤال جه قبل ما تتحمّل، بدل ما نرد بموقع افتراضي.
        async function assistantWaitForBuildingLocation(timeoutMs = 4000) {
            const startedAt = Date.now();
            for (;;) {
                const current = typeof state !== 'undefined' ? state : null;
                const latitude = Number(current && current.buildingLatitude);
                const longitude = Number(current && current.buildingLongitude);
                if (Number.isFinite(latitude) && Number.isFinite(longitude)) return { latitude, longitude };
                if (Date.now() - startedAt >= timeoutMs) return null;
                await new Promise(resolve => setTimeout(resolve, 250));
            }
        }

        globalThis.assistantPlacesAnswer = async function assistantPlacesAnswer(localAnswer) {
            const term = String(localAnswer && localAnswer.placeTerm || '').slice(0, 40);
            let city = String(localAnswer && localAnswer.placeArea || '').slice(0, 60);
            const hasState = typeof state !== 'undefined' && state;
            let latitude = hasState ? Number(state.buildingLatitude) : NaN;
            let longitude = hasState ? Number(state.buildingLongitude) : NaN;
            // سؤال في أول ثواني فتح التطبيق بيسبق تحميل بيانات المبنى، وكان الرد بيرجع لموقع
            // افتراضي (القاهرة) وده غلط. بنستنى الحالة لحد ٤ ثواني؛ ولو لسه مش متاحة بنقول
            // «لحظة» بدل ما ندّي مكان غلط.
            if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
                const waited = await assistantWaitForBuildingLocation();
                if (waited) {
                    latitude = waited.latitude;
                    longitude = waited.longitude;
                    city = String((typeof state !== 'undefined' && state && state.buildingCity) || city || '').trim().slice(0, 60);
                }
            }
            if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
                return {
                    id: 'places',
                    title: localAnswer.title,
                    html: '<p class="assistant-note">لحظة، بجيب موقع البرج من الإعدادات… اسألني تاني بعد ثانية.</p>'
                };
            }
            // دليل الأماكن المحلي: Foursquare لمناطق مصر (ملف المنطقة بيتحمّل هنا عند الحاجة بس)
            // وبعده دليل Overture المحلي اللي جاي مع الصفحة. لو التحميل فشل، الدليل المحلي شغال
            // زي ما هو، وبره تغطية المصدرين بنرجع لـOverpass زي الأول.
            if (typeof manzilPlacesLoadLocalData === 'function') {
                await manzilPlacesLoadLocalData().catch(() => false);
            }
            if (typeof manzilPlacesEnsureCoverage === 'function') {
                await manzilPlacesEnsureCoverage(latitude, longitude).catch(() => false);
            }
            const localPlaces = typeof manzilNearestPlaces === 'function'
                ? manzilNearestPlaces(term, latitude, longitude)
                : [];
            if (localPlaces.length) {
                const rule = typeof manzilPlaceTermRule === 'function' ? manzilPlaceTermRule(term) : null;
                const label = String(rule && rule.label || term || 'مكان');
                const localDistance = place => {
                    const km = Number(place.distanceKm);
                    if (!Number.isFinite(km)) return '';
                    return km < 1 ? `${Math.round(km * 1000)} م` : `${km.toFixed(1)} كم`;
                };
                const localRows = localPlaces.map(place => {
                    const coords = `${Number(place.latitude)},${Number(place.longitude)}`;
                    const href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(coords)}`;
                    const line = [place.name, localDistance(place)].filter(Boolean).join(' · ');
                    const where = String(place.address || '').trim();
                    return `<p class="assistant-note"><a class="assistant-link" href="${assistantGroqEscape(href)}" target="_blank" rel="noopener">${assistantGroqEscape(line)}</a>${where ? `<br><span class="assistant-place-address">${assistantGroqEscape(where)}</span>` : ''}</p>`;
                });
                const localArea = String(city || '').trim();
                const localLead = localArea
                    ? `أقرب ${assistantGroqEscape(label)} حوالين ${assistantGroqEscape(localArea)}، والمسافة من البرج:`
                    : `أقرب ${assistantGroqEscape(label)} والمسافة من البرج:`;
                return {
                    id: 'places',
                    title: localAnswer.title,
                    html: `<p class="assistant-note">${localLead}</p>${localRows.join('')}`
                };
            }
            const data = await assistantGroqPost(endpoint, { action: 'nearby', term, city, latitude, longitude }, '/api/groq/nearby').catch(() => null);
            const places = data && Array.isArray(data.places) ? data.places.filter(place => place && typeof place.name === 'string' && place.name.trim()) : [];
            if (!places.length) {
                // مفيش مكان مسجّل على الخريطة في النطاق الأوسع (٢٠ كم): بنقولها للمستخدم صريحة
                // مع لينك البحث، بدل ما الكارت القديم يرجع من غير تفسير. أي فشل تاني في الخدمة
                // (شبكة/سيرفر) بيرجع null والكارت المحلي بيفضل زي ما هو.
                if (!data || data.error !== 'no_places') return null;
                const where = String(city || '').trim() || 'منطقتك';
                return {
                    id: 'places',
                    title: localAnswer.title,
                    html: `<p class="assistant-note">مفيش ${assistantGroqEscape(term || 'مكان')} في دليل الأماكن القريب من ${assistantGroqEscape(where)}. اللينك ده بيفتح البحث على خرائط جوجل وبيوريك الأقرب بمسافته:</p>${String(localAnswer.html || '')}`
                };
            }
            const distanceLabel = place => {
                const km = Number(place.distanceKm);
                if (!Number.isFinite(km)) return '';
                return km < 1 ? `${Math.round(km * 1000)} م` : `${km.toFixed(1)} كم`;
            };
            const rows = places.slice(0, 3).map(place => {
                const coords = `${Number(place.latitude)},${Number(place.longitude)}`;
                const href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(coords)}`;
                const label = [place.name.trim(), distanceLabel(place)].filter(Boolean).join(' · ');
                return `<p class="assistant-note"><a class="assistant-link" href="${assistantGroqEscape(href)}" target="_blank" rel="noopener">${assistantGroqEscape(label)}</a></p>`;
            });
            const areaName = String(data && data.city || city || '').trim();
            const radiusKm = Math.round(Number(data && data.radiusMeters) / 1000);
            const widened = Number.isFinite(radiusKm) && radiusKm > 5
                ? ` (وسّعنا البحث لحد ${assistantGroqEscape(String(radiusKm))} كم عشان نلاقي حاجة)`
                : '';
            const lead = `أقرب ${assistantGroqEscape(term || 'مكان')} حوالين ${assistantGroqEscape(areaName)} من خرائط OpenStreetMap${widened}:`;
            return {
                id: 'places',
                title: localAnswer.title,
                html: `<p class="assistant-note">${lead}</p>${rows.join('')}`
            };
        };

        globalThis.assistantGroqTranscribe = async function assistantGroqTranscribe(audio) {
            if (!audio || typeof audio.arrayBuffer !== 'function' || typeof FormData === 'undefined') return '';
            try {
                const form = new FormData();
                form.append('action', 'transcribe');
                form.append('audio', audio, 'voice.webm');
                const headers = await assistantGroqAuthHeaders(endpoint);
                const url = endpoint.local ? '/api/groq/transcribe' : endpoint.url;
                const response = await fetch(url, { method: 'POST', headers, body: form });
                if (!response.ok) return '';
                const data = await response.json();
                return typeof data?.text === 'string'
                    ? assistantGroqExpandAbbreviations(data.text).slice(0, 1000) : '';
            } catch (error) {
                return '';
            }
        };

        // The assistant is text only: no speech synthesis, no recording, no
        // transcription. This client sends text and reads text back.
    };

    if (endpoint.local) {
        const health = fetch('/api/groq/health', { headers: { Accept: 'application/json' }, cache: 'no-store' })
            .then(response => response.ok ? response.json() : null)
            .then(data => {
                const enabled = Boolean(data && data.enabled);
                if (enabled) {
                    assistantGroqMarkLocalStatus(document, true);
                    installHook();
                }
                return enabled;
            })
            .catch(() => false);
        globalThis.assistantGroqHealth = health;
    } else {
        // Production: no extra health round trip. A failed call simply falls
        // back to the local deterministic answer.
        installHook();
        globalThis.assistantGroqHealth = Promise.resolve(true);
    }
} else {
    // Static localhost preview / e2e: stay fully synchronous and silent.
    globalThis.assistantGroqHealth = Promise.resolve(false);
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        ASSISTANT_GROQ_ALLOWED_IDS,
        ASSISTANT_GROQ_FUNCTION_PATH,
        assistantGroqIsLocalHost,
        assistantGroqUseLocalProxy,
        assistantGroqCanRewrite,
        assistantGroqExpandAbbreviations,
        assistantGroqPlainText,
        assistantGroqEscape,
        assistantGroqEndpoint,
        assistantGroqRewriteSupported
    };
}
