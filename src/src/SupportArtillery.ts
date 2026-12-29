// ============================================================
// SupportArtillery.ts : 分隊支援：砲撃
// ============================================================

type ArtRay = {
  req: SLRequest;
  p: mod.Player;
  id: number;
  end: number;
  reply: (state: string, point?: mod.Vector) => void;
};

const artRays = new Map<number, ArtRay>(),
  artCooling = new Map<number, number>(),
  artStale = new Set<number>();

let artBudget = 0;

function artBegin(xyz: number[], t: number): ArtPlan {
  const spots: ArtSpot[] = [];
  for (let k = 0; k < 8; k++) {
    const angle = 2 * Math.PI * Math.random();
    // Sample by area so impacts do not cluster at the center.
    const radius = ART.ring * Math.sqrt(Math.random());
    spots.push({
      axis: [xyz[0] + radius * Math.cos(angle), xyz[1], xyz[2] + radius * Math.sin(angle)],
      status: "new"
    });
  }
  return { accepted: t, spots, index: 0, fx: 0, lastProbe: t, pending: 0, calls: 0 };
}

function artRayEnd(r: ArtRay, state: string, point?: mod.Vector) {
  if (artRays.get(r.id) !== r) return;
  artRays.delete(r.id);
  const late = state === "timeout" || state === "left";
  if (late) artStale.add(r.id);
  artCooling.set(r.id, late ? r.end + 5.5 : slNow() + 0.2);
  if (r.req.epoch !== initialEpoch || !squadScores.live) return;
  try {
    r.reply(state, point);
  } catch {
    slLog("art_ray_error", { n: r.req.serial, id: r.id });
  }
}

function artReply(p: mod.Player, point?: mod.Vector) {
  if (!artRays.size) return false;
  try {
    const r = artRays.get(mod.GetObjId(p));
    if (!r || !slSame(r.p, p)) return false;
    const t = slNow();
    artRayEnd(r, !Number.isFinite(t) || t >= r.end ? "timeout" : point ? "hit" : "miss", point);
    return true;
  } catch {
    return false;
  }
}

function artRay(req: SLRequest, t: number, from: number[], to: number[], reply: ArtRay["reply"]) {
  if (artBudget <= 0) return false;
  const vertical = from[1] - to[1] > 2000;
  let pick: mod.Player | undefined,
    rank = 3;
  for (const [id, p] of squadScores.squadOwners)
    try {
      if (
        artRays.has(id) ||
        (artStale.has(id) && !vertical) ||
        artCooling.has(id) ||
        squadScores.squadDeparted.has(id) ||
        slRays.has(id) ||
        slDraining.has(id) ||
        !mod.IsPlayerValid(p)
      )
        continue;
      const o = slOps.get(id);
      if (
        o &&
        (o.menu ||
          o.pick >= 0 ||
          o.aim ||
          o.fire ||
          slBusy.get(o.q) !== req ||
          !vertical ||
          (req.art ? t + 7 > req.due + (7 - req.art.index) * ART.spacing : t + ART.timeout > req.due))
      )
        continue;
      const m = mixSeen.get(id);
      if (!m || !slSame(m.p, p)) continue;
      const priority = m.ai ? 0 : o ? 2 : 1;
      if (priority < rank) {
        pick = p;
        rank = priority;
        if (!rank) break;
      }
    } catch {}
  if (!pick) return false;
  const id = mod.GetObjId(pick),
    r: ArtRay = { req, p: pick, id, end: t + ART.timeout, reply };
  artRays.set(id, r);
  artBudget--;
  try {
    const filter = mod.CreateRaycastFilter();
    mod.SetAllRaycastFilters(filter, false);
    mod.SetRaycastFilter(filter, mod.RaycastFilters.Terrain, true);
    mod.SetRaycastFilter(filter, mod.RaycastFilters.StaticModel, true);
    mod.SetRaycastFilter(filter, mod.RaycastFilters.Collision, true);
    if (!vertical) mod.SetRaycastFilter(filter, mod.RaycastFilters.Vehicle, true);
    mod.RayCast(pick, slVec(from[0], from[1], from[2]), slVec(to[0], to[1], to[2]), filter);
  } catch {
    artRayEnd(r, "error");
  }
  return true;
}

function artTick(t: number) {
  artBudget = ART.rayBudget;
  for (const [id, end] of artCooling) if (t >= end) artCooling.delete(id);
  for (const r of artRays.values()) if (t >= r.end) artRayEnd(r, "timeout");
}

