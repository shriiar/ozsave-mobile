import SwiftUI
import WidgetKit

// MARK: - Building blocks

/// In the Clear and Tinted Home Screen styles iOS draws every shape in one colour (white), so a solid
/// panel would cover its own text. There panels become a faint see-through fill instead.
struct PanelFill<S: Shape>: ViewModifier {
    @Environment(\.widgetRenderingMode) private var mode
    let color: Color
    let shape: S
    let faint: Double
    func body(content: Content) -> some View {
        content.background(mode == .fullColor ? color : Color.white.opacity(faint), in: shape)
    }
}

extension View {
    func panel<S: Shape>(_ color: Color, in shape: S, faint: Double = 0.12) -> some View {
        modifier(PanelFill(color: color, shape: shape, faint: faint))
    }
}

/// A soft rounded panel, like the dashboard's grouped cards
struct Tile<Content: View>: View {
    var padding: CGFloat = 10
    @ViewBuilder var content: Content
    var body: some View {
        content
            .padding(.horizontal, padding + 2)
            .padding(.vertical, padding)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .panel(Palette.tile, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
    }
}

struct SmallLabel: View {
    let text: String
    var body: some View {
        Text(text).font(.system(size: 11)).foregroundStyle(.secondary).lineLimit(1)
    }
}

/// Orange dot + "This week"
struct Brand: View {
    let text: String
    var body: some View {
        HStack(spacing: 5) {
            Circle().fill(Palette.accent).frame(width: 7, height: 7).widgetAccentable()
            Text(text).font(.system(size: 11, weight: .medium)).foregroundStyle(.secondary).lineLimit(1)
        }
    }
}

/// "Thu" over "24"
struct DateTile: View {
    let day: String
    var body: some View {
        VStack(spacing: 0) {
            Text(Day.weekday(day)).font(.system(size: 9, weight: .medium)).foregroundStyle(Palette.accent).widgetAccentable()
            Text(Day.dayNumber(day)).font(.system(size: 13, weight: .semibold)).monospacedDigit()
        }
        .frame(width: 30, height: 32)
        .panel(Palette.chip, in: RoundedRectangle(cornerRadius: 8, style: .continuous), faint: 0.16)
    }
}

/// A housemate's first letter in a circle
struct Avatar: View {
    let name: String
    var body: some View {
        Text(String(name.prefix(1)).uppercased())
            .font(.system(size: 12, weight: .semibold))
            .frame(width: 30, height: 30)
            .panel(Palette.chip, in: Circle(), faint: 0.16)
    }
}

/// An SF Symbol on a soft orange square
struct IconTile: View {
    let symbol: String
    var body: some View {
        Image(systemName: symbol)
            .font(.system(size: 14, weight: .medium))
            .foregroundStyle(Palette.accent)
            .widgetAccentable()
            .frame(width: 30, height: 30)
            .panel(Palette.accent.opacity(0.15), in: RoundedRectangle(cornerRadius: 9, style: .continuous), faint: 0.16)
    }
}

/// Where a row's amount goes. Inline: at the right, beside the name. Below: under the name, beside the small
/// line, so the name gets the whole width (narrow panels). Beside: on the name's line, so the small line gets
/// the whole width (goals, whose small line is long).
enum RowStyle { case inline, amountBelow, amountBeside }

/// One line: something on the left, a name (and a small line under it), the amount on the right
struct ItemRow<Leading: View>: View {
    let title: String
    var subtitle: String? = nil
    let amount: String
    var amountColor: Color? = nil
    var trailingNote: String? = nil
    var style: RowStyle = .inline
    @ViewBuilder var leading: Leading

