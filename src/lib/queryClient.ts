import AsyncStorage from "@react-native-async-storage/async-storage";
import { QueryClient } from "@tanstack/react-query";
import { persistQueryClient } from "@tanstack/react-query-persist-client";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 1000 * 60 * 5, // 5 min
      gcTime: 1000 * 60 * 60 * 24, // 24h
      refetchOnReconnect: true,
      refetchOnWindowFocus: false,
    },
  },
});

const persister = createAsyncStoragePersister({
  storage: AsyncStorage,
  key: "OZSAVE_RQ_CACHE",
});

/** Which user, in which house, the saved cache belongs to, so nobody sees data from another account or house. */
const CACHE_OWNER_KEY = "OZSAVE_RQ_CACHE_OWNER";

/**
 * Drops every cached query (dashboard, costs, income, bills, everything) from memory and from the
 * copy saved on the phone. Called on logout and login, so the next screens load fresh from the server.
 */
export async function clearQueryCache() {
  await queryClient.cancelQueries();
  queryClient.clear();
  await Promise.all([persister.removeClient(), AsyncStorage.removeItem(CACHE_OWNER_KEY)]).catch(() => {});
}

/**
 * Called every time we learn who's signed in and which house they're in (app start, sign-in,
 * refresh, app coming back to the front). If the saved cache belongs to another account, or to this
 * account's previous house (they left, were removed or joined another house), it's thrown away, so
 * old house data never shows. Returns true when it did that.
 */
export async function claimQueryCache(userId: string, houseId: string | null): Promise<boolean> {
  const owner = `${userId}:${houseId ?? "none"}`;
  const saved = await AsyncStorage.getItem(CACHE_OWNER_KEY).catch(() => null);
  if (saved === owner) return false;
  // Someone else's, another house's, or saved before owners were recorded: not trusted
  await clearQueryCache();
  await AsyncStorage.setItem(CACHE_OWNER_KEY, owner).catch(() => {});
  return true;
}

export async function initQueryPersistence() {
  await persistQueryClient({
    queryClient,
    persister,
    maxAge: 1000 * 60 * 60 * 24, // keep cache 24h
    dehydrateOptions: {
      shouldDehydrateQuery: (query) => {
        return query.state.status === "success";
      },
    },
  });
}