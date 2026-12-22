// Sync service: copies auth changes to the other regions.

import { REGIONS, type Envelope, type Region } from "@festpass/contracts";
import type { Service, ServiceCtx } from "@festpass/runtime";

export function createSync(opts: { region: Region }): Service {
  let sent = 0;
  let received = 0;

  return {
    name: "sync",
    inspect: () => ({ sent, received }),
    handle(env: Envelope, ctx: ServiceCtx) {
      const m = env.msg;
      if (m.type === "Replicate") {
        // NAIVE: fire and forget. No retry, no acknowledgement.
        // A change lost during a network cut is lost forever.
        for (const r of REGIONS) {
          if (r === opts.region) continue;
          ctx.send(`${r}/sync`, { type: "SyncChange", change: m.change, origin: opts.region });
          sent++;
        }
        // The local gate also needs to hear about key changes.
        ctx.send(`${opts.region}/gate`, { type: "Apply", change: m.change });
        return;
      }
      if (m.type === "SyncChange") {
        received++;
        ctx.send(`${opts.region}/auth`, { type: "Apply", change: m.change });
        ctx.send(`${opts.region}/gate`, { type: "Apply", change: m.change });
      }
    },
  };
}
