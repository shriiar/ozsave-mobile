// Adding with no internet (phase 4): the React Query set-up offlineSaves.ts relies on. A new cost waits while
// offline, is sent once when the server's back, keeps waiting through an app restart (saved and loaded
// again), and a refusal from the server isn't tried again. `npm run test:optimistic`
import { test } from "node:test";
import assert from "node:assert/strict";
import { QueryClient, MutationObserver, dehydrate, hydrate, onlineManager } from "@tanstack/query-core";

const KEY = ["cost-save", "add"];
const noAnswer = (e: any) => !e?.response;

/** A client set up as offlineSaves.ts does: adds wait for the internet, everything else doesn't */
function client(send: (v: any) => Promise<unknown>) {
    const qc = new QueryClient({ defaultOptions: { mutations: { networkMode: "always" } } });
    qc.setMutationDefaults(KEY, {
        mutationFn: send,
        networkMode: "online",
        retry: (n: number, e: unknown) => noAnswer(e) && n < 30,
        retryDelay: 1,
    });
    qc.mount();
    return qc;
}
const add = (qc: QueryClient, name: string) =>
    new MutationObserver(qc, { mutationKey: KEY }).mutate({ costs: [{ name, clientId: `c_${name}` }] } as any);
const tick = (ms = 15) => new Promise((r) => setTimeout(r, ms));
const keep = (m: any) => m.state.status === "pending";

test("offline: a new cost waits, and is sent once when the server answers again", async () => {
    onlineManager.setOnline(false);
    const sent: string[] = [];
    const qc = client(async (v) => { sent.push(v.costs[0].name); return { ok: true }; });
    const done = add(qc, "Bakery");
    await tick();
    assert.deepEqual(sent, [], "nothing sent while offline");
    assert.equal(qc.getMutationCache().getAll()[0].state.isPaused, true, "shown as waiting");
    onlineManager.setOnline(true);
    await done;
    assert.deepEqual(sent, ["Bakery"]);
    qc.unmount();
});

test("no answer mid-send: it waits for the internet, then sends again (the tag stops a double)", async () => {
    onlineManager.setOnline(true);
    let calls = 0;
    const qc = client(async () => {
        calls++;
        if (calls === 1) {
            onlineManager.setOnline(false); // what api.ts does when a request gets no answer
            throw new TypeError("Network request failed");
        }
        return { ok: true };
    });
    const done = add(qc, "Chai");
    await tick(30);
    assert.equal(calls, 1);
    assert.equal(qc.getMutationCache().getAll()[0].state.isPaused, true);
    onlineManager.setOnline(true);
    await done;
    assert.equal(calls, 2);
    qc.unmount();
});

test("closing the app: a waiting cost is kept, loaded again, and sent when online", async () => {
    onlineManager.setOnline(false);
    const first = client(async () => ({ ok: true }));
    void add(first, "Scone").catch(() => {});
    await tick();
    const saved = JSON.parse(JSON.stringify(dehydrate(first, { shouldDehydrateMutation: keep })));
    assert.equal(saved.mutations.length, 1, "kept with the saved data");
    first.unmount();

    // The app opens again, still offline
    const sent: any[] = [];
    const second = client(async (v) => { sent.push(v); return { ok: true }; });
    hydrate(second, saved);
    const [m] = second.getMutationCache().getAll();
    assert.equal(m.state.status, "pending");
    const done = m.continue();
    await tick();
    assert.equal(sent.length, 0, "still waiting");
    onlineManager.setOnline(true);
    await done;
    assert.deepEqual(sent, [{ costs: [{ name: "Scone", clientId: "c_Scone" }] }], "sent once, same tag");
    assert.equal(m.state.status, "success");
    second.unmount();
});

test("the server says no: not tried again, the screen's banner takes over", async () => {
    onlineManager.setOnline(true);
    let calls = 0;
    const qc = client(async () => {
        calls++;
        const e: any = new Error("Amount must be more than 0");
        e.response = { status: 400 };
        throw e;
    });
    await assert.rejects(add(qc, "Zero"));
    assert.equal(calls, 1);
    qc.unmount();
});

test("an edit doesn't wait: with no internet it fails straight away", async () => {
    onlineManager.setOnline(false);
    const qc = client(async () => ({ ok: true }));
    let calls = 0;
    const edit = new MutationObserver(qc, {
        mutationKey: ["cost-save", "edit"],
        mutationFn: async () => { calls++; throw new TypeError("Network request failed"); },
    });
    await assert.rejects(edit.mutate(undefined as any));
    assert.equal(calls, 1, "tried at once, not held");
    onlineManager.setOnline(true);
    qc.unmount();
});