function artProbe(req: SLRequest, t: number) {
  const a = req.art!;
  if (t - a.lastProbe < 0.2 || a.index >= a.spots.length) return;
  for (let i = 0; i < 4 && artBudget > 0; i++) {
    const spot = a.spots.find(
      (s, k) => s.status === "new" && k >= a.index && t + 0.001 < req.due + (k - a.index) * ART.spacing
    );
    if (!spot) return;
    const [x, y, z] = spot.axis;
    spot.status = "waiting";
    if (
      artRay(req, t, [x, y + 2000, z], [x, y - 500, z], (state, point) => {
        if (spot.status !== "waiting") return;
        spot.status = state;
        if (state !== "hit" || !point) return;
        const v = slXYZ(point);
        if (
          !v.every(Number.isFinite) ||
          Math.abs(v[0] - x) > 0.1 ||
          Math.abs(v[2] - z) > 0.1 ||
          v[1] > y + 2000 ||
          v[1] < y - 500
        ) {
          spot.status = "off_axis";
          return;
        }
        spot.at = v;
      })
    )
      a.lastProbe = t;
    else {
      spot.status = "new";
      return;
    }
  }
}

function artDistance(a: number[], b: number[]) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

const ART_VISUAL = { lift: 0.25, scale: 2, speed: 0.65 } as const;

function artFx(req: SLRequest, at: number[], t: number) {
  const visual = [at[0], at[1] + ART_VISUAL.lift, at[2]];
  const h: SMHandle = { index: req.art!.index, at, raw: undefined, enabled: false };
  const group: SMGroup = {
    variant: "artillery",
    choice: 0,
    serial: req.serial,
    items: [h],
    until: t + ART.ttl,
    attempts: 0
  };
  let step = "spawn";
  try {
    const raw = mod.SpawnObject(
      mod.RuntimeSpawn_Common.FX_ArtilleryStrike_Explosion_GS,
      slVec(visual[0], visual[1], visual[2]),
      slVec(0, 0)
    );
    if (raw == null || raw === false) throw Error(step);
    if (typeof raw !== "number") h.raw = raw;
    step = "id";
    const id = typeof raw === "number" ? raw : mod.GetObjId(raw);
    if (!Number.isInteger(id) || id < 0) throw Error(step);
    h.id = id;
    for (const g of smGroups)
      if (g.items.some((i) => i.id === id)) {
        h.skip = true;
        step = "duplicate";
        throw Error(step);
      }
    step = "lookup";
    const fx = mod.GetVFX(id);
    if (fx == null || mod.GetObjId(fx) !== id || mod.IsValid(fx) === false) throw Error(step);
    h.fx = fx;
    if (h.raw == null) h.raw = fx;
    let scale = false,
      speed = false;
    try {
      mod.SetVFXScale(fx, ART_VISUAL.scale);
      scale = true;
    } catch {}
    try {
      mod.SetVFXSpeed(fx, ART_VISUAL.speed);
      speed = true;
    } catch {}
    step = "enable";
    h.enabled = true;
    mod.EnableVFX(fx, true);
    smGroups.add(group);
    req.art!.fx++;
    let measured: number[] | undefined;
    try {
      measured = smReadPos(fx);
    } catch {}
    return {
      id,
      ok: true,
      model: "GS",
      v: visual.map(smRound),
      measured: measured ?? null,
      scale: scale ? ART_VISUAL.scale : null,
      speed: speed ? ART_VISUAL.speed : null
    };
  } catch {
    if (h.raw != null && !h.skip) {
      smGroups.add(group);
      smClean(group, t, "abort");
    }
    return { id: h.id, ok: false, error: step };
  }
}

function artStep(req: SLRequest, t: number) {
  const a = req.art!;
  if (a.index < a.spots.length) {
    const spot = a.spots[a.index],
      at = spot.at;
    const fx = at ? artFx(req, at, t) : undefined;
    const checks = at && fx?.ok ? areaCall(req, at, t) : undefined;
    slLog("art_impact", {
      n: req.serial,
      shell: a.index + 1,
      elapsed: smRound(t - a.accepted),
      axis: spot.axis.map(smRound),
      at: at?.map(smRound),
      surface: spot.status,
      fx,
      ...checks
    });
    if (!at) spot.status = "skipped";
    a.index++;
    if (a.index < a.spots.length) {
      req.due = Math.max(t, slNow()) + ART.spacing;
      return false;
    }
  }
  if (areaAllowed(req)) scheduleArtilleryLog(t);
  slLog("complete", {
    q: req.q,
    n: req.serial,
    c: req.choice,
    cost: req.cost,
    effect: "artillery",
    shells: a.index,
    fx: a.fx,
    damageCalls: a.calls,
    pending: a.pending,
    verified: false
  });
  return true;
}

