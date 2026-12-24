import type { FormProps, HistoryProps, ImportProps, StatsProps, TableProps } from './props.js';

/** An element of React or of Vue. */
export type Node = any;

/** Written with the names of HTML (`class`, `for`, `onInput`): each adapter turns them into its own. */
export type H = (tag: any, props?: Record<string, any> | null, ...children: Node[]) => Node;

export interface Ui {
  h: H;
  /** Unique on the page, to tie labels and messages to their inputs. */
  id: string;
  /** The components a view may show inside itself. */
  parts: {
    Table: any;
    Form: any;
    Import: any;
    History: any;
    Stats: any;
  };
}

export type { FormProps, HistoryProps, ImportProps, StatsProps, TableProps };

export function classes(...names: (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(' ');
}

const ICONS = {
  plus: 'M12 5v14M5 12h14',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4',
  filter: 'M4 6h16M7 12h10M10 18h4',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  edit: 'M4 20h4L19 9l-4-4L4 16v4ZM13 7l4 4',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3 2',
  undo: 'M8 5 4 9l4 4M4 9h10a5 5 0 0 1 0 10h-3',
  more: 'M6 12a1 1 0 1 1-2 0 1 1 0 0 1 2 0ZM13 12a1 1 0 1 1-2 0 1 1 0 0 1 2 0ZM20 12a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z',
  chart: 'M4 4v16h16M9 16v-5M13 16V8M17 16v-3',
  file: 'M14 3H6v18h12V7l-4-4ZM14 3v4h4',
  download: 'M12 4v11M7 11l5 5 5-5M5 20h14',
  upload: 'M12 16V5M7 9l5-5 5 5M5 20h14',
  close: 'M6 6l12 12M18 6L6 18',
  left: 'M15 6l-6 6 6 6',
  right: 'M9 6l6 6-6 6',
  up: 'M7 14l5-5 5 5',
  down: 'M7 10l5 5 5-5',
  sort: 'M8 9l4-4 4 4M8 15l4 4 4-4',
  check: 'M5 13l4 4L19 7',
  alert: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 8v5M12 16h.01',
  agent: 'M12 7V4M6 7h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2ZM9 12v2M15 12v2',
} as const;

export type Icon = keyof typeof ICONS;

export function icon(h: H, name: Icon): Node {
  return h('svg', {
    class: 'flash-icon', viewBox: '0 0 24 24', width: 16, height: 16, fill: 'none', stroke: 'currentColor',
    'stroke-width': 1.75, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false',
  }, h('path', { d: ICONS[name] }));
}

/** A button of the toolbar: where there is no room, only its icon stays. */
export function toolbarLabel(h: H, text: string): Node {
  return h('span', { class: 'flash-label' }, text);
}

/** Over everything else, dialogs included, where the browser can. */
const onTop = (element: HTMLElement | null) => {
  if (element?.isConnected && !element.dataset['shown']) {
    element.dataset['shown'] = 'true';
    element.showPopover?.();
  }
};

/** What was just done, or what is being done. Always there, so that a screen reader says what appears in it. */
export function toast(h: H, message: string | null, busy = false): Node {
  return h('div', { class: 'flash-status', role: 'status' }, message && h('p', { key: message, class: 'flash-toast', popover: 'manual', ref: onTop },
    busy ? h('span', { class: 'flash-spinner', 'aria-hidden': 'true' }) : icon(h, 'check'), h('span', null, message)));
}

export interface MenuItem {
  key: string;
  label: string;
  icon?: Icon;
  danger?: boolean;
  onClick: () => void;
}

interface MenuProps {
  id: string;
  /** The name of the button, when what it shows is not one. */
  label?: string;
  class: string;
  open: boolean;
  disabled?: boolean;
  items: MenuItem[];
  onToggle: (trigger: HTMLElement) => void;
}

const GAP = 4;

/** Under its button, or over it when there is no room. */
const showMenu = (menu: HTMLElement | null) => {
  if (!menu?.isConnected || menu.dataset['shown']) return;
  onTop(menu);
  const trigger = menu.previousElementSibling!.getBoundingClientRect();
  const { offsetWidth, offsetHeight } = menu;
  const page = document.documentElement;
  const below = trigger.bottom + GAP + offsetHeight <= page.clientHeight || trigger.top < offsetHeight + GAP;
  menu.style.top = `${below ? trigger.bottom + GAP : trigger.top - GAP - offsetHeight}px`;
  menu.style.left = `${Math.max(GAP, Math.min(trigger.right - offsetWidth, page.clientWidth - offsetWidth - GAP))}px`;
  menu.querySelector<HTMLElement>('[role=menuitem]')?.focus({ preventScroll: true });
};

/** A button that opens a list of actions, used as people know it: arrows, Home, End, Escape. */
export function menu(h: H, props: MenuProps, ...content: Node[]): Node {
  const { id, items, open, onToggle } = props;
  const trigger = (inside: EventTarget | null) => (inside as HTMLElement).closest('.flash-menu-root')!.firstElementChild as HTMLElement;
  return h('span', { key: id, class: 'flash-menu-root' },
    h('button', {
      type: 'button', class: props.class, disabled: props.disabled, 'aria-label': props.label, title: props.label,
      'aria-haspopup': 'menu', 'aria-expanded': open ? 'true' : 'false', 'aria-controls': open ? id : undefined,
      onClick: (event: Event) => onToggle(event.currentTarget as HTMLElement),
    }, ...content),
    open && h('div', {
      id, class: 'flash-menu', role: 'menu', popover: 'manual', ref: showMenu,
      onKeydown: (event: KeyboardEvent) => {
        const all = [...(event.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[role=menuitem]')];
        const at = all.indexOf(document.activeElement as HTMLElement);
        const next = { ArrowDown: at + 1, ArrowUp: at - 1 + all.length, Home: 0, End: all.length - 1 }[event.key];
        if (next === undefined && event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation(); // Escape must not close a dialog around
        if (next !== undefined) return all[next % all.length]!.focus();
        const button = trigger(event.currentTarget);
        onToggle(button);
        button.focus();
      },
    }, items.map((item) => h('button', {
      key: item.key, type: 'button', role: 'menuitem', tabindex: -1, class: classes('flash-menu-item', item.danger && 'flash-menu-danger'),
      onClick: (event: Event) => {
        const button = trigger(event.currentTarget);
        button.focus(); // where the focus comes back to, after what the action opens
        onToggle(button);
        item.onClick();
      },
    }, item.icon && icon(h, item.icon), item.label))),
  );
}

/** Shown as soon as it is there. The browser keeps the focus inside, and closes it with Escape. */
const showModal = (element: HTMLDialogElement | null) => {
  if (element && !element.open) element.showModal();
};

interface DialogProps {
  id: string;
  title: string;
  close: string;
  /** A panel on the side, or a question in the middle. */
  side?: boolean;
  onClose: () => void;
}

export function dialog(h: H, { id, title, close, side, onClose }: DialogProps, ...children: Node[]): Node {
  return h('dialog', {
    key: id,
    class: classes('flash-dialog', side ? 'flash-dialog-side' : 'flash-dialog-question'),
    ref: showModal,
    'aria-labelledby': `${id}-title`,
    // It is closed by the state, once what was typed is safe. A file picker says `cancel` too, and it goes up to here.
    onCancel: (event: Event) => {
      if (event.target !== event.currentTarget) return;
      event.preventDefault();
      onClose();
    },
    // a browser closes it anyway after a second Escape
    onClose: (event: Event) => {
      const element = event.currentTarget as HTMLDialogElement;
      if (event.target === element) setTimeout(() => { if (element.isConnected) showModal(element); });
    },
  },
    h('header', { class: 'flash-dialog-header' },
      h('h2', { id: `${id}-title`, class: 'flash-dialog-title' }, title),
      side && h('button', { type: 'button', class: 'flash-icon-btn', 'aria-label': close, title: close, onClick: onClose }, icon(h, 'close')),
    ),
    h('div', { class: 'flash-dialog-body' }, ...children),
  );
}

export function errorBox(h: H, message: string | null, retry?: { label: string; onClick: () => void }): Node {
  return message && h('div', { class: 'flash-table-error', role: 'alert' },
    icon(h, 'alert'), h('span', null, message),
    retry && h('button', { type: 'button', class: 'flash-btn', onClick: retry.onClick }, retry.label),
  );
}
