/**
 * A minimal stand-in for Stash's ListFilterModel, shared by the list-capture tests.
 */

type FakeCriterion = {
  clone?: () => unknown;
  [key: string]: unknown;
};

export interface FakeFilterModelOptions {
  searchTerm?: string;
  criteria?: FakeCriterion[];
  currentPage?: number;
  itemsPerPage?: number;
  sortBy?: string;
  sortDirection?: string;
  randomSeed?: number;
  galleryId?: string;
}

const defaults: Required<FakeFilterModelOptions> = {
  searchTerm: "needle",
  criteria: [{ id: "tag" }],
  currentPage: 2,
  itemsPerPage: 40,
  sortBy: "title",
  sortDirection: "DESC",
  randomSeed: 4321,
  galleryId: "77",
};

function cloneCriteria(criteria: FakeCriterion[]): FakeCriterion[] {
  return criteria.map(
    (item) => (item.clone ? item.clone() : { ...item }) as FakeCriterion
  );
}

/** Builds a filter model lookalike with Stash's clone and query methods */
export function filterModel(overrides: FakeFilterModelOptions = {}) {
  const values = { ...defaults, ...overrides };
  return {
    ...values,
    clone(this: Required<FakeFilterModelOptions>) {
      return filterModel({
        ...values,
        currentPage: this.currentPage,
        itemsPerPage: this.itemsPerPage,
        criteria: cloneCriteria(this.criteria),
      });
    },
    makeFindFilter(this: Required<FakeFilterModelOptions>) {
      return {
        q: this.searchTerm,
        page: this.currentPage,
        per_page: this.itemsPerPage,
        sort: this.sortBy,
        direction: this.sortDirection,
      };
    },
    makeFilter() {
      return {
        galleries: { value: [values.galleryId], modifier: "INCLUDES" },
        tags: { value: ["9"], modifier: "INCLUDES" },
      };
    },
  };
}
