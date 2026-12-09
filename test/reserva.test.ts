import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { sugerir } from "../service/residente.ts";
import { CLAUDE_CODE_SYSTEM } from "../shared/suggest.ts";

// La sugerencia del servicio va siempre al residente local, sea cual sea el modelo de la sesión.
const line = (o: object) => JSON.stringify(o);
const TRANSCRIPT = [
  line({ type: "user", message: { role: "user", content: [{ type: "text", text: "monta el pill" }] } }),
  line({ type: "assistant", message: { role: "assistant", model: "alibaba-q38-flash", content: [{ type: "text", text: "hecho" }] } }),
];

const original = globalThis.fetch;
afterEach(() => { globalThis.fetch = original; });

function stub(responder: (cuerpo: any) => Response) {
  const cuerpos: any[] = [];
  globalThis.fetch = (async (_url: string, init: { body: string }) => {
    const cuerpo = JSON.parse(init.body);
    cuerpos.push(cuerpo);
    return responder(cuerpo);
  }) as unknown as typeof fetch;
  return cuerpos;
}

const ok = (texto: string) => new Response(JSON.stringify({ choices: [{ message: { content: texto } }] }), { status: 200 });

describe("sin reserva al modelo de la sesión", () => {
  it("un fallo del residente no se reintenta con ningún otro modelo", async () => {
    const cuerpos = stub(() => new Response("sin modelo", { status: 403 }));
    await assert.rejects(() => sugerir(TRANSCRIPT, 5_000), /403/);
    assert.deepEqual(cuerpos.map((c) => c.model), ["qwen38-flash-next"]);
  });
});

describe("la forma del system", () => {
  it("la línea de Claude Code va como primer bloque propio, no junta con la instrucción (si no, Claude da 429)", async () => {
    const cuerpos = stub(() => ok("revisa el CI"));
    await sugerir(TRANSCRIPT, 5_000);
    const sistema = cuerpos[0].messages[0];
    assert.equal(sistema.role, "system");
    assert.ok(Array.isArray(sistema.content) && sistema.content.length === 2);
    assert.deepEqual(sistema.content[0], { type: "text", text: CLAUDE_CODE_SYSTEM });
  });
});

describe("el modelo", () => {
  it("es el residente aunque la sesión corra en otro modelo", async () => {
    const cuerpos = stub(() => ok("revisa el CI"));
    const r = await sugerir(TRANSCRIPT, 5_000);
    assert.deepEqual(cuerpos.map((c) => c.model), ["qwen38-flash-next"]);
    assert.equal(r.modelo, "qwen38-flash-next");
  });
});
