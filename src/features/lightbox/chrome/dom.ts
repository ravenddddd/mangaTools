/** Small DOM and icon helpers shared by the reader's chrome. */
import { requirePluginApi } from "@/core/plugin-api";
import { React } from "@/ui/react";

/**
 * The attribute that hides what this plugin stands in for, and the one thing the
 * stylesheet knows about any of it: see the rule in mangaReader.css. The same
 * attribute the chapters tab marks Stash's own Create button with.
 */
export const HIDDEN = "data-manga-reader-hidden";

export function text(className: string, tag = "span"): HTMLElement {
  const node = document.createElement(tag);
  node.className = className;
  return node;
}

/**
 * Shows or hides something by the attribute, and only when it differs.
 *
 * Only when it differs, because this pass runs on every change the lightbox makes,
 * and an attribute written with the value it already has is still a write — which is
 * the shape of change that makes a change. Once per button is not much to ask.
 */
export function showWhen(node: Element | null, shown: boolean): void {
  if (!node) return;

  if ((node.getAttribute(HIDDEN) !== null) === shown) {
    if (shown) node.removeAttribute(HIDDEN);
    else node.setAttribute(HIDDEN, "");
  }
}

/**
 * Draws a button's icon, once.
 *
 * Once, because drawing one is a React render into the button, and the pass that
 * keeps this header up to date runs on every change the lightbox makes: a render per
 * pass would be a change per pass, which is the one thing a pass must not be. The
 * name is kept on the button for the same reason — it is what says whether the icon
 * on it is already the icon it should have.
 *
 * Exported for the chapters tab's own icons, which are drawn from a keystroke: the
 * tick and the cross of a pasted row's validity, redrawn whenever anybody types in
 * that row, and only when the name has actually changed.
 */
export function setIcon(host: HTMLElement, name: string): void {
  if (host.dataset.icon === name) return;
  host.dataset.icon = name;
  drawIcon(host, name);
}

/**
 * Stash's FontAwesome icon, through Stash's own component.
 *
 * This half is DOM work and has no React of its own, but the plugin API hands both
 * React and ReactDOM over, and `components.Icon` is the one thing that draws an
 * icon the way every other icon on the page is drawn. A glyph typed as text would be
 * a different font in a different size, and would look like a plugin.
 *
 * **Two renderers, because Stash has had two.** 0.32 moved Stash to React 18 and
 * draws its own tree with `createRoot`; it also hands plugins `ReactDOMClient`.
 * `ReactDOM.render` still exists there but is deprecated (removed in React 19), so
 * the client is used where it is offered and the old call kept for 0.31.1 (React
 * 17, no `react-dom/client` at all). One root per host: calling `createRoot`
 * twice on one container is an error, and these hosts are re-rendered whenever the
 * header is rebuilt, not rebuilt with it.
 */
const iconRoots = new WeakMap<Element, { render(node: unknown): void }>();

export function drawIcon(host: HTMLElement, name: string): void {
  const api = requirePluginApi();
  const Solid = api.libraries.FontAwesomeSolid || {};
  const Icon = api.components.Icon;
  const icon = Solid[name];
  if (!Icon || !icon) return;

  const element = React.createElement(Icon, { icon });

  const client = api.ReactDOMClient;
  if (client && typeof client.createRoot === "function") {
    let root = iconRoots.get(host);
    if (!root) {
      root = client.createRoot(host);
      iconRoots.set(host, root);
    }
    root.render(element);
    return;
  }

  const render = api.ReactDOM?.render;
  if (!render) return;
  render(element, host);
}
