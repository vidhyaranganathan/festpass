// The festival world: wires 3 regions of services together over a fake network,
// adds fans, a thief and an admin, and lets you inject chaos.
// Everything runs on virtual time from one seed, so any run can be replayed exactly.

import {
  CONFIG,
  REGIONS,
  regionOf,
  type Address,
  type Envelope,
  type LogEvent,
  type Message,
  type Region,
  type ServiceAddress,
  type Stage,
  type Wristband,
} from "@festpass/contracts";
import { Clock, mulberry32, type Service, type ServiceCtx } from "@festpass/runtime";
import { createAuth } from "@festpass/auth";
import { createGate } from "@festpass/gate";
import { createSync } from "@festpass/sync";

export { REGIONS };
export type { Region, LogEvent };

const BASE_LAG: Record<string, number> = {
  "US-EU": 80,
  "EU-US": 80,
  "US-APAC": 150,
  "APAC-US": 150,
  "EU-APAC": 200,
  "APAC-EU": 200,
};

const FAN_NAMES = [
  ["Priya", "🧑🏽‍🎤"],
  ["Sam", "🧑🏻‍🦰"],
  ["Mei", "👩🏻‍🎤"],
  ["Diego", "🕺🏽"],
  ["Ada", "💃🏿"],
  ["Ravi", "🧑🏾"],
  ["Lena", "👱🏼‍♀️"],
  ["Kofi", "🧔🏿"],
] as const;

export type ChaosAction =
  | { type: "lag"; region: Region; ms: number }
  | { type: "cut"; region: Region; on: boolean }
  | { type: "restart"; region: Region }
  | { type: "wifiDrop"; p: number }
  | { type: "rotateKey"; region: Region }
  | { type: "ban"; fan: string; region: Region }
  | { type: "setVip"; fan: string; vip: boolean; region: Region }
  | { type: "thief"; fan: string };

export interface WorldOptions {
  seed: number;
  fanCount?: number;
  /** Fan ids that start as VIP. Default: the first two fans. */
  vipFans?: string[];
  /** Keep at most this many events in memory. */
  maxEvents?: number;
}

interface RegionState {
  lagMs: number;
  cut: boolean;
  restarts: number;
  services: Record<"auth" | "gate" | "sync", Service>;
}

/** A message on its way, for animation. Regions are where it left from and goes to. */
export interface InFlight {
  id: number;
  from: Address;
  to: Address;
  fromRegion: Region;
  toRegion: Region;
  type: string;
  sentAt: number;
  arriveAt: number;
  actor: string;
}

export type PlayerAction =
  | { type: "login" }
  | { type: "swap" }
  | { type: "move"; region: Region }
  | { type: "enter"; stage: Stage };

// ---------- lineup ----------

export const ARTISTS = [
  "Nova",
  "Midnight Owls",
  "DJ Kiko",
  "Luna Park",
  "Bass Monk",
  "Saffron",
  "Echo Kids",
  "Neon Tiger",
  "Vela",
  "Kofi Beats",
  "Aria Soul",
  "Static Bloom",
];
/** Each set lasts 4 minutes of festival time. */
export const SET_MS = 4 * 60_000;
const STAGES: [Region, Stage][] = [
  ["US", "main"],
  ["US", "vip"],
  ["EU", "main"],
  ["EU", "vip"],
  ["APAC", "main"],
  ["APAC", "vip"],
];

export interface SetInfo {
  region: Region;
  stage: Stage;
  artist: string;
  slot: number;
  startsAt: number;
  endsAt: number;
}

function setAt(slot: number, k: number): SetInfo {
  const [region, stage] = STAGES[k];
  return {
    region,
    stage,
    artist: ARTISTS[(slot * 7 + k * 2) % ARTISTS.length],
    slot,
    startsAt: slot * SET_MS,
    endsAt: (slot + 1) * SET_MS,
  };
}

/** What's playing now and next on every stage. */
export function lineupAt(now: number): { now: SetInfo; next: SetInfo }[] {
  const slot = Math.floor(now / SET_MS);
  return STAGES.map((_, k) => ({ now: setAt(slot, k), next: setAt(slot + 1, k) }));
}

