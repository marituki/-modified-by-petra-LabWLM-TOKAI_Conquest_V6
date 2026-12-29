// ============================================================
// Main.ts : ゲームからの通知（SDK イベント）の受付窓口
//
// export function にできるのは、SDK が決めた名前のイベントだけです。
// ============================================================

export function OnPortalGadgetLaserToggle(eventPlayer: mod.Player, eventBoolean: boolean) {
  invInput(eventPlayer, eventBoolean ? "laser+" : "laser-");
}

export function OnPortalGadgetAimStart(eventPlayer: mod.Player) {
  invInput(eventPlayer, "aim+");
  slAimStart(eventPlayer);
}

export function OnPortalGadgetAimStop(eventPlayer: mod.Player) {
  invInput(eventPlayer, "aim-");
  slStop(eventPlayer, true);
}

export function OnPortalGadgetFireStart(eventPlayer: mod.Player) {
  invInput(eventPlayer, "fire+");
  slFireStart(eventPlayer);
}

export function OnPortalGadgetFireStop(eventPlayer: mod.Player) {
  invInput(eventPlayer, "fire-");
  slStop(eventPlayer, false);
}

export function OnPlayerUIButtonEvent(
  eventPlayer: mod.Player,
  eventUIWidget: mod.UIWidget,
  eventUIButtonEvent: mod.UIButtonEvent
) {
  slButton(eventPlayer, eventUIWidget, eventUIButtonEvent);
}

export function OnRayCastHit(eventPlayer: mod.Player, _point: mod.Vector, _normal: mod.Vector) {
  if (!artReply(eventPlayer, _point)) slRayReply(eventPlayer, _point);
}

export function OnRayCastMissed(eventPlayer: mod.Player) {
  if (!artReply(eventPlayer)) slRayReply(eventPlayer);
}

export function OngoingGlobal() {
  if (roundFinishing) return roundStep("resume_round", resumeDeferredStart);
  if (recoverUnattributedEngineEnd()) return;
  replayBoundaryLifecycle();
  if (roundFinishing) return;
  roundStep("leave_roster", pollPlayerLeaves);
  if (roundFinishing) return;
  let eventNum = 0;
  OngoingGlobal_Initialise(modlib.getGlobalCondition(eventNum++));
  lateWatch();
  openingHudTick();
  if (opening.phase !== "live") return;
  tickets.retryScores();
  const now = teamTime();
  try {
    if (!Number.isFinite(now) || now < 0) {
      if (!opening.liveClockFault) roundFault("live_clock_unavailable_" + initialEpoch);
      opening.liveClockFault = true;
      return; // finally still checks ticket exhaustion independently
    }
    opening.liveClockFault = false;
    void OngoingGlobal_Update_Score_and_Time(modlib.getGlobalCondition(eventNum++)).catch(() =>
      roundFault("periodic_wait")
    );
    void OngoingGlobal_Update_Score_and_Time1(modlib.getGlobalCondition(eventNum++)).catch(() =>
      roundFault("periodic_wait")
    );
    ++eventNum; // reserve P3 slot 3 without the old modulo edge
    if (pressure.active && mod.GetVariable(GameOngoingGlobalVar)) {
      rememberLiveClock(now);
      pressure.tick(now);
      updateRoundGauges(now);
      squadScores.tick(now);
      slTick(now);
      cAuditTick(now);
      roundStep("hq_marker", () => tickHqMarkers(now));
      if (now >= mixDue) {
        mixPoll(now);
        tickets.b20Sample("P");
        if (!OngoingGlobal_End_Game_Condition() && mixLastTick === Math.round(now * 10))
          mixSend(tickets.b20Stage(now));
      }
    }
  } finally {
    try {
      if (!roundFinishing && OngoingGlobal_End_Game_Condition())
        void OngoingGlobal_End_Game_Action().catch(() => roundFault("end_read"));
    } catch {
      noteEndRead();
    }
  }
  if (roundFinishing) return;
  eventNum = 5;
  roundStep("voice_time", () => OngoingGlobal_VO_Low_Time(modlib.getGlobalCondition(eventNum++)));
  roundStep("voice_winning", () => OngoingGlobal_VO_Winning(modlib.getGlobalCondition(eventNum++)));
  roundStep("voice_winning", () => OngoingGlobal_VO_Winning1(modlib.getGlobalCondition(eventNum++)));
  roundStep("voice_tickets", () => OngoingGlobal_VO_Low_Tickets(modlib.getGlobalCondition(eventNum++)));
  roundStep("voice_tickets", () => OngoingGlobal_VO_Low_Tickets1(modlib.getGlobalCondition(eventNum++)));
}

