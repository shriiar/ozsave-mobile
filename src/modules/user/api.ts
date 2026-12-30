// src/modules/user/api.ts
import { apiRequest } from "../../lib/api";

export type LeaveStep = {
  key: "settle" | "bills" | "admin";
  done: boolean;
  title: string;
  /** e.g. "You owe Ben $20.00", "Gym is split only with you" */
  items: string[];
};

export type LeaveCheck = {
  inHouse: boolean;
  houseName: string | null;
  /** The admin and the only member: leaving deletes the house */
  aloneAdmin: boolean;
  canLeave: boolean;
  steps: LeaveStep[];
  /** Bills you pay that others share: they go with you as your own, and the others come off them */
  billsGoing: string[];
  /** What's still owed that becomes loans when you leave: "You owe Ben $100.00" (a server from before: none) */
  toLoans?: string[];
  /** First names of the people whose loans with you split into a copy each */
  loansSplit?: string[];
};

export const UserApi = {
  /** Leave your house. The server refuses (with the reason) while you owe or are owed money, or pay for a bill. */
  leaveHouse() {
    return apiRequest("PUT", "/user/leave-house");
  },

  /**
   * Delete your account. Refused (with the reason) while you'd be blocked from leaving your house.
   * `appleAuthorizationCode` lets the server revoke Sign in with Apple too.
   */
  deleteAccount(appleAuthorizationCode?: string) {
    return apiRequest("POST", "/user/delete-account", appleAuthorizationCode ? { appleAuthorizationCode } : {});
  },

  /** Everything still to do before you can leave your house, every step at once. */
  async leaveCheck(): Promise<LeaveCheck> {
    const res = await apiRequest<{ data: LeaveCheck }>("GET", "/user/leave-check");
    return res.data;
  },
};