/** Walking time between venues, in festival time. */
export const TRAVEL_MS: Record<string, number> = {
  "US-EU": 45_000,
  "EU-US": 45_000,
  "US-APAC": 60_000,
  "APAC-US": 60_000,
  "EU-APAC": 70_000,
  "APAC-EU": 70_000,
};
const travelMs = (a: Region, b: Region) => (a === b ? 0 : TRAVEL_MS[`${a}-${b}`]);

export interface FanView {
  id: string;
  name: string;
  emoji: string;
  region: Region;
  wristband?: { kid: string; vip: boolean; expiresIn: number };
  hasVoucher: boolean;
  /** Plain sentence: what the fan is doing and why. */
  status: string;
  lockouts: number;
  bannedNotice: boolean;
  targeted: boolean;
  isPlayer: boolean;
  pending?: string;
  favourites: string[];
  /** Walking between venues. progress 0..1 */
  travel?: { from: Region; to: Region; progress: number };
  /** On a stage right now. */
  onStage?: Stage;
  /** The set the fan is aiming for. */
  plan?: { artist: string; region: Region; stage: Stage; startsIn: number };
  /** Last time a gate turned them away. */
  lastRejected?: { reason: string; t: number };
}

export interface Snapshot {
  now: number;
  wifiDrop: number;
  regions: {
    name: Region;
    lagMs: number;
    cut: boolean;
    restarts: number;
    auth: Record<string, unknown>;
    gate: Record<string, unknown>;
    sync: Record<string, unknown>;
  }[];
  lineup: { now: SetInfo; next: SetInfo }[];
  fans: FanView[];
  thief: { armedOn?: string; holding: boolean; region: Region };
  inFlight: InFlight[];
  recentDrops: { from: Region; to: Region; reason: string; t: number }[];
  players: string[];
  eventCount: number;
}

type PendingReq = { reqId: number; to: Address; msg: Message; attempts: number };

const STAGE_NAME: Record<Stage, string> = { main: "main stage", vip: "VIP stage" };

class Fan {
  region: Region;
  wristband?: Wristband;
  voucher?: string;
  pending?: PendingReq;
  status = "Arriving at the festival";
  lockouts = 0;
  bannedNotice = false;
  /** A real person controls this fan. */
  manual = false;
  favourites: string[] = [];
  travel?: { from: Region; to: Region; departAt: number; arriveAt: number };
  /** "region|stage|slot" of the set they are inside. */
  admittedFor?: string;
  plan?: SetInfo;
  lastRejected?: { reason: string; t: number };
  private entering?: string;
  private sneakFailedSlot = -1;
  private reqSeq = 0;

  constructor(
    public id: string,
    public name: string,
    public emoji: string,
    home: Region,
    private w: World,
  ) {
    this.region = home;
  }

  get address(): Address {
    return `fan/${this.id}`;
  }

  scheduleThink(min = 2_000, max = 4_000) {
    const delay = min + this.w.rng() * (max - min);
    this.w.clock.schedule(delay, () => this.think());
  }

  private request(to: Address, msg: Message, traceId?: string) {
    const req: PendingReq = { reqId: ++this.reqSeq, to, msg, attempts: 1 };
    this.pending = req;
    const trace = traceId ?? this.w.newTrace();
    this.w.send({ from: this.address, to, msg, traceId: trace, actor: this.id });
    this.armTimeout(req, trace);
  }

  private armTimeout(req: PendingReq, traceId: string) {
    this.w.clock.schedule(CONFIG.requestTimeoutMs, () => {
      if (this.pending?.reqId !== req.reqId) return;
      if (req.attempts >= CONFIG.maxAttempts) {
        this.pending = undefined;
        this.status = "Gave up waiting for a reply";
        this.w.log({ kind: "fan_gave_up", fan: this.id, traceId, request: req.msg.type });
        return;
      }
      // The app retries the exact same request.
      req.attempts++;
      this.status = "No reply yet, trying again";
      this.w.log({ kind: "fan_retry", fan: this.id, traceId, request: req.msg.type, attempt: req.attempts });
      this.w.send({ from: this.address, to: req.to, msg: req.msg, traceId, actor: this.id });
      this.armTimeout(req, traceId);
    });
  }

  private login() {
    this.status = `Getting a wristband at the ${this.region} booth`;
    this.request(`${this.region}/auth`, { type: "Login", fan: this.id });
  }

