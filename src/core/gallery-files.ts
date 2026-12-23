/**
 * A gallery's physical files — the list a gallery is read by when "physical pages"
 * is on.
 *
 * **Stash deduplicates content.** The same bytes at two paths are one Image with two
 * files (`images_files`, exactly one of them `primary`), and a gallery's image list
 * is `SELECT DISTINCT images.id`. So a page that appears four times in one archive is
 * listed once, and the other three occurrences have no place in that list. This
 * module asks the other question — *which files are in this gallery* — and each file
 * is one occurrence, with its own id and path.
 *
 * The scope is the association the scanner itself uses (`pkg/image/scan.go`,
 * `getOrCreateFolderBasedGallery` / `getOrCreateZipBasedGallery`):
 *
 *   - a folder gallery holds the files whose **parent folder** is the gallery's folder
 *   - a zip gallery holds the files whose **zip file** is the gallery's zip file
 *
 * Both are exposed on `Gallery` (`folder`, `files`), and the file filters take the
 * same ids. A gallery with neither (a manually created one) has no physical list, and
 * the caller keeps the deduped one.
 *
 * **Order matches Stash's path sort.** Entries are sorted by basename with
 * `Intl.Collator` (`numeric`, case-insensitive), matching `NATURAL_CI` within
 * one folder or zip.
 *
 * Module level, like languages.ts: both halves need this and neither may import the
 * other. See store.ts for the down-never-sideways rule.
 *
 * @packageDocumentation
 */
import { gqlDoc, requirePluginApi } from "./plugin-api";

/** Which association makes a file part of a gallery — see the note above. */
export interface GalleryFileScope {
  /** The gallery's folder id when it is a folder gallery, otherwise null */
  folderId: string | null;
  /** The gallery's zip file id when it is a zip gallery, otherwise null */
  zipFileId: string | null;
}

/** One physical file in a gallery, with the image it belongs to. */
export interface GalleryFileEntry {
  /** The file id — unique per occurrence, and the page identity in this mode. */
  fileId: string;
  /** The deduplicated Image this file belongs to. */
  imageId: string;
  /** The file's full path, as Stash holds it. */
  path: string;
  /** The file's name, which is what a page with no title is called. */
  basename: string;
  /** The file's pixel width */
  width: number;
  /** The file's pixel height */
  height: number;
  /** The image's title, or "" — the page's own name when it has one. */
  title: string;
  /** Stash's image URL, query and all. Its bytes are the same for every occurrence. */
  imageUrl: string;
  /** The image's thumbnail and preview URLs, for the grid. */
  thumbnail: string;
  /** The image's preview URL, for the grid */
  preview: string;
  /** The id of the folder holding the file, or null when it is inside a zip */
  parentFolderId: string | null;
  /** The id of the zip file holding the file, or null when it is in a folder */
  zipFileId: string | null;
  /**
   * The image as the grid's own fragment wants it, when that was asked for.
   *
   * A clone of this object, with the id and file replaced, is what the grid's
   * cards render: the card draws tags, performers, the date and the popovers, and
   * losing them because the row is a file occurrence would be a visible
   * regression. Absent in the reader's plain query.
   */
  image?: Record<string, unknown>;
}

/** Query for a gallery's physical folder and zip file scope. */
export const GALLERY_SCOPE_QUERY_TEXT = [
  "query MangaToolsGalleryScope($id: ID!) {",
  "  findGallery(id: $id) {",
  "    id",
  "    folder {",
  "      id",
  "    }",
  "    files {",
  "      id",
  "    }",
  "  }",
  "}",
].join("\n");

/**
 * The image selection the grid's cards need, when the caller wants it.
 *
 * The same shape Stash's own list asks for, and the same reason: the card draws
 * tags, performers, the gallery popover, the studio overlay and the date, and a
 * card built from an id and a path alone would quietly lose all of it. Only the
 * grid asks for this — the reader needs a title and a URL — so the plain query
 * below keeps the cheap selection.
 */
const IMAGE_SLIM_FIELDS = [
  "          id",
  "          title",
  "          code",
  "          date",
  "          urls",
  "          details",
  "          photographer",
  "          rating100",
  "          organized",
  "          o_counter",
  "          paths {",
  "            thumbnail",
  "            preview",
  "            image",
  "          }",
  "          galleries {",
  "            id",
  "            title",
  "            folder {",
  "              path",
  "            }",
  "          }",
  "          studio {",
  "            id",
  "            name",
  "            image_path",
  "          }",
  "          tags {",
  "            id",
  "            name",
  "          }",
  "          performers {",
  "            id",
  "            name",
  "            gender",
  "            favorite",
  "            image_path",
  "          }",
  "          visual_files {",
  "            __typename",
  "            ... on ImageFile {",
  "              id",
  "              path",
  "              width",
  "              height",
  "              parent_folder {",
  "                id",
  "              }",
  "              zip_file {",
  "                id",
  "              }",
  "            }",
  "            ... on VideoFile {",
  "              id",
  "              path",
  "            }",
  "          }",
];

