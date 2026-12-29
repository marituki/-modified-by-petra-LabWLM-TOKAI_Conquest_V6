// ============================================================
// SupportApc.ts : 分隊支援：装甲輸送車の投下
//
// マップで出せない車種なら次の車種を試し、全て出せなければ払い戻します。
// 数字は Config.ts の APC。
// ============================================================

function apcCount(side: number) {
  let n = 0;
  for (const j of apcJobs) if (j.side === side) n++;
  for (const r of slAccepted) if (r.choice === SL_APC && r.side === side && r.epoch === initialEpoch) n++;
  return n;
}

function apcVehicles() {
  const all = mod.GetAllVehicles(), list: { v: mod.Vehicle; id: number }[] = [];
  for (const i of portalIndices(mod.CountOf(all))) {
    const v = portalValue<mod.Vehicle>(all, i), id = areaId(v);
    if (id !== null) list.push({ v, id });
  }
  return list;
}

function apcBegin(req: SLRequest, t: number) {
  const j: ApcJob = { req, at: req.drop!.at, side: req.side, epoch: req.epoch, type: 0, next: t + 0.5, forced: false, before: new Set() };
  apcJobs.add(j);
  try {
    for (const { id } of apcVehicles()) j.before.add(id);
    const at = [j.at[0], j.at[1] + APC.lift, j.at[2]], from = req.drop!.from;
    const raw = dropObject(mod.RuntimeSpawn_Common.VehicleSpawner, at, Math.atan2(at[0] - from[0], at[2] - from[2]));
    if (raw === undefined) throw Error("spawner");
    j.raw = raw;
    j.spawner = typeof raw === "number" ? mod.GetVehicleSpawner(raw) : (raw as unknown as mod.VehicleSpawner);
    if (typeof raw === "number") j.raw = j.spawner as unknown as mod.Object;
    // One vehicle per call. Never let the spawner refill itself.
    mod.SetVehicleSpawnerAutoSpawn(j.spawner, false);
    mod.SetVehicleSpawnerVehicleType(j.spawner, APC.types[0]);
    try {
      mod.SetVehicleSpawnerTimeUntilAbandon(j.spawner, APC.abandonSeconds);
      mod.SetVehicleSpawnerKeepAliveAbandonRadius(j.spawner, APC.abandonRadius);
      mod.SetVehicleSpawnerKeepAliveSpawnerRadius(j.spawner, 0);
      mod.SetVehicleSpawnerApplyDamageToAbandonVehicle(j.spawner, true);
    } catch {}
    dropVfx(mod.RuntimeSpawn_Common.FX_Impact_SupplyDrop_Dirt, j.at, t + 5, 2);
  } catch {
    apcFail(j, "spawner");
  }
}

function apcFail(j: ApcJob, why: string) {
  apcEnd(j);
  dropRefund(j.req, "apc_" + why, "sr_apc_failed");
}

function apcEnd(j: ApcJob) {
  apcJobs.delete(j);
  if (j.raw) artDispose(j.raw);
  j.raw = undefined;
}

// The SDK reports nothing from the spawn call, so look for a new vehicle at the
// drop point. If none appears (type not available on this map), try the next type.
function apcStep(j: ApcJob, t: number) {
  if (j.epoch !== initialEpoch) return apcEnd(j);
  try {
    for (const { v, id } of apcVehicles()) {
      if (j.before.has(id)) continue;
      const pos = slXYZ(mod.GetVehicleState(v, mod.VehicleStateVector.VehiclePosition));
      if (!dropFinite(pos) || artDistance(pos, j.at) > 20) continue;
      if ([...apcJobs].some(o => o !== j && o.id === id)) continue;
      j.vehicle = v;
      j.id = id;
      slLog("complete", { q: j.req.q, n: j.req.serial, c: j.req.choice, cost: j.req.cost, effect: "apc", id, type: j.type });
      return;
    }
    if (t < j.next) return;
    if (j.forced && ++j.type >= APC.types.length) return apcFail(j, "no_vehicle");
    mod.SetVehicleSpawnerVehicleType(j.spawner!, APC.types[j.type]);
    mod.ForceVehicleSpawnerSpawn(j.spawner!);
    j.forced = true;
    j.next = t + APC.verifySeconds;
  } catch {
    apcFail(j, "error");
  }
}

function apcDestroyed(v: mod.Vehicle) {
  if (!apcJobs.size) return;
  const id = areaId(v);
  for (const j of apcJobs) if (j.vehicle && (j.vehicle === v || (id !== null && j.id === id))) apcEnd(j);
}
