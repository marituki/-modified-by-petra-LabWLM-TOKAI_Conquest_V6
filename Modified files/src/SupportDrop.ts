// ============================================================
// SupportDrop.ts : 分隊支援：投下物の共通部分（落下地点の確認・演出・払い戻し）
//
// 弾薬補給・装甲輸送車・JB-2 の3つが使います。
// ============================================================

type DropFx = { raw: mod.Object; fx?: mod.VFX; until: number };

type DropPlan = {
  by: { p: mod.Player; id: number };
  wallet: SquadAccount;
  from: number[]; // where the squad leader stood, used for the approach direction
  at: number[];   // current best landing point
  status: "new" | "waiting" | "ready" | "roof";
  floor?: boolean; // second probe below a roof
  tries: number;
  next: number;
  icon?: mod.WorldIcon;
  mover?: DropFx;
  sound?: mod.SFX;
};

type SupplyCrate = { at: number[]; side: number; epoch: number; q: string; until: number; next: number; objs: DropFx[]; icon?: mod.WorldIcon };

type ApcJob = {
  req: SLRequest; at: number[]; side: number; epoch: number; type: number; next: number;
  forced: boolean; before: Set<number>; spawner?: mod.VehicleSpawner; raw?: mod.Object;
  vehicle?: mod.Vehicle; id?: number;
};

const dropFxLive = new Set<DropFx>(),
  supplyCrates = new Set<SupplyCrate>(),
  apcJobs = new Set<ApcJob>(),
  supplyUsed = new Map<number, number>();

let apcCheck = 0;

function dropBegin(o: SLState, ray: SLRay, xyz: number[], t: number): DropPlan {
  return { by: { p: o.p, id: o.id }, wallet: ray.wallet, from: slXYZ(ray.start), at: xyz, status: "new", tries: 0, next: t };
}

function dropFinite(v: number[]) { return v.length === 3 && v.every(Number.isFinite); }

function dropObject(prefab: mod.RuntimeSpawn_Common, at: number[], yaw = 0, scale = 1): mod.Object | undefined {
  try {
    const raw = mod.SpawnObject(prefab, slVec(at[0], at[1], at[2]), slVec(0, yaw), slVec(scale, scale, scale));
    if (raw != null && raw !== false && raw !== -1) return raw as mod.Object;
  } catch {}
  return;
}

function dropVfx(prefab: mod.RuntimeSpawn_Common, at: number[], until: number, scale = 1): DropFx | undefined {
  const raw = dropObject(prefab, at);
  if (raw === undefined) return;
  const item: DropFx = { raw, until };
  dropFxLive.add(item);
  try {
    const fx = typeof raw === "number" ? mod.GetVFX(raw) : (raw as unknown as mod.VFX);
    item.fx = fx;
    if (typeof raw === "number") item.raw = fx as unknown as mod.Object;
    if (scale !== 1) try { mod.SetVFXScale(fx, scale); } catch {}
    mod.EnableVFX(fx, true);
  } catch {}
  return item;
}

function dropFree(item?: DropFx) {
  if (!item) return;
  dropFxLive.delete(item);
  if (item.fx != null) try { mod.EnableVFX(item.fx, false); } catch {}
  artDispose(item.raw);
}

function dropIcon(side: number, at: number[], key: string, image: mod.WorldIconImages, color: mod.Vector, lift: number) {
  const raw = dropObject(mod.RuntimeSpawn_Common.WorldIcon, [at[0], at[1] + lift, at[2]]);
  if (raw === undefined) return;
  let icon: mod.WorldIcon | undefined;
  try {
    icon = typeof raw === "number" ? mod.GetWorldIcon(raw) : (raw as unknown as mod.WorldIcon);
    // Set the owner first: an icon without an owner is visible to the enemy.
    mod.EnableWorldIconImage(icon, false);
    mod.EnableWorldIconText(icon, false);
    mod.SetWorldIconOwner(icon, mod.GetTeam(side));
    mod.SetWorldIconImage(icon, image);
    mod.SetWorldIconColor(icon, color);
    mod.SetWorldIconText(icon, mod.Message(mod.stringkeys[key]));
    mod.EnableWorldIconImage(icon, true);
    mod.EnableWorldIconText(icon, true);
    return icon;
  } catch {
    if (icon) artDispose(icon);
  }
  return;
}

function dropAccepted(req: SLRequest) {
  const d = req.drop!, w = mod.WorldIconImages;
  const [key, image, color, lift] = req.choice === SL_SUPPLY ? ["sr_supply_marker", w.Assist, slVec(0.3, 0.9, 0.45), 1.8] as const
    : req.choice === SL_APC ? ["sr_apc_marker", w.Triangle, slVec(0.3, 0.75, 1), 3] as const
    : ["sr_jb2_marker", w.Explosion, slVec(1, 0.35, 0.05), 2] as const;
  d.icon = dropIcon(req.side, d.at, key, image, color, lift);
}

function dropRefund(req: SLRequest, why: string, notice: string) {
  const d = req.drop!;
  let paid = 0;
  if (req.epoch === initialEpoch && req.cost > 0 && squadScores.wallet(req.q) === d.wallet) {
    squadScores.refund(d.wallet, squadScores.sqBucket(req.q), req.cost);
    paid = req.cost;
    slRefreshScore(req.q);
  }
  slLog("refund", { q: req.q, n: req.serial, c: req.choice, cost: paid, stage: why });
  try { if (mod.IsPlayerValid(d.by.p)) miniNote(d.by.p, notice, 4); } catch {}
}

