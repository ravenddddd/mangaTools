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
 * share a scope share the one in-flight request, and it is forgotten when it
 * settles so a later open sees the library as it is then. A failed or
 * unavailable query leaves the candidates unrestricted rather than emptying the
 * list.
 */
import { NS } from "../../core/languages";
import { gqlDoc, requirePluginApi } from "../../core/plugin-api";
import { stashClient } from "../../core/store";
import { galleryFilterWithoutField } from "./filter-model";
import type {
  MangaToolsCustomFields,
  MangaToolsFilterModel,
} from "../../core/plugin-api";

const PluginApi = requirePluginApi();

// Must stay: the classic JSX transform compiles every element to
// React.createElement, which resolves to this binding.
const React = PluginApi.React;

export type CandidateFieldName =
  | "language"
  | "censorship"
  | "translationGroup"
  | "manga"
  | "original";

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

function fetchCandidates(
  scope: Record<string, unknown>,
  q: string
): Promise<CandidateGallery[] | null> {
  const key = JSON.stringify([q, scope]);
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
    .then((res) => {
      const data = res?.data as CandidatesPayload | undefined;
      if (!data?.findGalleries) return null;
      return data.findGalleries.galleries || [];
    })
    .catch((e) => {
      console.error("[mangaTools] failed to read filter candidates:", e);
      return null;
    })
    .finally(() => {
      inFlightCandidates.delete(key);
    });

  inFlightCandidates.set(key, request);
  return request;
}

/** The candidate field a stored custom-field key names, or null if none */
export function candidateFieldName(
  fieldKey: string
): CandidateFieldName | null {
  if (NS.ownField(fieldKey) === NS.MANGA_FIELD_NAME) return "manga";
  const name = NS.fieldNameOf(fieldKey);
  return name || null;
}

/** The values a field takes among the galleries a query returned */
export function candidateValues(
  name: CandidateFieldName,
  galleries: CandidateGallery[]
): Set<string> {
  const values = new Set<string>();
  for (const gallery of galleries) {
    const fields = gallery.custom_fields || {};
    if (name === "language") {
      const code = NS.normalize(NS.pickField(fields, NS.FIELD_NAME));
      if (code) values.add(code);
    } else if (name === "censorship") {
      const value = NS.normalizeCensorship(
        NS.pickField(fields, NS.CENSORSHIP_FIELD_NAME)
      );
      if (value) values.add(value);
    } else if (name === "translationGroup") {
      const group = NS.translationGroupOf(fields);
      if (group) values.add(group);
    } else {
      const key =
        name === "manga" ? NS.MANGA_FIELD_NAME : NS.ORIGINAL_FIELD_NAME;
      values.add(NS.pickField(fields, key) !== "" ? "marked" : "unmarked");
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
  const name = candidateFieldName(fieldKey);
  const searchTerm = filter?.searchTerm || "";
  const scope = React.useMemo(
    () => (active && name ? galleryFilterWithoutField(filter, fieldKey) : null),
    [active, fieldKey, name, filter]
  );
  const valuesState = React.useState<Set<string> | null>(null);
  const values = valuesState[0];
  const setValues = valuesState[1];

  React.useEffect(() => {
    if (!active || !name) return;
    if (!scope) {
      setValues(null);
      return;
    }

    let alive = true;
    fetchCandidates(scope, searchTerm).then((galleries) => {
      if (!alive) return;
      setValues(galleries ? candidateValues(name, galleries) : null);
    });
    return () => {
      alive = false;
    };
  }, [active, fieldKey, name, scope, searchTerm]);

  return values;
}
