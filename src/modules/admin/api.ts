// src/modules/admin/api.ts
import { apiRequest } from "../../lib/api"

export type AdminSearchUser = {
  _id: string;
  name: string;
  email: string;
  /** Set locally after inviting (the server leaves already-invited people out of search) */
  invited?: boolean;
  /** The house they're in, if any; someone already in a house can't be invited */
  house?: string | null;
};

type ApiResponse<T> = {
  success: boolean;
  message?: string;
  data: T;
};

export const AdminApi = {
  async searchUsers(term: string): Promise<AdminSearchUser[]> {
    const res = await apiRequest("GET", `/admin/search?search=${encodeURIComponent(term)}`);
    return (res as ApiResponse<AdminSearchUser[]>).data ?? [];
  },

  async getInvitedUsers(): Promise<AdminSearchUser[]> {
    const res = await apiRequest("GET", "/admin/invited-users");
    return (res as ApiResponse<AdminSearchUser[]>).data ?? [];
  },

  async invite(userId: string): Promise<any> {
    return apiRequest("PUT", `/admin/invitation/${userId}`);
  },

  async removeInvite(userId: string): Promise<any> {
    return apiRequest("PUT", `/admin/remove-invitation/${userId}`);
  },

  /** The admin leaves a house they're alone in: the house and everything in it is deleted. Their account stays. */
  async leaveAndDeleteHouse(): Promise<any> {
    return apiRequest("PUT", "/admin/leave-and-delete-house?confirm=true");
  },

  /** Takes this member out of the house (their past costs and balances stay as they are). */
  async removeMember(userId: string, confirmBills = false): Promise<any> {
    // confirmBills: the admin agreed that bills this member pays (shared with others) get deleted
    return apiRequest("PUT", `/admin/remove-user/${userId}${confirmBills ? "?confirmBills=true" : ""}`);
  },

  /** Makes this member the house admin; the current admin becomes a regular member. */
  async handoverControl(userId: string): Promise<any> {
    return apiRequest("PUT", `/admin/handover-control/${userId}`);
  },
};