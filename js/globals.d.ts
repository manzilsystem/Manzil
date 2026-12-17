// Ambient declarations for browser globals the app attaches at runtime.

declare function paymentNoteForDisplay(note: unknown): string;
declare function readUiPrefs(): { theme?: string; assistantIntroSeen?: Record<string, boolean>; [key: string]: unknown };
// سطر الإصدار وختم التثبيت: js/release-line.js بقى داخل tsconfig include، فتعريفاته
// بتوصل لـjs/settings.js من الملف نفسه — مفيش داعي لإعلانات مكررة هنا.
declare function writeUiPrefs(patch: Record<string, unknown>): void;
// Extended gradually as more modules move under TypeScript checking.

interface ManzilSupabaseConfig {
    url?: string;
    key?: string;
    anonKey?: string;
}

interface ManzilAssistantChatStore {
    isAvailable?: () => boolean;
    load?: () => Promise<{ messages?: Array<{ sender_type?: string; body?: string; created_at?: string; metadata?: { voice?: { transcript?: string; durationMs?: number } | null } | null }>; context?: Record<string, unknown>; cleared?: boolean } | null>;
    append?: (senderType: 'user' | 'assistant', body: string, metadata?: Record<string, unknown>) => Promise<boolean>;
    clear?: () => Promise<boolean>;
}

interface Window {
    // سطر «مفيش بيانات» جنب أزرار تصدير التقارير (js/reports.js)
    reportExportEmptyNoteWire?: () => void;
    setReportExportButtonEnabled?: (button: HTMLButtonElement | null, enabled: boolean) => void;
    REPORT_EXPORT_EMPTY_NOTE?: string;

    // صفحة التحديث (js/sw-register.js) بتسأل التطبيق عن حالة الجلسة والجاهزية
    // بدل ما تقرا كلاس على الـbody.
    manzilSessionSnapshot?: () => { hasSession: boolean; authLoading: boolean };
    manzilAppReady?: boolean;
    // وعد js/shell-loader.js: بيخلص لما حزمة التطبيق اللي بتتحمّل بعد شاشة الدخول توصل.
    manzilShellReady?: Promise<boolean>;
    currentUserRole?: string;
    DS?: any;
    supabase?: any;
    manzilSupabaseConfig?: ManzilSupabaseConfig;
    manzilAssistantChatStore?: ManzilAssistantChatStore;
    manzilReportError?: (message: unknown) => void;
    manzilErrorLog?: () => unknown[];
    __manzilPeriodReportRequestToken?: number;
    __manzilReportsReady?: boolean;
    MANZIL_RELEASE?: string;
    /** الرقم المقروء اللي بيتعرض للمستخدم، زي 1.4.2 (من غير v). */
    MANZIL_VERSION?: string;
    MANZIL_EXTENDED_REPORTS?: Record<string, unknown>;
    MANZIL_INSIGHTS_REPORTS?: Record<string, unknown>;
    MANZIL_COLLECTION_CURVE_REPORT?: Record<string, unknown>;
    MANZIL_ANNUAL_SUMMARY_REPORT?: Record<string, unknown>;
    MANZIL_OWNER_STATEMENTS_REPORT?: Record<string, unknown>;
    MANZIL_CASH_FORECAST_REPORT?: Record<string, unknown>;
    html2pdf?: () => { set: (options: Record<string, unknown>) => { from: (element: HTMLElement) => any } };
}

// Global functions defined in other JS modules
// js/reports/shared/excel-exporter.js — one date normalizer for every export path
declare function normalizeExportRows(rows: any[][]): any[][];
declare function exportCellDate(value: any): any;
declare function normalizeOwnerPhone(input: unknown): string | null;
declare function stampCurrentRelease(now?: Date): { release: string; installedAt: string } | null;

// App state and utilities
declare var state: any;
declare var currentUserRole: string;
declare var assistantGroqTranscribe: ((audio: Blob) => Promise<string>) | undefined;

