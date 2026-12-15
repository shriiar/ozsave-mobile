// app/(user)/profile.tsx
//
// Profile, in the same iOS grouped style as the forms:
//   you (name, email) · HOUSE (name, house code with Copy/Share, every member, admin badge;
//   "Manage members" for the admin only) · Leave house · REQUESTS (admin only) · APPEARANCE · NOTIFICATIONS · Log out
import React, { useMemo, useState } from "react";
import Toast from "react-native-toast-message";
import {
  View,
  Text,
  Image,
  Pressable,
  StyleSheet,
  ScrollView,
  ActionSheetIOS,
  Alert,
  Platform,
} from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAuth } from "../../../src/context/AuthContext";
import { useBlocking } from "../../../src/components/BlockingOverlay";
import { UserApi, type LeaveCheck } from "../../../src/modules/user/api";
import { LeaveChecklistModal } from "../../../src/modules/user/LeaveChecklistModal";
import { AdminApi } from "../../../src/modules/admin/api";
import { HouseCodeRow, JoinRequestsSection } from "../../../src/modules/house/HouseCodeSection";
import { useTheme } from "../../../src/context/ThemeContext";
import { AppearancePicker } from "../../../src/components/AppearancePicker";
import { NotificationsToggle } from "../../../src/modules/notifications/NotificationsToggle";
import { typography } from "../../../src/theme/typography";
import { useScrollToTop } from "../../../src/hooks/useScrollToTop";
import { useRemountOnThemeRefocus } from "../../../src/hooks/useRemountOnThemeRefocus";
import { getAppleAuthorizationCode } from "../../../src/modules/auth/apple";
import { openPrivacyPolicy } from "../../../src/lib/legal";
import {
  SectionHeader,
  Separator,
  useTokens,
  type Tokens,
} from "../../../src/modules/cost/AddCostModal";

type Member = { _id: string; name?: string; email?: string };

function initials(name?: string) {
  const s = (name ?? "").trim();
  if (!s) return "?";
  return s
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

function Avatar({
  name,
  size,
  T,
  strong,
}: {
  name?: string;
  size: number;
  T: Tokens;
  strong?: boolean;
}) {
  return (
    <View
      style={[
        styles.avatar,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: strong ? T.accentAvatar : T.chip,
        },
      ]}
    >
      <Text
        style={{
          color: strong ? T.accent : T.muted,
          fontWeight: "700",
          fontSize: size * 0.36,
        }}
      >
        {initials(name)}
      </Text>
    </View>
  );
}

/** A tappable settings row: icon square, label, optional value, chevron. */
function NavRow({
  icon,
  tint,
  label,
  value,
  onPress,
  T,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  tint: string;
  label: string;
  value?: string;
  onPress: () => void;
  T: Tokens;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: pressed ? T.chip : "transparent" },
      ]}
      accessibilityRole="button"
    >
      <View style={[styles.iconSquare, { backgroundColor: tint }]}>
        <Ionicons name={icon} size={16} color="#FFFFFF" />
      </View>
      <Text style={[typography.body, { color: T.text, flex: 1 }]}>{label}</Text>
      {value ? (
        <Text style={[typography.body, { color: T.muted }]}>{value}</Text>
      ) : null}
      <Ionicons name="chevron-forward" size={16} color={T.placeholder} />
    </Pressable>
  );
}