// Only an explicit start can reopen a round. Coalesce repeats during teardown.
export async function OnGameModeStarted() {
  if (roundFinishing || endingStage !== "none") {
    if (!opening.deferredStart) {
      opening.deferredStart = true;
      opening.startGraceAt = undefined;
      roundFault("start_deferred_" + initialEpoch);
    }
    // Intent only. Event duplication is not a distinct global clock sample.
    return;
  }
  if (initialStarted && (opening.guardUntaggedEnd || opening.phase === "live")) {
    // Remember intent in either callback order. Neither event can prove a reset.
    opening.liveStartSeen = true;
    return;
  }
  await startNextRound();
}

export function OnGameModeEnding() {
  if (endingStage === "observed") return;
  if ((endingStage !== "effects" && endingStage !== "none") ||
      (!opening.guardUntaggedEnd && !opening.liveStartSeen &&
        !(endingStage === "effects" && shouldHoldEndPresentation()))) {
    acceptEngineEnd();
    return;
  }
  if (!roundFinishing) {
    const now = teamTime(), remaining = boundaryRemaining(), old = opening.closedAt;
    // During a possible clock rollover, a zero can be the new engine's
    // uninitialized score. No ticket proof can override that boundary.
    const pendingReset = opening.resetLast !== undefined ||
      (now <= RESET_OPEN_WINDOW && looksLikeElapsedReset(now, old)) ||
      ((opening.pendingEngineEnd || opening.liveStartSeen) && suspectLiveRollover(now, remaining));
    if (!pendingReset && opening.phase === "live" &&
        (!opening.guardUntaggedEnd || corroboratesCurrentEnd(remaining, now))) {
      acceptEngineEnd();
      return;
    }
    if (!pendingReset && remaining !== undefined && (old === undefined || now >= old - RESET_MIN_DROP) &&
        coherentRoundClocks(now, remaining)) {
      rememberRoundElapsed(now);
      opening.closedRemaining = Math.min(remaining, opening.closedRemaining ?? remaining);
    }
  }
  // The SDK provides no round ID. An isolated End or a repeated End cannot
  // cancel the current live round or a not-yet-dispatched scripted End.
  if (!opening.pendingEngineEnd) roundFault("end_unattributed_" + initialEpoch);
  opening.pendingEngineEnd = true;
}

