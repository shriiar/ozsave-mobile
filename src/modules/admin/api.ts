// src/modules/admin/api.ts
import { apiRequest } from "../../lib/api"
import type { LeaveStep } from "../user/api"

export type RemoveCheck = {
  name: string;
  canRemove: boolean;
  steps: LeaveStep[];
  /** Bills they pay that others share: they go with them, and the others come off them */
  billsGoing: string[];
  /** What's still owed that becomes loans: "Ben owes Ava $100.00" */
  toLoans?: string[];
  /** First names of the people whose loans with them split into a copy each */
  loansSplit?: string[];
};

export const AdminApi = {
  /** The admin leaves a house they're alone in: the house and everything in it is deleted. Their account stays. */
  async leaveAndDeleteHouse(): Promise<any> {
    return apiRequest("PUT", "/admin/leave-and-delete-house?confirm=true");
  },

  /** Takes this member out of the house (their past costs and balances stay as they are). */
  async removeMember(userId: string): Promise<any> {
    return apiRequest("PUT", `/admin/remove-user/${userId}`);
  },

  /** Everything still to do before this member can be removed, all at once. */
  async removeCheck(userId: string): Promise<RemoveCheck> {
    const res = await apiRequest<{ data: RemoveCheck }>("GET", `/admin/remove-check/${userId}`);
    return res.data;
  },

  /** Makes this member the house admin; the current admin becomes a regular member. */
  async handoverControl(userId: string): Promise<any> {
    return apiRequest("PUT", `/admin/handover-control/${userId}`);
  },
};