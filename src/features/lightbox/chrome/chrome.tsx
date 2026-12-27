/**
 * The lightbox's own header, menus and controls, rendered by React into a root
 * beside Stash's own header. The rest of the reader stays DOM-driven; this root
 * is mounted and updated by `ensureChrome`.
 *
 * @packageDocumentation
 */
import { t } from "@/i18n";
import { cx, Icon, solidGlyph } from "@/native/stash";
import { mountRoot, React } from "@/ui/react";
import { Tip } from "@/ui/tip";
import type { ReactRoot } from "@/ui/react";
import { inFullscreen } from "@/features/lightbox/stash/stash-lightbox";
import { chapterName, chapterNameIn } from "./chapter-name";
import { CLASS_CHROME, setChromeMenuOpen } from "./reveal";
import { SettingsPanel } from "./settings-panel";
import type { ChromeState, LoadedChromeState } from "./types";

const MENU_MARGIN = 8;
const MENU_MIN_HEIGHT = 180;

/** Shared empty list for the loading state, so it allocates nothing per render. */
const NO_CHAPTERS: LoadedChromeState["placed"] = [];

type Menu = "chapters" | "settings";

interface Active {
  lightbox: Element;
  host: HTMLElement;
  root: ReactRoot;
  state: ChromeState;
}

let active: Active | null = null;

function renderActive(): void {
  if (!active) return;
  active.root.render(
    <ChromeRoot
      state={active.state}
      lightbox={active.lightbox}
      host={active.host}
    />
  );
}

function cleanup(): void {
  if (!active) return;
  active.root.unmount();
  active.host.remove();
  active = null;
}

function sameChromeState(a: ChromeState, b: ChromeState): boolean {
  if (a.loading || b.loading) {
    return (
      a.loading === b.loading &&
      a.settings === b.settings &&
      a.locale === b.locale &&
      a.autoPlay === b.autoPlay &&
      a.handlers === b.handlers
    );
  }
  return (
    a.settings === b.settings &&
    a.locale === b.locale &&
    a.autoPlay === b.autoPlay &&
    a.handlers === b.handlers &&
    a.number === b.number &&
    a.total === b.total &&
    a.chapter === b.chapter &&
    a.placed === b.placed &&
    a.zoomed === b.zoomed
  );
}

/**
 * Mounts or updates the reader chrome host for a lightbox.
 *
 * @param lightbox - The lightbox element whose chrome is mounted
 * @param state - The state to render into the chrome
 * @returns The chrome host element
 */
export function ensureChrome(
  lightbox: Element,
  state: ChromeState
): HTMLElement {
  if (
    active &&
    active.lightbox === lightbox &&
    active.host.isConnected &&
    lightbox.contains(active.host)
  ) {
    if (sameChromeState(active.state, state)) return active.host;
    active.state = state;
    renderActive();
    return active.host;
  }
  cleanup();

  const host = document.createElement("div");
  host.className = `Lightbox-header ${CLASS_CHROME}`;
  const root = mountRoot(host);

  const stash = lightbox.querySelector(
    ".Lightbox-header:not(.manga-reader-chrome)"
  );
  if (stash?.parentNode) stash.parentNode.insertBefore(host, stash);
  else lightbox.insertBefore(host, lightbox.firstChild);

  active = { lightbox, host, root, state };
  renderActive();
  return host;
}

/**
 * Removes the reader chrome host for a lightbox.
 *
 * @param lightbox - The lightbox element whose chrome is removed
 */
export function removeChrome(lightbox: Element): void {
  if (active?.lightbox === lightbox) cleanup();
  else {
    const stale = lightbox.querySelector(".manga-reader-chrome");
    if (stale) stale.remove();
  }
}

