/**
 * Tag row helpers for the applied-filter list.
 *
 * List tags report the filter the list is applied to, unlike the dialog's row
 * (see dialog-tags.tsx). These helpers reword those tags for this plugin's
 * fields and intercept their remove buttons so only one condition is removed.
 *
 * @packageDocumentation
 */
import { React } from "@/ui/react";
import { requirePluginApi } from "@/core/plugin-api";
import { replaceSearch } from "@/core/location";
import { removeConditionQuery, adoptLanguageCriterion } from "./filter-query";
import { fieldTagLabels } from "./filter-labels";
import {
  TAG_SELECTOR,
  TAGGED_FIELDS,
  isTagOf,
  tagPosition,
  taggedFieldByKey,
  writeTagLabels,
} from "./filter-ui";
import type { MangaToolsFilterModel } from "@/core/plugin-api";

const PluginApi = requirePluginApi();

/**
 * The tags in the list's own row — that is, everything outside the dialog — that
 * a given predicate recognises.
 *
 * The dialog's row is excluded on purpose, because the two rows mean different
 * things: this one reports the filter the list is *applied* to, which is what the
 * labels this plugin builds describe, while the dialog's reports the dialog's
 * working copy, which may be ahead of it. See manageDialogFieldTags in
 * dialog-tags.tsx for that one.
 */
function listFieldTags(isField: (tag: Element) => boolean): Element[] {
  const all = document.querySelectorAll(TAG_SELECTOR);
  const ours: Element[] = [];

  for (let i = 0; i < all.length; i++) {
    if (all[i].closest(".edit-filter-dialog")) continue;
    if (isField(all[i])) ours.push(all[i]);
  }

  return ours;
}

/** The tags in the list's own row that belong to one field */
function listTagsOf(name: string): Element[] {
  return listFieldTags((tag) => isTagOf(name, tag));
}

/**
 * Re-words the list's tags for a field, one label per tag in condition order as
 * computed by fieldTagLabels.
 *
 * Stash words custom-field tags from the criterion's getLabel with the raw field
 * name, and builds that row before this plugin mounts, so a getLabel override
 * cannot reach the existing tag (on a page load it is briefly Stash's wording).
 * Rewriting the DOM in a layout effect repairs it before paint. React leaves the
 * text alone while its own label is unchanged, and a changed label is repaired in
 * the same commit.
 *
 * @param fieldKey - The tagged field's key.
 * @param labels - The labels to write, one per tag in condition order.
 */
export function relabelListTags(fieldKey: string, labels: string[]): void {
  const field = taggedFieldByKey(fieldKey);
  if (!field) return;
  writeTagLabels(listTagsOf(field.name), labels, field.mark);
}

/** Re-words every field's tags in the list's row in one DOM scan
 *
 * @param filter - The applied filter model the labels are derived from.
 */
export function relabelAllListTags(filter: MangaToolsFilterModel): void {
  const buckets = new Map<string, Element[]>();
  const all = document.querySelectorAll(TAG_SELECTOR);

  for (let i = 0; i < all.length; i++) {
    const tag = all[i];
    if (tag.closest(".edit-filter-dialog")) continue;
    const field = TAGGED_FIELDS.find((entry) => isTagOf(entry.name, tag));
    if (!field) continue;
    const tags = buckets.get(field.name) ?? [];
    tags.push(tag);
    buckets.set(field.name, tags);
  }

  for (const field of TAGGED_FIELDS) {
    const tags = buckets.get(field.name);
    if (!tags?.length) continue;
    const labels = fieldTagLabels(filter, field.key);
    if (labels) writeTagLabels(tags, labels, field.mark);
  }
}

/**
 * Repairs Stash's filter criterion and list tags for every field, independent
 * of which sidebar sections are shown. Hidden fields still have tags and cards.
 *
 * @param props - The component props, carrying the applied filter model.
 * @returns Always null; the component renders nothing.
 */
export function FilterRepairs(props: { filter: MangaToolsFilterModel }) {
  React.useLayoutEffect(() => {
    adoptLanguageCriterion(props.filter);
    relabelAllListTags(props.filter);
  });
  return null;
}

/**
 * Keeps the list's tag row honest about the custom-fields criterion.
 *
 * All five fields share Stash's one custom-fields criterion, and Stash draws one
 * tag per condition — but its list toolbar's remove handler drops that criterion
 * by type, ignoring the click's condition index (unlike the dialog's own tag row,
 * which honours it). So pressing the ✗ on one of our tags removed every field's
 * condition at once: language and translation group went together.
 *
 * The click is caught in the document's capture phase — before Stash's React
 * handler at the root sees it — and the single condition is removed by replacing
 * the URL, the same route the sidebar's changes take. The dialog's row is left
 * alone: Stash there already removes by index.
 *
 * @param props - The component props, carrying the applied filter model.
 * @returns Always null; the component renders nothing.
 */
export function ListTagRemoval(props: { filter: MangaToolsFilterModel }) {
  const history = PluginApi.libraries.ReactRouterDOM.useHistory();
  const filterRef = React.useRef(props.filter);
  filterRef.current = props.filter;

  React.useEffect(() => {
    function onClick(event: Event) {
      const clicked = event.target as Element | null;
      if (!clicked || typeof clicked.closest !== "function") return;
      if (clicked.closest(".edit-filter-dialog")) return;

      const button = clicked.closest(TAG_SELECTOR + " button");
      if (!button) return;
      const tag = button.closest(TAG_SELECTOR);
      if (!tag) return;

      const position = tagPosition(tag, listTagsOf);
      if (!position) return;

      const search = removeConditionQuery(
        filterRef.current,
        position.key,
        position.index
      );
      if (search === null) return;

      event.preventDefault();
      event.stopPropagation();
      replaceSearch(history, search);
    }

    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
    };
  }, [history]);

  return null;
}
