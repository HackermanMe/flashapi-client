import {
  computed, defineComponent, getCurrentInstance, h as create, onMounted, onUnmounted, onUpdated, shallowRef, toValue, watch,
  type ComputedRef, type MaybeRefOrGetter, type ShallowRef,
} from 'vue';
import type { Store } from '../store.js';
import type { Ui } from '../views/core.js';

const h: Ui['h'] = (tag, props, ...children) => typeof tag === 'string' ? create(tag, props, children) : create(tag, props);

function follow<S extends object>(controller: Store<S, any>): ShallowRef<S> {
  const state = shallowRef<S>(controller.getState()) as ShallowRef<S>;
  const stop = controller.subscribe((next) => { state.value = next; });
  onMounted(() => controller.mount());
  onUnmounted(() => {
    stop();
    controller.unmount();
  });
  return state;
}

export type Refs<S> = { [K in keyof S]: ComputedRef<S[K]> };

/** One controller for the life of the component. The configuration may be an object, a ref or a getter. */
export function useController<S extends object, C, K extends Store<S, C>>(create: (config: C) => K, config: MaybeRefOrGetter<C>) {
  const controller = create(toValue(config));
  const state = follow<S>(controller);
  watch(() => toValue(config), (next) => controller.configure(next));
  const refs = Object.fromEntries(Object.keys(state.value).map((key) => [key, computed(() => state.value[key as keyof S])])) as Refs<S>;
  return { controller, state, refs };
}

export function component(
  name: string, create: (props: any) => Store<any, any>, view: (ui: Ui, controller: any, props: any) => any, parts: Ui['parts'],
  spec: { flags?: string[]; props: string[] },
) {
  const declared: Record<string, any> = {};
  for (const prop of spec.props) declared[prop] = { type: null, default: undefined };
  // written alone in a template (`<FlashTable searchable>`), a flag is true. Not written, it is not false but unknown
  for (const flag of spec.flags ?? []) declared[flag] = { type: Boolean, default: undefined };

  return defineComponent({
    name,
    props: declared,
    setup(props: Record<string, any>, { slots }) {
      const config = () => {
        const given: Record<string, any> = { ...props };
        const cells = Object.keys(slots).filter((slot) => slot.startsWith('cell-'));
        if (cells.length > 0) {
          given['cells'] = { ...given['cells'] };
          for (const slot of cells) given['cells'][slot.slice(5)] = (value: any, row: any) => slots[slot]!({ value, row });
        }
        return given;
      };
      const controller = create(config());
      const state = follow(controller);
      const id = `flash-${getCurrentInstance()!.uid}`;
      onMounted(() => props['controllerRef']?.(controller));
      onUpdated(() => controller.configure(controller.config));
      onUnmounted(() => props['controllerRef']?.(null));
      return () => {
        void state.value;
        controller.config = config();
        return view({ h, id, parts }, controller, controller.config);
      };
    },
  });
}