  private swap() {
    this.status = `Swapping voucher for a new wristband at the ${this.region} booth`;
    const trace = this.w.newTrace();
    this.w.thiefWatch(this, this.voucher!, trace);
    this.request(`${this.region}/auth`, { type: "Refresh", voucher: this.voucher! }, trace);
  }

  private enter(stage: Stage, slot: number, why: string) {
    this.entering = `${this.region}|${stage}|${slot}`;
    this.status = why;
    this.request(`${this.region}/gate`, { type: "Enter", wristband: this.wristband!, stage });
  }

  startTravel(to: Region, why: string) {
    const now = this.w.clock.now;
    const from = this.region;
    this.travel = { from, to, departAt: now, arriveAt: now + travelMs(from, to) };
    this.admittedFor = undefined;
    this.status = `Walking to ${to}${why ? ` ${why}` : ""}`;
    this.w.log({ kind: "travel_start", fan: this.id, from, to, reason: why });
    this.w.clock.schedule(this.travel.arriveAt - now, () => {
      this.region = to;
      this.travel = undefined;
      this.status = `Arrived in ${to}`;
      this.w.log({ kind: "travel", fan: this.id, from, to });
    });
  }

  /** The best set to go to: a favourite, playing now or next, that the fan can reach in time. */
  private pickSet(now: number): SetInfo | undefined {
    const slot = Math.floor(now / SET_MS);
    const options: { set: SetInfo; arrive: number }[] = [];
    for (const s of [slot, slot + 1]) {
      for (let k = 0; k < STAGES.length; k++) {
        const set = setAt(s, k);
        if (!this.favourites.includes(set.artist)) continue;
        const vipOk = this.wristband?.vip || this.sneakFailedSlot !== s;
        if (set.stage === "vip" && !vipOk) continue;
        const arrive = now + travelMs(this.region, set.region);
        if (arrive > set.endsAt - 60_000) continue; // would miss most of it
        options.push({ set, arrive: Math.max(arrive, set.startsAt) });
      }
    }
    options.sort(
      (a, b) =>
        a.arrive - b.arrive ||
        Number(b.set.region === this.region) - Number(a.set.region === this.region) ||
        Number(b.set.stage === "vip") - Number(a.set.stage === "vip"),
    );
    return options[0]?.set;
  }

  /** Watch whatever is on the local main stage. */
  private killTime(slot: number, why: string) {
    const set = setAt(slot, STAGES.findIndex(([r, st]) => r === this.region && st === "main"));
    const key = `${this.region}|main|${slot}`;
    if (this.admittedFor === key) {
      this.status = `Watching ${set.artist} on the ${this.region} main stage. ${why}`;
      return;
    }
    this.enter("main", slot, `In line for ${set.artist} on the ${this.region} main stage. ${why}`);
  }

  /** A real person's action. Same requests as a simulated fan. */
  act(a: PlayerAction): string | undefined {
    if (this.travel) return "You're still walking";
    if (this.pending) return "Still waiting for a reply";
    const now = this.w.clock.now;
    if (this.wristband && this.wristband.exp <= now) this.wristband = undefined;
    switch (a.type) {
      case "login":
        this.login();
        return;
      case "swap":
        if (!this.voucher) return "No voucher to swap. Log in first";
        this.swap();
        return;
      case "move":
        if (a.region === this.region) return;
        this.startTravel(a.region, "");
        return;
      case "enter": {
        if (!this.wristband) return "No wristband. Log in or swap your voucher";
        const slot = Math.floor(now / SET_MS);
        const set = lineupAt(now).find((l) => l.now.region === this.region && l.now.stage === a.stage)!.now;
        this.enter(a.stage, slot, `In line for ${set.artist} on the ${this.region} ${STAGE_NAME[a.stage]}`);
        return;
      }
    }
  }

