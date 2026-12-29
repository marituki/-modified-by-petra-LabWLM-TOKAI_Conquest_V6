// ============================================================
// Support.ts : 分隊支援の共通部分（要請の受付から着弾まで）
//
// slOptions が支援の種類です。番号（choice）は 0 砲撃、1 煙幕、2 弾薬補給、3 装甲輸送車、4 JB-2。
// 支援を増やすときは、slOptions・slNames・slMenuOrder・slPrices と strings.json に追加します。
// ============================================================

const SL_SUPPLY = 2,
  SL_APC = 3,
  SL_JB2 = 4;

const slOptions = ["sr_art", "sr_smoke", "sr_supply", "sr_apc", "sr_jb2"];
const slNames = ["artillery", "smoke", "supply", "apc", "jb2"];

const slReadyStrings = slOptions.map((k) => k + "_ready"),
  slTimeStrings = [...slOptions.map((k) => k + "_time"), "sr_dense_time", "sr_impact_time"];

const slCancelId = slOptions.length,
  slMenuOrder = [SL_SUPPLY, 1, SL_APC, 0, SL_JB2, slCancelId];

function slSmoke(c: number) {
  return c === 1;
}

function slProhibited(c: number): boolean {
  return (c === 0 || slSmoke(c) || c === SL_APC || c === SL_JB2) && mod.IsCurrentMap(mod.Maps.Subsurface) === true;
}

const REQUEST12_FREE = false;

const slPrices = slOptions.map((_, c) =>
  REQUEST12_FREE
    ? 0
    : [
        SUPPORT_COST_PT.artillery,
        SUPPORT_COST_PT.smoke,
        SUPPORT_COST_PT.supply,
        SUPPORT_COST_PT.apc,
        SUPPORT_COST_PT.jb2
      ][c]
);

type SMPlan = {
  acceptedAt: number;
  burstAt?: number;
  burstCount?: number;
  life: ScoreLife;
  left?: boolean;
  traced?: boolean;
  p: mod.Player;
  id: number;
  wallet: SquadAccount;
  spots: number[][];
};

type ArtSpot = { axis: number[]; at?: number[]; status: string };

type ArtPlan = {
  accepted: number;
  spots: ArtSpot[];
  index: number;
  fx: number;
  lastProbe: number;
  pending: number;
  calls: number;
};

type SLState = {
  lastAuthorized?: boolean;
  quote?: SquadAccount;
  shown?: number;
  inv?: SLInv;
  p: mod.Player;
  id: number;
  q: string;
  side: number;
  life: ScoreLife;
  epoch: number;
  menu: string;
  until: number;
  aim: boolean;
  fire: boolean;
  pick: number;
  ready: number;
  dot: string;
  flash: number;
};

type SLRay = {
  source?: { eye: number[]; aim: number[]; actor: ReturnType<typeof smActor> };
  wallet: SquadAccount;
  op: SLState;
  serial: number;
  choice: number;
  expires: number;
  start: mod.Vector;
  aim: mod.Vector;
};

type SLRequest = {
  drop?: DropPlan;
  art?: ArtPlan;
  sm?: SMPlan;
  cost: number;
  serial: number;
  choice: number;
  q: string;
  side: number;
  epoch: number;
  due: number;
  seconds: number;
  point: number[];
};

const slOps = new Map<number, SLState>(),
  slRays = new Map<number, SLRay>(),
  slDraining = new Map<number, { p: mod.Player; until: number; n: number }>();

const SL_RAY_TIMEOUT = 5,
  SL_LATE_GRACE = 2;

const slReserved = new Map<string, SLRay>(),
  slBusy = new Map<string, SLRequest>(),
  slAccepted = new Set<SLRequest>();

const slUnlock = new Map<number, mod.Player>(),
  slTrash = new Set<string>();

let slSeq = 0,
  slNext = 0,
  slCheck = -1,
  slReports = 0,
  areaRows = 0;

function resetSupportLogs() {
  slReports = areaRows = 0;
}

function slNow() {
  return mod.GetMatchTimeElapsed();
}

function slLog(event: string, data: object) {
  try {
    if (
      (event === "art_after" || event === "art_cover" || event === "art_hit" || event === "art_surface") &&
      ++areaRows > 360
    ) {
      if (areaRows === 361) slLog("art_limit", { limit: 360 });
      return;
    }
    if (
      ++slReports <= 120 ||
      event === "accepted" ||
      event === "complete" ||
      event === "refund" ||
      event === "failed" ||
      event.startsWith("smoke_") ||
      event.startsWith("art_")
    )
      console.log(
        "[SQREQ] " + JSON.stringify({ r: tickets.b20Round, t: Math.round(slNow() * 10) / 10, event, ...data })
      );
  } catch {}
}

function slSame(a: mod.Player, b: mod.Player) {
  try {
    return a === b || mod.Equals(a, b) === true;
  } catch {
    return false;
  }
}

function slVec(x: number, y: number, z = 0) {
  return mod.CreateVector(x, y, z);
}

function slXYZ(p: mod.Vector) {
  return [mod.XComponentOf(p), mod.YComponentOf(p), mod.ZComponentOf(p)];
}

function slNotice(p: mod.Player, k: string) {
  miniNote(p, k);
}

function smStageDue(req: SLRequest, t: number) {
  return t + (req.sm || req.art || req.drop ? 0.001 : 0) >= req.due; // tolerate game clock float rounding at both stages
}

function slVacant(occupied: Set<string>) {
  for (const q of slBusy.keys()) if (!occupied.has(q)) slBusy.delete(q);
  for (const [id, o] of slOps) if (!occupied.has(o.q)) slEndOp(id, "empty");
}

