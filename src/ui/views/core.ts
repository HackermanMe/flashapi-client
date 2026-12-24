import type { FormProps, HistoryProps, ImportProps, TableProps } from './props.js';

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
  };
}

export type { FormProps, HistoryProps, ImportProps, TableProps };

export function classes(...names: (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(' ');
}

const ICONS = {
  plus: 'M12 5v14M5 12h14',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4',
  filter: 'M4 6h16M7 12h10M10 18h4',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  download: 'M12 4v11M7 11l5 5 5-5M5 20h14',
  upload: 'M12 16V5M7 9l5-5 5 5M5 20h14',
  close: 'M6 6l12 12M18 6L6 18',
  left: 'M15 6l-6 6 6 6',
  right: 'M9 6l6 6-6 6',
  up: 'M7 14l5-5 5 5',
  down: 'M7 10l5 5 5-5',
  check: 'M5 13l4 4L19 7',
  agent: 'M12 7V4M6 7h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2ZM9 12v2M15 12v2',
} as const;

export type Icon = keyof typeof ICONS;

export function icon(h: H, name: Icon): Node {
  return h('svg', {
    class: 'flash-icon', viewBox: '0 0 24 24', width: 16, height: 16, fill: 'none', stroke: 'currentColor',
    'stroke-width': 1.75, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false',
  }, h('path', { d: ICONS[name] }));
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
    h('span', null, message),
    retry && h('button', { type: 'button', class: 'flash-btn', onClick: retry.onClick }, retry.label),
  );
}
