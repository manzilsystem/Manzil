/**
 * One small action menu, opened next to the button that owns it.
 *
 * Cards keep a couple of visible controls and put the rest behind a ⋮ trigger.
 * The menu is a popover anchored to that trigger (the same on phones: it is not
 * a full-width sheet), lists each action with its icon and a written label, and
 * closes on Escape or a click outside it. Focus goes back to the trigger.
 *
 * A short list of actions reads as one horizontal row (`layout: 'row'`): each
 * item is its icon above a small label, so three items still fit a 360px phone.
 *
 * The original controls stay in the card's DOM, hidden: the menu clicks them, so
 * their handlers, data attributes, disabled state and labels keep working exactly
 * as they did before.
 */

/** @type {null | (() => void)} */
let closeActiveActionMenu = null;

/** Close whatever action menu is open, if any. */
function closeActionMenu() {
    if (typeof closeActiveActionMenu === 'function') closeActiveActionMenu();
}

/**
 * @typedef {Object} ActionMenuItem
 * @property {string} [icon] Font Awesome classes for the item's icon.
 * @property {string} label Written label next to the icon.
 * @property {boolean} [danger] Draws the item in the danger tone behind a divider.
 * @property {boolean} [disabled] Keeps the item visible but inert.
 * @property {() => void} [onSelect] What the item does once the menu is closed.
 */

/**
 * @param {Object} options
 * @param {HTMLElement | null} options.trigger The control the menu hangs off; focus returns here.
 * @param {string} options.label Accessible name for the menu.
 * @param {'column' | 'row'} [options.layout] One item per line, or one row of icon-over-label items.
 * @param {ActionMenuItem[]} options.items Items in the order they should be read.
 * @returns {HTMLElement | null} The mounted menu, or null when there is nothing to show.
 */
function openActionMenu(options) {
    const trigger = options && options.trigger ? options.trigger : null;
    const items = options && Array.isArray(options.items) ? options.items : [];
    if (!items.length) return null;
    closeActionMenu();

    const layout = options && options.layout === 'row' ? 'row' : 'column';
    const menu = document.createElement('div');
    menu.className = 'action-menu' + (layout === 'row' ? ' action-menu--row' : '');
    menu.dataset.actionMenu = '';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', (options && options.label) || 'خيارات');

    /** @type {(event: KeyboardEvent) => void} */
    const onKeydown = event => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        close();
    };

    /** @type {(event: Event) => void} */
    const onPointerDown = event => {
        const target = /** @type {Node | null} */ (event.target);
        if (!target) return;
        if (menu.contains(target)) return;
        if (trigger && trigger.contains(target)) return;
        close();
    };

    const close = () => {
        if (!menu.isConnected) return;
        menu.remove();
        document.removeEventListener('keydown', onKeydown);
        document.removeEventListener('pointerdown', onPointerDown, true);
        if (trigger) {
            trigger.setAttribute('aria-expanded', 'false');
            if (typeof trigger.focus === 'function') trigger.focus();
        }
        if (closeActiveActionMenu === close) closeActiveActionMenu = null;
    };

    let dividerDrawn = false;
    items.forEach(item => {
        if (item.danger && !dividerDrawn) {
            dividerDrawn = true;
            const divider = document.createElement('div');
            divider.className = 'action-menu-divider';
            divider.setAttribute('role', 'presentation');
            menu.appendChild(divider);
        }
        const option = document.createElement('button');
        option.type = 'button';
        option.className = 'action-menu-option' + (item.danger ? ' action-menu-danger' : '');
        option.setAttribute('role', 'menuitem');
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
        menu.appendChild(option);
    });

    menu.style.visibility = 'hidden';
    document.body.appendChild(menu);
    placeActionMenu(menu, trigger);
    menu.style.visibility = '';

    document.addEventListener('keydown', onKeydown);
    document.addEventListener('pointerdown', onPointerDown, true);
    closeActiveActionMenu = close;
    if (trigger) trigger.setAttribute('aria-expanded', 'true');

    const first = /** @type {HTMLElement | null} */ (menu.querySelector('.action-menu-option:not(:disabled)'));
    if (first && typeof first.focus === 'function') first.focus();
    return menu;
}

/**
 * Anchors the menu under its trigger, flips it above when there is no room below,
 * and keeps it inside the viewport on both axes.
 * @param {HTMLElement} menu
 * @param {HTMLElement | null} trigger
 */
function placeActionMenu(menu, trigger) {
    const margin = 8;
    const gap = 6;
    const viewportWidth = window.innerWidth || document.documentElement.clientWidth || 0;
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 0;
    const box = menu.getBoundingClientRect();
    const anchor = trigger ? trigger.getBoundingClientRect() : { top: 0, bottom: 0, left: 0, right: 0 };

    let top = anchor.bottom + gap;
    if (top + box.height > viewportHeight - margin) top = Math.max(margin, anchor.top - box.height - gap);
    let left = anchor.left;
    if (left + box.width > viewportWidth - margin) left = viewportWidth - box.width - margin;
    if (left < margin) left = margin;

    menu.style.top = Math.round(top) + 'px';
    menu.style.left = Math.round(left) + 'px';
}
