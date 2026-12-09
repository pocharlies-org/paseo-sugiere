import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// The pill click (force) that the service answers with nothing to suggest settles as `nada` — the pill says «nada que sugerir» —,
// neither as an error (Dani 15-11: it showed as a failure, red «!») nor as «la sesión se movió» (measured 07-11). «Se movió» stays
// for a turn that really started meanwhile.
// Own file: it mocks the session module before importing suggest (own process).
const TRANSCRIPT = [
  '{"type":"user","message":{"role":"user","content":"hola"}}',
  '{"type":"assistant","message":{"role":"assistant","model":"claude-opus-5-5","content":"hecho"}}',
];
let respuesta: () => Promise<{ status: number; sugerencia: string; modelo: string }>;
mock.module(new URL("../server/session.ts", import.meta.url).href, {
  namedExports: {
    verdictRequest: async () => { throw new Error("unexpected automatic send in a manual suggestion test"); },
    SessionError: class extends Error {},
    locateSession: async () => TRANSCRIPT,
    nativeSuggestion: async () => null,
    sugiereRequest: () => respuesta(),
  },
});
// Without a plan the pill never calls the service: these cases go through a guarded plan anchor, set up under a scratch
// HOME before suggest reads ANCHOR_DIR.
process.env.HOME = mkdtempSync(join(tmpdir(), "plan-anchor-"));
const anclar = (agentId: string) => {
  const dir = join(process.env.HOME!, ".local", "state", "paseo-plan");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `anchor-${agentId}.json`), JSON.stringify({ guard: true, ticketKey: "plan", criterios: [{ texto: "C1" }] }));
};
const suggest = await import("../server/suggest.ts");
const flush = () => new Promise((resolve) => setImmediate(resolve));

describe("force answered with nothing to suggest", () => {
  it("settles as nada, not as an error nor a moved session", async () => {
    respuesta = async () => ({ status: 200, sugerencia: "", modelo: "claude-opus-5-5" });
    anclar("v1");
    suggest.force("v1", {} as never);
    await flush();
    assert.equal(suggest.get("v1"), null);
    assert.deepEqual(suggest.state("v1"), { pending: false, error: null, nada: true });
  });

  it("still says the session moved when a turn started while the answer was in flight", async () => {
    let contesta!: (r: { status: number; sugerencia: string; modelo: string }) => void;
    respuesta = () => new Promise((resolve) => { contesta = resolve; });
    anclar("v2");
    suggest.force("v2", {} as never);
    await flush();
    suggest.cancel("v2"); // agent.turn_started
    contesta({ status: 200, sugerencia: "sigue con el merge", modelo: "claude-opus-5-5" });
    await flush();
    assert.equal(suggest.get("v2"), null);
    assert.deepEqual(suggest.state("v2"), { pending: false, error: "la sesión se movió mientras se generaba", nada: false });
  });
});
