// import type { House } from "@/src/modules/house/types";

export type User = {
  _id?: string;
  id?: string;
  name: string;
  email: string;
  house: any | null;
  role: "user" | "admin";
  houseInvitations: string[];
  imageUrl?: string;
  /** Signs in with Apple: deleting the account asks Apple once more so its sign-in can be revoked */
  appleLinked?: boolean;
  createdAt?: string;
  updatedAt?: string;
};

export function userId(u: User) {
  return (u._id || u.id) as string;
}