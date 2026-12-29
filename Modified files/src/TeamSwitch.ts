// ============================================================
// TeamSwitch.ts : 本拠地の端末を使った、手動のチーム変更
// ============================================================

function interruptInitial(player: mod.Player) {
  if (!initialSlots.size && !manualSlots.size && !lateSlots.size) return;
  const id = mod.GetObjId(player);
  const slot = lateSlots.get(id) ?? initialSlots.get(id);
  if (!slot || !mod.Equals(slot.player, player)) return;
  if (slot.phase === "requested" || slot?.phase === "ack" || slot?.phase === "sent") {
    slot.veto = true;
  } else {
    teamCancel(id, "manual");
    initialSlots.delete(id);
    if (slot?.late) lateFinish(slot, "manual");
  }
}

function refreshMoveHud(slot: InitialSlot, reason: string) {
  if (readyAttackClosed || !mod.GetVariable(GameOngoingGlobalVar)) return;
  try {
    mod.SetHUDTicker(mod.GameModeTicker.Ticker_Conquest);
    if (mod.GetVariable(EnableHeaderUIGlobalVar)) mod.SetAllObjectivesUIEnabled(true);
    moveLog(slot.id, "hud", { reason });
  } catch {
    moveLog(slot.id, "hud_error", { reason });
  }
}

async function movedDeployment(player: mod.Player) {
  if (!manualReadback.size) return;
  try {
    const id = mod.GetObjId(player),
      slot = manualReadback.get(id);
    if (!slot) return;
    if (!mod.Equals(slot.player, player) || initialHuman(player) !== true) return;
    const epoch = initialEpoch,
      life = playerScores.life(player);
    if (!life) return;
    await mod.Wait(0.5);
    if (manualReadback.get(id) !== slot) return;
    manualReadback.delete(id);
    if (
      epoch !== initialEpoch ||
      readyAttackClosed ||
      life !== playerScores.life(player) ||
      life.death ||
      life.held ||
      activeMove(id)
    )
      return;
    const side = initialTeam(player);
    moveLog(id, "deploy", { side, target: slot.target });
    if (side === slot.target) refreshMoveHud(slot, "deploy");
  } catch {}
}

// Record the SDK callback before the normal validation path. This is not
// a claim that a physical E key reached the engine when no callback is emitted.
function manualTeamInput(player: mod.Player, point: number, event: string, why?: string) {
  let id = -1;
  try { id = mod.GetObjId(player); } catch {}
  moveLog(id, event, { point, ...(why ? { why } : {}) });
}

// A downed soldier or either participant in a revive is not a free HQ transfer.
function manualDown(player: mod.Player): boolean {
  const k = mod.SoldierStateBool;
  try {
    return [k.IsManDown, k.IsBeingRevived, k.IsReviving].some(s => mod.GetSoldierState(player, s) === true);
  } catch { return false; }
}

// On some servers IsAlive stays true on the deploy screen. An actual Undeploy
// notification is still mandatory. Corroborate it with a transition from
// normal map + readable inventory to far outside any map + three absent slots.
// These are broad sanity bounds, not an assumed engine sentinel value.
function manualSoldierTransition(p: mod.Player, before: boolean): boolean {
  try {
    const d = mod.DistanceBetween(mod.GetObjectPosition(p), mod.CreateVector(0, 0, 0));
    if (!Number.isFinite(d) || !(before ? d >= 0 && d < 100000 : d > 1000000)) return false;
    const k = mod.InventorySlots;
    return [k.PrimaryWeapon, k.SecondaryWeapon, k.GadgetTwo].every(key => {
      const state = mod.IsInventorySlotActive(p, key);
      return before ? typeof state === "boolean" : state == null;
    });
  } catch { return false; }
}

function manualReleased(slot: InitialSlot): boolean {
  return slot.atStation ? manualSoldierTransition(slot.player, false) : tickets.aliveState(slot.player) === false;
}

