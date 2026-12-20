// Understanding a spoken sentence: Apple Intelligence on the phone when it's there, the rules always.
// The model's reading is checked against what was said in merge.ts; phones without Apple Intelligence,
// or when it fails or is slow, get the rules' answer.
import { canUnderstandSpeech, parseSpokenCostWithAppleAi } from "../../../modules/receipt-ai";
import { mergeReading, type UnderstoodCost } from "./merge";
import { parseSpokenCost, type SpokenContext } from "./parseSpokenCost";

export type { UnderstoodCost };

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export async function understandSpokenCost(sentence: string, ctx: SpokenContext): Promise<UnderstoodCost> {
  const rules = parseSpokenCost(sentence, ctx);
  if (!canUnderstandSpeech()) return { ...rules, by: "rules" };
  try {
    const names = ctx.members.filter((m) => m.id !== ctx.meId).map((m) => String(m.name ?? "").trim()).filter(Boolean);
    const ai = await parseSpokenCostWithAppleAi(sentence, names, ymd(ctx.today));
    if (!ai || typeof ai !== "object") return { ...rules, by: "rules" };
    const merged = mergeReading(rules, ai, sentence, ctx);
    if (__DEV__) console.log("[voice] apple:", JSON.stringify(ai), "-> split", merged.split, "paidBy", merged.paidBy);
    return merged;
  } catch (e) {
    if (__DEV__) console.log("[voice] apple failed:", String((e as any)?.message ?? e));
    return { ...rules, by: "rules" };
  }
}
