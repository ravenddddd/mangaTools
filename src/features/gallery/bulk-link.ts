/** The bulk dialog's selection capture, mutation link and pending-field merge. */
import { requirePluginApi } from "@/core/plugin-api";
import {
  censorshipOf,
  emit,
  isGalleryContext,
  pickLanguage,
  refreshAfterWrite,
  stashClient,
  store,
} from "@/core/store";
import {
  CENSORSHIP_FIELD_NAME,
  FIELD_NAME,
  MANGA_FIELD_NAME,
  MANGA_VALUE,
  ORIGINAL_FIELD_NAME,
  ORIGINAL_VALUE,
  TRANSLATION_GROUP_FIELD_NAME,
  allFieldsToClear,
  fieldsToClear,
  isManga,
  isRaw,
  sameTranslationGroup,
  translationGroupOf,
} from "@/core/fields";
import { isNoLanguage, normalize } from "@/core/languages";
import type { MangaToolsApolloOperation } from "@/core/plugin-api";
import { bulkState, resetBulkPending } from "./bulk-state";

const PluginApi = requirePluginApi();

/**
 * Records which galleries are selected.
 *
 * The bulk dialog does not hand its selection to anything a plugin can patch,
 * so it is read from GalleryList instead — the one patchable component that
 * receives `selectedIds`, and the parent of all three display modes, so grid,
 * list and wall are all covered by this single hook.
 *
 * Deliberately does **not** emit(): this runs during GalleryList's render, and
 * notifying subscribers there would set state on a component while a different
 * one is rendering. Nothing needs it either — the selection cannot change while
 * the modal is open.
 */
export function captureSelection(selectedIds: unknown): void {
  const next: string[] = [];
  if (
    selectedIds &&
    typeof (selectedIds as { forEach?: unknown }).forEach === "function"
  ) {
    (selectedIds as Set<string>).forEach((id) => {
      next.push(String(id));
    });
  }

  const unchanged =
    next.length === bulkState.selectedIds.length &&
    next.every((id, i) => id === bulkState.selectedIds[i]);

  if (!unchanged) bulkState.selectedIds = next;
}

/**
 * The language every selected gallery shares, or null when they differ (or when
 * none of them carries one).
 *
 * Mirrors getAggregateStudioId in Stash's utils/bulkUpdate.ts — comparing the
 * whole selection and falling back to "nothing in common" is what makes the
 * studio field show a value only when every selected item agrees. The languages
 * come from the plugin's own store rather than from the dialog, because the
 * dialog is the one thing that cannot be read.
 */
export function selectedLanguageAggregate(): string | null {
  if (!bulkState.selectedIds.length) return null;

  const firstRaw = pickLanguage(store?.get(bulkState.selectedIds[0]));
  const first = normalize(firstRaw);
  for (let i = 1; i < bulkState.selectedIds.length; i++) {
    const raw = pickLanguage(store?.get(bulkState.selectedIds[i]));
    if (raw === firstRaw) continue;
    if (normalize(raw) !== first) return null;
  }

  return first || null;
}

/**
 * The censorship every selected gallery shares, or null when they differ (or
 * when none of them carries one). The counterpart of selectedLanguageAggregate
 * above, which this plugin's own three-valued field needs just as much as the
 * language field does.
 */
export function selectedCensorshipAggregate(): string | null {
  if (!bulkState.selectedIds.length) return null;

  const first = censorshipOf(store?.get(bulkState.selectedIds[0]));
  for (let i = 1; i < bulkState.selectedIds.length; i++) {
    if (censorshipOf(store?.get(bulkState.selectedIds[i])) !== first)
      return null;
  }

  return first || null;
}

/**
 * The translation group every selected gallery shares, or null when they differ
 * (or when none of them carries one).
 *
 * Compared with `sameTranslationGroup` rather than by string equality, because
 * these values are typed: two galleries reading `Lily` and `lily` are one group,
 * and a menu prefilled from one of them is not a disagreement.
 */
export function selectedGroupAggregate(): string | null {
  if (!bulkState.selectedIds.length) return null;

  const first = translationGroupOf(store?.get(bulkState.selectedIds[0]));
  for (let i = 1; i < bulkState.selectedIds.length; i++) {
    const name = translationGroupOf(store?.get(bulkState.selectedIds[i]));
    if (!sameTranslationGroup(name, first)) return null;
  }

  return first || null;
}

/**
 * Whether every selected gallery is raw, none of them is, or the two are mixed —
 * the same three states the manga mark has, for the other field that is a claim
 * about a whole selection rather than a value to type into.
 *
 * A gallery with no answer at all reads as "not raw", which is what the field
 * means when it is absent everywhere else in the plugin.
 */
