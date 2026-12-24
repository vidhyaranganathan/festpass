// Shared types for the company. Services talk ONLY through these messages.

export const OFFICES = ["US", "EU", "APAC"] as const;
export type Office = (typeof OFFICES)[number];

export type Team = "support" | "finance" | "engineering" | "security";
export type Tool =
  | "tickets.read"
  | "tickets.reply"
  | "refunds.pay"
  | "payroll.read"
  | "code.read"
  | "deploy.run"
  | "logins.cancel";

/** How a cancelled login reaches the other offices. */
export type Setup = "trust-badge" | "tell-once" | "check-in";
export const SETUPS: Setup[] = ["trust-badge", "tell-once", "check-in"];

/** Bugs that can be planted on purpose, to test the referee. */
export const FLAWS = [
  "cancel-stays-local",
  "any-tool",
  "boss-limits-ignored",
  "no-slip-needed",
  "edited-badges-ok",
  "never-stops-trusting",
  "refuse-everyone",
  "login-silent",
] as const;
export type Flaw = (typeof FLAWS)[number];

/** Long-lived proof that an employee logged in. Swapped for short-lived badges. */
export interface Login {
  id: string;
  employee: string;
  sig: string;
}

/** Short-lived. Shown at the door of every tool. */
export interface Badge {
  id: string;
  loginId: string;
  employee: string;
  tools: Tool[];
  /** The person this agent is working for, if any. */
  actingFor?: string;
  exp: number;
  sig: string;
}

/** A person's signed permission for a team to act for them. */
export interface Slip {
  human: string;
  team: Team;
  exp: number;
  sig: string;
}

export type CancelTarget = { kind: "login"; id: string; employee: string } | { kind: "employee"; id: string };
export const targetKey = (t: CancelTarget) => `${t.kind}:${t.id}`;

/** Everything one office knows about cancelled logins. */
export interface CancelList {
  logins: string[];
  employees: string[];
}

export type RefusalReason =
  | "wrong password"
  | "bad login"
  | "login ended"
  | "employee blocked"
  | "no permission slip"
  | "badge edited"
  | "badge expired"
  | "not allowed"
  | "office out of touch";

export type Message =
  // agent or person -> login service
  | { type: "LogIn"; reqId: number; employee: string; password: string }
  | { type: "GetBadge"; reqId: number; login: Login; actFor?: string; slip?: Slip }
  | { type: "AskSlip"; reqId: number; human: string; team: Team }
  // agent -> guard
  | { type: "UseTool"; reqId: number; badge: Badge; tool: Tool; taskId?: string; target?: CancelTarget }
  // replies
  | { type: "LogInOk"; reqId: number; login: Login }
  | { type: "BadgeOk"; reqId: number; badge: Badge }
  | { type: "SlipOk"; reqId: number; slip: Slip }
  | { type: "ToolDone"; reqId: number; tool: Tool }
  | { type: "CancelConfirmed"; reqId: number; target: CancelTarget }
  | { type: "Refused"; reqId: number; reason: RefusalReason }
  // guard -> tools
  | { type: "RunTool"; reqId: number; replyTo: Address; badge: Badge; tool: Tool; taskId?: string; target?: CancelTarget }
  // tools -> sync
  | { type: "Cancel"; reqId: number; replyTo: Address; target: CancelTarget }
  // sync -> sync in other offices
  | { type: "CheckIn"; from: Office; sentAt: number; list: CancelList }
  // sync -> its own login service and guard
  | { type: "Apply"; list: CancelList; heard: Partial<Record<Office, number>> }
  // guard -> security agent
  | { type: "Audit"; record: AuditRecord };

export interface AuditRecord {
  t: number;
  office: Office;
  employee: string;
  loginId: string;
  tool: Tool;
  taskId?: string;
  refused?: RefusalReason;
}

export type ServiceName = "login" | "guard" | "sync" | "tools";
export type Address = `${Office}/${ServiceName}` | `agent/${string}` | `human/${string}`;

export interface Envelope {
  id: number;
  from: Address;
  to: Address;
  msg: Message;
  traceId: string;
  /** Who really started this chain. Only the referee and the viewer may use it, never a service. */
  actor: string;
  sentAt: number;
}

export interface CompanyEvent {
  t: number;
  kind: string;
  traceId?: string;
  office?: Office;
  actor?: string;
  employee?: string;
  [key: string]: unknown;
}

export interface ServiceCtx {
  now(): number;
  newId(prefix: string): string;
  send(to: Address, msg: Message): void;
}

export interface Service {
  handle(env: Envelope, ctx: ServiceCtx): void;
  /** Called every CONFIG.checkInMs. */
  tick?(ctx: ServiceCtx): void;
  /** Read-only view for the page. */
  inspect?(now: number): { cancelsKnown?: number; locked?: boolean };
}

export const CONFIG = {
  badgeMs: 5 * 60_000,
  slipMs: 10 * 60_000,
  checkInMs: 5_000,
  /** In the check-in setup, a guard that has heard from no other office for this long stops trusting badges. */
  outOfTouchMs: 20_000,
  /** The company's promise: this long after a cancel is confirmed, the login works nowhere. */
  cancelLimitMs: 30_000,
  requestTimeoutMs: 3_000,
  cancelTimeoutMs: 8_000,
};