async function manualTeamSwitch(player: mod.Player, point = 0) {
  let id = -1;
  const deny = (why: string) => moveLog(id, "E_denied", { point, why });
  try {
    id = mod.GetObjId(player);
    if (!Number.isInteger(id) || id < 0 || !mod.IsPlayerValid(player)) return deny("invalid_player");
    if (roundFinishing || endingStage !== "none") return deny("round_finishing");
    if (mod.GetVariable(GameOngoingGlobalVar) !== true) return deny("not_live");
    if (initialHuman(player) !== true) return deny("not_confirmed_human");
    if (activeMove(id)) return deny("active_move");
    if (mod.GetVariable(mod.ObjectVariable(player, RuntimeSoldierAvailablePlayerVar)) !== true)
      return deny("not_deployed");
    if (mod.GetSoldierState(player, mod.SoldierStateBool.IsAlive) !== true || manualDown(player)) return deny("not_alive");
    const from = initialTeam(player);
    if (!from) return deny("team_unknown");
    const target = 3 - from;
    // Logical round balances are authoritative even while SDK/raw mirrors retry.
    let own: number, other: number;
    try {
      own = tickets.scoreForSide(from);
      other = tickets.scoreForSide(target);
    } catch { return deny("score_unknown"); }
    const allow = Number.isFinite(own) && Number.isFinite(other) && own > other;
    moveLog(id, "E", { point, from, target, own, other, allow });
    if (!allow) return deny(Number.isFinite(own) && Number.isFinite(other) ? "tickets" : "score_unknown");
    const slot: InitialSlot = { id, player, target, phase: "running", manual: true };
    const blocked = capacityBlock(slot, target, "manual_entry");
    if (blocked) return deny(blocked);
    manualSlots.set(id, slot);
    try {
      for (let k = 0; k < 21 && !canMoveNow(id, false); k++) {
        await mod.Wait(0.25);
        if (
          manualSlots.get(id) !== slot ||
          !currentInitial(slot) ||
          initialTeam(player) !== from ||
          mod.GetVariable(mod.ObjectVariable(player, RuntimeSoldierAvailablePlayerVar)) !== true ||
          mod.GetSoldierState(player, mod.SoldierStateBool.IsAlive) !== true
        )
          return deny("actor_changed");
      }
      if (!canMoveNow(id, false)) return deny("joining_timeout");
      await assignManualTeam(slot);
    } finally {
      if (manualSlots.get(id) === slot) manualSlots.delete(id);
    }
  } catch {
    deny("validation_exception");
  }
}

// Recheck the lead when a join delay or an undeploy ACK separates E from SetTeam.
function manualLead(slot: InitialSlot, stage: string): boolean {
  const target = slot.target, source = 3 - target;
  const own = tickets.scoreForSide(source), other = tickets.scoreForSide(target);
  if (Number.isFinite(own) && Number.isFinite(other) && own > other) return true;
  moveLog(slot.id, "abort", { stage, why: "tickets", source, target, own, other });
  return false;
}

