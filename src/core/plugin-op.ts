/**
 * One `runPluginOperation` call, the channel a page uses for a short Python
 * operation that is not a Stash task.
 *
 * The arguments travel as the operation's `args` map, and the backend chooses
 * its handler by `mode`. The returned value is what the Python process printed
 * as `{"output": ...}`.
 */
import { stashClient } from "./client";
import { gqlDoc } from "./plugin-api";
import { PLUGIN_ID } from "./plugin-id";

const OPERATION_MUTATION = [
  "mutation MangaToolsRunPluginOperation($plugin_id: ID!, $args: Map!) {",
  "  runPluginOperation(plugin_id: $plugin_id, args: $args)",
  "}",
].join("\n");

let operationDocument: unknown = null;

export function runPluginOp<T = unknown>(
  args: Record<string, unknown>
): Promise<T> {
  const client = stashClient();
  if (!client) return Promise.reject(new Error("GraphQL client unavailable"));
  if (!operationDocument) {
    operationDocument = gqlDoc(
      OPERATION_MUTATION,
      "build the plugin operation mutation"
    );
  }
  if (!operationDocument) {
    return Promise.reject(new Error("GraphQL document unavailable"));
  }
  return client
    .mutate({
      mutation: operationDocument,
      variables: { plugin_id: PLUGIN_ID, args },
    })
    .then(
      (response) =>
        (response as { data?: { runPluginOperation?: T } } | undefined)?.data
          ?.runPluginOperation as T
    );
}