function fitMenu(panel: HTMLElement, clampHeight: boolean): void {
  if (typeof panel.getBoundingClientRect !== "function") return;
  const viewport = window.innerWidth;
  if (!viewport) return;
  const rect = panel.getBoundingClientRect();
  if (!rect.width) return;

  const had = Number(panel.dataset.shift || 0);
  const shift = fitShift(rect.left - had, rect.width, viewport, MENU_MARGIN);
  if (shift !== had) {
    panel.dataset.shift = String(shift);
    panel.style.transform = shift === 0 ? "" : "translateX(" + shift + "px)";
  }

  if (!clampHeight) return;
  const height = window.innerHeight;
  if (typeof rect.top !== "number" || !height) return;
  const room = Math.max(MENU_MIN_HEIGHT, height - rect.top - MENU_MARGIN);
  const wanted = Math.round(room) + "px";
  if (panel.style.maxHeight !== wanted) panel.style.maxHeight = wanted;
}

function fitShift(
  left: number,
  width: number,
  viewport: number,
  margin: number
): number {
  const over = left + width + margin - viewport;
  if (over > 0) return Math.max(-over, margin - left);
  if (left < margin) return margin - left;
  return 0;
}

function ChromeRoot(props: {
  state: ChromeState;
  lightbox: Element;
  host: HTMLElement;
}) {
  const [open, setOpen] = React.useState<Menu | null>(null);

  React.useEffect(() => {
    setChromeMenuOpen(props.lightbox, open !== null);
  }, [open, props.lightbox]);

  React.useEffect(
    () => () => setChromeMenuOpen(props.lightbox, false),
    [props.lightbox]
  );

  React.useEffect(() => {
    if (!open) return;

    const outsideHost = (event: Event): boolean =>
      !props.host.contains(event.target as Node);
    const onClick = (event: Event) => {
      if (!outsideHost(event)) return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(null);
    };
    const onPress = (event: Event) => {
      if (!outsideHost(event)) return;
      event.stopPropagation();
    };
    const listeners: [string, (event: Event) => void][] = [
      ["click", onClick],
      ["mousedown", onPress],
      ["pointerdown", onPress],
    ];
    for (const [type, handler] of listeners) {
      document.addEventListener(type, handler, true);
    }
    return () => {
      for (const [type, handler] of listeners) {
        document.removeEventListener(type, handler, true);
      }
    };
  }, [open, props.host]);

  return (
    <Chrome
      state={props.state}
      open={open}
      onMenu={setOpen}
      lightbox={props.lightbox}
    />
  );
}

