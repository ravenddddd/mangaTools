/** The bulk dialog's selection capture, mutation link and pending-field merge. */
import { requirePluginApi } from "@/core/plugin-api";
import {
  censorshipOf,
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
import { forgetPendingFields } from "@/core/pending-fields";
import type { MangaToolsApolloOperation } from "@/core/plugin-api";
import {
  bulkFieldsActive,
  bulkState,
  notifyBulk,
  resetBulkPending,
} from "./bulk-state";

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
 * The keys an unmark removes, unioned across all selected galleries.
 *
 * Reuses `fieldsToClear` so single and bulk unmark agree on `deleteOnUnmark` and
 * case-variant spellings. When the store has not answered yet, all own fields are
 * cleared; a gallery missing from a filled store is not manga, so clearing just
 * the mark is expected and removing a key absent from a gallery is a no-op.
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
 * Merges pending fields into a bulk gallery update in place.
 *
 * `partial` and `remove` may both appear in one CustomFieldsInput. Nothing is
 * merged when no field was touched. Unmark ignores the other pending fields and
 * clears everything this plugin owns; only mark writes the manga field itself.
 *
 * @returns the field names and gallery ids written, or null when unmodified
 */
function applyPendingFields(
  operation: MangaToolsApolloOperation
): { names: string[]; ids: string[] } | null {
  const partial: { [name: string]: string } = {};
  const remove: string[] = [];

  if (bulkState.manga === "unmark") {
    remove.push(...bulkUnmarkKeys());
  } else if (bulkFieldsActive(selectedMangaAggregate())) {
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

    // "No language" wins over every other row: it forces original and removes
    // the group, clearing conflicting `partial` and `remove` entries first so one
    // write never both sets and removes the same key.
    if (
      bulkState.language?.kind === "set" &&
      isNoLanguage(bulkState.language.value)
    ) {
      partial[ORIGINAL_FIELD_NAME] = ORIGINAL_VALUE;
      delete partial[TRANSLATION_GROUP_FIELD_NAME];

      [ORIGINAL_FIELD_NAME, TRANSLATION_GROUP_FIELD_NAME].forEach((name) => {
        const at = remove.indexOf(name);
        if (at !== -1) remove.splice(at, 1);
      });
      remove.push(TRANSLATION_GROUP_FIELD_NAME);
    }
  }

  const partialNames = Object.keys(partial);
  if (!partialNames.length && !remove.length) return null;

  const input = operation.variables
    ? (operation.variables.input as { ids?: unknown } | undefined)
    : undefined;
  if (!input || !Array.isArray(input.ids)) return null;

  const fields: { partial?: Record<string, string>; remove?: string[] } = {};
  if (partialNames.length) fields.partial = partial;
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

  return {
    names: [...partialNames, ...remove],
    ids: input.ids.map(String),
  };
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
        const galleryBulk =
          isGalleryContext() && isGalleryBulkUpdate(operation.query);
        if (!galleryBulk) return forward(operation);

        const applied = applyPendingFields(operation);
        if (applied) {
          console.info(
            "[mangaTools] bulk update: sending the manga fields with the dialog's own update"
          );
        }

        bulkState.applying = true;
        notifyBulk();

        let settled = false;
        const settle = (succeeded: boolean) => {
          if (settled) return false;
          settled = true;
          if (succeeded && applied) {
            applied.ids.forEach((id) => {
              forgetPendingFields(id, applied.names);
            });
            resetBulkPending();
            refreshAfterWrite();
          }
          bulkState.applying = false;
          notifyBulk();
          return true;
        };
        const succeed = (result: unknown) => {
          const errors = (result as { errors?: unknown } | null)?.errors;
          settle(!Array.isArray(errors) || errors.length === 0);
          return result;
        };

        const stream = forward(operation);
        const Observable = Apollo.Observable;
        const subscribe = stream.subscribe?.bind(stream);
        if (!Observable || !subscribe) {
          return stream.map((result) => succeed(result));
        }

        return new Observable((observer) => {
          const subscription = subscribe({
            next(result) {
              observer.next(succeed(result));
            },
            error(error) {
              settle(false);
              observer.error(error);
            },
            complete() {
              observer.complete();
            },
          });
          return () => subscription.unsubscribe();
        });
      }),
      previous,
    ])
  );

  bulkState.linkInstalled = true;
}
