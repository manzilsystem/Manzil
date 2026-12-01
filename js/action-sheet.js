/**
 * One shared action sheet for cards that carry more than a couple of actions.
 *
 * A card shows a single trigger (⋮); the sheet lists what the card can do, each
 * item with an icon and a written label, so nothing has to be guessed from an
 * icon alone. Under 640px it rises from the bottom of the screen, above that it
 * sits as a centred card. Escape, a click on the backdrop and «إلغاء» all close
 * it, and focus goes back to the trigger that opened it.
 *
 * The original controls stay in the card's DOM, hidden: the sheet clicks them,
 * so their handlers, data attributes, disabled state and labels keep working
 * exactly as they did before.
 */

/** @type {null | (() => void)} */
let closeActiveActionSheet = null;

/** Close whatever action sheet is open, if any. */
function closeActionSheet() {
    if (typeof closeActiveActionSheet === 'function') closeActiveActionSheet();
}

/**
 * @typedef {Object} ActionSheetItem
 * @property {string} [icon] Font Awesome classes for the item's icon.
 * @property {string} label Written label next to the icon.
 * @property {boolean} [danger] Draws the item in the danger tone behind a divider.
 * @property {boolean} [disabled] Keeps the item visible but inert.
 * @property {() => void} [onSelect] What the item does once the sheet is closed.
 */

/**
 * @param {Object} options
 * @param {HTMLElement | null} options.trigger The control that opens the sheet; focus returns here.
 * @param {string} options.title Heading shown above the items.
 * @param {ActionSheetItem[]} options.items Items in the order they should be read.
 * @returns {HTMLElement | null} The mounted sheet, or null when there is nothing to show.
 */
function openActionSheet(options) {
    const trigger = options && options.trigger ? options.trigger : null;
    const items = options && Array.isArray(options.items) ? options.items : [];
    if (!items.length) return null;
    closeActionSheet();

    const sheet = document.createElement('div');
    sheet.className = 'action-sheet';
    sheet.dataset.actionSheet = '';
    sheet.innerHTML = '<div class="action-sheet-backdrop" data-action-sheet-close></div>'
        + '<div class="action-sheet-panel" role="dialog" aria-modal="true">'
        + '<p class="action-sheet-title"></p>'
        + '<div class="action-sheet-options"></div>'
        + '<button type="button" class="action-sheet-cancel" data-action-sheet-close>إلغاء</button>'
        + '</div>';

    const title = options.title || 'خيارات';
    const panel = /** @type {HTMLElement} */ (sheet.querySelector('.action-sheet-panel'));
    panel.setAttribute('aria-label', title);
    const heading = /** @type {HTMLElement} */ (sheet.querySelector('.action-sheet-title'));
    heading.textContent = title;

    const list = /** @type {HTMLElement} */ (sheet.querySelector('.action-sheet-options'));
    let dividerDrawn = false;

    /** @type {(event: KeyboardEvent) => void} */
    const onKeydown = event => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        close();
    };

    const close = () => {
        if (!sheet.isConnected) return;
        sheet.remove();
        document.removeEventListener('keydown', onKeydown);
        if (trigger) {
            trigger.setAttribute('aria-expanded', 'false');
            if (typeof trigger.focus === 'function') trigger.focus();
        }
        if (closeActiveActionSheet === close) closeActiveActionSheet = null;
    };

    items.forEach(item => {
        if (item.danger && !dividerDrawn) {
            dividerDrawn = true;
            const divider = document.createElement('div');
            divider.className = 'action-sheet-divider';
            divider.setAttribute('role', 'presentation');
            list.appendChild(divider);
        }
        const option = document.createElement('button');
        option.type = 'button';
        option.className = 'action-sheet-option' + (item.danger ? ' action-sheet-danger' : '');
        if (item.icon) {
            const icon = document.createElement('i');
            icon.className = item.icon;
            icon.setAttribute('aria-hidden', 'true');
            option.appendChild(icon);
        }
        const label = document.createElement('span');
        label.textContent = item.label;
        option.appendChild(label);
        option.disabled = item.disabled === true;
        option.addEventListener('click', () => {
            close();
            if (typeof item.onSelect === 'function') item.onSelect();
        });
        list.appendChild(option);
    });

    sheet.addEventListener('click', event => {
        const target = /** @type {HTMLElement | null} */ (event.target);
        if (target && typeof target.closest === 'function' && target.closest('[data-action-sheet-close]')) close();
    });

    document.addEventListener('keydown', onKeydown);
    document.body.appendChild(sheet);
    closeActiveActionSheet = close;
    if (trigger) trigger.setAttribute('aria-expanded', 'true');

    const first = /** @type {HTMLElement | null} */ (sheet.querySelector('.action-sheet-option:not(:disabled)'));
    const fallback = /** @type {HTMLElement | null} */ (sheet.querySelector('.action-sheet-cancel'));
    const focusTarget = first || fallback;
    if (focusTarget && typeof focusTarget.focus === 'function') focusTarget.focus();
    return sheet;
}
