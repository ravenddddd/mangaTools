/**
 * The startup probe for the Stash server version.
 *
 * @packageDocumentation
 */
import { lazyGqlDoc, stashClient } from "@/core/client";
import type { StashVersionHealth } from "@/core/stash-version-health";

/** The oldest Stash version whose plugin API this plugin supports. */
export const MIN_STASH_VERSION = "v0.32.0";

const versionQuery = lazyGqlDoc(
  "query MangaToolsStashVersion { version { version } }"
);

interface VersionAnswer {
  version?: {
    version?: unknown;
  };
}

function versionParts(version: string): [number, number, number] | null {
  const match = /^v?(\d+)\.(\d+)\.(\d+)/i.exec(version.trim());
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/**
 * Compares two dotted version strings by their numeric prefix.
 *
 * A leading `v` and any suffix after the patch number are ignored, so Stash
 * build strings like `v0.32.0-12-gabc123` compare as `0.32.0`.
 *
 * @param version - The version to check
 * @param minimum - The version to compare against
 * @returns A negative number, zero, or a positive number; undefined when either is unreadable
 */
export function compareVersions(
  version: string,
  minimum: string
): number | undefined {
  const found = versionParts(version);
  const floor = versionParts(minimum);
  if (!found || !floor) return undefined;
  for (let i = 0; i < 3; i++) {
    const difference = found[i] - floor[i];
    if (difference !== 0) return difference;
  }
  return 0;
}

/**
 * Reads the Stash server version and checks it against the minimum.
 *
 * @returns The Stash version health result
 */
export async function probeStashVersion(): Promise<StashVersionHealth> {
  try {
    const query = versionQuery();
    const client = stashClient();
    if (!query || !client) {
      return {
        status: "error",
        message: "the Stash GraphQL client is unavailable",
      };
    }
    const data = (await client
      .query({ query, fetchPolicy: "no-cache" })
      .then((res) => res?.data)) as VersionAnswer | undefined;
    const version = data?.version?.version;
    if (typeof version !== "string" || !version) {
      return {
        status: "error",
        message: "the Stash version query returned an unexpected answer",
      };
    }
    const comparison = compareVersions(version, MIN_STASH_VERSION);
    if (comparison === undefined) {
      return {
        status: "error",
        message: `unrecognized Stash version: ${version}`,
      };
    }
    if (comparison >= 0) return { status: "ok", version };
    return { status: "unsupported", version };
  } catch (error) {
    console.error("[mangaTools] could not read the Stash version:", error);
    return {
      status: "error",
      message: error instanceof Error ? error.message : String(error),
    };
  }
}
