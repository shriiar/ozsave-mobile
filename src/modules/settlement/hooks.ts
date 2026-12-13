// src/modules/settlement/hooks.ts
// Mutations for settling up. Each one refreshes the dashboard balances so the card updates at once.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { SettlementApi, type AddSettlementPayload, type EditSettlementPayload } from "./api";
import { invalidateDashboard } from "../dashboard/hooks/hook";

export function useAddSettlement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: AddSettlementPayload) => SettlementApi.add(payload),
    onSuccess: () => invalidateDashboard(queryClient),
  });
}

export function useEditSettlement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; payload: EditSettlementPayload }) =>
      SettlementApi.edit(input.id, input.payload),
    onSuccess: () => invalidateDashboard(queryClient),
  });
}

export function useDeleteSettlement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => SettlementApi.remove(id),
    onSuccess: () => invalidateDashboard(queryClient),
  });
}