    var body: some View {
        switch style {
        case .amountBeside:
            HStack(spacing: 9) {
                leading
                VStack(alignment: .leading, spacing: 1) {
                    HStack(alignment: .firstTextBaseline, spacing: 4) {
                        Text(title).font(.system(size: 13)).lineLimit(1).minimumScaleFactor(0.8)
                        Spacer(minLength: 4)
                        HStack(alignment: .firstTextBaseline, spacing: 2) {
                            amountText.font(.system(size: 13, weight: .semibold))
                            if let trailingNote { Text(trailingNote).font(.system(size: 11)).foregroundStyle(.secondary).lineLimit(1) }
                        }
                        .fixedSize()
                    }
                    if let subtitle { SmallLabel(text: subtitle).minimumScaleFactor(0.8) }
                }
            }
        case .amountBelow:
            HStack(spacing: 8) {
                leading
                VStack(alignment: .leading, spacing: 1) {
                    Text(title).font(.system(size: 13, weight: .medium)).lineLimit(1).minimumScaleFactor(0.8)
                    HStack(alignment: .firstTextBaseline, spacing: 4) {
                        if let subtitle { SmallLabel(text: subtitle).minimumScaleFactor(0.75) }
                        Spacer(minLength: 2)
                        amountText.font(.system(size: 12, weight: .semibold)).layoutPriority(1)
                    }
                }
            }
        case .inline:
            HStack(spacing: 9) {
                leading
                VStack(alignment: .leading, spacing: 1) {
                    Text(title).font(.system(size: 13)).lineLimit(1).minimumScaleFactor(0.8)
                    if let subtitle { SmallLabel(text: subtitle) }
                }
                .layoutPriority(1)
                Spacer(minLength: 4)
                HStack(alignment: .firstTextBaseline, spacing: 2) {
                    amountText.font(.system(size: 13, weight: .semibold))
                    if let trailingNote { Text(trailingNote).font(.system(size: 11)).foregroundStyle(.secondary) }
                }
                .lineLimit(1)
                .fixedSize()
            }
        }
    }

    private var amountText: some View {
        Text(amount)
            .monospacedDigit()
            .foregroundStyle(amountColor ?? .primary)
            .lineLimit(1)
            .fixedSize()
    }
}

struct BillRow: View {
    let bill: WidgetBill
    var subtitle: String? = nil
    var style: RowStyle = .inline
    var body: some View {
        ItemRow(title: bill.name, subtitle: subtitle, amount: Money.text(bill.amount), style: style) { DateTile(day: bill.date) }
    }
}

struct BalanceRow: View {
    let balance: WidgetBalance
    var style: RowStyle = .inline
    var body: some View {
        ItemRow(
            title: balance.name,
            subtitle: balance.owe ? "You owe" : "Owes you",
            amount: Money.text(balance.amount),
            amountColor: balance.owe ? nil : Palette.income,
            style: style
        ) { Avatar(name: balance.name) }
    }
}

struct GoalRow: View {
    let goal: WidgetGoal
    var body: some View {
        let reached = goal.saved >= goal.target
        let pay = goal.perPay.flatMap { $0 > 0 ? "\(Money.text($0, wholeDollars: true)) each pay · " : nil } ?? ""
        ItemRow(
            title: goal.name,
            subtitle: reached ? "Ready" : "\(pay)by \(Day.short(goal.deadline))",
            amount: Money.text(goal.saved, wholeDollars: true),
            trailingNote: "/ \(Money.text(goal.target, wholeDollars: true))",
            style: .amountBeside
        ) { IconTile(symbol: Symbols.goal(goal.icon)) }
    }
}

struct CategoryRow: View {
    let category: WidgetCategory
    var subtitle: String? = nil
    var style: RowStyle = .inline
    var body: some View {
        ItemRow(title: category.label, subtitle: subtitle, amount: Money.text(category.amount), style: style) {
            IconTile(symbol: Symbols.category(category.key))
        }
    }
}

struct Thin: View {
    var body: some View { Rectangle().fill(Palette.separator.opacity(0.6)).frame(height: 0.5) }
}

func leftOverColor(_ v: Double) -> Color { v < -0.004 ? Palette.worse : Palette.income }

// MARK: - What the widget shows for a given day

struct Shown {
    let summary: Summary
    /// Bills from today on
    let bills: [WidgetBill]