const AREA15 = { radius: 5, impulse: 1, damage: 100, watch: 13, maxP: 12, maxV: 6, tail: 3, txMax: 2 } as const;
type AP15 = { p: mod.Player; id: number; life: ScoreLife; eye?: number[]; row: any[] };
type AV15 = { v: mod.Vehicle; id: number; row: any[]; gone: boolean };

type Watch15 = {
  req: SLRequest;
  at: number[];
  n: number;
  shell: number;
  t: number;
  players: AP15[];
  vehicles: AV15[];
  next: boolean;
  sync: boolean;
  limit: number;
};

const areaW = new Set<Watch15>();

function areaReset() {
  areaW.clear();
  resetArtilleryLog();
}

function areaAllowed(req: SLRequest) {
  try {
    return !slProhibited(req.choice);
  } catch {
    return false;
  }
}

function areaId(p: mod.Player | mod.Vehicle) {
  try {
    if (p != null) {
      const id = mod.GetObjId(p);
      if (Number.isInteger(id) && id >= 0) return id;
    }
  } catch {}
  return null;
}

function areaHp(p: mod.Player) {
  try {
    const hp = mod.GetSoldierState(p, mod.SoldierStateNumber.CurrentHealth);
    if (Number.isFinite(hp)) return smRound(hp);
  } catch {}
  return null;
}

function areaPlayer(p: mod.Player, at: number[]): AP15 | undefined {
  try {
    const id = areaId(p),
      life = playerScores.life(p);
    if (id === null || !life || life.held || !mod.IsPlayerValid(p)) return;
    const pos = slXYZ(mod.GetSoldierState(p, mod.SoldierStateVector.GetPosition));
    if (!pos.every(Number.isFinite)) return;
    const d = artDistance(pos, at);
    if (d > AREA15.watch) return;
    let v: number | null = null,
      max: number | null = null,
      down: boolean | null = null,
      eye: number[] | undefined;
    try {
      if (mod.GetSoldierState(p, mod.SoldierStateBool.IsInVehicle))
        v = areaId(mod.GetVehicleFromPlayer(p)) ?? -1;
    } catch {
      v = -1;
    }
    try {
      down = mod.GetSoldierState(p, mod.SoldierStateBool.IsManDown);
    } catch {}
    try {
      max = mod.GetSoldierState(p, mod.SoldierStateNumber.MaxHealth);
    } catch {}
    try {
      const a = slXYZ(mod.GetSoldierState(p, mod.SoldierStateVector.EyePosition));
      if (a.every(Number.isFinite)) eye = a;
    } catch {}
    return {
      p,
      id,
      life,
      eye,
      row: [
        id,
        initialTeam(p),
        squadScores.sqWho(p, id),
        areaHp(p),
        max,
        ...pos.map(smRound),
        smRound(d),
        v,
        down
      ]
    };
  } catch {
    return;
  }
}

function areaVehicle(v: mod.Vehicle, at: number[]): AV15 | undefined {
  try {
    const id = areaId(v);
    if (id === null) return;
    const pos = slXYZ(mod.GetVehicleState(v, mod.VehicleStateVector.VehiclePosition));
    if (!pos.every(Number.isFinite)) return;
    let side = 0;
    const crew: number[] = [];
    try {
      const tm = mod.GetVehicleTeam(v);
      side = mod.Equals(tm, mod.GetTeam(1)) ? 1 : mod.Equals(tm, mod.GetTeam(2)) ? 2 : 0;
    } catch {}
    try {
      const riders = mod.GetAllPlayersInVehicle(v);
      for (const i of portalIndices(mod.CountOf(riders))) {
        const rid = areaId(mod.ValueInArray(riders, i));
        if (rid !== null) crew.push(rid);
      }
    } catch {}
    return { id, v, gone: false, row: [id, side, ...pos.map(smRound), smDistance(at, pos), crew] };
  } catch {
    return;
  }
}

