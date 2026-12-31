// src/modules/admin/MemberMenu.tsx
//
// The house admin's ··· button on each member (House page). Tapping it opens iOS's own menu, which grows out
// of the button: Make admin, Remove from house. Tap outside to cancel.
// useMemberActions holds what those do: the checks, the confirmations, and the "Before you can remove" list.
import React, { useState } from "react";
import { tapRemove } from "@/src/lib/haptics";
import { ActivityIndicator, Alert, View } from "react-native";
import { MenuView } from "@react-native-menu/menu";
import Toast from "react-native-toast-message";
import { Ionicons } from "@/src/components/Icon";

import { useAuth } from "@/src/context/AuthContext";
import { queryClient } from "../../lib/queryClient";
import { AdminApi, type RemoveCheck } from "./api";
import { LeaveChecklistModal, exitLoansText } from "../user/LeaveChecklistModal";
import type { Tokens } from "../cost/AddCostModal";

type Member = { _id: string; name?: string; email?: string };

const errText = (err: any) => err?.response?.data?.message || err?.message || "Please try again.";

export function useMemberActions() {
    const { refreshUser } = useAuth();
    const [busyId, setBusyId] = useState<string | null>(null);
    const [removeCheck, setRemoveCheck] = useState<{ name: string; check: RemoveCheck } | null>(null);

    async function confirmRemove(m: Member) {
        const name = m.name || "this member";
        // Ask the server for everything still to do, so it's one list instead of one refusal at a time
        setBusyId(m._id);
        let check: RemoveCheck;
        try {
            check = await AdminApi.removeCheck(m._id);
        } catch (err: any) {
            Alert.alert("Couldn't check", errText(err));
            return;
        } finally {
            setBusyId(null);
        }
        if (!check.canRemove) {
            setRemoveCheck({ name, check });
            return;
        }
        Alert.alert(
            `Remove ${name} from the house?`,
            `${name} will lose access to this house's costs, bills and balances. They can ask to join again with the house code.` +
                exitLoansText(check, name) +
                (check.billsGoing.length ? `\n\nBills they pay go with them:\n${check.billsGoing.map((b) => `• ${b}`).join("\n")}` : ""),
            [
                { text: "Cancel", style: "cancel" },
                { text: "Remove", style: "destructive", onPress: () => removeMember(m) },
            ]
        );
    }

    async function removeMember(m: Member) {
        setBusyId(m._id);
        try {
            await AdminApi.removeMember(m._id);
            // Members come from your profile, so reload it to drop them from the list
            await refreshUser().catch(() => {});
            // Their bills may have been deleted and splits changed: every screen reloads next time it shows
            queryClient.invalidateQueries();
            tapRemove(); // they leave the list, so no pop-up needed
        } catch (err: any) {
            // Otherwise the server says why (money still to settle), so show it in full
            Alert.alert(`Can't remove ${m.name || "them"} yet`, errText(err));
        } finally {
            setBusyId(null);
        }
    }

    function confirmMakeAdmin(m: Member) {
        const name = m.name || "this member";
        Alert.alert(
            `Make ${name} the admin?`,
            `A house has one admin. ${name} will take over approving new people and managing the house, and you'll become a regular member. Only ${name} can make you admin again.`,
            [
                { text: "Cancel", style: "cancel" },
                { text: "Make admin", style: "destructive", onPress: () => makeAdmin(m) },
            ]
        );
    }

    async function makeAdmin(m: Member) {
        setBusyId(m._id);
        try {
            await AdminApi.handoverControl(m._id);
            // You're not the admin any more: reload your profile (roles, badges, these menus)
            await refreshUser().catch(() => {});
            Toast.show({ type: "success", text1: `${m.name || "They"} is now the admin`, text2: "You're a regular member of the house.", position: "top" });
        } catch (err: any) {
            Toast.show({ type: "error", text1: "Couldn't change the admin", text2: errText(err), position: "top" });
        } finally {
            setBusyId(null);
        }
    }

    const removeChecklist = (
        <LeaveChecklistModal
            open={!!removeCheck}
            onClose={() => setRemoveCheck(null)}
            check={removeCheck?.check ?? null}
            title={`Before you can remove ${removeCheck?.name ?? "them"}`}
            retry="Remove from house"
            noAction={["settle"]}
            who={removeCheck?.name ?? null}
        />
    );

    return { busyId, confirmMakeAdmin, confirmRemove, removeChecklist };
}

/** The ··· button; iOS's menu opens from it on a tap */
export function MemberMenu({
    member,
    T,
    busy,
    disabled,
    onMakeAdmin,
    onRemove,
}: {
    member: Member;
    T: Tokens;
    busy: boolean;
    disabled: boolean;
    onMakeAdmin: () => void;
    onRemove: () => void;
}) {
    if (busy) return <ActivityIndicator size="small" color={T.muted} style={{ width: 30 }} />;
    // Another member's action is waiting on the server: nothing to tap until it's done
    if (disabled)
        return (
            <View style={{ width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: T.chip, opacity: 0.4 }}>
                <Ionicons name="ellipsis-horizontal" size={17} color={T.text} />
            </View>
        );
    return (
        <MenuView
            title={member.name || member.email}
            shouldOpenOnLongPress={false}
            onPressAction={({ nativeEvent }) => {
                if (nativeEvent.event === "admin") onMakeAdmin();
                if (nativeEvent.event === "remove") onRemove();
            }}
            actions={[
                { id: "admin", title: "Make admin", image: "person.badge.shield.checkmark" },
                { id: "remove", title: "Remove from house", image: "person.badge.minus", attributes: { destructive: true } },
            ]}
        >
            {/* A plain view: the menu itself takes the tap */}
            <View
                accessible
                accessibilityRole="button"
                accessibilityLabel={`Options for ${member.name || "this member"}`}
                style={{ width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: T.chip }}
            >
                <Ionicons name="ellipsis-horizontal" size={17} color={T.text} />
            </View>
        </MenuView>
    );
}
