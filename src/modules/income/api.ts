import { apiRequest } from "../../lib/api";

export type IncomeStatus = "confirmed" | "pending" | "ignored";
export type IncomeSource = "manual" | "import" | "estimate";
export type IncomeType = "tfn" | "abn" | "cash";

export type IncomeRow = {
  _id: string;
  name: string;
  date: string; // ISO
  amount: number; // dollars
  amountCents: number;
  status: IncomeStatus;
  source: IncomeSource;
  incomeType?: IncomeType;
  tags: string[];
  pay?: string | null;
  payday?: string | null;
  notes?: string | null;
  /** The phone's tag for income it added (newer servers): the row shown while saving and the real one share it */
  clientId?: string | null;
};

export type IncomesCursorResponse = {
  data: IncomeRow[];
  nextCursor: string | null;
  hasMore: boolean;
  amounts?: {
    totalAmount: number;
  };
};

export type GetIncomesCursorParams = {
  cursor?: string;
  limit?: number;
  status?: "received" | "pending" | "missed" | "all";

  source?: IncomeSource;
  incomeType?: IncomeType;

  from?: string;
  to?: string;

  sortBy?: string;
  sortOrder?: 1 | -1;
};

export type GetIncomesParams = {
  page?: number;
  limit?: number;

  name?: string;
  source?: IncomeSource | "all";
  incomeType?: IncomeType | "all";

  from?: string; // YYYY-MM-DD
  to?: string; // YYYY-MM-DD

  sortBy?: "date" | "amount" | "name";
  sortOrder?: 1 | -1;
};

export type FullIncome = {
  _id: string;
  name: string;
  date: string;
  amountCents: number;
  amount: number;
  status: IncomeStatus;
  source: IncomeSource;
  incomeType?: IncomeType;
  tags: string[];
  notes?: string | null;
  pay?: string | null;
  payday?: string | null;

  addedBy: { _id: string; name: string; email: string };
  updatedBy: { _id: string; name: string; email: string };

  house: string;
  createdAt: string;
  updatedAt: string;
};

export type AddIncomePayload = {
  name: string;
  amount: number;
  date?: string;
  status?: IncomeStatus;
  source?: IncomeSource;
  incomeType?: IncomeType;
  tags?: string[];
  notes?: string;
  /** The phone's own tag, so sending it again never adds it twice */
  clientId?: string;
};

export type EditIncomePayload = {
  name?: string;
  amount?: number;
  date?: string;
  status?: IncomeStatus;
  source?: IncomeSource;
  incomeType?: IncomeType;
  tags?: string[];
  notes?: string | null;
};

type ApiEnvelope<T> = {
  statusCode: number;
  message: string;
  data: T;
};

// RN-safe query string builder (no URLSearchParams dependency)
function toQueryString(params: Record<string, any>) {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "") continue;
    parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  }
  return parts.length ? `?${parts.join("&")}` : "";
}

export const IncomeApi = {
  getIncomesCursor(params: GetIncomesCursorParams = {}) {
    const qs = new URLSearchParams();

    Object.entries(params).forEach(([k, v]) => {
      if (v === undefined || v === null) return;
      if (typeof v === "string" && v.trim() === "") return;
      qs.set(k, String(v));
    });

    const path = qs.toString()
      ? `/income/incomes?${qs.toString()}`
      : "/income/incomes";

    return apiRequest<ApiEnvelope<IncomesCursorResponse>>("GET", path)
      .then((res) => res.data);
  },

  getSingleIncome(incomeId: string) {
    return apiRequest<ApiEnvelope<FullIncome>>("GET", `/income/income/${incomeId}`).then(
      (res) => res.data
    );
  },

  addIncome(payload: AddIncomePayload) {
    return apiRequest("POST", "/income/add", payload);
  },

  updateIncome(id: string, payload: EditIncomePayload) {
    return apiRequest("PUT", `/income/edit/${id}`, payload);
  },

  deleteIncome(id: string) {
    return apiRequest("DELETE", `/income/delete/${id}`);
  },
};
/* ---------------- pays that repeat, and confirming paydays ---------------- */

export type PayFrequency = "weekly" | "fortnightly" | "monthly";

export type Pay = {
  _id: string;
  name: string;
  amount: number;
  frequency: PayFrequency;
  notes: string | null;
  stopped: boolean;
  stoppedOn: string | null;
  nextPayday: string | null; // YYYY-MM-DD
  clientId?: string | null;
  /** Phone only: just changed, and the next payday is worked out by the server: shows "Updating…" */
  updating?: boolean;
};

/** A payday or one-off money that isn't received yet */
export type WaitingIncome = {
  _id: string | null; // null = a payday worked out ahead, not made yet
  name: string;
  amount: number;
  date: string; // YYYY-MM-DD
  payday: string | null;
  pay: string | null;
  notes: string | null;
  status: IncomeStatus;
  projected?: boolean;
  clientId?: string | null;
};

export type IncomeOverview = {
  today: string;
  toConfirm: WaitingIncome[];
  toConfirmTotal: number;
  upcoming: WaitingIncome[];
  pays: Pay[];
  /** Phone only: a pay just changed, so what's coming up is being worked out again: shows "Updating…" */
  updating?: boolean;
};

export type PayPayload = {
  name: string;
  amount: number;
  frequency: PayFrequency;
  nextPayday: string;
  notes?: string | null;
  /** The phone's own tag, so sending it again never sets the pay up twice */
  clientId?: string;
};

export const PayApi = {
  overview() {
    return apiRequest<ApiEnvelope<IncomeOverview>>("GET", "/income/overview").then((r) => r.data);
  },
  addPay(payload: PayPayload) {
    return apiRequest<ApiEnvelope<Pay>>("POST", "/income/pays", payload).then((r) => r.data);
  },
  editPay(id: string, payload: Partial<PayPayload>) {
    return apiRequest<ApiEnvelope<Pay>>("PUT", `/income/pays/${id}`, payload).then((r) => r.data);
  },
  stopPay(id: string) {
    return apiRequest<ApiEnvelope<Pay>>("POST", `/income/pays/${id}/stop`).then((r) => r.data);
  },
  resumePay(id: string, nextPayday: string) {
    return apiRequest<ApiEnvelope<Pay>>("POST", `/income/pays/${id}/resume`, { nextPayday }).then((r) => r.data);
  },
  deletePay(id: string) {
    return apiRequest("DELETE", `/income/pays/${id}`);
  },
  /** It arrived (optionally another amount, date or a note) */
  confirm(id: string, payload: { amount?: number; date?: string; notes?: string | null } = {}) {
    return apiRequest("POST", `/income/confirm/${id}`, payload);
  },
  /** Didn't get paid */
  missed(id: string, payload: { notes?: string | null } = {}) {
    return apiRequest("POST", `/income/missed/${id}`, payload);
  },
};