  think() {
    if (this.manual) return;
    this.scheduleThink();
    if (this.travel || this.pending) return;
    const now = this.w.clock.now;
    const slot = Math.floor(now / SET_MS);
    if (this.wristband && this.wristband.exp <= now) this.wristband = undefined;

    // 1. Make sure they have a valid wristband
    if (!this.voucher && !this.bannedNotice) return this.login();
    if (this.voucher && (!this.wristband || this.wristband.exp - now < 60_000)) return this.swap();
    if (!this.wristband) {
      this.status = this.bannedNotice ? "Banned, waiting outside" : "No wristband";
      return;
    }

    // 2. Go and see a favourite artist
    const plan = this.pickSet(now);
    this.plan = plan;
    if (!plan) return this.killTime(slot, "No favourites on soon");
    if (plan.region !== this.region) return this.startTravel(plan.region, `to see ${plan.artist}`);

    const where = `the ${plan.region} ${STAGE_NAME[plan.stage]}`;
    const key = `${plan.region}|${plan.stage}|${plan.slot}`;
    if (this.admittedFor === key) {
      this.status = `Watching ${plan.artist} on ${where}`;
      return;
    }
    if (plan.startsAt > now) {
      const secs = Math.ceil((plan.startsAt - now) / 1000);
      const wait = `${plan.artist} starts on ${where} in ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
      if (secs > 60) return this.killTime(slot, wait);
      this.admittedFor = undefined;
      this.status = `In the crowd, ready for ${plan.artist}. ${wait}`;
      return;
    }
    const sneaking = plan.stage === "vip" && !this.wristband.vip;
    this.enter(
      plan.stage,
      plan.slot,
      sneaking ? `Trying to get into VIP for ${plan.artist}, without VIP` : `In line for ${plan.artist} on ${where}`,
    );
  }

  receive(env: Envelope) {
    const m = env.msg;
    // Any reply clears the pending request, even a late one.
    this.pending = undefined;
    const now = this.w.clock.now;
    switch (m.type) {
      case "LoginOk":
      case "RefreshOk":
        this.wristband = m.wristband;
        this.voucher = m.voucher;
        this.status = `Got a ${m.wristband.kid} wristband${m.wristband.vip ? " with VIP" : ""}`;
        break;
      case "LoginDenied":
        this.bannedNotice = true;
        this.status = "Banned: the booth refused a new wristband";
        break;
      case "RefreshDenied":
        if (m.voucher === this.voucher) this.voucher = undefined;
        if (m.reason === "reuse" || m.reason === "revoked") {
          this.lockouts++;
          this.status = "Voucher cancelled, must log in again";
        } else if (m.reason === "banned") {
          this.bannedNotice = true;
          this.status = "Banned: the booth refused the voucher";
        } else {
          this.status = `The ${this.region} booth doesn't know this voucher yet`;
        }
        break;
      case "Admitted": {
        this.admittedFor = this.entering;
        const set = lineupAt(now).find((l) => l.now.region === this.region && l.now.stage === m.stage)!.now;
        this.status = `Watching ${set.artist} on the ${this.region} ${STAGE_NAME[m.stage]}`;
        break;
      }
      case "Rejected":
        this.lastRejected = { reason: m.reason, t: now };
        this.status = `Turned away at the ${this.region} gate: ${m.reason}`;
        if (m.reason === "not VIP") this.sneakFailedSlot = Math.floor(now / SET_MS);
        if (m.reason === "unknown key" || m.reason === "expired") this.wristband = undefined;
        break;
    }
  }
}

export class World {
  clock = new Clock();
  rng: () => number;
  events: LogEvent[] = [];
  private inFlight = new Map<number, InFlight>();
  private drops: { from: Region; to: Region; reason: string; t: number }[] = [];
  private players = new Set<string>();
  regions = {} as Record<Region, RegionState>;
  fans = new Map<string, Fan>();
  wifiDrop = 0;
  private envSeq = 0;
  private traceSeq = 0;
  private idSeq = 0;
  private listeners = new Set<(e: LogEvent) => void>();
  private maxEvents: number;
  private vipFans: string[];
  private thief: { armedOn?: string; stolen?: string; wristband?: Wristband; region: Region } = { region: "EU" };

