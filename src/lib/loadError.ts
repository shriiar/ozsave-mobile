// src/lib/loadError.ts
// The second line of a "Couldn't load …" banner: the server's own words when it sent some,
// otherwise what to do. Never library text like "Network Error" or "status code 500".
const TRY_AGAIN = "Check your connection, then pull down to try again.";

export function loadErrorDetail(err: any): string | null {
  if (!err) return null;
  const status = err?.response?.status;
  const server = err?.response?.data?.message;
  if (typeof server === "string" && server.trim() && (!status || status < 500)) return server;
  return TRY_AGAIN;
}