// Reports - chart colors and high-level renderers (js/reports/shared/charts.js)
declare const REPORT_CHART_COLORS: { emerald: string; rose: string; amber: string; sky: string; indigo: string; slate: string };
declare function renderDoughnutValues(canvasId: string, labels: string[], values: number[], palette: string[], options?: Record<string, unknown>): any;
declare function renderBarValues(canvasId: string, labels: string[], values: number[], color: string, label?: string, options?: Record<string, unknown>): any;
declare function renderLineSeries(canvasId: string, labels: string[], series: Array<{ label: string; values: number[]; color: string; fill?: string }>, options?: Record<string, unknown>): any;
declare function reportChartPalette(count: number): string[];
declare function hasReportChartData(values: unknown[]): boolean;
declare function destroyChartById(canvasId: string): void;
declare function createChartContainer(containerId: string, canvasId: string, height?: number): HTMLElement | null;
declare function destroyChartsInContainer(containerId: string): void;

// Reports - period comparison (js/reports/shared/comparison.js)
declare function getComparisonRange(fromMonth: string, toMonth: string, mode: string, customFrom?: string, customTo?: string): { fromMonth: string; toMonth: string; label: string } | null;
declare function buildComparisonModel(currentReport: any, previousReport: any, metricsOverride?: any[]): any;
declare function buildReportComparisonHtml(currentReport: any, previousReport: any, metrics?: any[]): string;
declare function renderComparisonHtml(comparison: any): string;
declare function buildComparisonBreakdownModel(current: any, previous: any, options?: any): any;
declare function renderComparisonBreakdownHtml(breakdown: any): string;
declare function comparisonBreakdownExportRows(breakdown: any): any[][];

// Reports - Excel export (js/reports/shared/excel-exporter.js)
declare function exportReportExcel(filename: string, sheets: Array<{ name: string; rows: any[][]; options?: Record<string, unknown> }>): boolean;
declare function exportReportWithDetailExcel(filename: string, title: string, summaryRows: any[][], detailRows: any[][], meta?: Record<string, unknown>): boolean;
declare function periodReportToExcelRows(report: any): { summary: any[][]; details: any[][] };
declare function expensesReportToExcelRows(report: any): { summary: any[][]; details: any[][] };
declare function adjustmentsReportToExcelRows(report: any): { summary: any[][]; details: any[][] };
declare function arrearsReportToExcelRows(report: any): { summary: any[][]; details: any[][] };

// Reports - performance (js/reports/shared/performance.js)
declare function ensureChartJs(): Promise<boolean>;
declare function clearReportModelCache(): void;
declare function getCachedReportModel(cacheKey: string, builder: Function, invalidateChecker?: Function): any;

// Reports - saved templates (js/reports/shared/templates.js)
declare function initReportTemplatesUI(): void;
declare function saveReportTemplateFromPanel(tab: string): any;
declare function applyTemplate(templateId: string): boolean;
declare function deleteTemplate(templateId: string): boolean;
declare function loadReportTemplates(): any[];
declare function getTemplatesForReport(reportType: string): any[];
declare function renderTemplateList(reportType: string, containerId: string): void;
declare function addReportTemplate(name: string, reportType: string, filters: Record<string, unknown>): any;
declare function applyReportTemplate(templateId: string): Record<string, unknown> | null;
declare function deleteReportTemplate(templateId: string): boolean;

// Report flow helpers called from inline handlers and sibling modules
declare function renderReportFilterSummaries(): void;
declare function clearReportFilters(tab: string): boolean;
declare function invalidateMonthlyClosePreview(): void;
declare function renderAuditLog(options?: { more?: boolean }): void;
declare function resetArrearsFilters(): void;
declare function applyCashFlowPreset(): void;
declare function applyApartmentsPreset(): void;
declare function invalidateCashFlowPreview(): void;
declare function invalidateApartmentsPreview(): void;

declare function isPendingActivationMessage(message: string): boolean;
declare function resolveMemberlessSignupMessage(session: any): Promise<string>;
declare function refreshSignupAdminEntry(): Promise<void>;

