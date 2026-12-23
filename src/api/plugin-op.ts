/**
 * Synchronous plugin operations through Stash's GraphQL API.
 *
 * `runPluginOperation` starts the plugin's configured command with an args map
 * and waits for its one-line answer, unlike `runPluginTask`, which queues work.
 * The document is built lazily and reused.
 *
 * @packageDocumentation
 */
import { lazyGqlDoc, stashClient } from "@/core/client";
import { PLUGIN_ID } from "@/core/plugin-id";

const operationDoc = lazyGqlDoc(
  [
    "mutation MangaToolsRunOperation($plugin_id: ID!, $args: Map) {",
    "  runPluginOperation(plugin_id: $plugin_id, args: $args)",
    "}",
  ].join("\n")
);

type OperationAnswer = { data?: { runPluginOperation?: unknown } };

/**
 * Runs one plugin operation and returns whatever its backend answered.
 *
 * @typeParam T - Expected shape of the backend's `output` value
 * @param args - Arguments map passed to the plugin process
 * @returns The backend's decoded output
 */
export async function runPluginOp<T = unknown>(
  args: Record<string, unknown>
): Promise<T> {
  const client = stashClient();
  if (!client) throw new Error("Apollo client unavailable");
  const document = operationDoc();
  if (!document) throw new Error("operation document unavailable");

  const answer = await client.mutate({
    mutation: document,
    variables: { plugin_id: PLUGIN_ID, args },
  });
  return ((answer as OperationAnswer | undefined)?.data?.runPluginOperation ??
    null) as T;
}
