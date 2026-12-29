// ============================================================
// SupportSmoke.ts : 分隊支援：煙幕
// ============================================================

const SMOKE_FX = {
  scale: 3,
  speed: 0.2,
  offsetM: 7.5,
  radiusM: 15,
  cleanupSec: 60
} as const;

const smOffsets = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
].map(([x, z]) => [x * SMOKE_FX.offsetM, z * SMOKE_FX.offsetM]);

function smBegin(o: SLState, wallet: SquadAccount, center: number[], acceptedAt: number): SMPlan {
  const [x, y, z] = center;
  const spots = [center, ...smOffsets.map(([dx, dz]) => [x + dx, y, z + dz])];
  return { p: o.p, life: o.life, id: o.id, wallet, spots, acceptedAt };
}

function smReleasePlayer(id: number) {
  for (const r of slAccepted) if (r.sm?.id === id) r.sm.left = true;
  for (const g of smGroups) {
    const a = g.trace?.req.sm;
    if (a?.id === id) a.left = true;
  }
}

function smRefund(req: SLRequest) {
  if (req.cost === 0) return 0;
  const account = req.sm!.wallet,
    q = req.q;
  if (squadScores.wallet(q) !== account) {
    slLog("smoke_expired_wallet", { n: req.serial, q, cost: req.cost });
    return 0;
  }
  const ledger = squadScores.sqBucket(q),
    before = account.points;
  squadScores.refund(account, ledger, req.cost);
  slLog("refund", {
    q,
    n: req.serial,
    c: req.choice,
    cost: req.cost,
    before,
    after: account.points,
    stage: "smoke"
  });
  return req.cost;
}

function smPrefab(variant: SMVariant | "artillery") {
  if (variant === "artillery") throw Error("separate artillery FX");
  const f = mod.RuntimeSpawn_Common;
  if (variant === "airburst") return f.FX_Gadget_SmokeBarrage_AirBurst_Det;
  if (variant === "cluster") return f.FX_Gadget_SmokeBarrage_Cluster_Det;
  return f.FX_Grenade_Smoke_Detonation_Upgraded;
}

