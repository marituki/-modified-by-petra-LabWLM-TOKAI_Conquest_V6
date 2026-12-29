// ============================================================
// TeamMoves.ts : チーム移動の共通部分（記録・空席の確認・最初の出撃）
//
// 1チームの上限は TEAM_CAPACITY 人です。相手側が満員だと、SDK は移動を受け付けません。
// ============================================================

type InitialSlot = {
  token?: number;
  epoch?: number;
  until?: number;
  retry?: number;
  gated?: boolean;
  gateSide?: number;
  hint?: "balance" | "capacity" | "verify";
  sample?: string;
  tieTarget?: number;
  origin?: string;
  done?: boolean;
  reason?: string;
  late?: boolean;
  manual?: boolean;
  veto?: boolean;
  confirmedAI?: boolean;
  source?: number;
  ackTime?: number;
  releaseRevision?: number;
  atStation?: boolean;
  id: number;
  player: mod.Player;
  target: number;
  phase: "queued" | "ready" | "running" | "requested" | "ack" | "sent";
};

const initialSlots = new Map<number, InitialSlot>();
const manualSlots = new Map<number, InitialSlot>();

// Last HQ transfer, kept for the redeploy check. It never reserves a seat or locks input.
const manualReadback = new Map<number, InitialSlot>();

const enrolledIds = new Set<number>();
const lateSlots = new Map<number, InitialSlot>();
let startRosterKnown = false;
const earlyLife = new Map<number, mod.Player>();

function activeMove(id: number) {
  return manualSlots.get(id) ?? lateSlots.get(id) ?? initialSlots.get(id);
}

function moveLog(id: number, event: string, detail: object = {}) {
  try {
    console.log("[P3MOVE] " + JSON.stringify({ t: mod.GetMatchTimeElapsed(), id, event, ...detail }));
  } catch {}
}

function teamRecord(slot: InitialSlot, event: string, why: string, actual = 0) {
  if (slot.manual || (slot.done && event !== "deploy")) return;
  if (event === "result") slot.done = true;
  try {
    console.log(
      "[P3TEAM] " +
        JSON.stringify({
          t: mod.GetMatchTimeElapsed(),
          id: slot.id,
          kind: slot.late ? "late" : "initial",
          origin: slot.origin,
          event,
          why,
          from: slot.source ?? 0,
          to: slot.target,
          gate: slot.gateSide,
          actual
        })
    );
  } catch {}
}

function teamCancel(id: number, why: string) {
  const q = initialSlots.get(id) ?? lateSlots.get(id);
  if (q) teamRecord(q, "result", why);
}

function sameInitialLife(slot: InitialSlot): boolean {
  return (
    activeMove(slot.id) === slot &&
    mod.GetVariable(GameOngoingGlobalVar) === true &&
    typeof slot.confirmedAI === "boolean" &&
    mod.IsPlayerValid(slot.player) &&
    mod.GetObjId(slot.player) === slot.id &&
    (slot.confirmedAI || mod.GetVariable(mod.ObjectVariable(slot.player, CustomAIPlayerVar)) !== true)
  );
}

function currentInitial(slot: InitialSlot): boolean {
  return (
    activeMove(slot.id) === slot &&
    mod.GetVariable(GameOngoingGlobalVar) === true &&
    initialHuman(slot.player) === true &&
    mod.GetObjId(slot.player) === slot.id
  );
}

const TEAM_CAPACITY = 32;

// All occupants including bots, plus pending arrivals not yet visible on target.
function capacityBlock(slot: InitialSlot, target: number, stage: string, quiet = false, seat?: { free: number }): string {
  const occupants = new Set<number>(),
    pending = new Set<number>();
  let unknown = 0,
    why = "";
  try {
    const roster = mod.AllPlayers(),
      n = mod.CountOf(roster);
    if (!Number.isInteger(n) || n < 1 || n > 64 || (target !== 1 && target !== 2)) throw Error("roster");
    let self = false;
    const seen = new Set<number>();
    for (const index of portalIndices(n)) {
      const p = portalValue<mod.Player>(roster, index);

      if (!mod.IsPlayerValid(p)) { unknown++; continue; }
      const id = mod.GetObjId(p),
        side = initialTeam(p);
      if (!Number.isInteger(id) || id < 0 || !side || seen.has(id)) {
        unknown++;
        continue;
      }
      seen.add(id);
      if (id === slot.id && mod.Equals(p, slot.player)) self = true;
      if (side === target) occupants.add(id);
    }
    for (const store of [manualSlots, lateSlots, initialSlots]) {
      for (const m of store.values()) {
        if (m.id === slot.id || m.target !== target || occupants.has(m.id)) continue;
        if (m.phase === "requested" || m.phase === "ack" || m.phase === "sent") pending.add(m.id);
      }
    }
    const used = occupants.size + pending.size;
    if (seat) seat.free = Math.max(0, TEAM_CAPACITY - used - unknown);
    if (used >= TEAM_CAPACITY) why = "team_full";
    else if (!self || used + unknown >= TEAM_CAPACITY) why = "capacity_unknown";
  } catch {
    why = "capacity_unknown";
  }
  if (why && !quiet) {
    moveLog(slot.id, why, { stage, target, actual: occupants.size, reserved: pending.size, unknown });
    if (slot.manual) miniNote(slot.player, why === "team_full" ? "move_full" : "move_unknown");
  }
  return why;
}

