/**
 * The startup probe for the plugin's Python backend and the Stash Python Path
 * shown by the settings guard.
 *
 * @packageDocumentation
 */
import { lazyGqlDoc, stashClient } from "@/core/client";
import type { BackendHealth } from "@/core/backend-health";
import { runPluginOp } from "./plugin-op";

/** The minimum Python version the backend supports. */
export const MIN_PYTHON = "3.10";

const pythonPathQuery = lazyGqlDoc(
  "query MangaToolsPythonPath { configuration { general { pythonPath } } }"
);

interface ProbeAnswer {
  python?: unknown;
  supported?: unknown;
  minimum?: unknown;
}

interface PythonPathAnswer {
  configuration?: {
    general?: {
      pythonPath?: string | null;
    };
  };
}

/**
 * Whether a failure is Stash being unable to start Python.
 *
 * Stash's resolver warns and then runs the command anyway, so the browser sees
 * the shell's executable-not-found error. The resolver's own wording is accepted
 * too in case the error changes.
 *
 * @param message - The error message text
 * @returns True when the failure is a missing Python executable
 */
function isMissingPython(message: string): boolean {
  return (
    /python/i.test(message) &&
    /executable file not found|no such file or directory|python executable not in PATH|cannot find the file|is not recognized as an internal/i.test(
      message
    )
  );
}

/**
 * Extracts a readable message from a thrown Stash error.
 *
 * Stash's plugin runner can reject with a JSON array of GraphQL errors; when it
 * does, the first message is used, otherwise the thrown text is returned as-is.
 *
 * @param error - The caught error
 * @returns The message text to classify or record
 */
function errorText(error: unknown): string {
  const raw = String(
    (error as { message?: unknown } | null)?.message ?? error ?? ""
  );
  try {
    const parsed = JSON.parse(raw) as Array<{ message?: string }> | unknown;
    if (
      Array.isArray(parsed) &&
      parsed.length &&
      typeof parsed[0]?.message === "string"
    ) {
      return parsed[0].message;
    }
  } catch {
    // Not JSON: the message was already a sentence.
  }
  return raw;
}

/**
 * Asks the backend for the interpreter version and whether it is usable.
 *
 * @returns The backend health result
 */
export async function probeBackend(): Promise<BackendHealth> {
  try {
    const answer = await runPluginOp<ProbeAnswer | null>({ mode: "probe" });
    const python = typeof answer?.python === "string" ? answer.python : "";
    const minimum =
      typeof answer?.minimum === "string" ? answer.minimum : MIN_PYTHON;
    if (!answer || typeof answer.supported !== "boolean" || !python) {
      return {
        status: "error",
        message: "the Python probe returned an unexpected answer",
      };
    }
    if (answer.supported) return { status: "ok", python };
    return { status: "unsupported", python, minimum };
  } catch (error) {
    const message = errorText(error);
    if (isMissingPython(message)) return { status: "missing" };
    if (/SyntaxError|invalid syntax/i.test(message)) {
      return { status: "unsupported", python: "", minimum: MIN_PYTHON };
    }
    console.error("[mangaTools] could not probe the Python backend:", error);
    return { status: "error", message };
  }
}

/**
 * Reads Stash's configured Python Path.
 *
 * @returns The configured path, or "" when it is unset or cannot be read
 */
export async function fetchPythonPath(): Promise<string> {
  const query = pythonPathQuery();
  const client = stashClient();
  if (!query || !client) return "";

  try {
    const data = (await client
      .query({ query, fetchPolicy: "no-cache" })
      .then((res) => res?.data)) as PythonPathAnswer | undefined;
    const path = data?.configuration?.general?.pythonPath;
    return typeof path === "string" ? path : "";
  } catch {
    return "";
  }
}
