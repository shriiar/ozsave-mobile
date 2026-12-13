// src/context/AuthContext.tsx
import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import Toast from "react-native-toast-message";
import * as SecureStore from "expo-secure-store";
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

  signup: (name: string, email: string, password: string) => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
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

async function getToken() {
  return SecureStore.getItemAsync(TOKEN_KEY);
}
async function setToken(token: string) {
  return SecureStore.setItemAsync(TOKEN_KEY, token);
}
async function removeToken() {
  return SecureStore.deleteItemAsync(TOKEN_KEY);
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
    if (mountedRef.current) {
      setTokenState(null);
      setUser(null);
    }
    // After the user is cleared (screens have left), drop every cached screen's data so the
    // next account starts from the server, not from what this one saw.
    await clearQueryCache();
  }

  async function fetchUser(opts?: { onAuthFail?: "logout" | "keep" }) {
    if (fetchingMeRef.current) return; // lock
    fetchingMeRef.current = true;

    try {
      const me = await AuthApi.me();
      if (!mountedRef.current) return;
      // Before any screen shows: a cache saved by a different account is thrown away
      // ...and so is one saved while they were in a different house (left, removed, or joined another)
      const id = userId(me);
      if (id) await claimQueryCache(id, houseIdOf(me));
      if (!mountedRef.current) return;
      setUser(me);
    } catch (err: any) {
      if (!mountedRef.current) return;

      // ✅ logout only when auth is truly invalid AND caller wants logout
      if (opts?.onAuthFail === "logout" && isAuthInvalid(err)) {
        await hardLogout();
      }

      // Otherwise keep current user (network hiccup, 500, etc)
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
        const saved = await getToken();
        if (!mountedRef.current) return;

        if (!saved) {
          setBooting(false);
          return;
        }

        setTokenState(saved);
        await fetchUser({ onAuthFail: "logout" });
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

  async function signup(name: string, email: string, password: string) {
    await AuthApi.signup({ name, email: email.trim().toLowerCase(), password });
  }

  async function login(email: string, password: string) {
    setBooting(true);
    try {
      const normalized = email.trim().toLowerCase();
      const res = await AuthApi.login({ email: normalized, password });
      // A new sign-in always starts with an empty cache
      await clearQueryCache();

      const accessToken = res.data.accessToken;
      await setToken(accessToken);
      if (!mountedRef.current) return;
      setTokenState(accessToken);

      await fetchUser({ onAuthFail: "logout" });
    } finally {
      if (mountedRef.current) setBooting(false);
    }
  }

  async function loginWithToken(t: string) {
    setBooting(true);
    try {
      await clearQueryCache();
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
        signup,
        login,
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