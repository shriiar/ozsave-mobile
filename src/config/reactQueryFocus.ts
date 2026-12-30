import { AppState } from "react-native";
import { focusManager } from "@tanstack/react-query";
import { setupConnection } from "../lib/connection";

/**
 * Makes React Query behave like web:
 * - when app becomes active -> queries can refetch
 * - when app goes background -> stop refetching intervals automatically
 */
export function setupReactQueryAppState() {
  // Focus = app in foreground
  focusManager.setEventListener((handleFocus) => {
    const sub = AppState.addEventListener("change", (state) => {
      handleFocus(state === "active");
    });
    return () => sub.remove();
  });

  // Online until a request gets no answer; then a small check finds when the server's back (connection.ts)
  setupConnection();
}