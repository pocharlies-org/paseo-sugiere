import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// A session with no real model yet (no assistant message, or only "<synthetic>" ones) gets no call and no fallback model (Dani 22-10):
// the force settles with a visible error. Own file: it mocks the session module before importing suggest (own process).
let calls = 0;
let transcript = ['{"type":"user","message":{"role":"user","content":"hola"}}'];
mock.module(new URL("../server/session.ts", import.meta.url).href, {
  namedExports: {
    verdictRequest: async () => { throw new Error("unexpected automatic send in a manual suggestion test"); },
    SessionError: class extends Error {},
    locateSession: async () => transcript,
    nativeSuggestion: async () => null, // con plan la nativa se salta: el servicio (residente) contesta
    sugiereRequest: async () => {
      calls += 1;
      return { status: 200, sugerencia: "sigue con el merge", modelo: "qwen38-off" };
    },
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

describe("a session with no real model", () => {
  it("makes no call and settles the force with a visible error", async () => {
    anclar("n1");
    suggest.force("n1", {} as never);
    await flush();
    assert.equal(calls, 0);
    assert.equal(suggest.get("n1"), null);
    assert.deepEqual(suggest.state("n1"), { pending: false, error: "la sesión aún no tiene modelo", nada: false });
  });

  it("only synthetic assistants count as no model either", async () => {
    transcript = [...transcript, '{"type":"assistant","message":{"role":"assistant","model":"<synthetic>","content":"No response requested."}}'];
    anclar("n2");
    suggest.force("n2", {} as never);
    await flush();
    assert.equal(calls, 0);
    assert.deepEqual(suggest.state("n2"), { pending: false, error: "la sesión aún no tiene modelo", nada: false });
  });

  it("calls once the session has a real model", async () => {
    transcript = [...transcript, '{"type":"assistant","message":{"role":"assistant","model":"claude-opus-5-5","content":"hola, dime"}}'];
    anclar("n3");
    suggest.force("n3", {} as never);
    await flush();
    assert.equal(calls, 1);
    assert.equal(suggest.get("n3"), "sigue con el merge");
  });
});
