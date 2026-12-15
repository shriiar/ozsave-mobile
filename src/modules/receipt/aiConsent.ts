// src/modules/receipt/aiConsent.ts
//
// Before the first receipt scan, ask once (per account, on this phone) whether it's OK to send the
// receipt's text to DeepSeek. Apple requires apps to say which outside AI gets personal data and to
// ask first (App Review Guideline 5.1.2(i)).
import { Alert } from "react-native";
import * as SecureStore from "expo-secure-store";
import { openPrivacyPolicy } from "../../lib/legal";

const keyFor = (userId: string) => `ozsave_ai_receipt_consent_${userId.replace(/[^A-Za-z0-9._-]/g, "")}`;

export async function hasReceiptAiConsent(userId: string) {
    try {
        return (await SecureStore.getItemAsync(keyFor(userId))) === "yes";
    } catch {
        return false;
    }
}

/** Resolves true once the person has allowed it (now or before), false if they said not now */
export async function ensureReceiptAiConsent(userId: string): Promise<boolean> {
    if (await hasReceiptAiConsent(userId)) return true;

    return new Promise((resolve) => {
        Alert.alert(
            "Read receipts with AI?",
            "To turn a receipt into items, OzSave sends the text read from your photo to DeepSeek, an AI service. " +
                "The photo itself, your name and your email aren't sent.",
            [
                {
                    text: "Privacy Policy",
                    onPress: () => {
                        openPrivacyPolicy();
                        resolve(false);
                    },
                },
                { text: "Not now", style: "cancel", onPress: () => resolve(false) },
                {
                    text: "Allow",
                    style: "default",
                    isPreferred: true,
                    onPress: async () => {
                        try {
                            await SecureStore.setItemAsync(keyFor(userId), "yes");
                        } catch {
                            // Asked again next time; fine
                        }
                        resolve(true);
                    },
                },
            ],
            { cancelable: true, onDismiss: () => resolve(false) }
        );
    });
}
