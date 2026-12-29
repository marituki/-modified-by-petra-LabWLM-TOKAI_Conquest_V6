// ============================================================
// SupportJb2.ts : 分隊支援：JB-2 ロケット
//
// 敵だけにダメージを与えます。威力と範囲は Config.ts の JB2。
// ============================================================

function jb2Amount(d: number, core: number, edge: number) {
  if (!(d <= JB2.radius)) return 0;
  if (d <= JB2.core) return core;
  return core + ((edge - core) * (d - JB2.core)) / (JB2.radius - JB2.core);
}

// Damage is dealt to each enemy separately. ApplyAreaImpulseAndDamage cannot
// tell teams apart, so it must never be used here.
function jb2Hit(req: SLRequest, t: number) {
  const d = req.drop!, at = d.at, enemy = 3 - req.side, c = mod.RuntimeSpawn_Common;
  dropVfx(c.FX_Bomb_Mk82_AIR_Detonation, at, t + 15, JB2.fxScale);
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3, r = JB2.radius * 0.5;
    dropVfx(c.FX_ArtilleryStrike_Explosion_GS, [at[0] + r * Math.cos(a), at[1] + 0.25, at[2] + r * Math.sin(a)], t + 12, 2);
  }
  // Kill credit only while the caller is still on the side that called it.
  let giver: mod.Player | undefined;
  try { if (mod.IsPlayerValid(d.by.p) && initialTeam(d.by.p) === req.side) giver = d.by.p; } catch {}
  let players = 0, vehicles = 0, errors = 0;
  const b = mod.SoldierStateBool, roster = mod.AllPlayers();
  for (const i of portalIndices(mod.CountOf(roster)))
    try {
      const p = portalValue<mod.Player>(roster, i);
      if (!mod.IsPlayerValid(p) || initialTeam(p) !== enemy || mod.GetSoldierState(p, b.IsAlive) !== true ||
          mod.GetSoldierState(p, b.IsInVehicle) === true) continue;
      const pos = slXYZ(mod.GetSoldierState(p, mod.SoldierStateVector.GetPosition));
      const amount = dropFinite(pos) ? jb2Amount(artDistance(pos, at), JB2.damage, JB2.edgeDamage) : 0;
      if (amount <= 0) continue;
      if (giver) mod.DealDamage(p, amount, giver);
      else mod.DealDamage(p, amount);
      players++;
    } catch { errors++; }
  try {
    for (const { v } of apcVehicles())
      try {
        const pos = slXYZ(mod.GetVehicleState(v, mod.VehicleStateVector.VehiclePosition));
        const amount = dropFinite(pos) ? jb2Amount(artDistance(pos, at), JB2.vehicleDamage, JB2.vehicleEdgeDamage) : 0;
        if (amount <= 0 || !jb2EnemyVehicle(v, enemy)) continue;
        mod.DealDamage(v, amount);
        vehicles++;
      } catch { errors++; }
  } catch { errors++; }
  slLog("complete", { q: req.q, n: req.serial, c: req.choice, cost: req.cost, effect: "jb2", at: at.map(smRound), players, vehicles, errors });
}

// A stolen vehicle keeps its crew's side. Any friendly on board protects it.
function jb2EnemyVehicle(v: mod.Vehicle, enemy: number) {
  const riders = mod.GetAllPlayersInVehicle(v), n = mod.CountOf(riders);
  if (!n) return mod.Equals(mod.GetVehicleTeam(v), mod.GetTeam(enemy)) === true;
  for (const i of portalIndices(n)) if (initialTeam(portalValue<mod.Player>(riders, i)) !== enemy) return false;
  return true;
}
