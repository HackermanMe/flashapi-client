/**
 * A state and those who listen to it: what React and Vue render. `config` holds what the last render was given, so
 * that a callback is never an old one; `configure` acts on what changed since the call before.
 */
export abstract class Store<S extends object, C = unknown> {
  private readonly listeners = new Set<(state: S) => void>();
  private applied: C;

  constructor(protected state: S, public config: C) {
    this.applied = config;
  }

  configure(config: C): void {
    const before = this.applied;
    this.applied = this.config = config;
    if (before !== config) this.changed(config, before);
  }

  protected changed(_config: C, _before: C): void {}

  readonly getState = (): S => this.state;

  readonly subscribe = (listener: (state: S) => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  /** Called when it appears on screen, and again if it comes back after `unmount`. */
  mount(): void {}

  /** Stops what is running. */
  unmount(): void {}

  protected update(partial: Partial<S>): void {
    this.state = { ...this.state, ...partial };
    for (const listener of [...this.listeners]) listener(this.state);
  }
}