  constructor(opts: WorldOptions) {
    this.rng = mulberry32(opts.seed);
    this.maxEvents = opts.maxEvents ?? 20_000;
    const n = Math.min(opts.fanCount ?? 6, FAN_NAMES.length);
    const ids = FAN_NAMES.slice(0, n).map(([name]) => name.toLowerCase());
    this.vipFans = opts.vipFans ?? ids.slice(0, 2);

    for (const r of REGIONS) {
      this.regions[r] = { lagMs: 0, cut: false, restarts: 0, services: this.bootServices(r) };
    }
    this.log({ kind: "world_start", seed: opts.seed, vipFans: this.vipFans, fans: ids });
    FAN_NAMES.slice(0, n).forEach(([name, emoji], i) => {
      const fan = new Fan(name.toLowerCase(), name, emoji, REGIONS[i % REGIONS.length], this);
      const pool = [...ARTISTS];
      for (let j = 0; j < 3; j++) fan.favourites.push(pool.splice(Math.floor(this.rng() * pool.length), 1)[0]);
      this.fans.set(fan.id, fan);
      this.log({ kind: "fan_arrived", fan: fan.id, region: fan.region, favourites: fan.favourites });
      fan.scheduleThink(200, 3_000);
    });
  }

  private bootServices(r: Region) {
    return {
      auth: createAuth({ region: r, initialVip: this.vipFans }),
      gate: createGate({ region: r }),
      sync: createSync({ region: r }),
    };
  }

  // ---------- plumbing ----------

  newTrace(): string {
    return `tr${++this.traceSeq}`;
  }

  log(e: Omit<LogEvent, "t">): void {
    const ev = { t: this.clock.now, ...e } as LogEvent;
    if (this.events.length >= this.maxEvents) this.events.shift();
    this.events.push(ev);
    for (const l of this.listeners) l(ev);
  }

  onEvent(fn: (e: LogEvent) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private where(addr: Address): Region {
    const r = regionOf(addr);
    if (r) return r;
    if (addr.startsWith("fan/")) return this.fans.get(addr.slice(4))!.region;
    if (addr === "thief") return this.thief.region;
    return "US";
  }

  send(e: Omit<Envelope, "id" | "sentAt">): void {
    const env: Envelope = { ...e, id: ++this.envSeq, sentAt: this.clock.now };
    const toR = this.where(env.to);
    // The organizer talks to each booth directly, on site.
    const fromR = env.from === "admin" ? toR : this.where(env.from);
    const toFan = env.to.startsWith("fan/") || env.to === "thief";
    const fromFan = env.from.startsWith("fan/") || env.from === "thief" || env.from === "admin";
    const base = { traceId: env.traceId, actor: env.actor, from: env.from, to: env.to, type: env.msg.type };

    let delay: number;
    if (fromR === toR) {
      delay = fromFan || toFan ? 20 + this.rng() * 30 : 1;
    } else {
      // Only sync traffic crosses regions.
      if (this.regions[fromR].cut || this.regions[toR].cut) {
        this.log({ kind: "msg_dropped", ...base, reason: "region cut off" });
        this.drops.push({ from: fromR, to: toR, reason: "region cut off", t: this.clock.now });
        return;
      }
      delay = BASE_LAG[`${fromR}-${toR}`] + this.regions[fromR].lagMs + this.regions[toR].lagMs + this.rng() * 40;
    }
    if (env.to.startsWith("fan/") && this.rng() < this.wifiDrop) {
      this.log({ kind: "msg_dropped", ...base, reason: "festival wifi" });
      this.drops.push({ from: fromR, to: toR, reason: "festival wifi", t: this.clock.now });
      return;
    }
    if (this.drops.length > 200) this.drops = this.drops.filter((d) => this.clock.now - d.t < 1_500);
    this.inFlight.set(env.id, {
      id: env.id,
      from: env.from,
      to: env.to,
      fromRegion: fromR,
      toRegion: toR,
      type: env.msg.type,
      sentAt: env.sentAt,
      arriveAt: this.clock.now + delay,
      actor: env.actor,
    });
    this.clock.schedule(delay, () => this.deliver(env));
  }

  private deliver(env: Envelope): void {
    this.inFlight.delete(env.id);
    this.log({
      kind: "msg",
      traceId: env.traceId,
      actor: env.actor,
      from: env.from,
      to: env.to,
      type: env.msg.type,
      sentAt: env.sentAt,
    });
    if (env.to.startsWith("fan/")) {
      this.fans.get(env.to.slice(4))?.receive(env);
      return;
    }
    if (env.to === "thief") {
      this.thiefReceive(env);
      return;
    }
    if (env.to === "admin") return;
    const [r, name] = env.to.split("/") as [Region, "auth" | "gate" | "sync"];
    const svc = this.regions[r].services[name];
    svc.handle(env, this.ctxFor(env.to as ServiceAddress, r, env));
  }

  private ctxFor(self: ServiceAddress, region: Region, env: Envelope): ServiceCtx {
    return {
      region,
      now: () => this.clock.now,
      rng: this.rng,
      newId: (p) => `${p}${++this.idSeq}`,
      send: (to, msg) => this.send({ from: self, to, msg, traceId: env.traceId, actor: env.actor }),
      log: (kind, data) =>
        this.log({ kind, region, service: self.split("/")[1], traceId: env.traceId, actor: env.actor, ...data }),
    };
  }

  // ---------- players ----------

  /** A real person joins as a fan. Returns their fan id. */
  join(name: string, emoji: string, region: Region): string {
    const base = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 16) || "guest";
    let id = base;
    for (let i = 2; this.fans.has(id); i++) id = `${base}-${i}`;
    const fan = new Fan(id, name.trim() || "Guest", emoji, region, this);
    fan.manual = true;
    fan.status = "Just arrived. Get a wristband at the booth";
    this.fans.set(id, fan);
    this.players.add(id);
    this.log({ kind: "player_joined", fan: id, region });
    return id;
  }

