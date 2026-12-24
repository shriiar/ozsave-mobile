import SwiftUI
import WidgetKit

struct SummaryEntry: TimelineEntry {
    let date: Date
    let summary: Summary?
}

/// The app reloads the widget whenever it writes new numbers. On its own, the widget only moves at
/// midnight, so bills that have passed drop off and a finished week stops showing old totals.
struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> SummaryEntry {
        SummaryEntry(date: Date(), summary: .sample)
    }

    func getSnapshot(in context: Context, completion: @escaping (SummaryEntry) -> Void) {
        let real = Summary.load()
        // The widget gallery shows example numbers until there are real ones
        completion(SummaryEntry(date: Date(), summary: real ?? (context.isPreview ? .sample : nil)))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<SummaryEntry>) -> Void) {
        let summary = Summary.load()
        let now = Date()
        var entries = [SummaryEntry(date: now, summary: summary)]
        for day in 1...7 {
            entries.append(SummaryEntry(date: Day.add(day, to: now), summary: summary))
        }
        completion(Timeline(entries: entries, policy: .atEnd))
    }
}

struct OzSaveWidget: Widget {
    let kind = "OzSaveWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: Provider()) { entry in
            EverythingView(entry: entry)
                .containerBackground(for: .widget) { Palette.background }
                .widgetURL(URL(string: "ozsave://dashboard"))
        }
        .configurationDisplayName("This week")
        .description("What you spent, your income, next bills, the house and your goals.")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    }
}

@main
struct OzSaveWidgetBundle: WidgetBundle {
    var body: some Widget {
        OzSaveWidget()
    }
}
