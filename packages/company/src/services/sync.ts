// Sync service: owns its office's copy of the cancel list and spreads it to the other offices.
//
//   trust-badge  tells each office once. Guards don't look; only login services do.
//   tell-once    tells each office once. Guards look at the list too.
//   check-in     repeats the whole list every few seconds, keeps it on disk, and confirms a
//                cancel only when a second office holds it.

import {
  OFFICES,
  targetKey,
  type Address,
  type CancelList,
  type CancelTarget,
  type Flaw,
  type Office,
  type Service,
  type ServiceCtx,
  type Setup,
} from "../contracts";

/** Storage that survives a restart. */
export interface Disk {
  list?: CancelList;
}

export function createSync(opts: { office: Office; setup: Setup; disk: Disk; flaws: ReadonlySet<Flaw> }): Service {
  const careful = opts.setup === "check-in";
  const saved = careful ? opts.disk.list : undefined;
  const logins = new Set<string>(saved?.logins);
  const employees = new Set<string>(saved?.employees);
  const heard: Partial<Record<Office, number>> = {};
  let waiting: { target: CancelTarget; reqId: number; replyTo: Address }[] = [];

  const list = (): CancelList => ({ logins: [...logins], employees: [...employees] });

  /** Returns true if any of it was new. */
  function merge(l: CancelList): boolean {
    const before = logins.size + employees.size;
    l.logins.forEach((x) => logins.add(x));
    l.employees.forEach((x) => employees.add(x));
    const changed = logins.size + employees.size > before;
    if (changed && careful) opts.disk.list = list();
    return changed;
  }

  function applyLocally(ctx: ServiceCtx) {
    heard[opts.office] = ctx.now();
    const msg = { type: "Apply", list: list(), heard: { ...heard } } as const;
    ctx.send(`${opts.office}/login`, msg);
    ctx.send(`${opts.office}/guard`, msg);
  }

  function tellOthers(ctx: ServiceCtx, l: CancelList) {
    if (opts.flaws.has("cancel-stays-local")) l = { logins: [], employees: [] };
    for (const o of OFFICES) {
      if (o !== opts.office) ctx.send(`${o}/sync`, { type: "CheckIn", from: opts.office, sentAt: ctx.now(), list: l });
    }
  }

  return {
    inspect: () => ({ cancelsKnown: logins.size + employees.size }),
    tick(ctx) {
      if (!careful) return;
      applyLocally(ctx);
      tellOthers(ctx, list());
    },
    handle(env, ctx) {
      const m = env.msg;
      if (m.type === "Cancel") {
        const change: CancelList =
          m.target.kind === "login" ? { logins: [m.target.id], employees: [] } : { logins: [], employees: [m.target.id] };
        merge(change);
        applyLocally(ctx);
        tellOthers(ctx, careful ? list() : change);
        if (careful) waiting.push({ target: m.target, reqId: m.reqId, replyTo: m.replyTo });
        else ctx.send(m.replyTo, { type: "CancelConfirmed", reqId: m.reqId, target: m.target });
        return;
      }
      if (m.type === "CheckIn") {
        heard[m.from] = Math.max(heard[m.from] ?? 0, m.sentAt);
        const learned = merge(m.list);
        applyLocally(ctx);
        if (!careful) return;
        // Answer at once when something is new, so the office that ordered it knows we hold it.
        if (learned) tellOthers(ctx, list());
        const theyHold = (t: CancelTarget) => (t.kind === "login" ? m.list.logins : m.list.employees).includes(t.id);
        for (const w of waiting.filter((w) => theyHold(w.target))) {
          ctx.send(w.replyTo, { type: "CancelConfirmed", reqId: w.reqId, target: w.target });
        }
        const confirmed = new Set(waiting.filter((w) => theyHold(w.target)).map((w) => targetKey(w.target)));
        waiting = waiting.filter((w) => !confirmed.has(targetKey(w.target)));
      }
    },
  };
}