  playerAct(id: string, a: PlayerAction): string | undefined {
    const fan = this.fans.get(id);
    if (!fan?.manual) return "Not a player";
    this.log({ kind: "player_action", fan: id, action: a.type, ...("region" in a ? { to: a.region } : {}), ...("stage" in a ? { stage: a.stage } : {}) });
    return fan.act(a);
  }

  // ---------- thief ----------

  /** Called when a fan is about to swap a voucher. An armed thief strikes at the same moment. */
  thiefWatch(fan: Fan, voucher: string, traceId: string) {
    if (this.thief.armedOn !== fan.id) return;
    const others = REGIONS.filter((r) => r !== fan.region);
    this.thief.region = others[Math.floor(this.rng() * others.length)];
    this.thief.stolen = voucher;
    this.thief.armedOn = undefined;
    this.log({ kind: "thief_strike", fan: fan.id, voucherId: voucher, region: this.thief.region, traceId });
    this.send({ from: "thief", to: `${this.thief.region}/auth`, msg: { type: "Refresh", voucher }, traceId, actor: "thief" });
  }

  private thiefReceive(env: Envelope) {
    const m = env.msg;
    if (m.type === "RefreshOk") {
      this.thief.wristband = m.wristband;
      this.log({ kind: "thief_success", fan: m.wristband.fan, traceId: env.traceId });
      // Use the stolen wristband right away
      this.send({
        from: "thief",
        to: `${this.thief.region}/gate`,
        msg: { type: "Enter", wristband: m.wristband, stage: m.wristband.vip ? "vip" : "main" },
        traceId: env.traceId,
        actor: "thief",
      });
    } else if (m.type === "RefreshDenied") {
      this.log({ kind: "thief_foiled", reason: m.reason, traceId: env.traceId });
    }
  }

  // ---------- controls ----------

  act(a: ChaosAction): void {
    const traceId = this.newTrace();
    switch (a.type) {
      case "lag":
        this.regions[a.region].lagMs = a.ms;
        this.log({ kind: "chaos_lag", region: a.region, ms: a.ms, traceId });
        return;
      case "cut":
        this.regions[a.region].cut = a.on;
        this.log({ kind: a.on ? "chaos_cut" : "chaos_reconnect", region: a.region, traceId });
        return;
      case "restart":
        this.regions[a.region].services = this.bootServices(a.region);
        this.regions[a.region].restarts++;
        this.log({ kind: "chaos_restart", region: a.region, traceId });
        return;
      case "wifiDrop":
        this.wifiDrop = a.p;
        this.log({ kind: "chaos_wifi", p: a.p, traceId });
        return;
      case "rotateKey":
        this.log({ kind: "admin_rotate", region: a.region, traceId });
        this.send({ from: "admin", to: `${a.region}/auth`, msg: { type: "RotateKey" }, traceId, actor: "admin" });
        return;
      case "ban":
        this.log({ kind: "admin_ban", fan: a.fan, region: a.region, traceId });
        this.send({ from: "admin", to: `${a.region}/auth`, msg: { type: "Ban", fan: a.fan }, traceId, actor: "admin" });
        return;
      case "setVip":
        this.log({ kind: "admin_vip", fan: a.fan, vip: a.vip, region: a.region, traceId });
        this.send({ from: "admin", to: `${a.region}/auth`, msg: { type: "SetVip", fan: a.fan, vip: a.vip }, traceId, actor: "admin" });
        return;
      case "thief":
        this.thief.armedOn = a.fan;
        this.log({ kind: "thief_armed", fan: a.fan, traceId });
        return;
    }
  }

