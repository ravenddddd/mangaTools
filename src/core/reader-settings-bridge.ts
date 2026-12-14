/**
 * Where the reading half's settings are written through.
 *
 * The reader owns the settings format and the lightbox reads them; the tools
 * half owns the plugin configuration and is what actually saves it. The reader
 * therefore registers its write with this small module, and the settings code
 * calls it without importing the store — which keeps the settings parser usable
 * outside a browser, where there is no Stash API to save through at all.
 */
export type ReaderSettingsWriter = (raw: string) => void;

let writer: ReaderSettingsWriter | null = null;

/** Registered by the tools half's store when it loads */
export function setReaderSettingsWriter(
  next: ReaderSettingsWriter | null
): void {
  writer = next;
}

/** Asks the tools half to save the reader's settings, if it has registered */
export function requestReaderSettingsWrite(raw: string): void {
  writer?.(raw);
}
