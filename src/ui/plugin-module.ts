/**
 * Lazy forwarding to the React modules Stash publishes on `window.PluginApi`.
 *
 * `ui/react.ts` and `ui/react-dom.ts` are the build aliases for `react` and
 * `react-dom`, so their members are read from Stash's copy at call time rather
 * than captured at import: a plugin script can load before Stash assigns it.
 *
 * @packageDocumentation
 */

/**
 * Forwards property access and calls to a value resolved at call time.
 *
 * @param resolve - Reads the current value each time it is needed
 * @returns A callable proxy forwarding access and calls to the resolved value
 */
export function forward(resolve: () => unknown): unknown {
  const target = () => {};
  return new Proxy(target, {
    get(_target, property) {
      const value = resolve();
      return value == null
        ? undefined
        : (value as Record<string, unknown>)[String(property)];
    },
    apply(_target, thisArg, args) {
      const value = resolve();
      if (!value) return undefined;
      return (value as (...rest: unknown[]) => unknown).apply(thisArg, args);
    },
  });
}
