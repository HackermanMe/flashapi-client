import { createElement, useEffect, useId, useRef, useSyncExternalStore, type ReactElement } from 'react';
import type { Store } from '../store.js';
import type { Ui } from '../views/core.js';

const NAMES: Record<string, string> = {
  class: 'className', for: 'htmlFor', colspan: 'colSpan', tabindex: 'tabIndex', maxlength: 'maxLength', novalidate: 'noValidate',
  autocomplete: 'autoComplete', spellcheck: 'spellCheck', datetime: 'dateTime', viewBox: 'viewBox', 'stroke-width': 'strokeWidth',
  'stroke-linecap': 'strokeLinecap', 'stroke-linejoin': 'strokeLinejoin', onInput: 'onChange',
  onKeydown: 'onKeyDown', onDragover: 'onDragOver', onDragleave: 'onDragLeave',
};

const h: Ui['h'] = (tag, props, ...children) => {
  if (typeof tag !== 'string' || !props) return createElement(tag, props, ...children);
  const own: Record<string, unknown> = {};
  for (const name in props) own[NAMES[name] ?? name] = props[name];
  return createElement(tag, own, ...children);
};

/** One controller for the life of the component, always with the last configuration. */
export function useController<C extends Store<any, any>>(create: () => C, config: C['config']): C {
  const ref = useRef<C | null>(null);
  const controller = ref.current ??= create();
  controller.config = config;
  useSyncExternalStore(controller.subscribe, controller.getState, controller.getState);
  useEffect(() => { controller.configure(config); });
  useEffect(() => {
    controller.mount();
    return () => controller.unmount();
  }, [controller]);
  return controller;
}

type Component = (props: any) => ReactElement;

export function component<C extends Store<any, any>>(
  name: string, create: (props: any) => C, view: (ui: Ui, controller: C, props: any) => ReactElement, parts: Ui['parts'],
): Component {
  const Shown = (props: any) => {
    const id = useId();
    const controller = useController(() => create(props), props);
    useEffect(() => {
      props.controllerRef?.(controller);
      return () => props.controllerRef?.(null);
    }, []);
    return view({ h, id, parts }, controller, props);
  };
  Shown.displayName = name;
  return Shown;
}