// Only the existing two team-switch points are enabled; no new world objects.
// SDK has no general E-key callback; OnPlayerInteract is the observable input.
let teamPointAttempts = 0, teamPointsAt = 0;

const teamPointsReady = new Set<number>();

function resetTeamPoints() {
  teamPointAttempts = 0;
  teamPointsAt = 0;
  teamPointsReady.clear();
}

function watchTeamPoints(now: number) {
  if (teamPointAttempts >= 3 || teamPointsReady.size === 2 || !Number.isFinite(now) || now < teamPointsAt) return;
  if (mod.GetVariable(GameOngoingGlobalVar) !== true ||
      mod.GetVariable(EnableTeamSwitchingGlobalVar) !== true) return;
  teamPointAttempts++;
  teamPointsAt = now + 2;
  for (const id of [998, 999]) {
    if (teamPointsReady.has(id)) continue;
    let result = "lookup_failed";
    try {
      const p = mod.GetInteractPoint(id);
      if (p != null && mod.IsValid(p) && mod.GetObjId(p) === id) {
        mod.EnableInteractPoint(p, true);
        teamPointsReady.add(id);
        result = "enable_requested";
      }
    } catch {}
    moveLog(-1, "point_setup", { point: id, attempt: teamPointAttempts, result });
  }
}

function rememberFirstLife(p: mod.Player, deploy: boolean) {
  if (!initialStarted || !startRosterKnown) {
    if (deploy && !roundFinishing && mod.IsPlayerValid(p)) openingMember(p, "life_before_start", true);
    return;
  }
  try {
    const id = mod.GetObjId(p);
    if (enrolledIds.has(id)) return;
    if (collectingRoster) {
      openingMember(p, "life_first", true);
      return;
    }
    earlyLife.set(id, p);
  } catch {
    /* unknown identity is never admitted here */
  }
}

function cancelInitial(player: mod.Player) {
  if (!initialSlots.size && !manualSlots.size && !lateSlots.size) return;
  try {
    const id = mod.GetObjId(player);
    const slot = activeMove(id);
    if (!slot || !mod.Equals(slot.player, player)) return;
    // Once sent, only readback, expiry or a confirmed exit can release this gate.
    // An old deploy/revive notification is not evidence that SetTeam finished.
    if (slot.manual && slot.phase === "sent" && slot.gated) return;
    teamCancel(id, "life_or_join_changed");
    if (initialSlots.get(id) === slot) initialSlots.delete(id);
    if (manualSlots.get(id) === slot) {
      releaseTeamGate(slot, "manual_cancelled");
      manualSlots.delete(id);
    }
    if (lateSlots.get(id) === slot) lateFinish(slot, "life_or_join_changed");
  } catch {
    // An unreadable ID or stale player event must not cancel other actors.
  }
}

function initialDeath(player: mod.Player) {
  if (!initialSlots.size && !manualSlots.size && !lateSlots.size) return;
  let replay = false;
  try {
    const slot = activeMove(mod.GetObjId(player));
    if (slot?.manual && mod.Equals(slot.player, player)) moveLog(slot.id, "death", { phase: slot.phase });
    replay = slot?.phase === "ack" && sameInitialLife(slot) && mod.Equals(slot.player, player);
  } catch {
    /* uncertain identity: cancel only */
  }
  cancelInitial(player);
  if (replay && mod.IsPlayerValid(player)) tickets.settle(undefined, { eventPlayer: player, replay: true });
}

function initialDeployment(player: mod.Player) {
  if (!initialSlots.size && !manualSlots.size && !lateSlots.size) return;
  try {
    if (!mod.IsPlayerValid(player)) return;
    const slot = activeMove(mod.GetObjId(player));
    if (!slot || !mod.Equals(slot.player, player)) return;
    if (slot.late) {
      lateFinish(slot, "already_deployed");
      return;
    }
  } catch {
    return; /* unknown actor: do not cancel by ID */
  }
  cancelInitial(player);
}

function initialUndeployed(player: mod.Player): boolean {
  if (!initialSlots.size && !manualSlots.size && !lateSlots.size) return false;
  try {
    const slot = activeMove(mod.GetObjId(player));
    if (slot?.phase === "ack" && sameInitialLife(slot) && mod.Equals(slot.player, player)) return true;
    if (slot && slot.phase === "requested" && sameInitialLife(slot) && mod.Equals(slot.player, player)) {
      slot.phase = "ack";
      if (slot.manual) {
        try {
          mod.SetVariable(mod.ObjectVariable(player, InvisibleWallTriggeredPlayerVar), false);
          DisableOutOfBounds({ eventPlayer: player });
        } catch {
          slot.veto = true;
        }
      }
      slot.ackTime = mod.GetMatchTimeElapsed();
      if (slot.manual) moveLog(slot.id, "ack", { veto: !!slot.veto });
      return true;
    }
  } catch {
    /* fall through to the original P3 handler */
  }
  cancelInitial(player);
  return false;
}

function resetTeamMoves(boundaryAlreadyFresh: boolean) {
  // The engine has already rolled over: never issue per-player unlocks for old handles.
  if (!boundaryAlreadyFresh) roundStep("late_end", lateEnd);
  roundStep("close_end", closeOpening);
  manualSlots.clear();
  manualReadback.clear();
  seenAt.clear();
  joinAt.clear();
  deploymentAudit.clear();
  lateSlots.clear();
  enrolledIds.clear();
  earlyLife.clear();
  startRosterKnown = false;
  resetTeamPoints();
}
