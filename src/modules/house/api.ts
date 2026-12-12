// src/modules/house/api.ts
import { apiRequest } from "../../lib/api";
import type { House } from "./types";

export type JoinRequestStatus = "none" | "pending" | "not_approved" | "joined";
export type HouseJoinRequest = {
  _id: string;
  sentAt: string;
  user: { _id: string; name?: string; email?: string };
};

const data = <T,>(res: any): T => (res?.data ?? res) as T;

export const HouseApi = {
  // POST /house/create   body: { name }
  create(name: string) {
    return apiRequest<{ data: House }>("POST", "/house/create", { name });
  },

  /** Your house's join code (every member can see it). */
  async getCode() {
    return data<{ code: string }>(await apiRequest("GET", "/house/code"));
  },

  /** Admin: replace the code; the old one stops working. */
  async newCode() {
    return data<{ code: string }>(await apiRequest("PUT", "/house/code/new"));
  },

  /** Ask to join with a code. The answer is the same whether or not the code is real. */
  async sendJoinRequest(code: string) {
    return apiRequest<any>("POST", "/house/join-request", { code });
  },

  async myJoinRequest() {
    return data<{ status: JoinRequestStatus; sentAt?: string }>(await apiRequest("GET", "/house/join-request"));
  },

  /** Cancel a waiting request, or clear a not-approved one. */
  cancelJoinRequest() {
    return apiRequest("DELETE", "/house/join-request");
  },

  /** Admin: people waiting to join. */
  async requests() {
    return data<HouseJoinRequest[]>(await apiRequest("GET", "/house/requests"));
  },

  approve(id: string) {
    return apiRequest("PUT", `/house/requests/${id}/approve`);
  },

  decline(id: string) {
    return apiRequest("PUT", `/house/requests/${id}/decline`);
  },
};
