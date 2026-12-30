// src/lib/saveTiming.ts
// Development builds only: logs how long a save took on the server and how long the reload behind it
// took, so we know where the waiting goes. App Store and TestFlight builds (__DEV__ false) log nothing.

/** For a mutation's onMutate: when the save started */
export function saveStarted(): number {
    return Date.now();
}

/** For a mutation's onSuccess: the server has answered, and `reload` is the refresh that runs behind the sheet */
export function logSaveTiming(label: string, startedAt: unknown, reload: Promise<unknown>) {
    if (!__DEV__ || typeof startedAt !== "number") return;
    const saved = Date.now();
    reload.finally(() => {
        console.log(`[save timing] ${label}: server ${saved - startedAt} ms, reload behind the sheet ${Date.now() - saved} ms`);
    });
}
