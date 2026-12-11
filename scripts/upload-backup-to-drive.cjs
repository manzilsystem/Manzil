#!/usr/bin/env node
// نسخة من النسخة الاحتياطية على Google Drive بتاع Manzil System.
//
// المبدأ: الخطوة دي **مكمّلة** ومش شرط لنجاح النسخة. أي فشل هنا بيتسجل كـannotation
// واضح في اللوج وبيرجع exit 0، عشان النسخة في الريبو تفضل هي المصدر الأساسي وما
// تتأثرش. السكربت ما بيمسحش أي ملف — الرفع بس.
//
// الإعداد المطلوب (مرة واحدة):
//   - حساب خدمة Google (Service Account) متعمول له على الفولدر كـEditor،
//     ومفتاحه JSON في GitHub secret اسمه GDRIVE_SERVICE_ACCOUNT_JSON.
//   - اختياري: متغيّر GDRIVE_BACKUP_FOLDER_ID لتغيير الفولدر؛ الافتراضي هو
//     فولدر «قاعدة البيانات (نسخ احتياطية)» في درايف manzil.system@gmail.com.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const DEFAULT_FOLDER_ID = '1swFi3q4RSXGH6OLqDoaBYstL1wNyy-DT';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const API = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';

function annotate(level, message) {
    // ::error:: و ::warning:: بيظهروا في واجهة الـActions من غير ما يفشّلوا الخطوة.
    process.stdout.write(`::${level}::${message}\n`);
}

function base64url(input) {
    return Buffer.from(input).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function readCredentials(raw) {
    if (!raw || !raw.trim()) return null;
    let parsed;
    try {
        parsed = JSON.parse(raw);
    } catch (error) {
        throw new Error(`GDRIVE_SERVICE_ACCOUNT_JSON مش JSON صالح: ${error.message}`);
    }
    for (const field of ['client_email', 'private_key']) {
        if (!parsed[field]) throw new Error(`GDRIVE_SERVICE_ACCOUNT_JSON ناقص ${field}`);
    }
    return parsed;
}

async function accessToken(credentials) {
    const now = Math.floor(Date.now() / 1000);
    const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const claims = base64url(JSON.stringify({
        iss: credentials.client_email,
        scope: SCOPE,
        aud: TOKEN_URL,
        iat: now,
        exp: now + 3600
    }));
    const signature = crypto.createSign('RSA-SHA256')
        .update(`${header}.${claims}`)
        .sign(credentials.private_key)
        .toString('base64')
        .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const assertion = `${header}.${claims}.${signature}`;

    const response = await fetch(TOKEN_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
            assertion
        })
    });
    const body = await response.text();
    if (!response.ok) throw new Error(`تبديل توكن درايف فشل (${response.status}): ${body.slice(0, 300)}`);
    const parsed = JSON.parse(body);
    if (!parsed.access_token) throw new Error('رد درايف مفيهوش access_token');
    return parsed.access_token;
}

async function exists(token, name, folderId) {
    const query = `name = '${name.replace(/'/g, "\\'")}' and '${folderId}' in parents and trashed = false`;
    const url = `${API}?q=${encodeURIComponent(query)}&fields=files(id,name,size)&supportsAllDrives=true&includeItemsFromAllDrives=true`;
    const response = await fetch(url, { headers: { authorization: `Bearer ${token}` } });
    if (!response.ok) throw new Error(`استعلام درايف فشل (${response.status})`);
    const parsed = await response.json();
    return (parsed.files || [])[0] || null;
}

async function upload(token, { filePath, name, folderId }) {
    const bytes = fs.readFileSync(filePath);
    const boundary = `manzil-backup-${crypto.randomUUID()}`;
    const metadata = JSON.stringify({ name, parents: [folderId] });
    const body = Buffer.concat([
        Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n`),
        Buffer.from(`--${boundary}\r\nContent-Type: application/octet-stream\r\n\r\n`),
        bytes,
        Buffer.from(`\r\n--${boundary}--\r\n`)
    ]);

    const response = await fetch(`${UPLOAD}?uploadType=multipart&fields=id,name,size,parents,webViewLink&supportsAllDrives=true`, {
        method: 'POST',
        headers: {
            authorization: `Bearer ${token}`,
            'content-type': `multipart/related; boundary=${boundary}`
        },
        body
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`رفع ${name} فشل (${response.status}): ${text.slice(0, 300)}`);
    return JSON.parse(text);
}

async function main() {
    const folderId = (process.env.GDRIVE_BACKUP_FOLDER_ID || '').trim() || DEFAULT_FOLDER_ID;
    const rawCredentials = process.env.GDRIVE_SERVICE_ACCOUNT_JSON || '';
    const backupFile = (process.env.BACKUP_FILE || '').trim();
    const dir = process.env.RUNNER_TEMP || '.';

    if (!rawCredentials.trim()) {
        annotate('warning', 'نسخة درايف متخطية: السر GDRIVE_SERVICE_ACCOUNT_JSON مش متسجل. النسخة في الريبو اتعملت عادي.');
        return 0;
    }
    if (!backupFile) {
        annotate('warning', 'نسخة درايف متخطية: BACKUP_FILE مش متحدد.');
        return 0;
    }

    const files = [backupFile, `${backupFile}.sha256`, 'manifest.json']
        .map(name => ({ name, filePath: path.join(dir, name) }))
        .filter(item => fs.existsSync(item.filePath));
    if (!files.length) {
        annotate('warning', 'نسخة درايف متخطية: مفيش ملفات نسخة في مجلد التشغيل.');
        return 0;
    }

    const credentials = readCredentials(rawCredentials);
    const token = await accessToken(credentials);
    for (const item of files) {
        const already = await exists(token, item.name, folderId);
        if (already) {
            process.stdout.write(`موجود بالفعل على درايف: ${item.name} (${already.size || '?'} بايت) — اتخطى.\n`);
            continue;
        }
        const uploaded = await upload(token, { ...item, folderId });
        process.stdout.write(`اترفع على درايف: ${uploaded.name} — ${uploaded.size} بايت — ${uploaded.webViewLink || uploaded.id}\n`);
    }
    process.stdout.write(`خلاص: ${files.length} ملف في فولدر درايف ${folderId}\n`);
    return 0;
}

main()
    .then(code => process.exit(code))
    .catch(error => {
        // الفشل هنا مقصود إنه ما يوقفش النسخة: النسخة في الريبو هي المصدر.
        annotate('error', `رفع النسخة على درايف فشل — النسخة في الريبو سليمة: ${error.message}`);
        process.exit(0);
    });