function areaWatch(req: SLRequest, at: number[], t: number) {
  const w: Watch15 = {
    req,
    at,
    t,
    n: req.serial,
    shell: req.art!.index + 1,
    players: [],
    vehicles: [],
    next: false,
    sync: false,
    limit: 12
  };
  areaW.add(w);
  try {
    for (const p of squadScores.squadOwners.values()) {
      const a = areaPlayer(p, at);
      if (a) w.players.push(a);
    }
    w.players.sort((a, b) => a.row[8] - b.row[8] || a.row[2] - b.row[2]);
  } catch {}
  let vehRead = true;
  try {
    const all = mod.GetAllVehicles();
    for (const i of portalIndices(mod.CountOf(all))) {
      const a = areaVehicle(mod.ValueInArray(all, i), at);
      if (a && a.row[5] <= AREA15.watch) w.vehicles.push(a);
    }
    w.vehicles.sort((a, b) => a.row[5] - b.row[5]);
  } catch {
    vehRead = false;
  }
  const total = [w.players.length, w.vehicles.length];
  w.players = w.players.slice(0, AREA15.maxP);
  w.vehicles = w.vehicles.slice(0, AREA15.maxV);
  slLog("art_area", {
    n: w.n,
    shell: w.shell,
    at: at.map(smRound),
    side: req.side,
    radius: AREA15.radius,
    impulse: AREA15.impulse,
    damage: AREA15.damage,
    players: w.players.map((x) => x.row),
    vehicles: w.vehicles.map((x) => x.row),
    total,
    vehRead
  });
  const from = [at[0], at[1] + 0.06, at[2]];
  let probes = 0;
  for (const a of w.players)
    try {
      if (!a.eye || probes >= 4) continue;
      if (
        artRay(req, t, from, a.eye, (result, point) =>
          slLog("art_cover", {
            n: w.n,
            shell: w.shell,
            id: a.id,
            result,
            pos: point ? slXYZ(point).map(smRound) : null
          })
        )
      )
        probes++;
    } catch {}
  return w;
}

function areaAfter(w: Watch15, t: number, phase: string) {
  const players = w.players.map(({ p, id, life }) => {
    try {
      if (life !== playerScores.life(p) || squadScores.squadDeparted.has(id)) return [id, null];
      const pos = slXYZ(mod.GetSoldierState(p, mod.SoldierStateVector.GetPosition));
      const v = mod.GetSoldierState(p, mod.SoldierStateBool.IsInVehicle)
        ? (areaId(mod.GetVehicleFromPlayer(p)) ?? -1)
        : null;
      return [
        id,
        areaHp(p),
        ...pos.map(smRound),
        mod.GetSoldierState(p, mod.SoldierStateBool.IsManDown),
        initialTeam(p),
        v
      ];
    } catch {
      return [id, null];
    }
  });
  const vehicles = w.vehicles.map((a) =>
    a.gone ? [a.id, null] : (areaVehicle(a.v, w.at)?.row ?? [a.id, null])
  );
  if (players.length + vehicles.length)
    slLog("art_after", { n: w.n, shell: w.shell, dt: smRound(t - w.t), phase, players, vehicles });
}

function areaCall(req: SLRequest, at: number[], t: number) {
  if (!areaAllowed(req)) return { area: "prohibited_or_unavailable" };
  let w: Watch15 | undefined;
  try {
    w = areaWatch(req, at, t);
  } catch {
    slLog("art_sample_error", { n: req.serial });
  }
  let area = "error";
  try {
    if (w) w.sync = true;
    mod.ApplyAreaImpulseAndDamage(slVec(at[0], at[1], at[2]), AREA15.radius, AREA15.impulse, AREA15.damage);
    req.art!.calls++;
    area = "issued";
  } catch {
  } finally {
    if (w) w.sync = false;
  }
  if (w)
    try {
      areaAfter(w, slNow(), "now");
    } catch {}
  return { area };
}

