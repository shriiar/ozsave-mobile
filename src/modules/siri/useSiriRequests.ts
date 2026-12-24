// src/modules/siri/useSiriRequests.ts
// "Add a cost / a bill in OzSave" (plugins/siri/OzSaveShortcuts.swift). Siri's card saves a cost with the
// app closed: this tells it which server to use, and refreshes everything when it has saved one. When the
// card sends you to the app instead ("Open in OzSave", or it couldn't save), what was said is waiting:
// once signed in, this opens Costs or Bills with the Add card, filled in from it.
import { useEffect } from "react";
import { AppState } from "react-native";
import { router } from "expo-router";
import { WidgetBridge } from "../../../modules/widget-bridge";
import { apiBase } from "../../lib/api";
import { queryClient } from "../../lib/queryClient";

/** Older than this, it's not what the user just asked for (e.g. they signed in much later) */
const FRESH_SECONDS = 10 * 60;

export function useSiriRequests(enabled: boolean) {
  useEffect(() => {
    const bridge = WidgetBridge;
    if (!enabled || !bridge) return;
    const tellServer = () => {
      apiBase()
        .then((base) => bridge.setSiriServer(base ?? null))
        .catch(() => {});
    };
    // The Siri card saved a cost: reload everything on screen, which also rewrites the Home Screen widget's
    // numbers (useWidgetSync), then let iOS stop the extra background time it gave for this.
    const refreshAfterSiri = () => {
      try {
        bridge.takeSiriSaved();
      } catch {}
      queryClient
        .invalidateQueries()
        .catch(() => {})
        // the widget is written once the new data has rendered
        .finally(() =>
          setTimeout(() => {
            try {
              bridge.siriRefreshDone();
            } catch {}
          }, 1500)
        );
    };
    const check = () => {
      // Added through Siri before this was listening (e.g. the app was still starting)
      try {
        if (bridge.takeSiriSaved()) refreshAfterSiri();
      } catch {}
      let request;
      try {
        request = bridge.takeSiriRequest();
      } catch {
        return;
      }
      if (!request || !request.said?.trim() || Date.now() / 1000 - request.at > FRESH_SECONDS) return;
      router.push({
        pathname: request.kind === "bill" ? "/billing" : "/cost",
        params: { add: "1", said: request.said.trim(), split: request.split ?? "", opened: String(Date.now()) },
      } as any);
    };
    tellServer();
    // Opened by Siri from closed: the tabs need a moment before they can be moved
    const first = setTimeout(check, 400);
    const sub = bridge.addListener("onSiriRequest", check);
    const saved = bridge.addListener("onSiriSaved", refreshAfterSiri);
    const app = AppState.addEventListener("change", (s) => {
      if (s !== "active") return;
      tellServer();
      check();
    });
    return () => {
      clearTimeout(first);
      sub.remove();
      saved.remove();
      app.remove();
    };
  }, [enabled]);
}
