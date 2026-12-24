import SwiftUI

/// The dashboard's colours (PeriodSummaryCards, src/theme/accent.ts), light and dark. They live in the
/// widget's asset catalog (Assets.xcassets/Oz*.colorset, sRGB): a widget is drawn by iOS in another
/// process, where UIColor's dynamic closures can't follow, so code-built light/dark colours stay light.
enum Palette {
    static let background = Color("OzBackground")
    static let tile = Color("OzTile")
    static let chip = Color("OzChip")
    static let accent = Color("OzAccent")
    static let income = Color("OzIncome")
    static let worse = Color("OzWorse")
    static let separator = Color("OzSeparator")
}

/// SF Symbols for the app's categories and goal icons (the app uses the matching Ionicons)
enum Symbols {
    static func category(_ key: String?) -> String {
        switch key {
        case "groceries": return "cart"
        case "rent": return "house"
        case "utilities": return "bolt"
        case "transport": return "bus"
        case "private_transport": return "car"
        case "eating_out": return "fork.knife"
        case "shopping": return "bag"
        case "health": return "cross.case"
        case "entertainment": return "film"
        case "education": return "graduationcap"
        case "subscriptions": return "repeat"
        case "personal_care": return "sparkles"
        case "insurance": return "checkmark.shield"
        case "travel": return "airplane"
        case "other": return "ellipsis.circle"
        default: return "tag"
        }
    }

    static func goal(_ key: String?) -> String {
        switch key {
        case "savings": return "wallet.bifold"
        case "laptop": return "laptopcomputer"
        case "phone": return "iphone"
        case "school": return "graduationcap"
        case "plane": return "airplane"
        case "home": return "house"
        case "car": return "car"
        case "gift": return "gift"
        case "medical": return "cross.case"
        case "heart": return "heart"
        default: return "flag"
        }
    }
}
