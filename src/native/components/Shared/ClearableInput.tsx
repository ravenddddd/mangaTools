/**
 * Copied from Stash, ui/v2.5/src/components/Shared/ClearableInput.tsx
 * Revision: 75b77a43143949991b9298c8727a349e92339368 (2026-12-13)
 * Licence: AGPL-3.0.
 *
 * Adaptations: imports from ../../stash; props are typed plainly; the FormControl
 * is told `as="input"` so the plugin's test stand-in draws a real input; the
 * value is read through `onChange` rather than `onInput`, because a controlled
 * React input needs it; the clear button carries an aria-label as well as its
 * title; and **Enter while an input method is composing is not an Enter** — the
 * IME is confirming the candidate list, not the field. The composition
 * handlers track it for callers that need to know, and the keydown checks both
 * that flag and the event's own `isComposing` (Safari's 229 covers the rest).
 */
import type { ReactElement, RefObject } from "react";
import {
  Button,
  FormControl,
  Icon,
  React,
  solidGlyph,
  useFocus,
  useIntl,
} from "@/native/stash";

export interface ClearableInputProps {
  className?: string;
  value: string;
  setValue: (value: string) => void;
  onEnter?: () => void;
  focus?: [RefObject<HTMLInputElement | null>, (selectAll?: boolean) => void];
  placeholder?: string;
  onCompositionStart?: () => void;
  onCompositionEnd?: () => void;
}

interface KeyEvent {
  key: string;
  keyCode?: number;
  nativeEvent?: { isComposing?: boolean };
}

export function ClearableInput(
  props: ClearableInputProps
): ReactElement | null {
  const intl = useIntl();
  const defaultFocus = useFocus();
  const [queryRef, setQueryFocus] = props.focus ?? defaultFocus;
  const composing = React.useRef(false);
  const clearLabel = intl.formatMessage({
    id: "actions.clear",
    defaultMessage: "Clear",
  });
  const queryClearShowing = !!props.value;

  function onClearQuery(): void {
    props.setValue("");
    setQueryFocus();
  }

  function onInputKeyDown(event: KeyEvent): void {
    if (event.key === "Escape") {
      queryRef.current?.blur();
      return;
    }
    if (event.key !== "Enter" || !props.onEnter) return;
    if (
      composing.current ||
      event.nativeEvent?.isComposing ||
      event.keyCode === 229
    ) {
      return;
    }
    props.onEnter();
  }

  return (
    <div
      className={
        props.className
          ? `clearable-input-group ${props.className}`
          : "clearable-input-group"
      }
    >
      <FormControl
        ref={queryRef}
        as="input"
        placeholder={props.placeholder}
        value={props.value}
        onChange={(event: { currentTarget: { value: string } }) => {
          props.setValue(event.currentTarget.value);
        }}
        onKeyDown={onInputKeyDown}
        onCompositionStart={() => {
          composing.current = true;
          props.onCompositionStart?.();
        }}
        onCompositionEnd={() => {
          composing.current = false;
          props.onCompositionEnd?.();
        }}
        className="clearable-text-field"
      />
      {queryClearShowing ? (
        <Button
          variant="secondary"
          onClick={onClearQuery}
          title={clearLabel}
          aria-label={clearLabel}
          className="clearable-text-field-clear"
        >
          <Icon icon={solidGlyph("faTimes")} />
        </Button>
      ) : null}
    </div>
  );
}

export default ClearableInput;
