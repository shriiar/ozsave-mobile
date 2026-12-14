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
};

export const UserApi = {
  /** Leave your house. The server refuses (with the reason) while you owe or are owed money, or pay for a bill. */
  leaveHouse() {
    return apiRequest("PUT", "/user/leave-house");
  },

  /** Everything still to do before you can leave your house, every step at once. */
  async leaveCheck(): Promise<LeaveCheck> {
    const res = await apiRequest<{ data: LeaveCheck }>("GET", "/user/leave-check");
    return res.data;
  },
};
