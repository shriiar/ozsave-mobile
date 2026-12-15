// src/modules/receipt/useShowScanModel.ts
// Whether to show which model read a receipt ("Apple Intelligence" / "On-device reader").
// For testing only: shown in development and in builds installed from Xcode or ad hoc, hidden in the
// App Store (and TestFlight) version.
import { useEffect, useState } from "react";
import { Platform } from "react-native";
import * as Application from "expo-application";

let cached: boolean | null = __DEV__ ? true : null;

export function useShowScanModel(): boolean {
    const [show, setShow] = useState<boolean>(cached ?? false);
    useEffect(() => {
        if (cached !== null || Platform.OS !== "ios") return;
        let alive = true;
        Application.getIosApplicationReleaseTypeAsync()
            .then((type) => {
                cached = type !== Application.ApplicationReleaseType.APP_STORE;
                if (alive) setShow(cached);
            })
            .catch(() => {
                cached = false;
            });
        return () => {
            alive = false;
        };
    }, []);
    return show;
}