function areaHit(p: mod.Player, other: mod.Player, d?: mod.DamageType, k?: mod.DeathType, dead = false) {
  if (!areaW.size) return;
  try {
    const t = slNow(),
      id = areaId(p),
      life = playerScores.life(p);
    if (id === null || !life) return;
    const refs: number[][] = [];
    let sync = false;
    for (const w of areaW) {
      if (t - w.t > AREA15.tail || !w.players.some((a) => a.id === id && a.life === life)) continue;
      if (!dead && w.limit <= 0) continue;
      w.limit--;
      refs.push([w.n, w.shell, smRound(t - w.t)]);
      sync = sync || w.sync;
    }
    if (!refs.length) return;
    let type = "unknown";
    try {
      if (dead && k != null) {
        if (mod.EventDeathTypeCompare(k, mod.PlayerDeathTypes.Deserting)) type = "Deserting";
        else if (mod.EventDeathTypeCompare(k, mod.PlayerDeathTypes.Drowning)) type = "Drowning";
        else if (mod.EventDeathTypeCompare(k, mod.PlayerDeathTypes.Explosion)) type = "Explosion";
        else if (mod.EventDeathTypeCompare(k, mod.PlayerDeathTypes.Fall)) type = "Fall";
        else if (mod.EventDeathTypeCompare(k, mod.PlayerDeathTypes.Fire)) type = "Fire";
        else if (mod.EventDeathTypeCompare(k, mod.PlayerDeathTypes.Headshot)) type = "Headshot";
        else if (mod.EventDeathTypeCompare(k, mod.PlayerDeathTypes.Melee)) type = "Melee";
        else if (mod.EventDeathTypeCompare(k, mod.PlayerDeathTypes.Penetration)) type = "Penetration";
        else if (mod.EventDeathTypeCompare(k, mod.PlayerDeathTypes.Redeploy)) type = "Redeploy";
        else if (mod.EventDeathTypeCompare(k, mod.PlayerDeathTypes.Roadkill)) type = "Roadkill";
        else if (mod.EventDeathTypeCompare(k, mod.PlayerDeathTypes.Weapon)) type = "Weapon";
      } else if (d != null) {
        if (mod.EventDamageTypeCompare(d, mod.PlayerDamageTypes.Default)) type = "Default";
        else if (mod.EventDamageTypeCompare(d, mod.PlayerDamageTypes.Explosion)) type = "Explosion";
        else if (mod.EventDamageTypeCompare(d, mod.PlayerDamageTypes.Fall)) type = "Fall";
        else if (mod.EventDamageTypeCompare(d, mod.PlayerDamageTypes.Fire)) type = "Fire";
        else if (mod.EventDamageTypeCompare(d, mod.PlayerDamageTypes.Headshot)) type = "Headshot";
        else if (mod.EventDamageTypeCompare(d, mod.PlayerDamageTypes.Melee)) type = "Melee";
      }
    } catch {}
    slLog("art_hit", {
      refs,
      id,
      other: areaId(other),
      kind: dead ? "died" : "damaged",
      type,
      hp: areaHp(p),
      side: initialTeam(p),
      sync
    });
  } catch {}
}

function areaVehicleEvent(v: mod.Vehicle, kind: string) {
  if (!areaW.size) return;
  try {
    const t = slNow(),
      id = areaId(v),
      refs: number[][] = [];
    if (id === null) return;
    for (const w of areaW) {
      if (t - w.t > AREA15.tail) continue;
      for (const a of w.vehicles)
        if (a.id === id) {
          a.gone = true;
          refs.push([w.n, w.shell, smRound(t - w.t)]);
        }
    }
    if (refs.length) slLog("art_vehicle", { refs, id, kind });
  } catch {}
}

function areaTick(t: number) {
  try {
    for (const w of areaW) {
      if (t <= w.t) continue;
      if (t - w.t >= AREA15.tail) {
        areaW.delete(w);
        areaAfter(w, t, "tail");
        if (!slAccepted.size && artBudget > 0) {
          const [x, y, z] = w.at;
          const issued = artRay(w.req, t, [x, y + 2000, z], [x, y - 500, z], (state, pt) => {
            let dy: number | null = null;
            if (pt && state === "hit") {
              const v = slXYZ(pt);
              if (v.every(Number.isFinite) && Math.abs(v[0] - x) < 0.1 && Math.abs(v[2] - z) < 0.1)
                dy = smRound(v[1] - y);
            }
            slLog("art_surface", { n: w.n, shell: w.shell, state, dy });
          });
          if (!issued) slLog("art_surface", { n: w.n, shell: w.shell, state: "no_slot", dy: null });
        }
      } else if (!w.next) {
        w.next = true;
        areaAfter(w, t, "next");
      }
    }
    sendArtilleryLog(t, AREA15.txMax);
  } catch {}
}
