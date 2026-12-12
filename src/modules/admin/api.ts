// src/modules/admin/api.ts
import { apiRequest } from "../../lib/api"

export const AdminApi = {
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