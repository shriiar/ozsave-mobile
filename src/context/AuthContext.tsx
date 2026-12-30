// src/context/AuthContext.tsx
import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import Toast from "react-native-toast-message";
import * as SecureStore from "expo-secure-store";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { unregisterPush } from "../modules/notifications/push";
import { AuthApi } from "../modules/auth/api";
import { getGoogleIdToken, googleSignOut } from "../modules/auth/google";
import { getAppleCredential } from "../modules/auth/apple";
import { userId, type User } from "../modules/auth/types";

/** The house id whether the server sent the house populated or as a bare id. */
function houseIdOf(u: User): string | null {
  const h = (u as any)?.house;
  if (!h) return null;
  return String(h._id ?? h.id ?? h);
}
import { claimQueryCache, clearQueryCache } from "../lib/queryClient";
import { clearWidgetSummary } from "../modules/widget/sync";
import { setDevApiBase } from "../lib/api";

type AuthContextType = {
  user: User | null;

  /**
   * Backwards compatible:
   * `loading` = BOOTING only (initial load / login)
   * Do NOT toggle this during pull-to-refresh.
   */
  loading: boolean;

  /** pull-to-refresh / background refresh */
  refreshing: boolean;

  loginWithToken: (token: string) => Promise<void>;
  /** Google's account picker, then sign in. False if the person closed the picker. */
  loginWithGoogle: () => Promise<boolean>;
  /** Apple's sign-in sheet, then sign in. False if the person closed the sheet. */
  loginWithApple: () => Promise<boolean>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  token: string | null;
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const TOKEN_KEY = "ozsave_access_token";

// Readable once the phone has been unlocked since it started, so the app still finds the sign-in
// when Siri, a widget or a notification opens it before the phone is unlocked again.
const KEYCHAIN: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };
// set once the saved sign-in has been moved to the setting above
const KEYCHAIN_MOVED_KEY = "ozsave_token_after_first_unlock";

async function getToken() {
  return SecureStore.getItemAsync(TOKEN_KEY, KEYCHAIN);
}
async function setToken(token: string) {
  // saving over an existing item keeps its old setting, so replace it
  await SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => {});
  return SecureStore.setItemAsync(TOKEN_KEY, token, KEYCHAIN);
}

/** A sign-in saved by an older version stays readable only while the phone is unlocked: move it, once. */
async function moveSavedToken(token: string) {
  try {
    if (await SecureStore.getItemAsync(KEYCHAIN_MOVED_KEY, KEYCHAIN)) return;
    await setToken(token);
    await SecureStore.setItemAsync(KEYCHAIN_MOVED_KEY, "1", KEYCHAIN);
  } catch {
    // next start tries again
  }
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Wait until the app is on screen, then a little longer. */
function untilActive() {
  if (AppState.currentState === "active") return wait(1000);
  return new Promise<void>((resolve) => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      sub.remove();
      resolve(wait(300));
    });
  });
}

/**
 * The saved sign-in. While the phone is locked iOS won't hand it over (the read fails rather than
 * coming back empty), so wait and try again instead of showing the sign-in page to someone who is
 * signed in. Gives up after a few tries.
 */
async function readSavedToken(): Promise<string | null> {
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      return await getToken();
    } catch {
      await untilActive();
    }
  }
  return null;
}
async function removeToken() {
  return SecureStore.deleteItemAsync(TOKEN_KEY);
}

/**
 * The account as the server last sent it, kept on the phone. Opening the app with no internet uses it, so
 * the app opens on what it last showed instead of waiting on the splash for a server it can't reach.
 * Saved every time the server answers, removed on sign-out.
 */
const SAVED_USER_KEY = "ozsave.savedUser.v1";
async function readSavedUser(): Promise<User | null> {
  try {
    const raw = await AsyncStorage.getItem(SAVED_USER_KEY);
    const u = raw ? (JSON.parse(raw) as User) : null;
    return u && userId(u) ? u : null;
  } catch {
    return null;
  }
}
function saveUser(u: User) {
  AsyncStorage.setItem(SAVED_USER_KEY, JSON.stringify(u)).catch(() => {});
}
function forgetSavedUser() {
  return AsyncStorage.removeItem(SAVED_USER_KEY).catch(() => {});
}

/**
 * Extract a status code from different error shapes:
 * - fetch wrappers might throw { status, data }
 * - axios throws { response: { status, data } }
 */
function getStatus(err: any) {
  return err?.response?.status ?? err?.status ?? null;
}

function getMessage(err: any) {
  const d = err?.response?.data ?? err?.data ?? null;
  const msg =
    (typeof d === "object" && (d?.message || d?.error)) ||
    (typeof err?.message === "string" && err.message) ||
    "";
  return String(msg);
}

/**
 * Auth-invalid conditions:
 * - 401/403 = token invalid / expired
 * - 404 User not found (your new DB case)
 */
