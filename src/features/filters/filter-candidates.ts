/**
 * Manga Tools — the sidebar's linked filter candidates.
 *
 * The sidebar offers each field's values from the galleries the current filter
 * actually matches, the way stashDiscoverLite's filter sections ask their
 * backend for candidates in the active criteria's scope. The section's own
 * condition is left out of that scope: choosing a language should narrow the
 * translation groups offered, but not the languages offered by the language
 * section itself.
 *
 * The query is one `findGalleries` over the current criteria with `per_page: -1`
 * and only `custom_fields` selected, no-cache because these are not this
 * plugin's store objects. A section asks only once it is opened; sections that
 * share a scope share the request and its last answer, which is dropped when
 * the store refreshes. The whole custom-fields map comes back because GraphQL
 * cannot project one key out of it — the cost is one scan of the matching
 * galleries, not one per render. A failed or unavailable query leaves the
 * candidates unrestricted rather than emptying the list.
 */
import { gqlDoc, requirePluginApi } from "../../core/plugin-api";
import { censorshipOf, pickLanguage, stashClient } from "../../core/store";
import { galleryFilterWithoutField } from "./filter-model";
import { watchStore } from "../../core/store-bridge";
import * as mtFields from "../../core/fields";
import * as mtLanguages from "../../core/languages";
import type {
  MangaToolsCustomFields,
  MangaToolsFilterModel,
} from "../../core/plugin-api";

const PluginApi = requirePluginApi();

// The hooks, through the plugin API's copy of React.
const React = PluginApi.React;

type CandidateGallery = { custom_fields?: MangaToolsCustomFields };

type CandidatesPayload = {
  findGalleries?: { galleries?: CandidateGallery[] };
};

/**
 * Requests in flight, so sections sharing a scope share the one query. Removed
 * as soon as it settles: a later open should see the library as it is now, not
 * an answer kept from before a write.
 */
const inFlightCandidates = new Map<
  string,
  Promise<CandidateGallery[] | null>
>();
/**
 * The last settled answer, so two sections opened one after another with the
 * same scope do not scan the library twice. One scope only: opening a section
 * under a different filter drops it, and a store refresh — which follows this
 * plugin's own writes — invalidates it.
 */
let lastCandidateKey = "";
let lastCandidateRequest: Promise<CandidateGallery[] | null> | null = null;
let candidateQuery: unknown = null;

function getCandidateQuery(): unknown {
  if (candidateQuery) return candidateQuery;
  candidateQuery = gqlDoc(
    [
      "query MangaToolsFilterCandidates($gallery_filter: GalleryFilterType, $q: String) {",
      "  findGalleries(",
      "    gallery_filter: $gallery_filter",
      "    filter: { per_page: -1, q: $q }",
      "  ) {",
      "    galleries { custom_fields }",
      "  }",
      "}",
    ].join("\n"),
    "build the filter candidates query"
  );
  return candidateQuery;
}

/** Drops both the in-flight and the settled answer, for a changed library */
export function forgetCandidateAnswers(): void {
  lastCandidateKey = "";
  lastCandidateRequest = null;
  inFlightCandidates.clear();
}

watchStore(forgetCandidateAnswers);

function fetchCandidates(
  scope: Record<string, unknown>,
  q: string
): Promise<CandidateGallery[] | null> {
  const key = JSON.stringify([q, scope]);
  if (lastCandidateRequest && lastCandidateKey === key) {
    return lastCandidateRequest;
  }
  const pending = inFlightCandidates.get(key);
  if (pending) return pending;

  const query = getCandidateQuery();
  const client = stashClient();
  if (!query || !client) return Promise.resolve(null);

  const request = client
    .query({
      query,
      variables: { gallery_filter: scope, q },
      fetchPolicy: "no-cache",
    })
    .then(
      (res) => {
        const data = res?.data as CandidatesPayload | undefined;
        if (!data?.findGalleries) return null;
        return data.findGalleries.galleries || [];
      },
      (e) => {
        console.error("[mangaTools] failed to read filter candidates:", e);
        return null;
      }
    );

  inFlightCandidates.set(key, request);
  request.then((galleries) => {
    inFlightCandidates.delete(key);
    if (!galleries) {
      if (lastCandidateKey === key) {
        lastCandidateKey = "";
        lastCandidateRequest = null;
      }
      return;
    }
    lastCandidateKey = key;
    lastCandidateRequest = request;
  });
  return request;
}

/** The canonical key of a field the sidebar draws, or "" for any other */
function candidateKey(fieldKey: string): string {
  const key = mtFields.ownField(fieldKey);
  if (
    key === mtFields.FIELD_NAME ||
    key === mtFields.CENSORSHIP_FIELD_NAME ||
    key === mtFields.TRANSLATION_GROUP_FIELD_NAME ||
    key === mtFields.MANGA_FIELD_NAME ||
    key === mtFields.ORIGINAL_FIELD_NAME
  ) {
    return key;
  }
  return "";
}

/** The values a field takes among the galleries a query returned */
export function candidateValues(
  fieldKey: string,
  galleries: CandidateGallery[]
): Set<string> {
  const key = candidateKey(fieldKey);
  const values = new Set<string>();
  if (!key) return values;

  for (const gallery of galleries) {
    const fields = gallery.custom_fields;
    if (key === mtFields.FIELD_NAME) {
      const code = mtLanguages.normalize(pickLanguage(fields));
      if (code) values.add(code);
    } else if (key === mtFields.CENSORSHIP_FIELD_NAME) {
      const value = censorshipOf(fields);
      if (value) values.add(value);
    } else if (key === mtFields.TRANSLATION_GROUP_FIELD_NAME) {
      const group = mtFields.translationGroupOf(fields);
      if (group) values.add(group);
    } else {
      const present =
        key === mtFields.MANGA_FIELD_NAME
          ? mtFields.isManga(fields)
          : mtFields.isOriginal(fields);
      values.add(present ? "marked" : "unmarked");
      if (values.size === 2) break;
    }
  }
  return values;
}

/**
 * The values the section may offer, or null while unknown/unavailable.
 *
 * `active` is the section's open state: a closed section asks nothing, as
 * stashDiscoverLite's pickers skip their query until opened. The result stays
 * null until a query answers, so options are unrestricted for that first paint
 * and for a Stash that cannot answer.
 */
export function useFieldCandidates(
  filter: MangaToolsFilterModel,
  fieldKey: string,
  active: boolean
): Set<string> | null {
  const key = candidateKey(fieldKey);
  const searchTerm = filter.searchTerm || "";
  const scope = React.useMemo(
    () => (active && key ? galleryFilterWithoutField(filter, key) : null),
    [active, key, filter]
  );
  const scopeRef = React.useRef(scope);
  scopeRef.current = scope;
  // The query depends on the scope's contents, not the filter object: a page,
  // sort or display-mode change clones the model but asks the same question.
  const scopeKey = scope ? JSON.stringify([searchTerm, scope]) : "";
  const [values, setValues] = React.useState<Set<string> | null>(null);

  React.useEffect(() => {
    if (!active || !key) return;
    const currentScope = scopeRef.current;
    if (!currentScope || !scopeKey) {
      setValues(null);
      return;
    }

    let alive = true;
    fetchCandidates(currentScope, searchTerm).then((galleries) => {
      if (!alive) return;
      setValues(galleries ? candidateValues(key, galleries) : null);
    });
    return () => {
      alive = false;
    };
  }, [active, key, scopeKey, searchTerm]);

  return values;
}
