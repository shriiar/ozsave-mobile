// "Are you sure?" the way iOS asks it: Apple's action sheet with the red choice first, plus a warning tap
// you feel. Android gets the usual alert.
import { ActionSheetIOS, Alert, Platform } from "react-native";

import { tapWarning } from "./haptics";

export function confirmSheet({
    title,
    message,
    confirmText,
    cancelText = "Cancel",
    destructive = true,
    onConfirm,
    onCancel,
}: {
    title: string;
    message?: string;
    confirmText: string;
    cancelText?: string;
    destructive?: boolean;
    onConfirm: () => void;
    onCancel?: () => void;
}) {
    if (destructive) tapWarning();
    if (Platform.OS === "ios") {
        ActionSheetIOS.showActionSheetWithOptions(
            {
                title,
                message,
                options: [confirmText, cancelText],
                destructiveButtonIndex: destructive ? 0 : undefined,
                cancelButtonIndex: 1,
            },
            (i) => (i === 0 ? onConfirm() : onCancel?.())
        );
        return;
    }
    Alert.alert(title, message, [
        { text: cancelText, style: "cancel", onPress: onCancel },
        { text: confirmText, style: destructive ? "destructive" : "default", onPress: onConfirm },
    ]);
}