function isAuthInvalid(err: any) {
  const status = getStatus(err);
  if (status === 401 || status === 403) return true;

  if (status === 404) {
    const msg = getMessage(err).toLowerCase();
    // backend returns "User not found"
    if (msg.includes("user not found")) return true;
  }

  return false;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setTokenState] = useState<string | null>(null);

  // boot loading (initial app start / login only)
  const [booting, setBooting] = useState(true);

  // refresh loading (pull-to-refresh etc)
  const [refreshing, setRefreshing] = useState(false);

  // prevents repeated /me calls
  const bootedRef = useRef(false);
  const fetchingMeRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  async function hardLogout() {
    // single place to fully clear auth
    Toast.hide(); // an error from the old account's screens shouldn't follow you to the sign-in page
    await removeToken();
    await forgetSavedUser();
    // the Home Screen widget stops showing this account
    clearWidgetSummary();
    // a test account (dev builds) signs out back to the real server
    await setDevApiBase(null);
    if (mountedRef.current) {
      setTokenState(null);
      setUser(null);
    }
    // After the user is cleared (screens have left), drop every cached screen's data so the
    // next account starts from the server, not from what this one saw.
    await clearQueryCache();
  }

  /** "ok" signed in, "signedOut" the server refused the sign-in, "failed" couldn't reach it, "busy" a check is already running */
  async function fetchUser(opts?: { onAuthFail?: "logout" | "keep" }): Promise<"ok" | "signedOut" | "failed" | "busy"> {
    if (fetchingMeRef.current) return "busy"; // lock
    fetchingMeRef.current = true;

    try {
      const me = await AuthApi.me();
      if (!mountedRef.current) return "failed";
      // Before any screen shows: a cache saved by a different account is thrown away
      // ...and so is one saved while they were in a different house (left, removed, or joined another)
      const id = userId(me);
      if (id) await claimQueryCache(id, houseIdOf(me));
      if (!mountedRef.current) return "failed";
      setUser(me);
      saveUser(me);
      return "ok";
    } catch (err: any) {
      if (!mountedRef.current) return "failed";

      // ✅ logout only when auth is truly invalid AND caller wants logout
      if (isAuthInvalid(err)) {
        if (opts?.onAuthFail === "logout") await hardLogout();
        return "signedOut";
      }

      // Otherwise keep current user (network hiccup, 500, etc)
      return "failed";
    } finally {
      fetchingMeRef.current = false;
    }
  }

  // bootstrap once
  useEffect(() => {
    if (bootedRef.current) return;
    bootedRef.current = true;

    (async () => {
      try {
        const saved = await readSavedToken();
        if (!mountedRef.current) return;

        if (!saved) {
          setBooting(false);
          return;
        }
        moveSavedToken(saved);

        setTokenState(saved);
        // Open straight away on the account as last saved: with no internet the check below can't
        // finish, and the splash used to wait for it. The check still runs and updates it (or signs
        // out if the server no longer accepts the sign-in).
        const known = await readSavedUser();
        if (!mountedRef.current) return;
        if (known) {
          setUser(known);
          setBooting(false);
        }
        // Started by Siri (or a widget) the app can be opened in the background and paused while
        // you answer, which breaks this first check. Someone who is signed in shouldn't land on the
        // sign-in page for that, so try again once the app is on screen, for up to about a minute.
        const pauses = [0, 1000, 2000, 4000, 8000, 15000, 30000];
        for (const pause of pauses) {
          if (pause) {
            await untilActive();
            await wait(pause);
          }
          if (!mountedRef.current) return;
          const result = await fetchUser({ onAuthFail: "logout" });
          if (result === "ok" || result === "signedOut") break;
        }
      } finally {
        if (mountedRef.current) setBooting(false);
      }
    })();
  }, []);

  // Coming back to the app: re-check the account, so the house's members are current (someone may have
  // left or been removed on another phone) and a house change clears old data (see claimQueryCache).
  // At most once every 30 seconds.
  const lastForegroundCheckRef = useRef(0);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active" || !token) return;
      if (Date.now() - lastForegroundCheckRef.current < 30_000) return;
      lastForegroundCheckRef.current = Date.now();
      fetchUser({ onAuthFail: "logout" });
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  async function loginWithToken(t: string) {
    setBooting(true);
    try {
      await clearQueryCache();
      await forgetSavedUser();
      await setToken(t);
      if (!mountedRef.current) return;
      setTokenState(t);

      await fetchUser({ onAuthFail: "logout" });
    } finally {
      if (mountedRef.current) setBooting(false);
    }
  }

  async function loginWithGoogle() {
    const idToken = await getGoogleIdToken();
    if (!idToken) return false;
    const res = await AuthApi.google(idToken);
    await loginWithToken(res.data.accessToken);
    return true;
  }

  async function loginWithApple() {
    const cred = await getAppleCredential();
    if (!cred) return false;
    const res = await AuthApi.apple(cred.identityToken, cred.name);
    await loginWithToken(res.data.accessToken);
    return true;
  }

  async function logout() {
    // while still signed in: tell the server this phone shouldn't get this account's pushes
    await unregisterPush();
    await hardLogout();
    await googleSignOut();
    if (!mountedRef.current) return;
    setBooting(false);
    setRefreshing(false);
  }

  /**
   * Pull-to-refresh safe:
   * - DO NOT toggle booting/loading
   * - DO NOT logout on random errors
   *
   * But if token is truly invalid (401/403) OR "User not found" (404),
   * you still SHOULD logout — otherwise you'll loop forever.
   */
  async function refreshUser() {
    setRefreshing(true);
    try {
      // ✅ allow logout here too if it's truly invalid
      await fetchUser({ onAuthFail: "logout" });
    } finally {
      if (mountedRef.current) setRefreshing(false);
    }
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading: booting,
        refreshing,
        loginWithToken,
        loginWithGoogle,
        loginWithApple,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}