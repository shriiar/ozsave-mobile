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

/** Which user the saved cache belongs to, so one account never sees another's data. */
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
 * Safety net for when a logout didn't finish (app killed, token expired while closed): once we know
 * who's signed in, a cache saved by someone else is thrown away before it can show.
 */
export async function claimQueryCache(userId: string) {
  const owner = await AsyncStorage.getItem(CACHE_OWNER_KEY).catch(() => null);
  if (owner === userId) return;
  // Someone else's, or saved before owners were recorded: either way, not trusted
  await clearQueryCache();
  await AsyncStorage.setItem(CACHE_OWNER_KEY, userId).catch(() => {});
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