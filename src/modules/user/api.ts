// src/modules/user/api.ts
import { apiRequest } from "../../lib/api";

export const UserApi = {
  acceptInvitation(houseId: string) {
    return apiRequest("PUT", `/user/accept-invitation/${houseId}`);
  },

  declineInvitation(houseId: string) {
    return apiRequest("PUT", `/user/decline-invitation/${houseId}`);
  },

  /** Leave your house. The server refuses (with the reason) while you owe or are owed money, or pay for a bill. */
  leaveHouse(confirmBills = false) {
    // confirmBills: they agreed that bills they pay (shared with others) get deleted
    return apiRequest("PUT", `/user/leave-house${confirmBills ? "?confirmBills=true" : ""}`);
  },

  getInvitations() {
    return apiRequest("GET", "/user/house-invitations");
  },
};