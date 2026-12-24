// src/lib/useHeldWhileClosing.ts
// A sheet slides away for about a third of a second after it's told to close. If what it shows is cleared at
// that moment (the goal, the pay), the sheet redraws as something else on its way out ("Edit goal" becomes
// "New goal"). This keeps the last value it had while open, until it opens again.
import { useRef } from "react";

export function useHeldWhileClosing<T>(open: boolean, value: T): T {
    const held = useRef(value);
    if (open) held.current = value;
    return held.current;
}
