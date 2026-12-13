// src/modules/settlement/api.ts
// Paying a housemate back is a request: you say you paid, they accept it (only then does
// the balance change) or reject it. A waiting or rejected request is still yours to change
// and send again, or cancel. One open request per person at a time.
import { apiRequest } from "../../lib/api";

export type AddSettlementPayload = {
  payTo: string; // the housemate you're paying back
  amount: number; // dollars, > 0, no more than you owe them
  notes?: string;
};

export type EditSettlementPayload = {
  amount?: number;
  notes?: string;
};

export type SettlementRequest = {
  _id: string;
  status: "pending" | "rejected";
  amount: number; // dollars
  amountCents: number;
  note: string | null;
  sentAt: string;
  respondedAt: string | null;
  /** incoming: who paid you; outgoing: who you paid */
  other: { _id: string; name: string };
};

export type SettlementRequests = {
  /** waiting for you to accept or reject */
  incoming: SettlementRequest[];
  /** yours, still waiting or rejected */
  outgoing: SettlementRequest[];
};

type Envelope<T> = { data: T };

export const SettlementApi = {
  add(payload: AddSettlementPayload) {
    return apiRequest("POST", "/settlement/add", payload);
  },
  edit(id: string, payload: EditSettlementPayload) {
    return apiRequest("PUT", `/settlement/edit/${id}`, payload);
  },
  remove(id: string) {
    return apiRequest("DELETE", `/settlement/delete/${id}`);
  },
  requests() {
    return apiRequest<Envelope<SettlementRequests>>("GET", "/settlement/requests").then((r) => r.data);
  },
  accept(id: string) {
    return apiRequest("PUT", `/settlement/${id}/accept`);
  },
  reject(id: string) {
    return apiRequest("PUT", `/settlement/${id}/reject`);
  },
};