export default function ProfileScreen() {
  const { user, logout, refreshUser } = useAuth();
  // Account-level actions freeze the whole app until they're done
  const blocking = useBlocking();
  const errText = (err: any) => err?.response?.data?.message || err?.message || "Please try again.";
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const T = useTokens(isDark);
  const insets = useSafeAreaInsets();
  const scrollRef = useScrollToTop<ScrollView>("/profile");
  const remountKey = useRemountOnThemeRefocus();

  const me = (user as any)?._id as string | undefined;
  const house = (user as any)?.house as
    | { _id?: string; name?: string; admin?: string | { _id: string }; members?: Member[] }
    | null
    | undefined;
  const adminId = house?.admin
    ? String(typeof house.admin === "object" ? house.admin._id : house.admin)
    : undefined;
  // The house creator is its admin; the server also gives them the admin role (which the admin screens check)
  const isAdmin = user?.role === "admin" || (!!me && adminId === String(me));

  // You first, then the admin, then everyone else by name
  const members = useMemo(() => {
    const list = [...(house?.members ?? [])];
    const rank = (m: Member) =>
      String(m._id) === String(me) ? 0 : String(m._id) === adminId ? 1 : 2;
    return list.sort(
      (a, b) => rank(a) - rank(b) || (a.name ?? "").localeCompare(b.name ?? ""),
    );
  }, [house?.members, me, adminId]);

  const [leaving, setLeaving] = useState(false);
  const houseName = house?.name || "this house";
  // "Before you can leave" checklist: every step still to do, shown together
  const [leaveCheck, setLeaveCheck] = useState<LeaveCheck | null>(null);

  async function performLeave() {
    try {
      await blocking.run(`Leaving ${houseName}…`, async () => {
        await UserApi.leaveHouse();
        // Re-reading the account drops the house; the old house's saved data is cleared with it
        await refreshUser();
      });
      Toast.show({ type: "success", text1: `You left ${houseName}`, position: "top" });
    } catch (err: any) {
      blocking.closeThenAlert("You can't leave yet", errText(err));
    }
  }

  // The admin is alone in the house: leaving deletes it and everything in it (their account stays)
  async function performDeleteHouse() {
    try {
      await blocking.run(`Deleting ${houseName}…`, async () => {
        await AdminApi.leaveAndDeleteHouse();
        await refreshUser();
      });
      Toast.show({ type: "success", text1: `${houseName} was deleted`, position: "top" });
    } catch (err: any) {
      blocking.closeThenAlert("Couldn't delete the house", errText(err));
    }
  }

  async function handleLeave() {
    if (leaving) return;
    // Ask the server for everything still to do, so it's one list instead of one refusal at a time
    setLeaving(true);
    let check: LeaveCheck;
    try {
      check = await UserApi.leaveCheck();
    } catch (err: any) {
      Alert.alert("Couldn't check", err?.response?.data?.message || err?.message || "Please try again.");
      return;
    } finally {
      setLeaving(false);
    }
    if (!check.canLeave) {
      setLeaveCheck(check);
      return;
    }

    if (check.aloneAdmin) {
      // Alone: nobody to hand it to, so the house goes
      Alert.alert(
        `Delete ${houseName}?`,
        `You're the only member, so leaving deletes the house and everything in it: all its shared costs, bills and payments. Your account, your incomes and your own costs and bills stay. This can't be undone.`,
        [
          { text: "Cancel", style: "cancel" },
          { text: "Delete house and leave", style: "destructive", onPress: () => performDeleteHouse() },
        ],
      );
      return;
    }
    Alert.alert(
      `Leave ${houseName}?`,
      "You'll lose access to this house's costs, bills and balances. Your past costs stay with the house." +
        (check.billsGoing?.length ? `\n\nBills you pay come with you:\n${check.billsGoing.map((b) => `• ${b}`).join("\n")}` : ""),
      [
        { text: "Cancel", style: "cancel" },
        { text: "Leave", style: "destructive", onPress: () => performLeave() },
      ],
    );
  }

  // ---- Delete account ----
  const [deletingAccount, setDeletingAccount] = useState(false);
  // "Before you can delete your account": same checklist as leaving the house
  const [deleteCheck, setDeleteCheck] = useState<LeaveCheck | null>(null);

  async function performDeleteAccount() {
    // Apple asks you to confirm once more (its own sheet, so before the app freezes); that lets the
    // server revoke Sign in with Apple
    let appleCode: string | undefined;
    if (user?.appleLinked && Platform.OS === "ios") {
      setDeletingAccount(true);
      try {
        const code = await getAppleAuthorizationCode();
        if (!code) return; // closed Apple's sheet: nothing deleted
        appleCode = code;
      } catch (err: any) {
        Alert.alert("Couldn't delete your account", errText(err));
        return;
      } finally {
        setDeletingAccount(false);
      }
    }
    try {
      await blocking.run("Deleting your account…", async () => {
        await UserApi.deleteAccount(appleCode);
        await logout();
        router.replace("/(auth)/login" as any);
      });
      Toast.show({ type: "success", text1: "Your account was deleted", position: "top" });
    } catch (err: any) {
      blocking.closeThenAlert("Couldn't delete your account", errText(err));
    }
  }

  async function handleDeleteAccount() {
    if (deletingAccount) return;
    let check: LeaveCheck | null = null;
    if (house) {
      setDeletingAccount(true);
      try {
        check = await UserApi.leaveCheck();
      } catch (err: any) {
        Alert.alert("Couldn't check", err?.response?.data?.message || err?.message || "Please try again.");
        return;
      } finally {
        setDeletingAccount(false);
      }
      if (!check.canLeave) {
        setDeleteCheck(check);
        return;
      }
    }

    const parts = [
      "Your incomes, your own costs and bills, and your settings will be deleted, and you'll be signed out.",
    ];
    if (check?.inHouse && check.aloneAdmin) {
      parts.push(`You're the only member of ${check.houseName || houseName}, so the house and everything in it goes too.`);
    } else if (check?.inHouse) {
      parts.push(`Costs you shared in ${check.houseName || houseName} stay there with your name, so everyone's balances still add up.`);
    }
    if (check?.billsGoing?.length) {
      // The server words these for leaving ("Gym goes with you as your own bill; …"): keep the name
      const names = check.billsGoing.map((b) => b.split(" goes with you")[0]);
      parts.push(`Bills you pay for others will stop:\n${names.map((b) => `• ${b}`).join("\n")}`);
    }
    parts.push("This can't be undone.");

    Alert.alert("Delete your account?", parts.join("\n\n"), [
      { text: "Cancel", style: "cancel" },
      { text: "Delete account", style: "destructive", onPress: () => performDeleteAccount() },
    ]);
  }

  async function performLogout() {
    try {
      await blocking.run("Logging out…", async () => {
        try {
          await logout();
        } finally {
          router.replace("/(auth)/login" as any);
        }
      });
    } catch {
      // Signed out on this phone either way
    }
  }

  function handleLogout() {
    const title = "Log out";
    const message = "Are you sure you want to log out?";
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title,
          message,
          options: ["Log out", "Cancel"],
          destructiveButtonIndex: 0,
          cancelButtonIndex: 1,
        },
        (i) => {
          if (i === 0) performLogout();
        },
      );
    } else {
      Alert.alert(title, message, [
        { text: "Cancel", style: "cancel" },
        {
          text: "Log out",
          style: "destructive",
          onPress: () => performLogout(),
        },
      ]);
    }
  }

  if (!user) return null;

  return (
    // Wrapped in a View: the native tab bar adds its own top inset to a scroll view that is the screen's
    // first child (and ignores contentInsetAdjustmentBehavior there), doubling the status-bar space
    <View key={remountKey} style={{ flex: 1, backgroundColor: T.page }}>
      <ScrollView
        ref={scrollRef}
        // We pad for the status bar ourselves; without this iOS adds its own inset after a push/pop
        contentInsetAdjustmentBehavior="never"
        style={{ flex: 1, backgroundColor: T.page }}
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: insets.top + 12,
          paddingBottom: insets.bottom + 110,
          gap: 12,
        }}
      >
        <Text
          style={[
            typography.largeTitle,
            { color: T.text, fontWeight: "700", marginBottom: 4 },
          ]}
        >
          Profile
        </Text>

        {/* You */}
        <View style={[styles.card, styles.meCard, { backgroundColor: T.card }]}>
          {user.imageUrl ? (
            <Image source={{ uri: user.imageUrl }} style={styles.photo} />
          ) : (
            <Avatar name={user.name} size={60} T={T} strong />
          )}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text
              style={[typography.title3, { color: T.text, fontWeight: "600" }]}
              numberOfLines={1}
            >
              {user.name}
            </Text>
            <Text
              style={[typography.subheadline, { color: T.muted, marginTop: 2 }]}
              numberOfLines={1}
            >
              {user.email}
            </Text>
            {isAdmin && house ? (
              <View
                style={[styles.rolePill, { backgroundColor: T.accentSoft }]}
              >
                <Ionicons name="shield-checkmark" size={11} color={T.accent} />
                <Text
                  style={[
                    typography.caption1,
                    { color: T.accent, fontWeight: "600" },
                  ]}
                >
                  House admin
                </Text>
              </View>
            ) : null}
          </View>
        </View>

        {/* House and its members */}
        <SectionHeader title="HOUSE" T={T} />
        {house ? (
          <View style={[styles.card, { backgroundColor: T.card }]}>
            <View style={styles.houseRow}>
              <View style={[styles.houseIcon, { backgroundColor: T.accent }]}>
                <Ionicons name="home" size={18} color="#FFFFFF" />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text
                  style={[typography.headline, { color: T.text }]}
                  numberOfLines={1}
                >
                  {house.name || "Your house"}
                </Text>
                <Text
                  style={[
                    typography.footnote,
                    { color: T.muted, marginTop: 1 },
                  ]}
                >
                  {members.length === 1
                    ? "1 member"
                    : `${members.length} members`}
                </Text>
              </View>
            </View>

            <Separator T={T} inset={16} />
            <HouseCodeRow T={T} isAdmin={isAdmin} houseId={house._id ? String(house._id) : undefined} />

            {members.map((m) => {
              const isMe = String(m._id) === String(me);
              const isHouseAdmin = String(m._id) === adminId;
              return (
                <View key={m._id}>
                  <Separator T={T} inset={60} />
                  <View style={styles.memberRow}>
                    <Avatar name={m.name} size={34} T={T} strong={isMe} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text
                        style={[typography.body, { color: T.text }]}
                        numberOfLines={1}
                      >
                        {m.name || "Housemate"}
                        {isMe ? (
                          <Text style={{ color: T.muted }}> (you)</Text>
                        ) : null}
                      </Text>
                      {m.email ? (
                        <Text
                          style={[
                            typography.footnote,
                            { color: T.muted, marginTop: 1 },
                          ]}
                          numberOfLines={1}
                        >
                          {m.email}
                        </Text>
                      ) : null}
                    </View>
                    {isHouseAdmin ? (
                      <View style={[styles.badge, { backgroundColor: T.chip }]}>
                        <Text
                          style={[
                            typography.caption1,
                            { color: T.muted, fontWeight: "600" },
                          ]}
                        >
                          Admin
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </View>
              );
            })}

            {/* Only the admin manages who's in the house */}
            {isAdmin ? (
              <>
                <Separator T={T} inset={0} />
                <NavRow
                  icon="people"
                  tint="#007AFF"
                  label="Manage members"
                  onPress={() => router.push("/profile/users" as any)}
                  T={T}
                />
              </>
            ) : null}

            <Separator T={T} inset={0} />
            <Pressable
              onPress={handleLeave}
              disabled={leaving}
              style={({ pressed }) => [styles.leaveRow, pressed ? { backgroundColor: T.chip } : null]}
              accessibilityRole="button"
            >
              <Text style={[typography.body, { color: T.danger, opacity: leaving ? 0.5 : 1 }]}>
                {leaving ? "Leaving…" : "Leave house"}
              </Text>
            </Pressable>
          </View>
        ) : (
          <View
            style={[styles.card, styles.noHouse, { backgroundColor: T.card }]}
          >
            <Ionicons name="home-outline" size={26} color={T.muted} />
            <Text
              style={[typography.headline, { color: T.text, marginTop: 8 }]}
            >
              You're not in a house yet
            </Text>
            <Text
              style={[
                typography.footnote,
                { color: T.muted, textAlign: "center", marginTop: 4 },
              ]}
            >
              Ask someone in a house for its code, then paste it on the Home
              tab to ask to join.
            </Text>
          </View>
        )}

        {/* People asking to join with the code (admin only) */}
        {house && isAdmin ? <JoinRequestsSection T={T} /> : null}

        {/* Appearance */}
        <SectionHeader title="APPEARANCE" T={T} />
        <AppearancePicker />

        {/* Notifications */}
        <SectionHeader title="NOTIFICATIONS" T={T} />
        <View style={[styles.card, { backgroundColor: T.card }]}>
          <View style={styles.row}>
            <View style={[styles.iconSquare, { backgroundColor: "#FF3B30" }]}>
              <Ionicons name="notifications" size={15} color="#FFFFFF" />
            </View>
            <Text style={[typography.body, { color: T.text, flex: 1 }]}>
              Notifications
            </Text>
            <NotificationsToggle />
          </View>
        </View>
        <Text style={[typography.footnote, { color: T.muted, paddingHorizontal: 16, marginTop: -4 }]}>
          When someone adds, changes or deletes a cost or bill you're on, for payments to confirm, and for house requests.
        </Text>

        {/* Privacy policy */}
        <View style={[styles.card, { backgroundColor: T.card, marginTop: 12 }]}>
          <NavRow icon="hand-left" tint="#8E8E93" label="Privacy Policy" onPress={openPrivacyPolicy} T={T} />
        </View>

        {/* Log out */}
        <Pressable
          onPress={handleLogout}
          style={({ pressed }) => [
            styles.card,
            styles.logout,
            { backgroundColor: pressed ? T.chip : T.card, marginTop: 12 },
          ]}
          accessibilityRole="button"
        >
          <Text
            style={[typography.body, { color: T.danger, fontWeight: "500" }]}
          >
            Log out
          </Text>
        </Pressable>

        {/* Delete account: quieter than Log out, at the very end */}
        <Pressable
          onPress={handleDeleteAccount}
          disabled={deletingAccount}
          style={({ pressed }) => [styles.deleteAccount, { opacity: pressed ? 0.5 : 1 }]}
          accessibilityRole="button"
          accessibilityLabel="Delete account"
        >
          <Text style={[typography.subheadline, { color: T.danger }]}>
            {deletingAccount ? "Deleting account…" : "Delete account"}
          </Text>
        </Pressable>
      </ScrollView>

      <LeaveChecklistModal
        open={!!leaveCheck}
        onClose={() => setLeaveCheck(null)}
        check={leaveCheck}
        title={`Before you can leave ${leaveCheck?.houseName || houseName}`}
      />
      <LeaveChecklistModal
        open={!!deleteCheck}
        onClose={() => setDeleteCheck(null)}
        check={deleteCheck}
        title="Before you can delete your account"
        retry="Delete account"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 14, overflow: "hidden" },
  leaveRow: { paddingVertical: 13, alignItems: "center" },
  meCard: { flexDirection: "row", alignItems: "center", gap: 14, padding: 16 },
  photo: { width: 60, height: 60, borderRadius: 30 },
  avatar: { alignItems: "center", justifyContent: "center" },
  rolePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    alignSelf: "flex-start",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    marginTop: 6,
  },
  houseRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  houseIcon: {
    width: 34,
    height: 34,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  memberRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    minHeight: 50,
  },
  iconSquare: {
    width: 30,
    height: 30,
    borderRadius: 7,
    alignItems: "center",
    justifyContent: "center",
  },
  noHouse: { alignItems: "center", paddingVertical: 22, paddingHorizontal: 24 },
  logout: { alignItems: "center", justifyContent: "center", minHeight: 50 },
  deleteAccount: { alignItems: "center", justifyContent: "center", minHeight: 44, marginTop: 4 },
});
