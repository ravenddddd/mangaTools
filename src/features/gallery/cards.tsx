/**
 * What a gallery card shows of this plugin.
 *
 * Both of these are additions to Stash's own card rather than changes to it, and
 * both are drawn by a patch in manage.tsx that hands the original component
 * straight back — see the two `after` patches for GalleryCard.Overlays and
 * GalleryCard.Popovers.
 *
 * The badge sits on the bottom of the cover: the language as a flag, or as its
 * name when the flags are turned off, in the chip fields/language.tsx draws for
 * the settings page's example as well. It reads the store and nothing else, so it
 * costs no request on a list of a hundred cards.
 *
 * The mark sits at the end of the card's popover row, and says at a glance which
 * galleries this plugin manages. Stash renders that row as a React element, so
 * the mark is appended to the row's children in the element tree instead of
 * reaching into the document: the row is a flex container, and an element
 * rendered beside it would land on a line of its own.
 */
import { React } from "@/ui/react";
import type { ReactElement, ReactNode } from "react";
import { t } from "@/i18n";
import { useLocale as useI18nLocale } from "@/i18n/use-locale";
import {
  pickLanguage,
  store,
  storedIsManga,
  useGlobalVersion,
} from "@/core/store";
import { languageChip } from "@/features/fields/language";
import { MangaIcon } from "@/features/icons/icons";
import { settings } from "@/core/settings";
import { describe } from "@/core/languages";

/** Reads the in-memory store only; issues no requests. */
export function LanguageBadge(props: { galleryId: string }) {
  useGlobalVersion();
  const locale = useI18nLocale();

  const info = describe(
    pickLanguage(store?.get(String(props.galleryId))),
    locale
  );
  if (!info) return null;

  return languageChip(info);
}

/** Marks a row this plugin had to make, because Stash drew none */
const POPOVER_ROW_CLASS = "manga-tools-popovers";

/** The mark's key in the row's children, stable across re-renders */
const MARK_KEY = "manga-tools-mark";

/** The manga icon at the end of a card's popover row */
function MangaPopoverMark() {
  useI18nLocale();
  return (
    // Wrapped because the row is a Bootstrap `.btn-group`: a direct `.btn`
    // child gets `flex: 1 1 auto` and stretches across the rest of the card.
    // Stash's own buttons sit inside anchors or wrapper divs for the same reason.
    <span className="manga-tools-popover-slot">
      <button
        type="button"
        className="minimal btn btn-primary manga-tools-mark"
        title={t("mangaTools.manga.marked")}
      >
        <MangaIcon />
      </button>
    </span>
  );
}

/** The class names of a React element's className prop, if it has one */
function classNamesOf(element: ReactElement): string[] {
  const className = (element.props as { className?: unknown }).className;
  return typeof className === "string" ? className.split(/\s+/) : [];
}

/**
 * Appends the mark to the first `.card-popovers` element in the result tree.
 *
 * A Stash result is a fragment around a `<hr />` and a `ButtonGroup`; cloning
 * that group keeps the mark a React child of the row Stash renders, in the same
 * place the old portal slot occupied but without the document lookup or layout
 * effect. Returns null when the result has no row to add to.
 */
function injectMark(node: ReactNode, mark: ReactElement): ReactNode | null {
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) {
      const next = injectMark(node[i], mark);
      if (next !== null) {
        const copy = node.slice();
        copy[i] = next;
        return copy;
      }
    }
    return null;
  }

  if (!React.isValidElement(node)) return null;

  const props = node.props as { children?: ReactNode };
  if (classNamesOf(node).includes("card-popovers")) {
    return React.cloneElement(
      node,
      {},
      ...React.Children.toArray(props.children),
      mark
    );
  }

  if (props.children === undefined) return null;
  const next = injectMark(props.children, mark);
  if (next === null) return null;
  return React.cloneElement(node, {}, next);
}

/**
 * Adds the mark to Stash's popover row, or draws a row for a card whose
 * popovers are empty.
 *
 * When Stash's card row has no image count, no tags, no performers, no scenes
 * and no organized mark, it returns nothing at all; a row is then made with the
 * classes Stash uses, so it is indistinguishable from the real thing — because
 * there is no real thing to be distinguished from.
 */
export function withMangaPopoverMark(
  result: ReactNode,
  galleryId: string
): ReactNode {
  if (!settings.coverIcon || !storedIsManga(galleryId)) return result;

  const mark = <MangaPopoverMark key={MARK_KEY} />;
  const next = injectMark(result, mark);
  if (next !== null) return next;

  return (
    <>
      {result}
      <div
        role="group"
        className={"btn-group card-popovers " + POPOVER_ROW_CLASS}
      >
        {mark}
      </div>
    </>
  );
}
