/** Small DOM helpers shared by the reader's chrome components. */

/**
 * The attribute that hides what this plugin stands in for, and the one thing the
 * stylesheet knows about any of it: see the hidden-attribute rules in the
 * stylesheets. The same attribute the chapters tab marks Stash's own Create
 * button with.
 */
export const HIDDEN = "data-manga-reader-hidden";

/** Spreads the hidden attribute onto a React element when it should not show */
export function hiddenWhen(shown: boolean): { [HIDDEN]?: "" } {
  return shown ? {} : { [HIDDEN]: "" };
}