function slLeave(id: number) {
  artHide(id);
  openingJoins.delete(id);
  miniClear(id);
  smReleasePlayer(id);
  const ar = artRays.get(id);
  if (ar) artRayEnd(ar, "left");
  invBirth.delete(id);
  slEndOp(id, "leave");
  slKits.delete(id);
  slDraining.delete(id);
}

function slReset() {
  dropReset();
  artAlertReset();
  for (const id of miniNotes.keys()) miniClear(id);
  areaReset();
  artRays.clear();
  artStale.clear();
  artCooling.clear();
  smReset();
  invReset();
  for (const id of slOps.keys()) slEndOp(id, "round_end");
  for (const [id, p] of slUnlock) slFree(id, p);
  for (const name of slTrash) slClear(name);
  slKits.clear();
  slDraining.clear();
  slReserved.clear();
  slBusy.clear();
  slAccepted.clear();
  slNext = 0;
  slCheck = -1;
  resetSupportLogs();
}

function slTick(t: number) {
  if (squadScores.live) invFast(t);
  if (!squadScores.live || !Number.isFinite(t)) return;
  dropFly(t);
  if (slDraining.size) for (const id of slDraining.keys()) slBlocked(id, t);
  if (t < slNext) {
    let due = false;
    for (const r of slAccepted)
      if ((r.sm || r.art || r.drop) && smStageDue(r, t)) {
        due = true;
        break;
      }
    if (!due) return;
  }
  slNext = t + 0.2;
  try {
    for (const [id, p] of slUnlock) slFree(id, p);
    for (const name of slTrash) slClear(name);
    for (const [id, note] of miniNotes) if (t >= note.until) miniClear(id);
    smTick(t);
    artTick(t);
    for (const req of slAccepted)
      if (smStageDue(req, t) || req.epoch !== initialEpoch) {
        if (req.epoch === initialEpoch && req.art && !artStep(req, t)) {
          if (slBusy.get(req.q) === req) slRefreshScore(req.q);
          continue;
        }
        if (req.epoch === initialEpoch && req.sm && req.sm.burstAt === undefined) {
          smDispatch(req, t);
          if (slBusy.get(req.q) === req) slRefreshScore(req.q);
          continue;
        }
        slAccepted.delete(req);
        if (req.art) artAlertEnd(req);
        if (req.epoch !== initialEpoch) dropClean(req);
        if (req.epoch === initialEpoch) {
          if (req.sm) smDispatch(req, t);
          else if (req.drop) dropArrive(req, t);
          else if (!req.art)
            slLog("complete", { q: req.q, n: req.serial, c: req.choice, cost: req.cost, effect: false });
        }
        if (slBusy.get(req.q) === req) {
          slBusy.delete(req.q);
          slRefreshScore(req.q);
        }
      }
    for (const req of slAccepted) if (req.art && req.epoch === initialEpoch) artProbe(req, t);
    for (const req of slAccepted) if (req.drop && req.epoch === initialEpoch) dropProbe(req, t);
    dropTick(t);
    artAlertTick(t);
    areaTick(t);
    const scan = slCheck !== Math.floor(t);
    if (scan) {
      slCheck = Math.floor(t);
      for (const [id, p] of squadScores.squadOwners)
        try {
          if (slOps.has(id) || squadScores.squadDeparted.has(id) || mixSeen.get(id)?.ai !== false) continue;
          const a = slPermitted(p, id);
          if (!a) continue;
          slOps.set(id, {
            id,
            p,
            q: a.q,
            side: a.side,
            life: a.life,
            epoch: initialEpoch,
            menu: "",
            until: 0,
            aim: false,
            fire: false,
            pick: -1,
            ready: 0,
            dot: "",
            flash: -1
          });
        } catch {}
    }
    let granted = false;
    for (const [id, o] of slOps)
      try {
        const ray = slRays.get(id);
        if (ray && t >= ray.expires) {
          slAbandon(ray, "timeout");
          slNotice(o.p, "sr_expired");
        }
        if (!scan && !o.menu && o.pick < 0 && !ray && slKits.has(id)) continue;
        if (!slAuth(o, o.p, false)) {
          slEndOp(id, "role");
          continue;
        }
        const kit = slKits.get(id);
        if (
          !granted &&
          invReady(o, t) &&
          (!kit || kit.life !== o.life || (scan && !kit.confirmed && (kit.tries ?? 0) < 4))
        ) {
          granted = true;
          slGrant(o);
        } else if (scan && kit?.confirmed && kit.life === o.life && !kit.dead) invPoll(o, kit, t);
        if (!o.menu && o.pick < 0 && !ray) continue;
        if (!slHolding(o.p)) {
          if (ray) slAbandon(ray, "switched");
          slCancel(o);
          o.aim = false;
          o.fire = false;
          continue;
        }
        if (o.menu && t >= o.until) {
          slCancel(o);
          slLog("menu_timeout", { q: o.q });
        }
        if (o.menu) slRefreshMenu(o);
        slDot(o, t);
      } catch {
        slEndOp(id, "sync_error");
      }
    for (const req of slBusy.values()) {
      const seconds = req.art?.index ? req.art.index : Math.ceil(req.due - t);
      if (seconds !== req.seconds) {
        req.seconds = seconds;
        slRefreshScore(req.q);
      }
    }
  } catch {
    slLog("tick_error", {});
  }
}

function slBlocked(id: number, t: number) {
  if (artRays.has(id) || (artStale.has(id) && artCooling.has(id))) return true;
  const wait = slDraining.get(id);
  if (!wait) return false;
  if (t < wait.until) return true;
  slDraining.delete(id);
  slLog("retry_ready", { id, n: wait.n });
  return false;
}
