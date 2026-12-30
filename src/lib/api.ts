// src/lib/api.ts
import * as SecureStore from "expo-secure-store";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { markAnswered, markNoAnswer, setConnectionCheckBase } from "./connection";

const TOKEN_KEY = "ozsave_access_token";
const BASE_URL = process.env.EXPO_PUBLIC_API_BASE_URL; // set this in .env

if (!BASE_URL) {
  console.warn("Missing EXPO_PUBLIC_API_BASE_URL in env");
}

// ---- Test server (development builds only) ----
// The "Test sign-in" panel on the sign-in screen points this one app at the local test server
// (test database, dummy accounts). App Store and TestFlight builds have __DEV__ false, so they
// always use BASE_URL and never read this.
const DEV_API_KEY = "ozsave_dev_api_base";
export const LOCAL_TEST_API = "http://localhost:3001/api";
let devBase: string | null = null;
const devBaseLoaded: Promise<void> = __DEV__
  ? AsyncStorage.getItem(DEV_API_KEY).then((v) => { devBase = v || null; }).catch(() => {})
  : Promise.resolve();

/** Where requests go: the local test server while a test account is signed in (dev only), else the real server. */
export async function apiBase() {
  await devBaseLoaded;
  return __DEV__ && devBase ? devBase : BASE_URL;
}

// The internet check asks the same server
setConnectionCheckBase(apiBase);

/** Dev builds only: send requests to the local test server (url) or back to the real server (null). */
export async function setDevApiBase(url: string | null) {
  if (!__DEV__) return;
  await devBaseLoaded;
  devBase = url;
  if (url) await AsyncStorage.setItem(DEV_API_KEY, url);
  else await AsyncStorage.removeItem(DEV_API_KEY);
}

export function isUsingTestServer() {
  return __DEV__ && !!devBase;
}

export async function getToken() {
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export async function setToken(token: string) {
  await SecureStore.setItemAsync(TOKEN_KEY, token);
}

export async function clearToken() {
  await SecureStore.deleteItemAsync(TOKEN_KEY);
}

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export async function apiRequest<T>(
  method: Method,
  path: string,
  body?: any
): Promise<T> {
  const token = await getToken();

  let res: Response;
  try {
    res = await fetch(`${await apiBase()}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    // No answer at all: offline (or the server can't be reached). New things saved now wait for it.
    markNoAnswer();
    throw e;
  }
  markAnswered();

  const json = await res.json().catch(() => null);

  if (!res.ok) {
    const msg =
      json?.message ||
      json?.error ||
      `Request failed (${res.status})`;
    const err: any = new Error(typeof msg === "string" ? msg : "Request failed");
    err.response = { data: json, status: res.status };
    throw err;
  }

  return json as T;
}