export function selectedOriginalAggregate(): "all" | "none" | "mixed" {
  if (!bulkState.selectedIds.length) return "none";

  let anyRaw = false;
  let anyOther = false;
  for (let i = 0; i < bulkState.selectedIds.length; i++) {
    if (isRaw(store?.get(bulkState.selectedIds[i]))) anyRaw = true;
    else anyOther = true;
    if (anyRaw && anyOther) return "mixed";
  }

  return anyRaw ? "all" : "none";
}

/**
 * Whether every selected gallery is manga, none of them is, or the two are
 * mixed. The three states the manga mark's checkbox has to express — a checkbox
 * can be checked, unchecked, or indeterminate, and which of those it shows is
 * exactly this.
 */
export function selectedMangaAggregate(): "all" | "none" | "mixed" {
  if (!bulkState.selectedIds.length) return "none";

  let anyManga = false;
  let anyOther = false;
  for (let i = 0; i < bulkState.selectedIds.length; i++) {
    if (isManga(store?.get(bulkState.selectedIds[i]))) anyManga = true;
    else anyOther = true;
    if (anyManga && anyOther) return "mixed";
  }

  return anyManga ? "all" : "none";
}

/**
 * Is this operation Stash's gallery bulk update?
 *
 * Matched on the **root field name from the schema** (`bulkGalleryUpdate`,
 * graphql/schema/schema.graphql) rather than on the operation name codegen
 * happens to give it, and not on the shape of the variables either: the scene
 * and image bulk updates also take an `ids` array, and writing a language onto
 * scenes is not this plugin's business.
 */
function isGalleryBulkUpdate(query: unknown): boolean {
  const defs = query
    ? (query as { definitions?: unknown[] }).definitions
    : null;
  if (!defs?.length) return false;

  return defs.some((raw) => {
    const op = raw as {
      kind?: string;
      selectionSet?: { selections?: Array<{ name?: { value?: string } }> };
    };
    if (op?.kind !== "OperationDefinition") return false;
    return !!op.selectionSet?.selections?.some(
      (selection) => selection?.name?.value === "bulkGalleryUpdate"
    );
  });
}

/**
 * The keys an unmark removes, across everything the dialog has selected.
 *
 * **The same function the single-gallery unmark uses** — `fieldsToClear` — so that
 * "unmark" means one thing wherever it is asked for. That is not a tidying: this path
 * used to carry its own hand-written list of canonical names, and the list was wrong in
 * two ways a list cannot help being wrong. It did not consult `deleteOnUnmark`, so the
 * dialog destroyed values the setting had promised to keep; and being canonical it could
 * not remove a key that had drifted in case, which is the very thing `fieldsToClear`
 * exists to get right (a gallery would keep showing a language it was supposed to have
 * forgotten). It also fell behind: the third and fourth fields were never added to it.
 *
 * A union rather than any one gallery's answer, because one mutation covers N galleries
 * and names one key list. Removing a key a gallery does not carry is a no-op on the
 * server, which is what makes a single list safe for all of them. Asking the store for a
 * gallery it does not hold is the ordinary case, not a gap: the store is a gate rather
 * than a cache (see storedIsManga), and a gallery missing from it is one this plugin does
 * not consider manga — `fieldsToClear` answers for that case with the canonical mark,
 * which is exactly what should go.
 */
function bulkUnmarkKeys(): string[] {
  if (store === null) return allFieldsToClear();

  const keys: string[] = [];
  const seen = new Set<string>();

  for (const id of bulkState.selectedIds) {
    for (const key of fieldsToClear(store.get(id))) {
      if (seen.has(key)) continue;
      seen.add(key);
      keys.push(key);
    }
  }

  return keys.length ? keys : [MANGA_FIELD_NAME];
}

/**
 * Merges the pending fields into a bulk gallery update, in place.
 *
 * CustomFieldsInput is what makes this safe: `partial` updates just the named
 * keys, so the rest of every gallery's custom fields is left alone, and `remove`
 * deletes only the named keys. Both may appear at once — the two pendings that
 * can coexist are a "set" on one field and a "remove" on another, which the
 * schema allows in a single input.
 *
 * Nothing is merged when the user has not touched any field — a bulk edit of
 * photographers must go out exactly as Stash built it. `bulkManga` is the one
 * pending the others defer to: unmarking clears every field this plugin owns, so
 * when it is set the other two are ignored entirely; and only "mark" writes the
 * manga field itself, since a selection that is already all-manga must not be
 * rewritten.
 *
 * @returns true when the operation was modified
 */
