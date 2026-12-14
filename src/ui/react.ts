/**
 * The React Stash already has, reached through `window.PluginApi`.
 *
 * Nothing here imports `react`: the bundle must not carry a second copy, and
 * Stash's own instance is what the rest of the page renders with. The accessor
 * is lazy, so a TSX file can import `React` at module scope and still work when
 * the plugin script runs before `PluginApi` is assigned.
 */
import type * as ReactTypes from "react";

interface PluginApiLike {
  React?: typeof ReactTypes;
  ReactDOM?: { flushSync?(update: () => void): void };
  ReactDOMClient?: {
    createRoot(container: Element): {
      render(node: unknown): void;
      unmount(): void;
    };
  };
}

function pluginApi(): PluginApiLike | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as Window & { PluginApi?: PluginApiLike }).PluginApi;
}

export function hasReact(): boolean {
  return Boolean(pluginApi()?.React);
}

export function getReactDOMClient() {
  return pluginApi()?.ReactDOMClient;
}

/** A mounted React root on a host element */
export interface ReactRoot {
  render(node: unknown): void;
  unmount(): void;
}

/** Mounts a React root on `host`, or returns null when Stash offers no client */
export function mountRoot(host: Element): ReactRoot | null {
  const client = getReactDOMClient();
  if (!client) return null;
  return client.createRoot(host);
}

/**
 * Runs `update` and, when react-dom can, lets React commit it before returning.
 */
export function flushSyncWork(update: () => void): void {
  const flush = pluginApi()?.ReactDOM?.flushSync;
  if (typeof flush === "function") flush(update);
  else update();
}

/** A forwarding object so `React.createElement` and hooks resolve at call time. */
export const React: typeof ReactTypes = new Proxy({} as typeof ReactTypes, {
  get(_target, property) {
    const api = pluginApi()?.React;
    if (!api) return undefined;
    return (api as unknown as Record<string, unknown>)[String(property)];
  },
});

export default React;

/**
 * Named forwarders for third-party code that imports a React member by name.
 * The plugin's own components use the `React` proxy above.
 */
function lazyMember(name: string): unknown {
  const target = () => {};
  return new Proxy(target, {
    get(_target, property) {
      const api = pluginApi()?.React as unknown as
        | Record<string, unknown>
        | undefined;
      const value = api?.[name];
      return value == null
        ? undefined
        : (value as Record<string, unknown>)[String(property)];
    },
    apply(_target, thisArg, args) {
      const api = pluginApi()?.React as unknown as
        | Record<string, (...args: unknown[]) => unknown>
        | undefined;
      const value = api?.[name];
      if (!value) return undefined;
      return (value as (...rest: unknown[]) => unknown).apply(thisArg, args);
    },
    construct(_target, args, newTarget) {
      const api = pluginApi()?.React as unknown as
        | Record<string, unknown>
        | undefined;
      const value = api?.[name];
      if (!value) return {};
      return Reflect.construct(
        value as new (
          ...rest: never[]
        ) => unknown,
        args,
        newTarget
      );
    },
  });
}

export const Component = lazyMember("Component");
export const PureComponent = lazyMember("PureComponent");
export const Fragment = lazyMember("Fragment");
export const StrictMode = lazyMember("StrictMode");
export const Suspense = lazyMember("Suspense");
export const Children = lazyMember("Children");
export const createElement = lazyMember("createElement");
export const cloneElement = lazyMember("cloneElement");
export const createRef = lazyMember("createRef");
export const createContext = lazyMember("createContext");
export const isValidElement = lazyMember("isValidElement");
export const memo = lazyMember("memo");
export const forwardRef = lazyMember("forwardRef");
export const useContext = lazyMember("useContext");
export const useCallback = lazyMember("useCallback");
export const useDebugValue = lazyMember("useDebugValue");
export const useDeferredValue = lazyMember("useDeferredValue");
export const useEffect = lazyMember("useEffect");
export const useId = lazyMember("useId");
export const useImperativeHandle = lazyMember("useImperativeHandle");
export const useLayoutEffect = lazyMember("useLayoutEffect");
export const useMemo = lazyMember("useMemo");
export const useReducer = lazyMember("useReducer");
export const useRef = lazyMember("useRef");
export const useState = lazyMember("useState");
export const useSyncExternalStore = lazyMember("useSyncExternalStore");
export const useTransition = lazyMember("useTransition");
