import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Without a plan the pill never calls the service: the tests of that path go through a guarded plan anchor. Importing this
// module points HOME at a scratch dir, so it has to load before server/suggest.ts reads ANCHOR_DIR.
process.env.HOME = mkdtempSync(join(tmpdir(), "plan-anchor-"));

export function anclar(agentId: string): void {
  const dir = join(process.env.HOME!, ".local", "state", "paseo-plan");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `anchor-${agentId}.json`), JSON.stringify({ guard: true, ticketKey: "plan", criterios: [{ texto: "C1" }] }));
}
