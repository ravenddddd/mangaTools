/**
 * Queuing Stash's plugin tasks through GraphQL.
 *
 * `runPluginTask` hands the work to Stash's job queue and answers only whether
 * the request was accepted; progress and cancellation belong to Stash.
 *
 * @packageDocumentation
 */
import { lazyGqlDoc, stashClient } from "@/core/client";
import { PLUGIN_ID } from "@/core/plugin-id";

const taskDoc = lazyGqlDoc(
  [
    "mutation MangaToolsRunTask($plugin_id: ID!, $task_name: String!, $description: String, $args_map: Map) {",
    "  runPluginTask(plugin_id: $plugin_id, task_name: $task_name, description: $description, args_map: $args_map)",
    "}",
  ].join("\n")
);

/**
 * Queues one plugin task.
 *
 * @param taskName - Task name from the manifest
 * @param description - Text Stash shows in the task queue
 * @param args - String arguments map passed to the task
 * @returns Whether the task request was accepted
 */
export async function queuePluginTask(
  taskName: string,
  description: string,
  args: Record<string, string>
): Promise<boolean> {
  const client = stashClient();
  if (!client) return false;
  const document = taskDoc();
  if (!document) return false;

  await client.mutate({
    mutation: document,
    variables: {
      plugin_id: PLUGIN_ID,
      task_name: taskName,
      description,
      args_map: args,
    },
  });
  return true;
}