/**
 * The reader's selection: the page needs a name, a URL and the files.
 *
 * `visual_files` is the whole point — an image's occurrences live there — and the
 * file id, folder and zip are what map one to this gallery.
 */
const LIGHT_IMAGE_FIELDS = [
  "          id",
  "          title",
  "          paths {",
  "            image",
  "            thumbnail",
  "            preview",
  "          }",
  "          visual_files {",
  "            __typename",
  "            ... on ImageFile {",
  "              id",
  "              path",
  "              width",
  "              height",
  "              parent_folder {",
  "                id",
  "              }",
  "              zip_file {",
  "                id",
  "              }",
  "            }",
  "            ... on VideoFile {",
  "              id",
  "              path",
  "            }",
  "          }",
];

function imagesQueryText(withImages: boolean): string {
  return [
    "query MangaToolsGalleryFiles($galleryId: ID!, $perPage: Int!) {",
    "  findImages(",
    "    image_filter: { galleries: { value: [$galleryId], modifier: INCLUDES } }",
    "    filter: { per_page: $perPage }",
    "  ) {",
    "    images {",
    ...(withImages ? IMAGE_SLIM_FIELDS : LIGHT_IMAGE_FIELDS),
    "    }",
    "  }",
    "}",
  ].join("\n");
}

/**
 * The gallery's images with their files.
 *
 * **Not `findFiles`.** The first version asked `findFiles` for the files and read
 * `ImageFile.images` to get back to the image — and the Stash this plugin runs
 * against does not have that field, so the whole query was rejected and the grid
 * silently kept its deduplicated list. `Image.visual_files` is the direction the
 * schema does support, and it carries each file's folder and zip, which is
 * everything the scope test needs.
 */
export const GALLERY_FILES_QUERY_TEXT = imagesQueryText(false);

/** The same, with the grid's card fields on each image. */
export const GALLERY_FILES_WITH_IMAGES_QUERY_TEXT = imagesQueryText(true);

/** Card metadata for one physical page's images, fetched by their ids. */
export const IMAGE_CARDS_QUERY_TEXT = [
  "query MangaToolsImageCards($ids: [ID!]!) {",
  "  findImages(ids: $ids, filter: { per_page: -1 }) {",
  "    images {",
  ...IMAGE_SLIM_FIELDS,
  "    }",
  "  }",
  "}",
].join("\n");

/** Query for the number of files in a gallery's scope. */
export const GALLERY_FILE_COUNT_QUERY_TEXT = [
  "query MangaToolsGalleryFileCount($fileFilter: FileFilterType) {",
  "  findFiles(file_filter: $fileFilter, filter: { per_page: 1 }) {",
  "    count",
  "  }",
  "}",
].join("\n");

let scopeQuery: unknown = null;
let filesQuery: unknown = null;
let filesWithImagesQuery: unknown = null;
let imageCardsQuery: unknown = null;
let countQueryDoc: unknown = null;

/**
 * The folder or zip a gallery's physical membership is built from.
 *
 * @param gallery - The gallery's folder and files, as the scope query returns them.
 * @returns The folder and zip file ids that form the gallery's scope.
 */
export function galleryScopeOf(
  gallery:
    | {
        folder?: { id?: string | number } | null;
        files?: { id?: string | number }[] | null;
      }
    | null
    | undefined
): GalleryFileScope {
  return {
    folderId: gallery?.folder?.id ? String(gallery.folder.id) : null,
    zipFileId: gallery?.files?.[0]?.id ? String(gallery.files[0].id) : null,
  };
}

/**
 * The folder or zip file a gallery's membership is built from, or null when it has
 * neither (and so no physical list).
 *
 * @param galleryId - The gallery whose scope is read.
 * @returns The gallery's scope, or null when it has none or the query is unavailable.
 */
export async function fetchGalleryScope(
  galleryId: string
): Promise<GalleryFileScope | null> {
  if (!scopeQuery) {
    scopeQuery = gqlDoc(GALLERY_SCOPE_QUERY_TEXT);
  }
  const query = scopeQuery;
  if (!query) return null;

  const data = (await requirePluginApi()
    .utils.StashService.getClient()
    // no-cache, as every query outside the tools half's store: this is read once
    // per opening and nothing else in the page wants it in Apollo's cache.
    .query({
      query,
      variables: { id: galleryId },
      fetchPolicy: "no-cache",
    })
    .then((res) => res?.data)) as
    | {
        findGallery?: {
          folder?: { id?: string | number } | null;
          files?: { id?: string | number }[];
        } | null;
      }
    | undefined;

  const gallery = data?.findGallery;
  return gallery ? galleryScopeOf(gallery) : null;
}

