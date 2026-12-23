/**
 * Copied from Stash, ui/v2.5/src/components/Shared/ErrorMessage.tsx
 * Revision: 75b77a43143949991b9298c8727a349e92339368 (2026-12-13)
 * Licence: AGPL-3.0.
 *
 * Adaptations: imports from ../../stash; props are typed plainly; the warning
 * glyph and the default heading read through the bridge; content may be passed
 * through `children`, rendered as ordinary text rather than Stash's monospace
 * error block, so a caller can place prose and actions under the heading.
 *
 * @packageDocumentation
 */
import type { ReactElement, ReactNode } from "react";
// biome-ignore lint/correctness/noUnusedImports: used by the classic JSX transform
import { React } from "@/ui/react";
import { Alert, AlertHeading, Icon, solidGlyph, useIntl } from "@/native/stash";

/** Props for Stash's error panel. */
export interface ErrorMessageProps {
  /** Heading shown beside the warning icon; defaults to Stash's "Error". */
  message?: ReactNode;
  /** Error text drawn in Stash's monospace content block. */
  error?: ReactNode;
  /** Ordinary content drawn below the heading. */
  children?: ReactNode;
}

/**
 * Renders Stash's error panel with optional prose or actions under it.
 *
 * @param props - The heading, error text, and extra content
 * @returns The centered error panel
 */
export function ErrorMessage(props: ErrorMessageProps): ReactElement {
  const intl = useIntl();
  const message =
    props.message ??
    intl.formatMessage({ id: "errors.header", defaultMessage: "Error" });

  return (
    <div className="ErrorMessage-container">
      <Alert variant="danger" className="ErrorMessage">
        <AlertHeading className="ErrorMessage-header">
          <Icon icon={solidGlyph("faWarning")} />
          {message}
        </AlertHeading>
        {props.error != null ? (
          <div className="ErrorMessage-content code">{props.error}</div>
        ) : null}
        {props.children}
      </Alert>
    </div>
  );
}

export default ErrorMessage;