function dropClean(req: SLRequest) {
  const d = req.drop;
  if (!d) return;
  if (d.icon) artDispose(d.icon);
  dropFree(d.mover);
  if (d.sound) { try { mod.StopSound(d.sound); } catch {} artDispose(d.sound); }
  d.icon = d.mover = d.sound = undefined;
}

// Find the open-sky surface above the aimed point. Shares the artillery ray pool.
function dropProbe(req: SLRequest, t: number) {
  const d = req.drop!;
  if (d.status !== "new" || t < d.next || d.tries >= 4) return;
  const aim = req.point;
  let from = [aim[0], aim[1] + 2000, aim[2]], to = [aim[0], aim[1] - 500, aim[2]];
  if (d.floor) {
    // Indoors: step back from a wall toward the leader, then look for the floor.
    const dx = d.from[0] - aim[0], dz = d.from[2] - aim[2], n = Math.hypot(dx, dz) || 1;
    from = [aim[0] + (dx / n) * 0.6, aim[1] + 0.5, aim[2] + (dz / n) * 0.6];
    to = [from[0], from[1] - 40, from[2]];
  }
  d.status = "waiting";
  const issued = artRay(req, t, from, to, (state, point) => {
    if (d.status !== "waiting") return;
    const v = state === "hit" && point ? slXYZ(point) : undefined;
    if (!v || !dropFinite(v) || Math.hypot(v[0] - from[0], v[2] - from[2]) > 0.1) {
      d.status = "new";
      d.next = slNow() + 0.2;
      return;
    }
    if (!d.floor && v[1] > aim[1] + 2.5) {
      if (req.choice === SL_APC) { d.status = "roof"; req.due = slNow(); return; } // refund at once
      if (req.choice === SL_SUPPLY) { d.floor = true; d.status = "new"; d.tries = 0; return; }
    }
    d.at = v;
    d.status = "ready";
  });
  if (issued) d.tries++;
  else { d.status = "new"; d.next = t + 0.2; }
}

// Smooth motion of a falling crate or an incoming rocket, once per game tick.
function dropFly(t: number) {
  for (const req of slAccepted) {
    const d = req.drop;
    if (!d || req.epoch !== initialEpoch || req.choice === SL_APC) continue;
    const jb2 = req.choice === SL_JB2, flight = jb2 ? JB2.flight : SUPPLY.fall;
    const left = req.due - t;
    if (left > flight || left < 0) continue;
    try {
      const k = left / flight, dx = d.at[0] - d.from[0], dz = d.at[2] - d.from[2], n = Math.hypot(dx, dz) || 1;
      const pos = jb2
        ? [d.at[0] - (dx / n) * JB2.distance * k, d.at[1] + JB2.height * k, d.at[2] - (dz / n) * JB2.distance * k]
        : [d.at[0], d.at[1] + SUPPLY.height * k, d.at[2]];
      if (!d.mover) {
        if (d.sound) continue; // the model failed to spawn. Do not retry every tick
        const c = mod.RuntimeSpawn_Common;
        d.sound = (dropObject(jb2 ? c.SFX_Projectiles_Flybys_Large_Rocket_Missile_Trail_SimpleLoop3D
          : c.SFX_Soldier_Parachute_Glide_SimpleLoop3D, d.at) as unknown as mod.SFX | undefined);
        if (jb2) d.mover = dropVfx(c.FX_Missile_Javelin_Launch_SmokeTrail, pos, req.due + 2, 3);
        else {
          const raw = dropObject(c.CrateAmmo_01, pos);
          if (raw !== undefined) dropFxLive.add(d.mover = { raw, until: req.due + 5 });
        }
        if (d.sound) {
          if (typeof d.sound === "number") d.sound = mod.GetSFX(d.sound);
          // Everyone hears it, the enemy too. That is the only warning they get.
          mod.PlaySound(d.sound, 1, slVec(d.at[0], d.at[1] + 10, d.at[2]), jb2 ? JB2.audible : 60);
        }
      } else if (jb2) {
        if (d.mover.fx) mod.MoveVFX(d.mover.fx, slVec(pos[0], pos[1], pos[2]), slVec(0, 0));
      } else mod.SetObjectTransform(d.mover.raw as unknown as mod.SpatialObject,
        mod.CreateTransform(slVec(pos[0], pos[1], pos[2]), slVec(0, 0)));
    } catch {}
  }
}

function dropArrive(req: SLRequest, t: number) {
  const d = req.drop!;
  if (d.status === "roof") dropRefund(req, "roof", "sr_apc_roof");
  else if (req.choice === SL_SUPPLY) supplyLand(req, t);
  else if (req.choice === SL_APC) apcBegin(req, t);
  else jb2Hit(req, t);
  dropClean(req);
}

function dropTick(t: number) {
  for (const item of dropFxLive) if (t >= item.until) dropFree(item);
  for (const c of supplyCrates) supplyStep(c, t);
  for (const j of apcJobs) if (!j.vehicle) apcStep(j, t);
  if (t >= apcCheck) {
    apcCheck = t + 3;
    for (const j of apcJobs)
      if (j.vehicle) try { if (mod.IsValid(j.vehicle) === false) apcEnd(j); } catch {}
  }
}

function dropReset() {
  for (const req of slAccepted) dropClean(req);
  for (const c of supplyCrates) supplyEnd(c);
  for (const j of apcJobs) apcEnd(j);
  for (const item of dropFxLive) dropFree(item);
  supplyUsed.clear();
  apcCheck = 0;
}