/** The files of a gallery, in the gallery's own path order. */
export interface GalleryFileList {
  /** The physical files in the gallery's scope, in path order */
  files: GalleryFileEntry[];
  /**
   * The physical pages — `files.length`.
   *
   * Video files are not pages (a page is a file of an Image), and revalidation
   * counts the same gallery-filtered image files, so its count agrees with this
   * one for a stable gallery.
   */
  total: number;
}

/**
 * A gallery's image-file occurrences, in Stash's own path order.
 *
 * Expands `Image.visual_files` and keeps files whose parent folder or zip
 * matches the gallery's scope (the scanner's own rule). Sorted by basename with
 * `Intl.Collator` (`numeric`), matching `NATURAL_CI` within one folder or zip.
 *
 * @param galleryId - The gallery whose images are read.
 * @param withImages - Whether to include the grid's card fields on each image.
 * @returns The gallery's image-file occurrences in path order.
 */
export async function fetchGalleryEntries(
  galleryId: string,
  withImages = false
): Promise<GalleryFileEntry[]> {
  if (withImages && !filesWithImagesQuery) {
    filesWithImagesQuery = gqlDoc(GALLERY_FILES_WITH_IMAGES_QUERY_TEXT);
  }
  if (!withImages && !filesQuery) {
    filesQuery = gqlDoc(GALLERY_FILES_QUERY_TEXT);
  }
  const query = withImages ? filesWithImagesQuery : filesQuery;
  if (!query) return [];

  const data = (await requirePluginApi()
    .utils.StashService.getClient()
    .query({
      query,
      variables: { galleryId, perPage: -1 },
      fetchPolicy: "no-cache",
    })
    .then((res) => res?.data)) as
    | {
        findImages?: {
          images?: Array<{
            id?: string | number;
            title?: string | null;
            paths?: {
              image?: string;
              thumbnail?: string;
              preview?: string;
            } | null;
            visual_files?: Array<{
              __typename?: string;
              id?: string | number;
              path?: string;
              width?: number;
              height?: number;
              parent_folder?: { id?: string | number } | null;
              zip_file?: { id?: string | number } | null;
            }>;
          }>;
        };
      }
    | undefined;

  const entries: GalleryFileEntry[] = [];

  for (const image of data?.findImages?.images || []) {
    const imageId = image.id ? String(image.id) : "";
    if (!imageId) continue;

    for (const file of image.visual_files || []) {
      if (file.__typename !== "ImageFile") continue;

      const parentFolderId = file.parent_folder?.id
        ? String(file.parent_folder.id)
        : null;
      const zipFileId = file.zip_file?.id ? String(file.zip_file.id) : null;
      const path = String(file.path || "");

      entries.push({
        fileId: String(file.id),
        imageId,
        path,
        basename: path.slice(path.lastIndexOf("/") + 1),
        width: typeof file.width === "number" ? file.width : 0,
        height: typeof file.height === "number" ? file.height : 0,
        title: String(image.title || ""),
        imageUrl: String(image.paths?.image || ""),
        thumbnail: String(image.paths?.thumbnail || ""),
        preview: String(image.paths?.preview || ""),
        parentFolderId,
        zipFileId,
        image: withImages ? (image as Record<string, unknown>) : undefined,
      });
    }
  }

  return entries;
}

/**
 * Full card metadata for a small set of image ids, keyed by image id.
 *
 * @param imageIds - The image ids to fetch metadata for.
 * @returns The card metadata keyed by image id.
 */
export async function fetchImageCards(
  imageIds: string[]
): Promise<Record<string, Record<string, unknown>>> {
  const ids = Array.from(new Set(imageIds.filter((id) => id.length > 0)));
  if (ids.length === 0) return {};
  if (!imageCardsQuery) {
    imageCardsQuery = gqlDoc(IMAGE_CARDS_QUERY_TEXT);
  }
  const query = imageCardsQuery;
  if (!query) return {};

  const data = (await requirePluginApi()
    .utils.StashService.getClient()
    .query({
      query,
      variables: { ids },
      fetchPolicy: "no-cache",
    })
    .then((res) => res?.data)) as
    | {
        findImages?: {
          images?: Array<Record<string, unknown> & { id?: string | number }>;
        };
      }
    | undefined;

  const cards: Record<string, Record<string, unknown>> = {};
  for (const image of data?.findImages?.images || []) {
    const id = image.id ? String(image.id) : "";
    if (id) cards[id] = image;
  }
  return cards;
}

