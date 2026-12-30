// src/modules/cost/api.ts
import { apiRequest } from "../../lib/api";

/** ===== Types (mobile) ===== */

export type CostFilePayload = {
  id: string;
  name: string;
  mimeType: string;
  size: number;
};

export type CostItemPayload = {
  name: string;
  amount: number;
  category: string;
  paidBy: string;
  sharedBy: string[];
  date?: string; // ISO
  files?: CostFilePayload[];
  notes?: string;
  /** The phone's own tag for a new cost: if the add is sent again, the server doesn't save it twice */
  clientId?: string;
};

/**
 * Shape of a populated single cost from getSingleCost()
 */
export type MemberSummary = {
  _id: string;
  name: string;
  email: string;
};

export type FullCost = {
  _id: string;
  name: string;
  category: string;
  date: string; // ISO
  amountCents: number;
  amount: number; // dollars
  userShare: number;

  paidBy: MemberSummary;
  addedBy: MemberSummary;
  updatedBy: MemberSummary;
  sharedBy: MemberSummary[];

  files?: CostFilePayload[];
  notes?: string | null;
  house: string;
  createdAt: string;
  updatedAt: string;
};


export type AddCostPayload = {
  categorized: boolean;
  costs: CostItemPayload[];
};

export type CostRow = {
  _id: string;
  name: string;
  category: string;
  date: string; // ISO
  amount: number;
  amountCents: number;
  userShare: number;
  /** Who paid (user id) — the app looks up the name in the house members. */
  paidBy?: string;
  /** How many people share this cost, and whether you're one of them. */
  sharedCount?: number;
  includesMe?: boolean;
  /** From a house you've left (you paid or shared it): read-only, its money was settled when you left */
  pastHouse?: boolean;
  pastHouseName?: string | null;
  /** Someone on it has left (or you have): amount, payer and split are fixed, and it can't be deleted */
  locked?: boolean;
  /** The phone's tag when this phone added it: the row shown while saving keeps its place when the real one arrives */
  clientId?: string | null;
  /** Newer servers: enough for the edit sheet to open filled in from the list (ids only) */
  sharedBy?: string[];
  notes?: string | null;
  addedBy?: string;
  updatedBy?: string;
};

export type CostsCursorResponse = {
  data: CostRow[];
  nextCursor: string | null;
  hasMore: boolean;
};

type ApiEnvelope<T> = {
  statusCode: number;
  message: string;
  data: T;
};

export type GetCostsCursorParams = {
  cursor?: string; // last _id
  limit?: number; // page size

  paidBy?: string;
  isOnlyUserCost?: boolean;

  // Full CostCategory value (e.g. "groceries"), or "all" to explicitly
  // clear the filter — cursor mode needs the literal "all", not an
  // omitted param, to clear an active category filter.
  category?: string;

  from?: string; // YYYY-MM-DD
  to?: string; // YYYY-MM-DD

  // ignore these in cursor mode on backend (fine if client sends)
  sortBy?: string;
  sortOrder?: 1 | -1;
};

function appendQS(qs: URLSearchParams, key: string, value: unknown) {
  if (value === undefined || value === null) return;
  if (typeof value === "string" && value.trim() === "") return;

  if (typeof value === "boolean") {
    qs.set(key, value ? "true" : "false");
    return;
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) return;
    qs.set(key, String(value));
    return;
  }

  qs.set(key, String(value));
}

/** Every cost save (add, edit, delete) carries this key, so other screens can tell one is on its way
 * (who-owes-whom shows "Updating…" meanwhile). */
export const COST_MUTATION_KEY = ["cost-save"] as const;

/** ===== API ===== */

export const CostApi = {
  /**
   * ✅ Cursor pagination (mobile)
   * GET /cost/costs?limit=10&cursor=...
   */
  getCostsCursor(params: GetCostsCursorParams = {}) {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => appendQS(qs, k, v));

    const path = qs.toString() ? `/cost/costs?${qs.toString()}` : "/cost/costs";
    return apiRequest<ApiEnvelope<CostsCursorResponse>>("GET", path).then((r) => r.data);
  },

    /**
   * GET /cost/cost/:costId
   * Used before opening Edit Cost modal
   */
    getSingleCost(costId: string) {
      return apiRequest<ApiEnvelope<FullCost>>("GET", `/cost/cost/${costId}`)
        .then((res) => res.data);
    },

  /**
   * ✅ Create cost(s)
   * POST /cost/add
   */
  addCost(payload: AddCostPayload) {
    return apiRequest("POST", "/cost/add", payload);
  },

  /**
   * ✅ Update single cost
   * PUT /cost/edit/:id
   */
  updateCost(id: string, payload: Partial<Omit<CostItemPayload, "files">> & { notes?: string }) {
    return apiRequest("PUT", `/cost/edit/${id}`, payload);
  },

  /**
   * ✅ Delete single cost
   * DELETE /cost/delete/:id
   */
  deleteCost(id: string) {
    return apiRequest("DELETE", `/cost/delete/${id}`);
  },
};