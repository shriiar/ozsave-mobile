// The Siri card reads what you said with OzSave closed, so it can't use the app's JavaScript. This file is
// built into plugins/siri/siri-reader.js (`npm run build:siri-reader`), which the card runs on its own:
// the same rules as "Say it" and the Add bill card. Keep everything it imports free of React Native.
// Rebuild it after changing parseSpokenCost.ts or spokenBill.ts.
import { parseSpokenCost } from "../voice/parseSpokenCost";
import { parseSpokenBill } from "./spokenBill";

type Context = {
  meId?: string | null;
  members?: { id: string; name: string }[];
  history?: { name: string; category: string; count: number }[];
};

const g = globalThis as any;

/** JSON in, JSON out: the card hands over the sentence and who's in the house */
g.ozsaveReadCost = (sentence: string, contextJson: string): string => {
  const ctx: Context = JSON.parse(contextJson || "{}");
  return JSON.stringify(
    parseSpokenCost(sentence, {
      today: new Date(),
      meId: ctx.meId ?? null,
      members: ctx.members ?? [],
      history: ctx.history ?? [],
    })
  );
};

g.ozsaveReadBill = (sentence: string): string => JSON.stringify(parseSpokenBill(sentence, new Date()));
