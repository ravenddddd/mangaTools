/**
 * The plugin's own settings, read and written.
 *
 * Stash keeps them as a flat map (`configuration.plugins[<id>]`), and
 * `configurePlugin` **replaces** that map rather than merging into it — so a
 * write must send the whole current map, or it silently deletes every key the
 * caller did not repeat.
 *
 * The store is the raw map as Stash holds it. `sync` projects it onto the live
 * typed settings object and owns the optimistic writes; this module owns
 * transport: one shared read, and a queue that serializes writes so two
 * read-modify-write passes cannot overwrite each other.
 *
 * @packageDocumentation
 */
import { lazyGqlDoc, stashClient } from "../client";
import { PLUGIN_ID } from "../plugin-id";

/**
 * One plugin's settings: the flat map Stash stores for its ID.
 *
 * @returns The stored value for a setting key.
 */
export type PluginConfig = { [key: string]: unknown };

const listeners = new Set<() => void>();
let cache: PluginConfig | null = null;
let pending: Promise<PluginConfig> | null = null;
let publishVersion = 0;

function announce(): void {
  listeners.forEach((listener) => {
    listener();
  });
}

/**
 * Subscribes to updates of the stored plugin settings.
 *
 * @param listener - Callback invoked after the settings cache changes
 * @returns A function that removes the subscription
 */
export function subscribePluginSettings(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * The loaded settings map, or null before the first read.
 *
 * @returns The cached settings map, or null before the first read.
 */
export function pluginSettingsSnapshot(): PluginConfig | null {
  return cache;
}

function publish(next: PluginConfig): void {
  cache = next;
  publishVersion += 1;
  announce();
}

const settingsQuery = lazyGqlDoc(
  [
    "query MangaToolsSettings {",
    "  configuration {",
    "    plugins",
    "  }",
    "}",
  ].join("\n")
);

const settingsMutation = lazyGqlDoc(
  [
    "mutation MangaToolsSettings($plugin_id: ID!, $input: Map!) {",
    "  configurePlugin(plugin_id: $plugin_id, input: $input)",
    "}",
  ].join("\n")
);

type PluginsResponse = {
  configuration?: {
    plugins?: { [pluginID: string]: PluginConfig };
  };
};

/**
 * Reads the plugin settings from Stash's configuration.
 *
 * @param force - Bypass the cached or in-flight read
 * @returns The plugin's stored settings map
 */
export async function readPluginSettings(force = false): Promise<PluginConfig> {
  if (cache && !force) return cache;
  if (pending && !force) return pending;

  const query = settingsQuery();
  const client = stashClient();
  if (!query || !client) throw new Error("settings query unavailable");

  const started = publishVersion;
  let request: Promise<PluginConfig>;
  request = client
    // no-cache rather than network-only: `configuration` is a singleton with no
    // id, and writing a result like that into Apollo's normalised cache is what
    // makes it complain that ConfigResult "either needs an ID or a custom merge
    // function". It is re-read whenever a write is about to happen.
    .query({ query, fetchPolicy: "no-cache" })
    .then((res) => {
      const data = res?.data as PluginsResponse | undefined;
      const next = data?.configuration?.plugins?.[PLUGIN_ID] ?? {};
      // A write that published while this read was in flight is newer.
      if (publishVersion === started) publish(next);
      return next;
    })
    .finally(() => {
      if (pending === request) pending = null;
    });
  pending = request;
  return request;
}

/**
 * Writes are serialized because `configurePlugin` replaces the whole map: two
 * read-modify-write passes started from the same snapshot would each send their
 * own key plus the old rest, and the later response silently drops the other
 * one. The queue makes the second pass read the first pass's result.
 */
let writeQueue: Promise<void> = Promise.resolve();

/**
 * Merges a patch into the fresh stored map and writes the whole result back.
 *
 * @param patch - Setting keys to add or replace
 * @returns Resolves once the write has completed.
 */
export function writePluginSettings(
  patch: Record<string, unknown>
): Promise<void> {
  const next = writeQueue.then(() => performWrite(patch));
  writeQueue = next.catch(() => undefined);
  return next;
}

/**
 * Resolves when every write has drained (a failed write still drains).
 *
 * @returns Resolves once the write queue has drained.
 */
export function settingsWritesSettled(): Promise<void> {
  return writeQueue.then(() => undefined);
}

async function performWrite(patch: Record<string, unknown>): Promise<void> {
  // Forced: a write is the one moment the caller cannot afford to miss a value
  // set elsewhere — another browser, or a write that queued behind this one.
  const current = await readPluginSettings(true);
  const next = { ...current, ...patch };

  const mutation = settingsMutation();
  const client = stashClient();
  if (!mutation || !client) throw new Error("settings mutation unavailable");

  await client.mutate({
    mutation,
    variables: { plugin_id: PLUGIN_ID, input: next },
  });
  publish(next);
}

/** Tests and a settings reload after an external change. */
export function resetPluginSettingsCache(): void {
  cache = null;
  pending = null;
  publishVersion = 0;
}