async function assignManualTeam(slot: InitialSlot) {
  try {
    const player = slot.player;
    if (roundFinishing || endingStage !== "none")
      return moveLog(slot.id, "abort", { why: "round_finishing" });
    if (!currentInitial(slot)) return moveLog(slot.id, "abort", { why: "actor_changed" });
    const source = initialTeam(player);
    if (!source || source === slot.target || !canMoveNow(slot.id, false))
      return moveLog(slot.id, "abort", { why: "source_or_join_changed" });
    if (mod.GetSoldierState(player, mod.SoldierStateBool.IsAlive) !== true || manualDown(player)) return moveLog(slot.id, "abort", { why: "not_alive" });
    if (!currentInitial(slot) || initialTeam(player) !== source)
      return moveLog(slot.id, "abort", { why: "actor_changed" });
    if (mod.GetVariable(mod.ObjectVariable(player, RuntimeSoldierAvailablePlayerVar)) !== true)
      return moveLog(slot.id, "abort", { why: "not_deployed" });
    slot.source = source;
    slot.confirmedAI = false;
    if (!manualLead(slot, "before_undeploy") || capacityBlock(slot, slot.target, "manual_undeploy")) return;
    slot.phase = "requested";
    const requestTime = mod.GetMatchTimeElapsed();
    slot.atStation = manualSoldierTransition(player, true);
    moveLog(slot.id, "request", { soldier: slot.atStation });
    mod.UndeployPlayer(player);
    const ackLimit = 2;
    for (let i = 0; i < 24; i++) {
      if (!sameInitialLife(slot)) return moveLog(slot.id, "abort", { why: "life_changed" });
      if (manualSlots.get(slot.id)?.phase === "ack") break;
      if (mod.GetMatchTimeElapsed() - requestTime > ackLimit) break;
      await mod.Wait(0.1);
    }
    if (
      !sameInitialLife(slot) ||
      manualSlots.get(slot.id)?.phase !== "ack" ||
      slot.ackTime === undefined ||
      !(slot.ackTime >= requestTime && slot.ackTime - requestTime <= ackLimit)
    ) {
      moveLog(slot.id, "expired", { requestTime, ack: slot.ackTime });
      return;
    }
    // An ACK already confirms release. Allow a few frames for the marker,
    // then recheck eligibility before backfill can claim the last seat.
    await mod.Wait(0.1);
    if (roundFinishing || endingStage !== "none")
      return moveLog(slot.id, "abort", { why: "round_finishing" });
    if (!sameInitialLife(slot) || manualSlots.get(slot.id)?.phase !== "ack")
      return moveLog(slot.id, "abort", { why: "ack_lost" });
    if (initialHuman(player) === false) return moveLog(slot.id, "abort", { why: "not_human" });
    if (!manualReleased(slot) || manualDown(player)) {
      const life = playerScores.life(player);
      if (life && !life.death) {
        life.held = false;
        mod.SetVariable(mod.ObjectVariable(player, RuntimeSoldierAvailablePlayerVar), true);
      }
      return moveLog(slot.id, "abort", { why: "alive_after_ack" });
    }
    const delta = mod.GetMatchTimeElapsed() - slot.ackTime;
    const marker = mod.GetVariable(mod.ObjectVariable(player, RuntimeSoldierAvailablePlayerVar));
    const actual = initialTeam(player);
    const target = mod.GetTeam(slot.target);
    const why = !(delta >= 0 && delta <= 1.1)
      ? "expired"
      : marker !== false
        ? "marker"
        : actual !== source
          ? "source_changed"
          : target == null
            ? "target_null"
            : "pass";
    if (slot.veto || why !== "pass" || !sameInitialLife(slot) || initialTeam(player) !== source) {
      moveLog(slot.id, "abort", { why, veto: !!slot.veto, delta, actual });
      return;
    }
    if (!manualLead(slot, "before_set")) return;
    if (capacityBlock(slot, slot.target, "manual_set")) {
      slot.veto = true; // capacityBlock already notified the player.
      return;
    }
    slot.phase = "sent";
    manualReadback.set(slot.id, slot);
    moveLog(slot.id, "set", { source, target: slot.target, delta });
    // A local error does not exclude a queued change. Verify once, never resend.
    try { mod.SetTeam(player, target); }
    catch { moveLog(slot.id, "exception", { phase: slot.phase, awaitingReadback: true }); }
    for (let n = 0; n <= 8; n++) {
      if (!sameInitialLife(slot)) return moveLog(slot.id, "abort", { why: "verification_interrupted" });
      const after = initialTeam(player);
      if (after === slot.target || n === 8) {
        moveLog(slot.id, "verify", { after, target: slot.target });
        if (after === slot.target) {
          // Do not lock the mover again. A concurrent arrival should allow
          // for one short-lived server correction until redeploy or expiry.
          slot.until = teamTime() + 2;
          refreshMoveHud(slot, "verify");
        }
        return;
      }
      // Usually the SDK changes team immediately. Only hold redeployment
      // while the command is still pending on the server.
      if (n === 0) lateGate(slot, "manual_pending");
      await mod.Wait(0.25);
    }
  } catch {
    moveLog(slot.id, "exception", { phase: slot.phase });
  } finally {
    if (manualSlots.get(slot.id) === slot) {
      releaseTeamGate(slot, "manual_done");
      manualSlots.delete(slot.id);
      if (
        slot.phase !== "running" &&
        mod.IsPlayerValid(slot.player) &&
        initialTeam(slot.player) !== slot.target
      ) {
        manualReadback.delete(slot.id);
        if (!slot.veto || slot.phase !== "ack") miniNote(slot.player, "move_unconfirmed", 5);
      }
    }
  }
}

async function confirmManualRelease(slot: InitialSlot, life: ScoreLife, marker: ReturnType<typeof mod.ObjectVariable>, revision: number) {
  // Only a real release that outlived a short SDK state lag can acknowledge this
  // request. A duplicate for a previous life must not change the live marker.
  let absent = 0;
  for (const delay of [0.1, 0.2, 0.3, 0.3, 0.3, 0.3, 0.2]) {
    await mod.Wait(delay);
    if (slot.releaseRevision !== revision || slot.phase !== "requested" || !sameInitialLife(slot) ||
        playerScores.life(slot.player) !== life || life.death) return;
    if (manualDown(slot.player)) slot.veto = true;
    if (slot.veto) return;
    absent = manualReleased(slot) ? absent + 1 : 0;
    if (absent >= (slot.atStation ? 2 : 1)) {
      moveLog(slot.id, "release_confirmed", { by: slot.atStation ? "position_inventory" : "inactive" });
      finishScoreUndeploy(slot.player, marker, life);
      return;
    }
  }
  moveLog(slot.id, "stale_release");
}