// js/owner-payment-report.js — بلاغ دفعة المالك من جوه التطبيق (صورة الإثبات + الحالة)
declare function loadOwnerPaymentReportsForOwner(): Promise<void>;
declare function refreshOwnerPaymentReportsForOwner(): Promise<void>;
declare function hydrateOwnerProofImages(root: Element | null): void;
declare function uploadOwnerPaymentProof(input: { buildingId: string; residentId: string; file: File }): Promise<{ ok: boolean; path?: string; reason?: string }>;
declare function downloadOwnerPaymentProof(path: string): Promise<Blob | null>;
declare function ownerPaymentReportsSectionHtml(helpers: { sectionHead?: Function; panelAttrs?: Function; sectionOpen?: Function }): string;
declare function openOwnerPaymentReport(payload?: unknown): void;
declare function closeOwnerPaymentReport(): void;
declare function submitOwnerPaymentReport(event?: Event): Promise<void>;
declare function ownerReportPhotoPicked(input?: HTMLInputElement | null): void;
declare function openOwnerReportPhoto(path: string): void;
declare function closeOwnerReportPhoto(): void;
declare var ownerProofThumbUrls: Map<string, string>;

// js/places-local.js + js/places-data.js + js/places/*.js — دليل الأماكن المحلي
// (Foursquare OS Places لمناطق مصر + Overture حوالين ميت غمر)
declare var MANZIL_PLACES_INDEX: { v: number; regions: Array<[string, string, number[], number]> } | undefined;
declare var MANZIL_PLACES_REGIONS: Record<string, { city: string; bbox: number[]; places: any[] }> | undefined;
declare function manzilPlacesEnsureCoverage(latitude: unknown, longitude: unknown, options?: { radiusKm?: number; timeoutMs?: number }): Promise<boolean>;
declare var MANZIL_PLACES: { v: number; center: [number, number]; bbox: [number, number, number, number]; places: any[]; streets: number[][][] } | undefined;
declare function manzilNormalizeArabicText(value: unknown): string;
declare function manzilPlacesCoverage(latitude: unknown, longitude: unknown): boolean;
declare function manzilDistanceKm(aLat: number, aLon: number, bLat: number, bLon: number): number;
declare function manzilPlaceTermRule(term: unknown): { pattern: RegExp; categories: string[]; names?: RegExp; strong?: RegExp; label: string } | null;
declare function manzilNearestPlaces(term: unknown, latitude: unknown, longitude: unknown, options?: { maxKm?: number; limit?: number }): Array<{ name: string; category: string; address: string; phone: string; latitude: number; longitude: number; confidence: number; strong: boolean; distanceKm: number }>;
declare function manzilParseMapLocation(value: unknown): { latitude: number; longitude: number } | null;
declare function manzilFormatCoordinates(latitude: unknown, longitude: unknown): string;
declare function manzilMiniMapStatus(latitude: unknown, longitude: unknown): 'ready' | 'loading' | 'out-of-range' | 'invalid';
declare function manzilPlacesLoadLocalData(timeoutMs?: number): Promise<boolean>;
declare function manzilMiniMapSvg(latitude: unknown, longitude: unknown, options?: { width?: number; height?: number; spanMeters?: number }): string;

// js/mfa.js — التحقق بخطوتين (MFA) على حساب المدير
// (مؤجل بقرار محمد لآخر المشروع؛ التعريف هنا بس عشان الـtypecheck يعدّي.)
interface Window {
    manzilMfa?: {
        require: () => Promise<boolean>;
        renderSettings: () => void | Promise<void>;
        detect?: () => Promise<boolean>;
        status?: () => Promise<any>;
        normalizeCode?: (value: string) => string;
        [key: string]: unknown;
    };
}

// js/devices.js — قسم «الأجهزة» في الإعدادات (قراءة الجلسات وإخراج جهاز)
declare function loadSettingsDevices(): Promise<unknown>;
declare function renderSettingsDevices(rows: unknown[]): void;
declare function refreshSettingsDevices(): Promise<unknown>;
declare function deviceLabel(userAgent: string | null | undefined): { platform: string; browser: string; icon: string; title: string };
declare function deviceActivityLabel(value: unknown, nowMs?: number): string;
declare function deviceRowsForDisplay(rows: unknown, nowMs?: number): Array<{ key: string; title: string; icon: string; platform: string; current: boolean; sessions: number; activity: string; activityAt: number }>;
declare function deviceSummaryText(device: { activity: string; sessions: number }): string;
declare function revokeSettingsDevice(deviceKey: string, label: string, button?: HTMLElement | null): Promise<boolean>;
