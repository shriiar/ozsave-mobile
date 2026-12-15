import { useEffect } from "react";
import { ActionSheetIOS, Alert, Platform } from "react-native";
import { isAlreadyGone } from "@/src/lib/useRowRemoval";
import { useDeleteIncome } from "./hooks/useIncomeApi";

type Props = {
  open: boolean;
  incomeId: string | null;
  incomeName: string;
  onClose: () => void;
  /** The request has gone to the server (the screen shows "Deleting…"). */
  onDeleting?: (id: string) => void;
  onDeleted?: (id: string) => void;
  /** The server said no; an alert explains why. */
  onFailed?: (id: string) => void;
};

export default function DeleteIncomeModal({
  open,
  incomeId,
  incomeName,
  onClose,
  onDeleting,
  onDeleted,
  onFailed,
}: Props) {
  const del = useDeleteIncome();

  useEffect(() => {
    if (!open) return;

    function handleDelete() {
      if (!incomeId) return;
      const id = incomeId;
      onDeleting?.(id);
      // One promise per delete, so a quick second delete never loses track of the first
      del.mutateAsync(id).then(
        () => onDeleted?.(id),
        (err: any) => {
          // Already deleted (e.g. an earlier tap went through): just take it off the list
          if (isAlreadyGone(err)) return onDeleted?.(id);
          onFailed?.(id);
          const msg = err?.response?.data?.message || err?.message || "Failed to delete income";
          Alert.alert("Delete failed", msg);
        }
      );
    }

    const title = "Delete income";
    const message = `Delete "${incomeName || "this income"}"? You can't undo this.`;

    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title,
          message,
          options: ["Delete", "Cancel"],
          destructiveButtonIndex: 0,
          cancelButtonIndex: 1,
        },
        (buttonIndex) => {
          onClose();
          if (buttonIndex === 0) handleDelete();
        }
      );
    } else {
      Alert.alert(title, message, [
        { text: "Cancel", style: "cancel", onPress: onClose },
        { text: "Delete", style: "destructive", onPress: () => { onClose(); handleDelete(); } },
      ]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return null;
}