/**
 * The occurrences in a gallery's folder or zip scope, in path order.
 *
 * A file belongs to the gallery when its parent folder is the gallery's folder, or
 * its zip file is the gallery's zip file — the scanner's own association rule.
 *
 * @param entries - The file occurrences to filter.
 * @param scope - The gallery's folder or zip scope.
 * @returns The matching files in path order, with their count.
 */
export function filesInScope(
  entries: GalleryFileEntry[],
  scope: GalleryFileScope | null
): GalleryFileList {
  if (!scope || (!scope.folderId && !scope.zipFileId)) {
    return { files: [], total: 0 };
  }

  const files = entries.filter((entry) => {
    if (scope.zipFileId && entry.zipFileId !== scope.zipFileId) return false;
    if (scope.folderId && entry.parentFolderId !== scope.folderId) return false;
    return true;
  });
  files.sort(byPath);
  return { files, total: files.length };
}

/**
 * A gallery's files in a scope, fetching the files alongside whatever is still
 * resolving the scope. The two queries are independent, so starting the file query
 * immediately saves one round trip on every physical load.
 *
 * @param galleryId - The gallery whose files are read.
 * @param scope - The gallery's scope, as a value or a pending promise.
 * @param withImages - Whether to include the grid's card fields on each image.
 * @returns The gallery's files in scope, in path order.
 */
export async function fetchGalleryFilesForGallery(
  galleryId: string,
  scope: Promise<GalleryFileScope | null> | GalleryFileScope | null,
  withImages = false
): Promise<GalleryFileList> {
  const [resolvedScope, entries] = await Promise.all([
    scope,
    fetchGalleryEntries(galleryId, withImages),
  ]);
  return filesInScope(entries, resolvedScope);
}

/** Case-insensitive, digit-run aware: the part of `NATURAL_CI` that matters. */
const basenameCollator = new Intl.Collator("en", {
  numeric: true,
  sensitivity: "base",
});

function byPath(a: GalleryFileEntry, b: GalleryFileEntry): number {
  const byName = basenameCollator.compare(a.basename, b.basename);
  if (byName !== 0) return byName;
  return a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
}

/**
 * How many files the gallery holds now, or null when the server did not say.
 *
 * The same membership as the list, counted rather than fetched: the scope filter
 * plus `images_filter` keeps it to ImageFiles of images in this gallery, so
 * non-image files in the folder and images removed from the gallery do not move
 * the count. A membership change is noticed without paying for the list again.
 * See revalidate in reader-gallery.ts.
 *
 * @param galleryId - The gallery whose file count is read.
 * @param scope - The gallery's folder or zip scope.
 * @returns The file count, or null when the server did not say.
 */
export async function fetchGalleryFileCount(
  galleryId: string,
  scope: GalleryFileScope
): Promise<number | null> {
  if (!scope.folderId && !scope.zipFileId) return 0;

  if (!countQueryDoc) {
    countQueryDoc = gqlDoc(GALLERY_FILE_COUNT_QUERY_TEXT);
  }
  const query = countQueryDoc;
  if (!query) return null;

  const scopeFilter = scope.zipFileId
    ? { zip_file: { value: [scope.zipFileId], modifier: "INCLUDES" } }
    : { parent_folder: { value: [scope.folderId], modifier: "INCLUDES" } };
  const fileFilter = {
    ...scopeFilter,
    images_filter: {
      galleries: { value: [galleryId], modifier: "INCLUDES" },
    },
  };

  const data = (await requirePluginApi()
    .utils.StashService.getClient()
    .query({
      query,
      variables: { fileFilter },
      fetchPolicy: "no-cache",
    })
    .then((res) => res?.data)) as
    | { findFiles?: { count?: number } }
    | undefined;

  const count = data?.findFiles?.count;
  return typeof count === "number" ? count : null;
}

/**
 * The first occurrence of each image, in the order the files came in.
 *
 * @param entries - The file occurrences to group by image.
 * @returns A map from image id to its first occurrence.
 */
export function firstFileByImage(
  entries: GalleryFileEntry[]
): Map<string, GalleryFileEntry> {
  const first = new Map<string, GalleryFileEntry>();

  entries.forEach((entry) => {
    if (!first.has(entry.imageId)) first.set(entry.imageId, entry);
  });

  return first;
}

// Published for the tests. **Both fake clients accept any query text**, so a
// document a real Stash would reject — a renamed field, a wrong argument, a
// changed sort — passes every test and fails only in the browser: the grid keeps
// the deduplicated list and the reader turns itself off, silently. Pinning the
// load-bearing fragments is the same discipline the chapter queries follow.