    init(summary: Summary, on date: Date) {
        self.summary = summary
        let today = Day.key(date)
        bills = summary.bills.filter { $0.date >= today }
    }
}

/// Nothing written yet (never opened, or signed out), or the week has moved on since the app last wrote
enum WidgetState {
    case ready(Shown)
    case empty
    case newWeek

    init(entry: SummaryEntry) {
        guard let s = entry.summary else { self = .empty; return }
        if s.weekEnd < Day.key(entry.date) { self = .newWeek; return }
        self = .ready(Shown(summary: s, on: entry.date))
    }
}

// MARK: - Sizes

struct SmallView: View {
    let shown: Shown
    var body: some View {
        let s = shown.summary
        VStack(alignment: .leading, spacing: 0) {
            Brand(text: "Spent this week")
            Text(Money.text(s.spent))
                .font(.system(size: 30, weight: .semibold))
                .monospacedDigit()
                .minimumScaleFactor(0.6)
                .lineLimit(1)
                .padding(.top, 6)
            HStack(spacing: 4) {
                Text("Income").foregroundStyle(.secondary)
                Text(Money.text(s.income)).foregroundStyle(Palette.income).monospacedDigit()
            }
            .font(.system(size: 12, weight: .medium))
            .lineLimit(1)
            .minimumScaleFactor(0.8)
            .padding(.top, 2)
            Spacer(minLength: 6)
            if let bill = shown.bills.first {
                HStack(spacing: 8) {
                    DateTile(day: bill.date)
                    VStack(alignment: .leading, spacing: 1) {
                        Text(bill.name).font(.system(size: 12, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.8)
                        Text(Money.text(bill.amount)).font(.system(size: 11)).foregroundStyle(.secondary).monospacedDigit()
                    }
                }
            } else {
                VStack(alignment: .leading, spacing: 1) {
                    SmallLabel(text: "Left over")
                    Text(Money.text(s.leftOver))
                        .font(.system(size: 15, weight: .semibold))
                        .monospacedDigit()
                        .foregroundStyle(leftOverColor(s.leftOver))
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}

struct MediumView: View {
    let shown: Shown
    var body: some View {
        let s = shown.summary
        HStack(spacing: 8) {
            VStack(spacing: 8) {
                Tile {
                    VStack(alignment: .leading, spacing: 2) {
                        Brand(text: "Spent this week")
                        Spacer(minLength: 0)
                        Text(Money.text(s.spent))
                            .font(.system(size: 28, weight: .semibold))
                            .monospacedDigit()
                            .minimumScaleFactor(0.6)
                            .lineLimit(1)
                    }
                }
                .layoutPriority(1)
                Tile {
                    HStack(alignment: .center) {
                        VStack(alignment: .leading, spacing: 1) {
                            SmallLabel(text: "Income")
                            Text(Money.text(s.income))
                                .font(.system(size: 16, weight: .semibold)).monospacedDigit()
                        }
                        Spacer(minLength: 4)
                        VStack(alignment: .trailing, spacing: 1) {
                            SmallLabel(text: "Left over")
                            Text(Money.text(s.leftOver))
                                .font(.system(size: 16, weight: .semibold)).monospacedDigit()
                                .foregroundStyle(leftOverColor(s.leftOver))
                        }
                    }
                    .minimumScaleFactor(0.55)
                    .lineLimit(1)
                }
                // its own height, so the figures only shrink for width, never because the panel was squeezed
                .fixedSize(horizontal: false, vertical: true)
            }
            Tile {
                VStack(alignment: .leading, spacing: 0) {
                    Spacer(minLength: 0)
                    rows
                    Spacer(minLength: 0)
                }
            }
            .frame(width: 176)
        }
    }

    /// Next bill, then who you owe (or the bill after, or what you spent most on)
    @ViewBuilder private var rows: some View {
        let s = shown.summary
        let first: AnyView? = shown.bills.first.map { AnyView(BillRow(bill: $0, subtitle: "Next bill", style: .amountBelow)) }
        let second: AnyView? = {
            if s.inHouse, let b = s.balances.first { return AnyView(BalanceRow(balance: b, style: .amountBelow)) }
            if shown.bills.count > 1 { return AnyView(BillRow(bill: shown.bills[1], subtitle: "Then", style: .amountBelow)) }
            if let c = s.topSpend.first { return AnyView(CategoryRow(category: c, subtitle: "Most spent", style: .amountBelow)) }
            return nil
        }()
        if let first {
            first
            if let second { Thin().padding(.vertical, 8); second }
        } else if let second {
            VStack(alignment: .leading, spacing: 2) {
                SmallLabel(text: "No bills coming up")
            }
            Thin().padding(.vertical, 8)
            second
        } else {
            SmallLabel(text: "No bills coming up")
        }
    }
}

struct LargeView: View {
    let shown: Shown
    var body: some View {
        let s = shown.summary
        VStack(spacing: 8) {
            HStack {
                Brand(text: "This week")
                Spacer()
                SmallLabel(text: Day.range(s.weekStart, s.weekEnd))
            }
            .padding(.bottom, 2)
            HStack(spacing: 8) {
                stat("Spent", s.spent, nil)
                stat("Income", s.income, nil)
                stat("Left over", s.leftOver, leftOverColor(s.leftOver))
            }
            .frame(height: 58)
            if s.inHouse {
                HStack(spacing: 8) {
                    Tile {
                        VStack(alignment: .leading, spacing: 7) {
                            SmallLabel(text: "Next bills")
                            if shown.bills.isEmpty { SmallLabel(text: "None coming up") }
                            ForEach(Array(shown.bills.prefix(billSlots)), id: \.self) { b in compactBill(b) }
                        }
                    }
                    Tile {
                        VStack(alignment: .leading, spacing: 7) {
                            SmallLabel(text: "House")
                            if s.balances.isEmpty {
                                HStack(spacing: 6) {
                                    Image(systemName: "checkmark.circle").foregroundStyle(Palette.income)
                                    Text("All square").font(.system(size: 13)).lineLimit(1)
                                }
                            }
                            ForEach(Array(s.balances.prefix(2)), id: \.self) { b in compactBalance(b) }
                        }
                    }
                }
                .frame(minHeight: 108, maxHeight: .infinity)
            } else {
                Tile {
                    VStack(alignment: .leading, spacing: 7) {
                        SmallLabel(text: "Next bills")
                        if shown.bills.isEmpty { SmallLabel(text: "None coming up") }
                        let bills = Array(shown.bills.prefix(4))
                        LazyVGrid(columns: [GridItem(.flexible(), spacing: 14), GridItem(.flexible())], alignment: .leading, spacing: 7) {
                            ForEach(bills, id: \.self) { b in compactBill(b) }
                        }
                    }
                }
                .frame(minHeight: 108, maxHeight: .infinity)
            }
            bottom
        }
    }

    private func stat(_ label: String, _ value: Double, _ color: Color?) -> some View {
        Tile(padding: 9) {
            VStack(alignment: .leading, spacing: 2) {
                SmallLabel(text: label)
                Spacer(minLength: 0)
                Text(Money.text(value))
                    .font(.system(size: 19, weight: .semibold))
                    .monospacedDigit()
                    .foregroundStyle(color ?? .primary)
                    .minimumScaleFactor(0.6)
                    .lineLimit(1)
            }
        }
    }

    /// Half-width panels: the name gets its own line, the amount goes under it
    private func compactBill(_ b: WidgetBill) -> some View {
        HStack(spacing: 8) {
            DateTile(day: b.date)
            VStack(alignment: .leading, spacing: 1) {
                Text(b.name).font(.system(size: 13, weight: .medium)).lineLimit(1).minimumScaleFactor(0.8)
                Text(Money.text(b.amount)).font(.system(size: 12)).foregroundStyle(.secondary).monospacedDigit().lineLimit(1)
            }
        }
    }

    private func compactBalance(_ b: WidgetBalance) -> some View {
        BalanceRow(balance: b, style: .amountBelow)
    }

    private var goals: [WidgetGoal] { Array(shown.summary.goals.prefix(2)) }
    /// What fills the rest of the goals panel: what was spent most on this week
    private var spendRows: [WidgetCategory] { Array(shown.summary.topSpend.prefix(max(0, 2 - goals.count))) }
    /// With a short goals panel the bills panel has room for a third bill
    private var billSlots: Int { goals.count + spendRows.count >= 2 ? 2 : 3 }

    /// Goals first, then what was spent most on this week, two rows in all
    @ViewBuilder private var bottom: some View {
        if goals.isEmpty && spendRows.isEmpty {
            Tile {
                VStack(alignment: .leading, spacing: 4) {
                    SmallLabel(text: "Goals")
                    Text("Add a goal in OzSave to see it here.").font(.system(size: 13)).foregroundStyle(.secondary)
                }
            }
            .fixedSize(horizontal: false, vertical: true)
        } else {
            Tile {
                VStack(alignment: .leading, spacing: 0) {
                    if !goals.isEmpty {
                        SmallLabel(text: "Goals").padding(.bottom, 7)
                        ForEach(Array(goals.enumerated()), id: \.offset) { i, g in
                            if i > 0 { Thin().padding(.vertical, 7) }
                            GoalRow(goal: g)
                        }
                    }
                    if !spendRows.isEmpty {
                        SmallLabel(text: "Most spent on")
                            .padding(.top, goals.isEmpty ? 0 : 10)
                            .padding(.bottom, 7)
                        ForEach(Array(spendRows.enumerated()), id: \.offset) { i, c in
                            if i > 0 { Thin().padding(.vertical, 7) }
                            CategoryRow(category: c)
                        }
                    }
                }
            }
            .fixedSize(horizontal: false, vertical: true)
        }
    }
}

/// Before the app has written anything, after signing out, or once a new week has started
struct MessageView: View {
    let title: String
    let detail: String
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Brand(text: "OzSave")
            Spacer(minLength: 0)
            Text(title).font(.system(size: 15, weight: .semibold)).lineLimit(2).minimumScaleFactor(0.8)
            Text(detail).font(.system(size: 12)).foregroundStyle(.secondary).lineLimit(3).minimumScaleFactor(0.8)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}

/// Each size is designed on the biggest iPhones (the content area inside the widget's margins there). On a
/// smaller phone the layout still gets at least that much room, then the whole widget is scaled down evenly,
/// so the text shrinks with the widget instead of being cut.
struct FitToWidget<Content: View>: View {
    let reference: CGSize
    @ViewBuilder var content: Content

    var body: some View {
        GeometryReader { geo in
            let w = max(geo.size.width, 1), h = max(geo.size.height, 1)
            let scale = min(1, w / reference.width, h / reference.height)
            content
                .frame(width: w / scale, height: h / scale)
                .scaleEffect(scale)
                .frame(width: w, height: h)
        }
    }

    /// Content sizes on a 6.7"/6.9" iPhone: widget 170 / 364×170 / 364×382, less 16pt margins
    static func reference(for family: WidgetFamily) -> CGSize {
        switch family {
        case .systemMedium: return CGSize(width: 332, height: 138)
        case .systemLarge: return CGSize(width: 332, height: 350)
        default: return CGSize(width: 138, height: 138)
        }
    }
}

struct EverythingView: View {
    @Environment(\.widgetFamily) private var family
    let entry: SummaryEntry

    var body: some View {
        FitToWidget(reference: FitToWidget<EmptyView>.reference(for: family)) {
            switch WidgetState(entry: entry) {
            case .empty:
                MessageView(title: "Your week at a glance", detail: "Open OzSave to see it here.")
            case .newWeek:
                MessageView(title: "A new week has started", detail: "Open OzSave to update.")
            case .ready(let shown):
                switch family {
                case .systemMedium: MediumView(shown: shown)
                case .systemLarge: LargeView(shown: shown)
                default: SmallView(shown: shown)
                }
            }
        }
    }
}
