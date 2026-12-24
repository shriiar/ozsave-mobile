import Foundation

/// What the app writes for the widget (src/modules/widget/sync.ts): one JSON string under "summary" in the
/// shared App Group. Amounts are dollars; days are "YYYY-MM-DD" in the phone's own time zone.
let appGroup = "group.com.shriiar.ozsave"
let summaryKey = "summary"

struct WidgetBill: Codable, Hashable {
    let name: String
    let date: String
    let amount: Double
    let category: String?
}

struct WidgetBalance: Codable, Hashable {
    let name: String
    let amount: Double
    /// true: you owe them · false: they owe you
    let owe: Bool
}

struct WidgetGoal: Codable, Hashable {
    let name: String
    let icon: String?
    let saved: Double
    let target: Double
    let perPay: Double?
    let deadline: String
}

struct WidgetCategory: Codable, Hashable {
    let key: String
    let label: String
    let amount: Double
}

struct Summary: Codable {
    let v: Int
    /// Monday and Sunday of the week the totals are for
    let weekStart: String
    let weekEnd: String
    let spent: Double
    let income: Double
    let leftOver: Double
    let inHouse: Bool
    /// Your share of the next bills, nearest first (up to 4)
    let bills: [WidgetBill]
    /// Who you owe and who owes you, biggest first (up to 2)
    let balances: [WidgetBalance]
    /// Goals still going, nearest date first (up to 2)
    let goals: [WidgetGoal]
    /// What you spent most on this week (up to 3)
    let topSpend: [WidgetCategory]

    static func load() -> Summary? {
        guard
            let json = UserDefaults(suiteName: appGroup)?.string(forKey: summaryKey),
            let data = json.data(using: .utf8)
        else { return nil }
        return try? JSONDecoder().decode(Summary.self, from: data)
    }

    /// Shown in the widget gallery and while the widget loads
    static let sample = Summary(
        v: 1,
        weekStart: Day.key(Day.monday(of: Date())),
        weekEnd: Day.key(Calendar.current.date(byAdding: .day, value: 6, to: Day.monday(of: Date()))!),
        spent: 284,
        income: 720,
        leftOver: 436,
        inHouse: true,
        bills: [
            WidgetBill(name: "Rent", date: Day.key(Day.add(2, to: Date())), amount: 520, category: "rent"),
            WidgetBill(name: "Internet", date: Day.key(Day.add(4, to: Date())), amount: 75, category: "utilities"),
        ],
        balances: [
            WidgetBalance(name: "Sam", amount: 36.5, owe: true),
            WidgetBalance(name: "Alex", amount: 12, owe: false),
        ],
        goals: [
            WidgetGoal(name: "Holiday", icon: "plane", saved: 1240, target: 2000, perPay: 45, deadline: Day.key(Day.add(70, to: Date()))),
            WidgetGoal(name: "New car", icon: "car", saved: 3100, target: 8000, perPay: 120, deadline: Day.key(Day.add(230, to: Date()))),
        ],
        topSpend: [
            WidgetCategory(key: "groceries", label: "Groceries", amount: 132),
            WidgetCategory(key: "private_transport", label: "Fuel", amount: 78),
        ]
    )
}

/// "YYYY-MM-DD" days in the phone's calendar
enum Day {
    private static let parser: DateFormatter = {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = .current
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()

    static func date(_ key: String) -> Date? { parser.date(from: key) }
    static func key(_ date: Date) -> String { parser.string(from: date) }
    static func add(_ days: Int, to date: Date) -> Date {
        Calendar.current.date(byAdding: .day, value: days, to: Calendar.current.startOfDay(for: date))!
    }
    static func monday(of date: Date) -> Date {
        let start = Calendar.current.startOfDay(for: date)
        let weekday = Calendar.current.component(.weekday, from: start) // 1 = Sunday
        return add(-((weekday + 5) % 7), to: start)
    }

    private static func format(_ date: Date, _ template: String) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_AU")
        f.setLocalizedDateFormatFromTemplate(template)
        return f.string(from: date)
    }

    /// "Thu"
    static func weekday(_ key: String) -> String { date(key).map { format($0, "EEE") } ?? "" }
    /// "24"
    static func dayNumber(_ key: String) -> String { date(key).map { String(Calendar.current.component(.day, from: $0)) } ?? "" }
    /// "1 Mar", or "Mar 2028" when it's not this year
    static func short(_ key: String) -> String {
        guard let d = date(key) else { return "" }
        let sameYear = Calendar.current.component(.year, from: d) == Calendar.current.component(.year, from: Date())
        return sameYear ? format(d, "d MMM") : format(d, "MMM yyyy")
    }
    /// "15 – 21 Dec", or "29 Dec – 4 Jan" across months
    static func range(_ start: String, _ end: String) -> String {
        guard let s = date(start), let e = date(end) else { return "" }
        let sameMonth = Calendar.current.component(.month, from: s) == Calendar.current.component(.month, from: e)
        return sameMonth ? "\(format(s, "d")) – \(format(e, "d MMM"))" : "\(format(s, "d MMM")) – \(format(e, "d MMM"))"
    }
}

/// "$284", "$42.50", "−$284", "$1,240": cents when there are some, like the app, but not from $1,000
/// up (room is short) or when asked for whole dollars (goal amounts)
enum Money {
    static func text(_ value: Double, wholeDollars: Bool = false) -> String {
        let v = value.isFinite ? value : 0
        let rounded = (abs(v) * 100).rounded() / 100
        let showCents = !wholeDollars && rounded < 1000 && abs(rounded - rounded.rounded()) >= 0.005
        let f = NumberFormatter()
        f.locale = Locale(identifier: "en_AU")
        f.numberStyle = .decimal
        f.minimumFractionDigits = showCents ? 2 : 0
        f.maximumFractionDigits = showCents ? 2 : 0
        let body = f.string(from: NSNumber(value: showCents ? rounded : rounded.rounded())) ?? "0"
        return (v < -0.004 ? "−$" : "$") + body
    }
}
