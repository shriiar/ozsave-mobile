import { apiRequest } from "@/src/lib/api";
import type { User } from "./types"; 

type ApiResponse<T> = {
  success: boolean;
  statusCode: number;
  message: string;
  data: T;
};

export const AuthApi = {
  signup(data: { name: string; email: string; password: string }) {
    return apiRequest<ApiResponse<unknown>>("POST", "/auth/signup", data);
  },

  login(data: { email: string; password: string }) {
    return apiRequest<ApiResponse<{ accessToken: string }>>("POST", "/auth/login", data);
  },

  /** Signs in (or up) with the ID token Google gave the app. */
  google(idToken: string) {
    return apiRequest<ApiResponse<{ accessToken: string }>>("POST", "/auth/google", { idToken });
  },

  /** Signs in (or up) with the identity token Apple gave the app; the name only comes the first time. */
  apple(identityToken: string, name?: string) {
    return apiRequest<ApiResponse<{ accessToken: string }>>("POST", "/auth/apple", { identityToken, name });
  },

  /** Emails a 6-digit reset code (same answer whether or not the email has an account). */
  forgotPassword(email: string) {
    return apiRequest<ApiResponse<{ message: string; resendInSeconds: number }>>("POST", "/verification/password/forgot", { email });
  },

  /** Checks a reset code before asking for the new password. A wrong code uses up one of 5 tries. */
  checkResetCode(email: string, code: string) {
    return apiRequest<ApiResponse<{ message: string }>>("PUT", "/verification/password/check", { email, code });
  },

  /** Sets the new password and returns a token, so the person is signed in. */
  resetPassword(email: string, code: string, password: string) {
    return apiRequest<ApiResponse<{ message: string; accessToken: string }>>("PUT", "/verification/password/reset", { email, code, password });
  },

  async me(): Promise<User> {
    const res = await apiRequest<ApiResponse<User>>("GET", "/user/profile");
    return res.data;
  },
};