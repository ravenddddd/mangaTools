import { fireEvent } from "@testing-library/react";

/** Opens the section rendered in `container`; candidates are drawn only then */
export function openSidebarSection(container: HTMLElement): void {
  fireEvent.click(container.querySelector(".collapse-button") as HTMLElement);
}