  advance(ms: number): void {
    this.clock.runUntil(this.clock.now + ms);
  }

  snapshot(): Snapshot {
    const now = this.clock.now;
    return {
      now,
      wifiDrop: this.wifiDrop,
      regions: REGIONS.map((r) => ({
        name: r,
        lagMs: this.regions[r].lagMs,
        cut: this.regions[r].cut,
        restarts: this.regions[r].restarts,
        auth: this.regions[r].services.auth.inspect(),
        gate: this.regions[r].services.gate.inspect(),
        sync: this.regions[r].services.sync.inspect(),
      })),
      lineup: lineupAt(now),
      fans: [...this.fans.values()].map((f) => ({
        id: f.id,
        name: f.name,
        emoji: f.emoji,
        region: f.region,
        wristband:
          f.wristband && f.wristband.exp > now
            ? { kid: f.wristband.kid, vip: f.wristband.vip, expiresIn: f.wristband.exp - now }
            : undefined,
        hasVoucher: Boolean(f.voucher),
        status: f.status,
        lockouts: f.lockouts,
        bannedNotice: f.bannedNotice,
        targeted: this.thief.armedOn === f.id,
        isPlayer: f.manual,
        pending: f.pending?.msg.type,
        favourites: f.favourites,
        travel: f.travel
          ? {
              from: f.travel.from,
              to: f.travel.to,
              progress: Math.min(1, (now - f.travel.departAt) / (f.travel.arriveAt - f.travel.departAt)),
            }
          : undefined,
        onStage: f.admittedFor?.startsWith(`${f.region}|`) && f.admittedFor.endsWith(`|${Math.floor(now / SET_MS)}`)
          ? (f.admittedFor.split("|")[1] as Stage)
          : undefined,
        plan: f.plan
          ? { artist: f.plan.artist, region: f.plan.region, stage: f.plan.stage, startsIn: Math.max(0, f.plan.startsAt - now) }
          : undefined,
        lastRejected: f.lastRejected,
      })),
      thief: { armedOn: this.thief.armedOn, holding: Boolean(this.thief.wristband), region: this.thief.region },
      inFlight: [...this.inFlight.values()],
      recentDrops: this.drops.filter((d) => now - d.t < 1_500),
      players: [...this.players],
      eventCount: this.events.length,
    };
  }

  /** All events for one trace, in order. */
  trace(traceId: string): LogEvent[] {
    return this.events.filter((e) => e.traceId === traceId);
  }

  exportJsonl(): string {
    return this.events.map((e) => JSON.stringify(e)).join("\n") + "\n";
  }
}

export function createWorld(opts: WorldOptions): World {
  return new World(opts);
}

/** Random chaos for headless runs. Level 0 = calm, 1 = moderate, 2 = wild. */
export function scheduleChaos(w: World, level: 0 | 1 | 2, minutes: number): void {
  if (level === 0) return;
  const every = level === 1 ? 60_000 : 20_000;
  const fans = [...w.fans.keys()];
  for (let t = every; t < minutes * 60_000; t += every) {
    w.clock.schedule(t, () => {
      const r = REGIONS[Math.floor(w.rng() * 3)];
      const fan = fans[Math.floor(w.rng() * fans.length)];
      const pick = Math.floor(w.rng() * 8);
      const actions: ChaosAction[] = [
        { type: "lag", region: r, ms: Math.floor(w.rng() * 2_000) },
        { type: "cut", region: r, on: !w.regions[r].cut },
        { type: "restart", region: r },
        { type: "wifiDrop", p: w.wifiDrop > 0 ? 0 : 0.3 },
        { type: "rotateKey", region: r },
        { type: "ban", fan, region: r },
        { type: "setVip", fan, vip: w.rng() < 0.5, region: r },
        { type: "thief", fan },
      ];
      w.act(actions[pick]);
    });
  }
}
