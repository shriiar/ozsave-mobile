import { useEffect } from "react";
import { ActionSheetIOS, Alert, Platform } from "react-native";
import { isAlreadyGone } from "@/src/lib/useRowRemoval";
import { useDeleteCost } from "./hooks/useCostApi";

type Props = {
  open: boolean;
  costId: string | null;
  costName: string;
  onClose: () => void;
  /** The request has gone to the server (the screen shows "Deleting…"). */
  onDeleting?: (id: string) => void;
  onDeleted?: (id: string) => void;
  /** The server said no (or didn't answer); the row comes back and the caller says why (banner with Try again). */
  onFailed?: (id: string, failure: { name: string; error: unknown }) => void;
};

export default function DeleteCostModal({ open, costId, costName, onClose, onDeleting, onDeleted, onFailed }: Props) {
  const del = useDeleteCost();

  useEffect(() => {
    if (!open) return;

    function handleDelete() {
      if (!costId) return;
      const id = costId;
      const name = costName;
      onDeleting?.(id);
      // One promise per delete, so a quick second delete never loses track of the first
      del.mutateAsync(id).then(
        () => onDeleted?.(id),
        (err: any) => {
          // Already deleted (e.g. an earlier tap went through): just take it off the list
          if (isAlreadyGone(err)) return onDeleted?.(id);
          onFailed?.(id, { name, error: err });
        }
      );
    }

    const title = "Delete cost";
    const message = `Delete "${costName || "this cost"}"? You can't undo this.`;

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
