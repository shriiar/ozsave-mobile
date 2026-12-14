import { apiRequest } from "@/src/lib/api";
import type { User } from "./types"; 

type ApiResponse<T> = {
  success: boolean;
  statusCode: number;
  message: string;
  data: T;
};

export const AuthApi = {
  /** Signs in (or up) with the ID token Google gave the app. */
  google(idToken: string) {
    return apiRequest<ApiResponse<{ accessToken: string }>>("POST", "/auth/google", { idToken });
  },

  /** Signs in (or up) with the identity token Apple gave the app; the name only comes the first time. */
  apple(identityToken: string, name?: string) {
    return apiRequest<ApiResponse<{ accessToken: string }>>("POST", "/auth/apple", { identityToken, name });
  },

  /** Dev builds only, against the local test server: sign in to a dummy test account. */
  testLogin(email: string, password: string) {
    return apiRequest<ApiResponse<{ accessToken: string }>>("POST", "/auth/test-login", { email, password });
  },

  async me(): Promise<User> {
    const res = await apiRequest<ApiResponse<User>>("GET", "/user/profile");
    return res.data;
  },
};