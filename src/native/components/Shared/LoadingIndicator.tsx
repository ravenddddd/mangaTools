/**
 * Copied from Stash, ui/v2.5/src/components/Shared/LoadingIndicator.tsx
 * Revision: 75b77a43143949991b9298c8727a349e92339368 (2026-12-13)
 * Licence: AGPL-3.0.
 *
 * Adaptations: imports from `@/native/stash`; props are typed plainly, with
 * `message` accepting any React node and omitted to use Stash's own
 * `loading.generic` sentence. `message=""` hides the sentence and leaves the
 * spinner alone. The `card` prop and class are kept as Stash has them.
 *
 * @packageDocumentation
 */
import type { ReactElement, ReactNode } from "react";
// biome-ignore lint/correctness/noUnusedImports: used by the classic JSX transform
import { cx, React, Spinner, useIntl } from "@/native/stash";

/** Props for Stash's loading indicator. */
export interface LoadingIndicatorProps {
  /** Overrides the sentence; `""` hides it and leaves only the spinner. */
  message?: ReactNode;
  /** Inline placement, for a wait beside another element. */
  inline?: boolean;
  /** Uses Stash's small spinner. */
  small?: boolean;
  /** Draws the card-based layout. */
  card?: boolean;
}

/**
 * Renders Stash's loading indicator: its spinner and optional sentence.
 *
 * @param props - The sentence and size/layout flags
 * @returns The centered loading panel
 */
export function LoadingIndicator(props: LoadingIndicatorProps): ReactElement {
  const intl = useIntl();
  const text = intl.formatMessage({ id: "loading.generic" });
  const message = props.message ?? text;

  return (
    <div
      className={cx("LoadingIndicator", {
        inline: props.inline,
        small: props.small,
        "card-based": props.card,
      })}
    >
      <Spinner
        animation="border"
        role="status"
        size={props.small ? "sm" : undefined}
      >
        <span className="sr-only">{text}</span>
      </Spinner>
      {message !== "" ? (
        <h4 className="LoadingIndicator-message">{message}</h4>
      ) : null}
    </div>
  );
}