function smDispatch(req: SLRequest, t: number) {
  const a = req.sm!,
    q = req.q,
    n = req.serial;
  const first = a.burstAt === undefined;
  const variants: SMVariant[] = first ? ["airburst"] : ["cluster", "upgraded"];
  const spots = a.spots;
  const groups: SMGroup[] = variants.map((variant) => ({
    variant,
    choice: req.choice,
    serial: n,
    items: [],
    until: t + SMOKE_FX.cleanupSec,
    attempts: 0
  }));
  const ids = new Set<number>();
  for (const g of smGroups) for (const h of g.items) if (h.id !== undefined) ids.add(h.id);
  for (const g of groups) smGroups.add(g);
  for (const [i, v] of spots.entries())
    for (const group of groups) {
      const h: SMHandle = { index: i, at: v, raw: undefined, enabled: false };
      group.items.push(h);
      let stage = "spawn";
      try {
        const raw = mod.SpawnObject(smPrefab(group.variant), slVec(v[0], v[1], v[2]), slVec(0, 0));
        if (raw == null || raw === false) throw Error("missing object");
        if (typeof raw !== "number") h.raw = raw;
        stage = "id";
        const id = typeof raw === "number" ? raw : mod.GetObjId(raw);
        if (!Number.isInteger(id) || id < 0) throw Error("invalid id");
        h.id = id;
        if (ids.has(id)) {
          stage = "duplicate";
          h.skip = true;
          throw Error("reused id");
        }
        ids.add(id);
        stage = "lookup";
        const fx = mod.GetVFX(id);
        if (fx == null || mod.GetObjId(fx) !== id) throw Error("invalid VFX");
        h.fx = fx;
        if (h.raw == null) h.raw = fx;
        if (mod.IsValid(fx) === false) throw Error("invalid VFX handle");
        stage = "scale";
        mod.SetVFXScale(fx, SMOKE_FX.scale);
        stage = "speed";
        mod.SetVFXSpeed(fx, SMOKE_FX.speed);
      } catch {
        h.failure = stage;
      }
    }
  let started = 0;
  for (const i of spots.keys())
    for (const group of groups) {
      const h = group.items[i];
      if (h.failure) continue;
      try {
        h.enabled = true;
        mod.EnableVFX(h.fx!, true);
        started++;
      } catch {
        h.failure = "enable";
      }
    }
  let firedAt = t;
  try {
    const now = slNow();
    if (Number.isFinite(now) && now > firedAt) firedAt = now;
  } catch {}
  const scheduled = req.due;
  if (first) {
    a.burstAt = firedAt;
    a.burstCount = started;
    req.due = firedAt + SM_GAP;
    req.seconds = 1;
  }
  const refunded = !first && started === 0 && !a.burstCount ? smRefund(req) : 0;
  for (const group of groups) {
    group.until = firedAt + SMOKE_FX.cleanupSec;
    const { variant, items } = group;
    const errors = items.filter((h) => !!h.failure);
    const report = {
      n,
      q,
      c: req.choice,
      variant,
      ids: items.map((h) => h.id ?? null),
      calls: items.length,
      started: items.length - errors.length,
      scheduled,
      atTime: firedAt,
      delay: smRound(firedAt - a.acceptedAt),
      gap: first ? null : smRound(firedAt - a.burstAt!),
      next: first ? req.due : null,
      cleanupAt: group.until,
      ...SMOKE_FX,
      at: spots.map((v) => v.map(smRound)),
      placement: "fixed_xz",
      probes: 0,
      fallback: 0
    };
    if (errors.length)
      slLog("smoke_failed", { ...report, errors: errors.map((h) => [h.index, h.failure]), refunded });
    else slLog("smoke_fx", report);
    group.items = items.filter((h) => !h.failure);
    if (!group.items.length) smGroups.delete(group);
    if (errors.length) {
      const cleanup: SMGroup = { variant, choice: req.choice, serial: n, items: errors, until: t, attempts: 0 };
      smGroups.add(cleanup);
      smClean(cleanup, t, "abort");
    }
    if (a.traced && group.items.length) {
      group.trace = { req, began: firedAt, next: 0 };
      smTrack(group, firedAt);
    }
  }
  if (!first) {
    const total = (a.burstCount ?? 0) + started;
    slLog("complete", {
      q,
      n,
      c: req.choice,
      cost: req.cost,
      effect: "smoke_fx",
      airburst: a.burstCount,
      cluster: groups.find((g) => g.variant === "cluster")!.items.length,
      upgraded: groups.find((g) => g.variant === "upgraded")!.items.length,
      ground: total,
      started: total,
      full: total === 15,
      burstAt: a.burstAt,
      clusterAt: firedAt,
      upgradedAt: firedAt,
      gap: smRound(firedAt - a.burstAt!),
      visible: "unknown"
    });
  }
}

type SMVariant = "airburst" | "cluster" | "upgraded";

type SMHandle = {
  at: number[];
  index: number;
  failure?: string;
  raw: mod.Object | undefined;
  fx?: mod.VFX;
  id?: number;
  enabled: boolean;
  skip?: boolean;
};

type SMGroup = {
  variant: SMVariant | "artillery";
  choice: number;
  trace?: SmokeTrace;
  serial: number;
  items: SMHandle[];
  until: number;
  attempts: number;
};

const smGroups = new Set<SMGroup>();

function smClean(group: SMGroup, t: number, reason: string) {
  const remaining: SMHandle[] = [],
    ids = group.items.map((h) => h.id ?? null);
  let stopErrors = 0;
  for (const h of group.items) {
    if (h.skip) continue;
    if (h.enabled && h.fx != null)
      try {
        mod.EnableVFX(h.fx, false);
        h.enabled = false;
      } catch {
        stopErrors++;
      }
    if (h.raw == null) {
      remaining.push(h);
      continue;
    }
    try {
      mod.UnspawnObject(h.raw);
    } catch {
      remaining.push(h);
    }
  }
  group.items = remaining;
  group.attempts++;
  if (!remaining.length || group.attempts >= 3 || reason === "round_end") smGroups.delete(group);
  else group.until = t + 1;
  slLog(group.variant === "artillery" ? "art_cleanup" : "smoke_cleanup", {
    n: group.serial,
    c: group.choice,
    variant: group.variant,
    reason,
    attempt: group.attempts,
    pending: remaining.length,
    ids,
    stopErrors
  });
}

