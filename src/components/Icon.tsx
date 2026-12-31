// Apple's own icons (SF Symbols) on iPhone, in place of the Ionicons set.
//
// Screens keep writing <Ionicons name="cart-outline" size={14} color={...} /> exactly as before; this
// draws the matching SF Symbol at the same size and colour, so icons sit with the text the way they do in
// Apple's apps. A name with no match here (or Android) still draws the old Ionicons icon.
import React from "react";
import { Platform, StyleSheet, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import { Ionicons as IoniconsFont } from "@expo/vector-icons";
import { SymbolView, type SymbolViewProps } from "expo-symbols";

const SF: Record<string, string> = {
    add: "plus",
    "add-circle": "plus.circle.fill",
    airplane: "airplane",
    "airplane-outline": "airplane",
    alert: "exclamationmark",
    "alert-circle": "exclamationmark.circle.fill",
    "alert-circle-outline": "exclamationmark.circle",
    "apps-outline": "square.grid.2x2",
    "arrow-down": "arrow.down",
    "arrow-up": "arrow.up",
    bag: "bag.fill",
    "bag-check-outline": "bag.badge.checkmark",
    "bag-outline": "bag",
    "bar-chart-outline": "chart.bar",
    "briefcase-outline": "briefcase",
    bus: "bus.fill",
    "bus-outline": "bus",
    calendar: "calendar",
    "calendar-outline": "calendar",
    camera: "camera.fill",
    "camera-outline": "camera",
    car: "car.fill",
    "car-outline": "car",
    card: "creditcard.fill",
    "card-outline": "creditcard",
    cart: "cart.fill",
    "cart-outline": "cart",
    "cash-outline": "banknote",
    "chatbubble-ellipses": "ellipsis.bubble.fill",
    "cloud-offline-outline": "icloud.slash",
    checkmark: "checkmark",
    "checkmark-circle": "checkmark.circle.fill",
    "checkmark-done-outline": "checkmark.circle",
    "chevron-back": "chevron.left",
    "chevron-down": "chevron.down",
    "chevron-forward": "chevron.right",
    "chevron-up": "chevron.up",
    close: "xmark",
    "close-circle": "xmark.circle.fill",
    "copy-outline": "doc.on.doc",
    "ellipsis-horizontal": "ellipsis",
    "ellipsis-horizontal-circle-outline": "ellipsis.circle",
    film: "film.fill",
    "film-outline": "film",
    flag: "flag.fill",
    "flag-outline": "flag",
    "flash-outline": "bolt",
    "funnel-outline": "line.3.horizontal.decrease.circle",
    gift: "gift.fill",
    "gift-outline": "gift",
    "hand-left": "hand.raised.fill",
    heart: "heart.fill",
    "heart-outline": "heart",
    "help-circle-outline": "questionmark.circle",
    home: "house.fill",
    "home-outline": "house",
    "information-circle": "info.circle.fill",
    "information-circle-outline": "info.circle",
    key: "key.fill",
    "laptop-outline": "laptopcomputer",
    "list-outline": "list.bullet",
    "lock-closed": "lock.fill",
    "lock-closed-outline": "lock",
    "log-out-outline": "rectangle.portrait.and.arrow.right",
    "medkit-outline": "cross.case",
    mic: "mic.fill",
    "mic-outline": "mic",
    notifications: "bell.fill",
    "options-outline": "slider.horizontal.3",
    "people-outline": "person.2",
    person: "person.fill",
    "person-add": "person.badge.plus",
    "person-outline": "person",
    "phone-portrait-outline": "iphone",
    "pie-chart-outline": "chart.pie",
    "pricetag-outline": "tag",
    "receipt-outline": "receipt",
    refresh: "arrow.clockwise",
    remove: "minus",
    "remove-circle-outline": "minus.circle",
    repeat: "repeat",
    "repeat-outline": "repeat",
    "restaurant-outline": "fork.knife",
    school: "graduationcap.fill",
    "school-outline": "graduationcap",
    "share-outline": "square.and.arrow.up",
    "shield-checkmark": "checkmark.shield.fill",
    "shield-checkmark-outline": "checkmark.shield",
    sparkles: "sparkles",
    "swap-horizontal-outline": "arrow.left.arrow.right",
    "sparkles-outline": "sparkles",
    "stats-chart": "chart.bar.fill",
    "time-outline": "clock",
    "trash-outline": "trash",
    "wallet-outline": "wallet.pass",
    warning: "exclamationmark.triangle.fill",
};

/** SF Symbols sit a little larger in their box than Ionicons; this keeps them the same visual size */
const SCALE = 0.92;

type Props = {
    name: string;
    size?: number;
    color?: string;
    style?: StyleProp<TextStyle | ViewStyle>;
    accessibilityLabel?: string;
    testID?: string;
};

/** Symbols that only exist from iOS 17; older phones keep the Ionicons drawing for these */
const NEEDS_17 = new Set(["receipt"]);
const IOS_MAJOR = Platform.OS === "ios" ? parseInt(String(Platform.Version), 10) || 0 : 0;

function symbolFor(name: string): string | undefined {
    if (Platform.OS !== "ios") return undefined;
    const s = SF[name];
    if (!s || (NEEDS_17.has(s) && IOS_MAJOR < 17)) return undefined;
    return s;
}

function IconView({ name, size = 12, color, style, ...rest }: Props) {
    const symbol = symbolFor(name);
    if (!symbol) return <IoniconsFont name={name as any} size={size} color={color} style={style as any} {...rest} />;
    // Only the outer box's spacing carries over; text styles (font, colour) mean nothing to a symbol
    const flat = (StyleSheet.flatten(style) ?? {}) as ViewStyle & TextStyle;
    const { color: _c, fontSize: _f, fontWeight: _w, lineHeight: _l, textAlign: _t, ...box } = flat;
    return (
        <View
            style={[{ width: size, height: size, alignItems: "center", justifyContent: "center" }, box]}
            // Silent for VoiceOver, like the old icon font, unless given a label of its own. A row reads out its
            // children's labels, and a symbol's built-in one ("shopping cart") would otherwise start every row;
            // a blank label stops that (an empty one is ignored and the symbol's own is read instead).
            accessible={!!rest.accessibilityLabel}
            accessibilityElementsHidden={!rest.accessibilityLabel}
            {...rest}
            accessibilityLabel={rest.accessibilityLabel || " "}
        >
            <SymbolView
                name={symbol as SymbolViewProps["name"]}
                size={size * SCALE}
                tintColor={color ?? (flat.color as string | undefined)}
                type="monochrome"
                resizeMode="scaleAspectFit"
                style={{ width: size, height: size }}
                fallback={<IoniconsFont name={name as any} size={size} color={color ?? (flat.color as string | undefined)} />}
            />
        </View>
    );
}

/** Same name and shape as the Ionicons component it replaces (glyphMap included, for the icon-name types) */
export const Ionicons = Object.assign(IconView, { glyphMap: IoniconsFont.glyphMap });
