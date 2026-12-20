// @vitest-environment jsdom
/**
 * useDefaultOpen: follow the setting until the reader toggles the disclosure,
 * then keep the reader's choice even under batched toggles.
 */
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { useDefaultOpen } from "../../src/ui/use-default-open";

afterEach(cleanup);

function useOpen(defaultOpen: boolean) {
  return useDefaultOpen(defaultOpen);
}

describe("useDefaultOpen", () => {
  it("follows the default until toggled and keeps the choice after", () => {
    const { result, rerender } = renderHook(
      ({ defaultOpen }: { defaultOpen: boolean }) => useOpen(defaultOpen),
      { initialProps: { defaultOpen: false } }
    );
    expect(result.current[0]).toBe(false);

    rerender({ defaultOpen: true });
    expect(result.current[0]).toBe(true);

    act(() => result.current[1]());
    expect(result.current[0]).toBe(false);

    rerender({ defaultOpen: true });
    expect(result.current[0]).toBe(false);
  });

  it("applies two toggles in one batch as open then closed", () => {
    const { result, rerender } = renderHook(
      ({ defaultOpen }: { defaultOpen: boolean }) => useOpen(defaultOpen),
      { initialProps: { defaultOpen: false } }
    );

    act(() => {
      result.current[1]();
      result.current[1]();
    });
    expect(result.current[0]).toBe(false);

    // The override now holds false: changing the default does not move it.
    rerender({ defaultOpen: true });
    expect(result.current[0]).toBe(false);
  });
});