function applyPendingFields(operation: MangaToolsApolloOperation): boolean {
  const partial: { [name: string]: string } = {};
  const remove: string[] = [];

  if (bulkState.manga === "unmark") {
    remove.push(...bulkUnmarkKeys());
  } else {
    if (bulkState.manga === "mark") partial[MANGA_FIELD_NAME] = MANGA_VALUE;

    if (bulkState.language?.kind === "set")
      partial[FIELD_NAME] = bulkState.language.value;
    else if (bulkState.language?.kind === "remove") remove.push(FIELD_NAME);

    if (bulkState.censorship?.kind === "set")
      partial[CENSORSHIP_FIELD_NAME] = bulkState.censorship.value;
    else if (bulkState.censorship?.kind === "remove")
      remove.push(CENSORSHIP_FIELD_NAME);

    if (bulkState.group?.kind === "set")
      partial[TRANSLATION_GROUP_FIELD_NAME] = bulkState.group.value;
    else if (bulkState.group?.kind === "remove")
      remove.push(TRANSLATION_GROUP_FIELD_NAME);

    if (bulkState.original === "raw")
      partial[ORIGINAL_FIELD_NAME] = ORIGINAL_VALUE;
    else if (bulkState.original === "notRaw") remove.push(ORIGINAL_FIELD_NAME);

    // **"No language" has the last word**, and it is said after every other row has
    // had its turn: a work with no language of its own was not translated, so it is
    // the original and any group goes. Including one typed in this same dialog —
    // which of the two answers wins is the reader's call, and this is the one they
    // made by choosing the value. The key is taken out of `partial` as well as named
    // in `remove`, or the two would say opposite things about one key in one write.
    if (
      bulkState.language?.kind === "set" &&
      isNoLanguage(bulkState.language.value)
    ) {
      partial[ORIGINAL_FIELD_NAME] = ORIGINAL_VALUE;
      delete partial[TRANSLATION_GROUP_FIELD_NAME];

      // **Both keys are taken out of `remove` before either is said again**, in case a
      // row above named them: a pending "not raw" would otherwise leave the original in
      // `partial` and in `remove` at once, which is one write saying "set this" and
      // "clear this" about one key. The language row and the raw row both write these
      // two, and this is the one place that has the last word over both.
      [ORIGINAL_FIELD_NAME, TRANSLATION_GROUP_FIELD_NAME].forEach((name) => {
        const at = remove.indexOf(name);
        if (at !== -1) remove.splice(at, 1);
      });
      remove.push(TRANSLATION_GROUP_FIELD_NAME);
    }
  }

  if (!Object.keys(partial).length && !remove.length) return false;

  // The route is checked here as well as by the row's mount, so "these fields
  // are only ever written on a gallery page" is a stated constraint rather than
  // a consequence of where the row happens to render.
  if (!isGalleryContext()) return false;

  if (!isGalleryBulkUpdate(operation.query)) return false;

  const input = operation.variables
    ? (operation.variables.input as { ids?: unknown } | undefined)
    : undefined;
  if (!input || !Array.isArray(input.ids)) return false;

  const fields: { partial?: Record<string, string>; remove?: string[] } = {};
  if (Object.keys(partial).length) fields.partial = partial;
  if (remove.length) fields.remove = remove;

  operation.variables = Object.assign({}, operation.variables, {
    input: Object.assign({}, input, {
      custom_fields: Object.assign(
        {},
        (input as { custom_fields?: unknown }).custom_fields,
        fields
      ),
    }),
  });

  return true;
}

/**
 * Hooks Stash's Apollo link chain so the pending fields ride along with the
 * dialog's own Apply.
 *
 * Why a link rather than patching the dialog: the dialog builds its mutation
 * from private state, so the last point this plugin and the dialog are both
 * present is the outgoing GraphQL operation. `setLink` is Apollo's own API for
 * changing the chain after the client exists, and the existing chain is passed
 * through untouched, so nothing else about the client changes.
 *
 * Installed lazily, the first time the bulk row mounts, so a user who never
 * opens the bulk dialog never has their client touched at all.
 */
export function installBulkLink(): void {
  if (bulkState.linkInstalled) return;

  const Apollo = PluginApi.libraries.Apollo;
  const client = stashClient();
  if (!client) return;

  if (
    !Apollo?.ApolloLink ||
    typeof client.setLink !== "function" ||
    !client.link
  ) {
    console.error(
      "[mangaTools] ApolloLink/setLink unavailable — the manga fields cannot be set from the bulk edit dialog"
    );
    return;
  }

  // Replace the chain with ours in front of the existing one. setLink replaces
  // the whole chain, so the current link must be passed through explicitly.
  const previous = client.link;

  client.setLink(
    Apollo.ApolloLink.from([
      new Apollo.ApolloLink((operation, forward) => {
        if (!applyPendingFields(operation)) {
          return forward(operation);
        }

        console.info(
          "[mangaTools] bulk update: sending the manga fields with the dialog's own update"
        );

        // Cleared only once the update actually succeeded, so a failed Apply
        // can simply be retried with the row still filled in.
        return forward(operation).map((result) => {
          resetBulkPending();

          // The badges read the plugin's own store, which this update has just
          // invalidated. Without this the covers keep the old flag until the
          // next poll or navigation.
          refreshAfterWrite();
          emit();

          return result;
        });
      }),
      previous,
    ])
  );

  bulkState.linkInstalled = true;
}
