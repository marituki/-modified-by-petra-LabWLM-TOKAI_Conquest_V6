// ============================================================
// SupportSupply.ts : 分隊支援：弾薬補給
//
// 箱の近くにいる味方の弾薬を補充します。数字は Config.ts の SUPPLY。
// ============================================================

function supplyLand(req: SLRequest, t: number) {
  const at = req.drop!.at, c = mod.RuntimeSpawn_Common, objs: DropFx[] = [];
  for (const old of supplyCrates) if (old.q === req.q) supplyEnd(old); // one crate per squad
  const raw = dropObject(c.CrateAmmo_01, at);
  if (raw !== undefined) objs.push({ raw, until: Infinity });
  const ring = dropVfx(c.FX_Gadget_SupplyCrate_Range_Indicator, at, t + SUPPLY.life);
  if (ring) objs.push(ring);
  dropVfx(c.FX_Impact_SupplyDrop_Dirt, at, t + 5);
  const icon = dropIcon(req.side, at, "sr_supply_marker", mod.WorldIconImages.Assist, slVec(0.3, 0.9, 0.45), 1.8);
  supplyCrates.add({ at, side: req.side, epoch: req.epoch, q: req.q, until: t + SUPPLY.life, next: t, objs, icon });
  slLog("complete", { q: req.q, n: req.serial, c: req.choice, cost: req.cost, effect: "supply", at: at.map(smRound), crate: raw !== undefined });
}

function supplyEnd(c: SupplyCrate) {
  supplyCrates.delete(c);
  for (const o of c.objs) dropFree(o);
  if (c.icon) artDispose(c.icon);
}

function supplyStep(c: SupplyCrate, t: number) {
  if (t >= c.until || c.epoch !== initialEpoch) return supplyEnd(c);
  if (t < c.next) return;
  c.next = t + 0.5;
  for (const [id, p] of squadScores.squadOwners)
    try {
      if (t < (supplyUsed.get(id) ?? -Infinity) || squadScores.squadDeparted.has(id) || !mod.IsPlayerValid(p) ||
          initialTeam(p) !== c.side || squadScores.sqWho(p, id) !== 0) continue;
      const b = mod.SoldierStateBool;
      if (mod.GetSoldierState(p, b.IsAlive) !== true || mod.GetSoldierState(p, b.IsManDown) !== false ||
          mod.GetSoldierState(p, b.IsInVehicle) === true) continue;
      const pos = slXYZ(mod.GetSoldierState(p, mod.SoldierStateVector.GetPosition));
      if (!dropFinite(pos) || artDistance(pos, c.at) > SUPPLY.radius) continue;
      supplyUsed.set(id, t + SUPPLY.cooldown);
      refillPlayerAmmo(p);
      miniNote(p, "sr_supply_got", 2.5);
    } catch {}
}
