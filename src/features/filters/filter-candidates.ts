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
import { React } from "@/ui/react";
import { gqlDoc } from "@/core/plugin-api";
import { censorshipOf, pickLanguage, stashClient } from "@/core/store";
import { galleryFilterWithoutField } from "./filter-model";
import { watchStore } from "@/core/store-bridge";
import {
  CENSORSHIP_FIELD_NAME,
  FIELD_NAME,
  MANGA_FIELD_NAME,
  ORIGINAL_FIELD_NAME,
  TRANSLATION_GROUP_FIELD_NAME,
  isManga,
  isOriginal,
  ownField,
  translationGroupOf,
} from "@/core/fields";
import { normalize } from "@/core/languages";
import type {
  MangaToolsCustomFields,
  MangaToolsFilterModel,
} from "@/core/plugin-api";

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
/** Bumped on invalidation so in-flight requests cannot repopulate the cache. */
let candidateEpoch = 0;

/** One answer identity shared by the cache and the hook. */
function candidateRequestKey(
  epoch: number,
  q: string,
  scope: Record<string, unknown>
): string {
  return JSON.stringify([epoch, q, scope]);
}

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
  candidateEpoch += 1;
  lastCandidateKey = "";
  lastCandidateRequest = null;
  inFlightCandidates.clear();
}

watchStore(forgetCandidateAnswers);

function fetchCandidates(
  scope: Record<string, unknown>,
  q: string
): Promise<CandidateGallery[] | null> {
  const epoch = candidateEpoch;
  const key = candidateRequestKey(epoch, q, scope);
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
        if (epoch !== candidateEpoch) return null;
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
    if (inFlightCandidates.get(key) === request) {
      inFlightCandidates.delete(key);
    }
    if (epoch !== candidateEpoch) return;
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
  const key = ownField(fieldKey);
  if (
    key === FIELD_NAME ||
    key === CENSORSHIP_FIELD_NAME ||
    key === TRANSLATION_GROUP_FIELD_NAME ||
    key === MANGA_FIELD_NAME ||
    key === ORIGINAL_FIELD_NAME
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
    if (key === FIELD_NAME) {
      const code = normalize(pickLanguage(fields));
      if (code) values.add(code);
    } else if (key === CENSORSHIP_FIELD_NAME) {
      const value = censorshipOf(fields);
      if (value) values.add(value);
    } else if (key === TRANSLATION_GROUP_FIELD_NAME) {
      const group = translationGroupOf(fields);
      if (group) values.add(group);
    } else {
      const present =
        key === MANGA_FIELD_NAME ? isManga(fields) : isOriginal(fields);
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
  const epochState = React.useState(candidateEpoch);
  const epoch = epochState[0];
  const setEpoch = epochState[1];
  React.useEffect(() => watchStore(() => setEpoch(candidateEpoch)), []);
  const queryKey =
    scope && key
      ? key + "|" + candidateRequestKey(epoch, searchTerm, scope)
      : "";
  const answerState = React.useState<{
    key: string;
    values: Set<string> | null;
  }>({ key: "", values: null });
  const answer = answerState[0];
  const setAnswer = answerState[1];

  React.useEffect(() => {
    if (!active || !key) return;
    const currentScope = scopeRef.current;
    if (!currentScope) {
      setAnswer({ key: "", values: null });
      return;
    }

    let alive = true;
    setAnswer({ key: queryKey, values: null });
    fetchCandidates(currentScope, searchTerm).then((galleries) => {
      if (!alive) return;
      setAnswer({
        key: queryKey,
        values: galleries ? candidateValues(key, galleries) : null,
      });
    });
    return () => {
      alive = false;
    };
  }, [active, key, queryKey]);

  return answer.key === queryKey ? answer.values : null;
}