export function OnPlayerEarnedKill(
  eventPlayer: mod.Player,
  eventOtherPlayer: mod.Player,
  eventDeathType: mod.DeathType,
  eventWeaponUnlock: mod.WeaponUnlock
) {
  if (deferBoundaryLifecycle(() =>
    OnPlayerEarnedKill(eventPlayer, eventOtherPlayer, eventDeathType, eventWeaponUnlock))) return;
  const eventInfo = { eventPlayer, eventOtherPlayer, eventDeathType, eventWeaponUnlock };
  let eventNum = 0;
  OnPlayerEarnedKill_Earn_Kill(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
}

export function OnPlayerEarnedKillAssist(eventPlayer: mod.Player, eventOtherPlayer: mod.Player) {
  if (deferBoundaryLifecycle(() => OnPlayerEarnedKillAssist(eventPlayer, eventOtherPlayer))) return;
  const eventInfo = { eventPlayer, eventOtherPlayer };
  let eventNum = 2;
  OnPlayerEarnedKillAssist_Kill_assist(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
}

export function OnRevived(eventPlayer: mod.Player, eventOtherPlayer: mod.Player) {
  const replay = () => OnRevived(eventPlayer, eventOtherPlayer);
  if (deferBoundaryLifecycle(replay) || deferPendingRosterEvent(eventPlayer, replay) ||
      obsoleteRosterActor(eventPlayer)) return;
  const obsoleteReviver = obsoleteRosterActor(eventOtherPlayer);
  tickets.noteRevive();
  const eventInfo = { eventPlayer, eventOtherPlayer };
  if (mod.IsPlayerValid(eventPlayer))
    mod.SetVariable(mod.ObjectVariable(eventPlayer, RuntimeSoldierAvailablePlayerVar), true);
  const revivedLife = playerScores.life(eventPlayer);
  if (!revivedLife && mod.IsPlayerValid(eventPlayer)) {
    rememberFirstLife(eventPlayer, false);
    initialDeployment(eventPlayer);
  }
  if (revivedLife) {
    if (revivedLife.held || tickets.requestedSettlementRelease(eventPlayer, mod.GetObjId(eventPlayer))) {
      cancelInitial(eventPlayer);
      revivedLife.held = false;
    }
    slRevived(eventPlayer, revivedLife);
    revivedLife.syncCheck = undefined;
    revivedLife.suspectDeath = undefined;
    revivedLife.liveRelease = undefined;
    revivedLife.death = undefined;
    revivedLife.pendingTicketRelease = undefined;
  }
  if (!obsoleteReviver) playerScores.awardRevive(eventInfo);
}

export async function OnPlayerDied(
  eventPlayer: mod.Player,
  eventOtherPlayer: mod.Player,
  eventDeathType: mod.DeathType,
  eventWeaponUnlock: mod.WeaponUnlock
) {
  const replay = () => {
    void OnPlayerDied(eventPlayer, eventOtherPlayer, eventDeathType, eventWeaponUnlock).catch(() =>
      roundFault("boundary_death"));
  };
  if (deferBoundaryLifecycle(replay) || deferPendingRosterEvent(eventPlayer, replay) ||
      obsoleteRosterActor(eventPlayer)) return;
  const observed = playerScores.life(eventPlayer);
  if (observed && tickets.samplePair(observed)) return;
  if (observed?.pendingTicketRelease && !tickets.recentPair(observed.pendingTicketRelease.time))
    observed.pendingTicketRelease = undefined;
  // A late death notification can identify the same player but a different
  // deployment. Do not retire a visibly live soldier or consume a live release.
  if (
    observed &&
    !observed.death &&
    !observed.spawnOOB &&
    tickets.aliveState(eventPlayer) === true
  ) {
    if (observed.held || tickets.requestedSettlementRelease(eventPlayer, mod.GetObjId(eventPlayer))) return;
    observed.pendingTicketRelease = undefined;
    if (observed.liveRelease) {
      const { side, time } = observed.liveRelease;
      observed.liveRelease = undefined;
      if (tickets.recentPair(time)) void tickets.checkDelayedDeath(observed, side);
      return;
    }
    observed.suspectDeath = { side: initialTeam(eventPlayer), time: mod.GetMatchTimeElapsed() };
    return;
  }
  if (observed) observed.suspectDeath = undefined;
  if (observed?.oob) DisableOutOfBounds({ eventPlayer });
  areaHit(eventPlayer, eventOtherPlayer, undefined, eventDeathType, true);
  slDeath(eventPlayer);
  tickets.noteDeath(eventPlayer);
  rememberFirstLife(eventPlayer, false);
  const life = playerScores.life(eventPlayer);
  // An apparently live release might belong to an old spawn. Do not debit
  // on death: a later revive must still cancel the confirmed pair.
  if (life?.liveRelease && !life.death) {
    const signal = life.liveRelease;
    if (!life.held && !life.spawnOOB && tickets.recentPair(signal.time) &&
        signal.side !== 0 && initialTeam(eventPlayer) === signal.side) {
      signal.confirmed = true;
    }
  }
  if (life) {
    life.death = {};
    life.spawnOOB = false;
    life.point = undefined;
    if (!mod.GetVariable(GameOngoingGlobalVar)) playerScores.endLife(mod.GetObjId(eventPlayer));
  }
  initialDeath(eventPlayer);
  const eventInfo = { eventPlayer, eventOtherPlayer, eventDeathType, eventWeaponUnlock };
  mod.SetVariable(mod.ObjectVariable(eventPlayer, RuntimeSoldierAvailablePlayerVar), false);
  const pending = life?.pendingTicketRelease;
  if (pending && life === playerScores.life(eventPlayer) && !life.held) {
    life.pendingTicketRelease = undefined;
    finishScoreUndeploy(
      eventPlayer,
      mod.ObjectVariable(eventPlayer, RuntimeSoldierAvailablePlayerVar),
      life,
      pending.side
    );
  }
  await OnPlayerDied_CustomAI_Score_Tracking_Action(eventInfo);
}

// Confirmed live-release pairs belong to exactly one deployment. Keep the
// revive window open until a lifecycle boundary. Never charge a lone death.
export async function OnPlayerDamaged(
  eventPlayer: mod.Player,
  eventOtherPlayer: mod.Player,
  eventDamageType: mod.DamageType,
  eventWeaponUnlock: mod.WeaponUnlock
) {
  const eventInfo = { eventPlayer, eventOtherPlayer, eventDamageType, eventWeaponUnlock };
  areaHit(eventPlayer, eventOtherPlayer, eventDamageType);
}

export function OnPlayerDeployed(eventPlayer: mod.Player) {
  if (deferBoundaryLifecycle(() => OnPlayerDeployed(eventPlayer))) return;
  if (mod.IsPlayerValid(eventPlayer)) {
    const id = mod.GetObjId(eventPlayer);
    if (!rememberRosterOwner(id, eventPlayer, () => OnPlayerDeployed(eventPlayer))) return;
    tickets.settlePendingDeaths(id, eventPlayer);
  }
  slDeploy(eventPlayer);
  openingHuman(eventPlayer);
  if (mod.IsPlayerValid(eventPlayer)) {
    const b20Id = mod.GetObjId(eventPlayer);
    tickets.beginTicketLife(b20Id);
    if (playerScores.lifeById(b20Id)?.oob) DisableOutOfBounds({ eventPlayer });
    playerScores.beginLife(b20Id, {
      player: eventPlayer,
      held: false,
      ticketAI: initialHuman(eventPlayer) === false
    });
    mod.SetVariable(mod.ObjectVariable(eventPlayer, IgnoreOOBPlayerVar), false);
  }
  observeStandardDeploy(eventPlayer);
  firstTeamRead(eventPlayer);
  rememberFirstLife(eventPlayer, true);
  initialDeployment(eventPlayer);
  if (manualReadback.size) void movedDeployment(eventPlayer);
  const eventInfo = { eventPlayer };
  mod.SetVariable(mod.ObjectVariable(eventPlayer, RuntimeSoldierAvailablePlayerVar), true);
  playerScores.initializeCounters(eventPlayer);
  void OnPlayerDeployed_Add_Equipment_Action(eventInfo).catch(() => roundFault("deploy_equipment"));
  void OnPlayerDeployed_Undeploy_Is_OOB_Action(eventInfo).catch(() => roundFault("oob_deploy"));
}

export async function OnPlayerJoinGame(eventPlayer: mod.Player) {
  if (deferBoundaryLifecycle(() => {
    void OnPlayerJoinGame(eventPlayer).catch(() => roundFault("boundary_join"));
  })) return;
  if (eventPlayer == null || !mod.IsPlayerValid(eventPlayer)) return;
  const id = mod.GetObjId(eventPlayer);
  if (!rememberRosterOwner(id, eventPlayer, () => {
    void OnPlayerJoinGame(eventPlayer).catch(() => roundFault("join_owner_replay"));
  })) return;
  squadScores.join(eventPlayer, id);
  try {
    openingJoins.set(id, { p: eventPlayer, t: teamTime() });
  } catch {}
  if (initialStarted && !joinAt.has(id)) {
    joinAt.set(id, teamTime());
    if (initialSlots.has(id)) seenAt.set(id, teamTime());
  }
  // rememberRosterOwner already retires a replaced handle. A duplicate Join
  // must not cancel an in-flight HQ transfer on the same handle.
  watchAdmission();
  admitLate(eventPlayer);
  const eventInfo = { eventPlayer };
  if (mod.IsPlayerValid(eventPlayer)) ammoResupplyLastUsedByPlayerId.delete(mod.GetObjId(eventPlayer));
  await OnPlayerJoinGame_Sets_Scoreboard_Action(eventInfo);
}

export function OnPlayerUndeploy(eventPlayer: mod.Player) {
  const replay = () => OnPlayerUndeploy(eventPlayer);
  if (deferBoundaryLifecycle(replay) || deferPendingRosterEvent(eventPlayer, replay) ||
      obsoleteRosterActor(eventPlayer)) return;
  if (eventPlayer == null || !mod.IsPlayerValid(eventPlayer)) return;
  const id = mod.GetObjId(eventPlayer);
  if (!Number.isInteger(id) || id < 0) return;
  const marker = mod.ObjectVariable(eventPlayer, RuntimeSoldierAvailablePlayerVar);
  if (marker == null || !mod.IsPlayerValid(eventPlayer)) return;
  let life: ScoreLife | undefined;
  try {
    life = playerScores.life(eventPlayer);
  } catch {
    return;
  }
  if (!life && playerScores.hasLife(id)) return; // obsolete actor for a reused ID
  if (life && tickets.samplePair(life)) return;
  // A delayed release from another life must not acknowledge a still-live soldier.
  if (life && !life.death && tickets.requestedSettlementRelease(eventPlayer, id)) {
    const pending = manualSlots.get(id);
    if (pending && manualDown(eventPlayer)) pending.veto = true;
    if (pending?.veto) return;
    if (pending?.phase === "requested" && (pending.atStation || tickets.aliveState(eventPlayer) !== false)) {
      // Every notification supersedes the previous probe, never the ACK deadline.
      pending.releaseRevision = (pending.releaseRevision ?? 0) + 1;
      void confirmManualRelease(pending, life, marker, pending.releaseRevision).catch(() => moveLog(id, "release_unreadable"));
      return;
    }
  }
  if (!life) tickets.b20Release(eventPlayer, id);
  if (
    life &&
    (!life.ticketAI || mod.GetVariable(EnableCustomAIGlobalVar) !== true) &&
    !life.death &&
    !life.spawnOOB &&
    !tickets.requestedSettlementRelease(eventPlayer, id)
  ) {
    const alive = tickets.aliveState(eventPlayer);
    const side = initialTeam(eventPlayer);
    const death = life.suspectDeath;
    life.suspectDeath = undefined;
    if (death && death.side === side && tickets.recentPair(death.time)) {
      if (alive === false) {
        life.death = {};
        finishScoreUndeploy(eventPlayer, marker, life);
      } else {
        void tickets.checkDelayedDeath(life, side);
      }
      return;
    }
    if (!mod.GetVariable(GameOngoingGlobalVar)) return;
    const time = mod.GetMatchTimeElapsed();
    if (alive === true) {
      life.pendingTicketRelease = undefined;
      life.liveRelease = { side, time };
      tickets.noteRelease("live");
      return;
    }
    if (!life.pendingTicketRelease || !tickets.recentPair(life.pendingTicketRelease.time)) {
      life.pendingTicketRelease = { side, time };
      tickets.noteRelease("pending");
    } else tickets.noteRelease("missing");
    return;
  }
  finishScoreUndeploy(eventPlayer, marker, life);
}

export function OnPlayerLeaveGame(eventNumber: number) {
  if (deferBoundaryLifecycle(() => OnPlayerLeaveGame(eventNumber))) return;
  // The engine reports only an ID. Keep the current occupant until two complete
  // snapshots say the ID is absent; repeats never count as roster evidence.
  const owner = rosterOwners.get(eventNumber);
  if (owner && !pendingRosterLeaves.has(eventNumber))
    pendingRosterLeaves.set(eventNumber, { owner, misses: 0 });
}

// A notification may arrive after SetTeam has already been verified. Preserve
// the context, not an inferred cause. No admission, award or move from here.
export function OnPlayerSwitchTeam(eventPlayer: mod.Player, eventTeam: mod.Team) {
  try {
    if (!mod.IsPlayerValid(eventPlayer)) return;
    const id = mod.GetObjId(eventPlayer);
    const current = activeMove(id);
    const recent = current ?? manualReadback.get(id) ?? deploymentAudit.get(id);
    const slot = recent && mod.Equals(recent.player, eventPlayer) ? recent : undefined;
    if (!slot && initialHuman(eventPlayer) !== true) return;
    const notice = mod.Equals(eventTeam, mod.GetTeam(1)) ? 1 : mod.Equals(eventTeam, mod.GetTeam(2)) ? 2 : 0;
    console.log("[P3SW40] " + JSON.stringify({
      t: teamTime(), wall: Date.now(), id, notice, actual: initialTeam(eventPlayer),
      context: slot?.manual ? "manual" : slot?.late ? "late" : slot ? "initial" : "none",
      phase: slot ? current ? slot.phase : "recent" : "none",
      target: slot?.target ?? 0, gated: !!slot?.gated, alive: tickets.aliveState(eventPlayer) ?? null
    }));
  } catch {}
}

export function OnCapturePointCaptured(eventCapturePoint: mod.CapturePoint) {
  if (deferBoundaryLifecycle(() => OnCapturePointCaptured(eventCapturePoint))) return;
  const eventInfo = { eventCapturePoint };
  let eventNum = 0;
  void OnCapturePointCaptured_On_Capture(
    modlib.getCapturePointCondition(eventCapturePoint, eventNum++),
    eventInfo
  ).catch(() => roundFault("capture_action"));
}

export function OnCapturePointLost(eventCapturePoint: mod.CapturePoint) {
  if (deferBoundaryLifecycle(() => OnCapturePointLost(eventCapturePoint))) return;
  const eventInfo = { eventCapturePoint };
  let eventNum = 1;
  void OnCapturePointLost_Neutralised_Capturepoint(
    modlib.getCapturePointCondition(eventCapturePoint, eventNum++),
    eventInfo
  ).catch(() => roundFault("loss_action"));
}

export function OnPlayerEnterCapturePoint(eventPlayer: mod.Player, eventCapturePoint: mod.CapturePoint) {
  const eventInfo = { eventPlayer, eventCapturePoint };
  const life = playerScores.life(eventPlayer);
  if (
    life &&
    !life.held &&
    mod.GetVariable(GameOngoingGlobalVar) &&
    isRuntimeSoldierAvailable(eventPlayer) &&
    mod.GetSoldierState(eventPlayer, mod.SoldierStateBool.IsAlive)
  )
    life.point = mod.GetObjId(eventCapturePoint);
  let eventNum = 10;
  OnPlayerEnterCapturePoint_CapturePoint_UI(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
}

export function OnPlayerExitCapturePoint(eventPlayer: mod.Player, eventCapturePoint: mod.CapturePoint) {
  const eventInfo = { eventPlayer, eventCapturePoint };
  const life = playerScores.life(eventPlayer);
  if (life && life.point === mod.GetObjId(eventCapturePoint)) life.point = undefined;
  let eventNum = 12;
  OnPlayerExitCapturePoint_Remove_CapturePoint_UI(
    modlib.getPlayerCondition(eventPlayer, eventNum++),
    eventInfo
  );
}

export async function OnPlayerInteract(eventPlayer: mod.Player, eventInteractPoint: mod.InteractPoint) {
  const point = mod.GetObjId(eventInteractPoint);
  if (point === 998 || point === 999) {
    manualTeamInput(eventPlayer, point, "E_entry");
    rememberFirstLife(eventPlayer, false);
    if (initialSlots.size || lateSlots.size) interruptInitial(eventPlayer);
  }
  if (mod.GetVariable(GameOngoingGlobalVar) && mod.GetObjId(eventInteractPoint) === AMMO_RESUPPLY_INTERACT_ID) {
    void resupplyPlayerAmmo(eventPlayer);
    return;
  }
  const eventInfo = { eventPlayer, eventInteractPoint };
  let eventNum = 13;
  await OnPlayerInteract_Team_Switcher_and_Repel_Logic(
    modlib.getPlayerCondition(eventPlayer, eventNum++),
    eventInfo
  );
}

export function OnPlayerEnterAreaTrigger(eventPlayer: mod.Player, eventAreaTrigger: mod.AreaTrigger) {
  const eventInfo = { eventPlayer, eventAreaTrigger };
  let eventNum = 14;
  OnPlayerEnterAreaTrigger_EnterArea(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
  OnPlayerEnterAreaTrigger_Area_Trigger(modlib.getPlayerCondition(eventPlayer, eventNum++), eventInfo);
}

export function OnPlayerExitAreaTrigger(eventPlayer: mod.Player, eventAreaTrigger: mod.AreaTrigger) {
  const eventInfo = { eventPlayer, eventAreaTrigger };
  OnPlayerExitAreaTrigger_Exit_Area_Action(eventInfo);
}

export function OnVehicleDestroyed(eventVehicle: mod.Vehicle) {
  areaVehicleEvent(eventVehicle, "destroyed");
  apcDestroyed(eventVehicle);
}

export function OnVehicleSpawned(eventVehicle: mod.Vehicle) {
  areaVehicleEvent(eventVehicle, "spawned");
}

export async function OnPlayerExitVehicle(eventPlayer: mod.Player, eventVehicle: mod.Vehicle) {
}

export async function OnPlayerEnterVehicle(eventPlayer: mod.Player, eventVehicle: mod.Vehicle) {
  slInterrupt(eventPlayer, "vehicle");
}

export function OnSpawnerSpawned(eventPlayer: mod.Player, eventSpawner: mod.Spawner) {
}

export function OnAIMoveToRunning(eventPlayer: mod.Player) {
}

export async function OnAIMoveToFailed(eventPlayer: mod.Player) {
}

export async function OnAIMoveToSucceeded(eventPlayer: mod.Player) {
}
