// src/modules/settlement/hooks.ts
// Payment requests and the actions on them. Every action refreshes the balances and the
// request list, so the Balances card updates at once.
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { SettlementApi, type AddSettlementPayload, type EditSettlementPayload, type ReceivedSettlementPayload } from "./api";
import { invalidateDashboard } from "../dashboard/hooks/hook";

export const settlementKeys = {
  requests: ["settlementRequests"] as const,
};

function refresh(queryClient: QueryClient) {
  return Promise.all([
    invalidateDashboard(queryClient),
    queryClient.invalidateQueries({ queryKey: settlementKeys.requests }),
  ]);
}

export function useSettlementRequests(enabled = true) {
  return useQuery({
    queryKey: settlementKeys.requests,
    queryFn: () => SettlementApi.requests(),
    enabled,
    staleTime: 15 * 1000,
    placeholderData: (prev) => prev,
  });
}

export function useAddSettlement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: AddSettlementPayload) => SettlementApi.add(payload),
    onSuccess: () => refresh(queryClient),
  });
}

/** "Ben paid me $40": counts straight away */
export function useRecordReceived() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: ReceivedSettlementPayload) => SettlementApi.received(payload),
    onSuccess: () => refresh(queryClient),
  });
}

export function useEditSettlement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; payload: EditSettlementPayload }) => SettlementApi.edit(input.id, input.payload),
    onSuccess: () => refresh(queryClient),
  });
}

export function useDeleteSettlement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => SettlementApi.remove(id),
    onSuccess: () => refresh(queryClient),
  });
}

export function useRespondToSettlement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; accept: boolean }) =>
      input.accept ? SettlementApi.accept(input.id) : SettlementApi.reject(input.id),
    onSuccess: () => refresh(queryClient),
  });
}
