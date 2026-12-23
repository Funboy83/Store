import type { SyntheticEvent } from 'react';

const PICKED = '[role="option"], [role="checkbox"], [role="radio"], [role="switch"]';

/** Handlers that call `onTouched` when anything inside is typed, picked from a list, or ticked. */
export function touchedProps(onTouched: () => void) {
  const onPick = (e: SyntheticEvent) => {
    if ((e.target as Element).closest?.(PICKED)) onTouched();
  };
  return { onInput: onTouched, onChange: onTouched, onClickCapture: onPick, onPointerUpCapture: onPick };
}