function Chrome(props: {
  state: ChromeState;
  open: Menu | null;
  onMenu: (menu: Menu | null) => void;
  lightbox: Element;
}) {
  const chapterRef = React.useRef<HTMLDivElement | null>(null);
  const settingsRef = React.useRef<HTMLDivElement | null>(null);
  const { state, open } = props;
  const handlers = state.handlers;

  React.useEffect(() => {
    const panel =
      open === "chapters"
        ? chapterRef.current
        : open === "settings"
          ? settingsRef.current
          : null;
    if (panel) fitMenu(panel, open === "settings");
  }, [open]);

  const glyph = (name: string) => {
    const icon = solidGlyph(name);
    return icon ? <Icon icon={icon} /> : null;
  };

  const toggle = (which: Menu) => {
    props.onMenu(open === which ? null : which);
  };

  const act = (action: () => void) => () => {
    props.onMenu(null);
    action();
  };

  const loaded = state.loading ? null : state;
  const placed = loaded ? loaded.placed : NO_CHAPTERS;
  const chapter = loaded ? loaded.chapter : null;
  const zoomed = loaded?.zoomed ?? false;

  const autoPlayLabel = t(
    state.autoPlay
      ? "mangaTools.reader.chrome.pause"
      : "mangaTools.reader.chrome.play"
  );
  const resetZoomLabel = zoomed ? t("mangaTools.reader.chrome.resetZoom") : "";
  const fullscreenLabel = document.fullscreenEnabled
    ? t("mangaTools.reader.chrome.toggleFullscreen")
    : "";
  const closeLabel = t("mangaTools.reader.chrome.closeLightbox");

  const rows =
    open === "chapters"
      ? placed.map((chapter, index) => ({
          chapter,
          name: chapterName(chapter, index),
          range: chapter.at + 1 + "–" + (chapter.to + 1),
        }))
      : [];

  return (
    <>
      <div className="Lightbox-header-left-spacer">
        {placed.length > 0 ? (
          <div className="dropdown manga-reader-chapter-menu">
            <button
              type="button"
              className="minimal Lightbox-header-chapter-button dropdown-toggle btn btn-primary manga-reader-menu-button"
              data-opens="chapters"
              aria-haspopup="true"
              aria-expanded={open === "chapters" ? "true" : "false"}
              onClick={() => toggle("chapters")}
            >
              {glyph(open === "chapters" ? "faTimes" : "faBars")}
            </button>
            <div
              ref={chapterRef}
              className={cx(
                "dropdown-menu Lightbox-header-chapters",
                "manga-reader-menu-panel",
                "manga-reader-menu-chapters",
                { show: open === "chapters" }
              )}
              data-menu="chapters"
            >
              <div className="manga-reader-menu-head">
                <span className="manga-reader-menu-heading">
                  {t("native.chapters")}
                </span>
                <span className="manga-reader-menu-count">
                  {t("mangaTools.chapters.count", {
                    n: placed.length,
                  })}
                </span>
              </div>
              <div className="manga-reader-chapter-list">
                {rows.map((row) => {
                  const current = chapter?.at === row.chapter.at;
                  return (
                    <button
                      key={row.chapter.at}
                      type="button"
                      className={cx("dropdown-item manga-reader-menu-item", {
                        "is-current": current,
                      })}
                      data-at={String(row.chapter.at)}
                      onClick={act(() => handlers.onChapter(row.chapter.at))}
                    >
                      <span className="manga-reader-chapter-name">
                        {row.name}
                      </span>
                      <span className="manga-reader-chapter-range">
                        {row.range}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : null}
      </div>

      <div className="Lightbox-header-indicator">
        <span className="manga-reader-chapter">
          {chapterNameIn(placed, chapter)}
        </span>
        <b className="manga-reader-counter">
          {loaded ? loaded.number + " / " + loaded.total : ""}
        </b>
      </div>

      <div className="Lightbox-header-right">
        <div className="Lightbox-header-options">
          <div className="Lightbox-header-options-icon manga-reader-options-anchor">
            <button
              type="button"
              className="btn btn-link manga-reader-menu-button"
              data-opens="settings"
              aria-haspopup="true"
              aria-expanded={open === "settings" ? "true" : "false"}
              onClick={() => toggle("settings")}
            >
              {glyph("faCog")}
            </button>
            <SettingsPanel
              settings={state.settings}
              handlers={handlers}
              open={open === "settings"}
              panelRef={settingsRef}
            />
          </div>
        </div>

        <Tip label={autoPlayLabel}>
          <button
            type="button"
            className="btn btn-link manga-reader-autoplay"
            aria-label={autoPlayLabel}
            aria-pressed={state.autoPlay ? "true" : "false"}
            onClick={act(handlers.onToggleAutoPlay)}
          >
            {glyph(state.autoPlay ? "faPause" : "faPlay")}
          </button>
        </Tip>

        {zoomed ? (
          <Tip label={resetZoomLabel}>
            <button
              type="button"
              className="btn btn-link manga-reader-zoom"
              aria-label={resetZoomLabel}
              onClick={act(handlers.onResetZoom)}
            >
              {glyph("faSearchMinus")}
            </button>
          </Tip>
        ) : null}

        {document.fullscreenEnabled ? (
          <Tip label={fullscreenLabel}>
            <button
              type="button"
              className="btn btn-link manga-reader-fullscreen"
              aria-label={fullscreenLabel}
              onClick={act(() => {
                if (inFullscreen(props.lightbox)) document.exitFullscreen();
                else props.lightbox.requestFullscreen();
              })}
            >
              {glyph("faExpand")}
            </button>
          </Tip>
        ) : null}

        <Tip label={closeLabel}>
          <button
            type="button"
            className="btn btn-link manga-reader-close"
            aria-label={closeLabel}
            onClick={act(handlers.onClose)}
          >
            {glyph("faTimes")}
          </button>
        </Tip>
      </div>
    </>
  );
}
