// src/modules/settlement/api.ts
// Recording paybacks between housemates. A settlement is "I paid <someone> $X", which lowers how
// much you owe them. The server only lets you settle a debt you actually owe, up to what's owed.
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
};