function smTick(t: number) {
  for (const group of smGroups)
    if (t >= group.until) smClean(group, t, "limit");
    else if (group.trace) smTrack(group, t);
}

function smReset() {
  smokeSamples = 0;
  for (const group of smGroups) smClean(group, 0, "round_end");
}

type SmokeTrace = { req: SLRequest; began: number; next: number };
let smokeSamples = 0;

function smRound(x: number) {
  return Math.round(x * 100) / 100;
}

function smDistance(a: number[], b: number[]) {
  return smRound(Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2));
}

function smReadPos(o: mod.Player | mod.VFX) {
  const v = slXYZ(mod.GetObjectPosition(o));
  return v.every(Number.isFinite) ? v.map(smRound) : undefined;
}

function smActor(p: mod.Player, id: number, life: ScoreLife, center?: number[]) {
  try {
    const owner = squadScores.squadOwners.get(id);
    if (!owner || squadScores.squadDeparted.has(id)) return { state: "left" };
    if (!slSame(p, owner) || !mod.IsPlayerValid(p) || playerScores.life(p) !== life)
      return { state: "changed" };
    if (life.death || life.held || mod.GetSoldierState(p, mod.SoldierStateBool.IsAlive) !== true)
      return { state: "inactive" };
    const pos = smReadPos(p);
    return pos ? { state: "same", pos, d: center ? smDistance(pos, center) : undefined } : { state: "invalid" };
  } catch {
    return { state: "error" };
  }
}

function smTrack(group: SMGroup, t: number) {
  const trace = group.trace;
  if (!trace) return;
  const dt = t - trace.began;
  if (dt < [0, 3, 12][trace.next]) return;
  const req = trace.req,
    a = req.sm!;
  const sample = trace.next++;
  if (trace.next >= 3) group.trace = undefined;
  try {
    const actor = a.left ? { state: "left", pos: undefined } : smActor(a.p, a.id, a.life, req.point);
    const measured = group.items.map((h, i) => {
      try {
        if (!h.fx || mod.IsValid(h.fx) === false) return "invalid";
        if (mod.GetObjId(h.fx) !== h.id) return "changed";
        const pos = smReadPos(h.fx);
        if (!pos) return "bad";
        return [...pos, smDistance(pos, h.at), actor.pos ? smDistance(pos, actor.pos) : null];
      } catch {
        return "error";
      }
    });
    slLog("smoke_read", {
      n: req.serial,
      c: req.choice,
      variant: group.variant,
      indices: group.items.map((h) => h.index),
      sample,
      dt: smRound(dt),
      actor,
      measured
    });
  } catch {}
}

function smBefore(ray: SLRay, eye: mod.Vector) {
  try {
    const o = ray.op;
    if (slSmoke(ray.choice) && smokeSamples < 8)
      ray.source = {
        eye: slXYZ(eye).map(smRound),
        aim: slXYZ(ray.aim).map((v) => Math.round(v * 10000) / 10000),
        actor: smActor(o.p, o.id, o.life)
      };
  } catch {}
}

function smAccepted(req: SLRequest, ray: SLRay) {
  try {
    const a = req.sm;
    if (!a || smokeSamples >= 8) return;
    smokeSamples++;
    a.traced = true;
    const fire = ray.source;
    slLog("smoke_source", {
      n: req.serial,
      c: req.choice,
      id: a.id,
      fire,
      fireD: fire?.actor.pos ? smDistance(fire.actor.pos, req.point) : null,
      accepted: smActor(a.p, a.id, a.life, req.point)
    });
  } catch {}
}
