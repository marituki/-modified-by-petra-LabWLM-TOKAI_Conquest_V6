// ============================================================
// Roster.ts : 参加者名簿（退出や入れ替わりの検出）
// ============================================================

type RosterOwner = { player: mod.Player };
type RosterLeave = { owner: RosterOwner; misses: number };
type RosterChange = { tries: number; events: { player: mod.Player; run: () => void }[] };

const rosterOwners = new Map<number, RosterOwner>(),
  pendingRosterLeaves = new Map<number, RosterLeave>(),
  pendingRosterChanges = new Map<number, RosterChange>();

let rosterPollAt: number | undefined, rosterPollTicks = 0;

function sameRosterPlayer(a: mod.Player, b: mod.Player): boolean | undefined {
  if (a === b) return true;
  try {
    const eq = mod.Equals(a, b);
    if (typeof eq === "boolean") return eq;
  } catch {}
}

function obsoleteRosterActor(player: mod.Player) {
  if (player == null || !rosterOwners.size) return false;
  try {
    const owner = rosterOwners.get(mod.GetObjId(player));
    // A known but distinct old handle must not update the current occupant's
    // ID-backed SDK variables. An untracked or unreadable handle is not proof.
    return owner !== undefined && sameRosterPlayer(owner.player, player) === false;
  } catch { return false; }
}

function readLeaveRoster(): Map<number, mod.Player> | undefined {
  try {
    const roster = mod.GetAllPlayers(), count = mod.CountOf(roster);
    if (!Number.isInteger(count) || count < 0 || count > 256) return;
    const seen = new Map<number, mod.Player>();
    for (const i of portalIndices(count)) {
      const p = portalValue<mod.Player>(roster, i);
      // Do not mistake invalid/missing rows (or an SDK exception) for absence.
      if (mod.IsPlayerValid(p) !== true) return;
      const id = mod.GetObjId(p);
      if (!Number.isInteger(id) || id < 0 || seen.has(id)) return;
      seen.set(id, p);
    }
    return seen;
  } catch { return; }
}

function lookupRosterOwner(id: number): mod.Player | undefined {
  try {
    const p = mod.GetPlayer(id);
    if (p != null && mod.IsPlayerValid(p) === true && mod.GetObjId(p) === id) return p;
  } catch {} // this lookup supplies only positive evidence
}

function corroboratedRosterOwner(id: number, roster: Map<number, mod.Player> | undefined) {
  const listed = roster?.get(id), direct = lookupRosterOwner(id);
  if (listed && direct && sameRosterPlayer(listed, direct) !== true) return;
  return listed ?? direct;
}

function resetRoster() {
  pendingRosterLeaves.clear();
  pendingRosterChanges.clear();
  rosterOwners.clear();
  rosterPollAt = undefined;
  rosterPollTicks = 0;
}

function replaceRosterOwner(id: number, player: mod.Player) {
  const old = rosterOwners.get(id);
  if (old) {
    finishPlayerLeave(id, old);
    leftOpening.delete(id);
  }
  rosterOwners.set(id, { player });
}

function adoptRosterOwner(id: number, player: mod.Player) {
  const queued = pendingRosterChanges.get(id);
  pendingRosterChanges.delete(id); // any replay can call the exported handler again
  replaceRosterOwner(id, player);
  for (const event of queued?.events ?? [])
    if (sameRosterPlayer(event.player, player) === true) roundStep("roster_owner_replay", event.run);
}

function rememberRosterOwner(id: number, player: mod.Player, run: () => void) {
  if (!Number.isInteger(id) || id < 0) return false;
  const old = rosterOwners.get(id);
  if (old === undefined && !pendingRosterChanges.has(id)) {
    rosterOwners.set(id, { player });
    return true;
  }
  if (old && sameRosterPlayer(old.player, player) === true) return true;
  // An old valid handle can still emit Join/Deploy after an ID was reused.
  // Only an incoming handle corroborated by the active roster can take over.
  const roster = readLeaveRoster();
  const active = corroboratedRosterOwner(id, roster);
  if (active && sameRosterPlayer(active, player) === true &&
      (!old || sameRosterPlayer(active, old.player) === false)) {
    adoptRosterOwner(id, player);
    return true;
  }
  // A genuine new Join can precede roster propagation. Keep its actions in
  // order until we can prove occupancy. Never replay them into a new round.
  let retry = pendingRosterChanges.get(id);
  if (!retry) {
    retry = { tries: 0, events: [] };
    pendingRosterChanges.set(id, retry);
  }
  if (retry.events.length < 8) retry.events.push({ player, run });
  return false;
}

function deferPendingRosterEvent(player: mod.Player, run: () => void) {
  if (!pendingRosterChanges.size || player == null) return false;
  let id: number;
  try { id = mod.GetObjId(player); } catch { return false; }
  const waiting = pendingRosterChanges.get(id);
  // Only actions from a known candidate with an earlier pending Join/Deploy
  // may join this FIFO; a random same-ID death does not establish occupancy.
  if (!waiting?.events.some(event => sameRosterPlayer(event.player, player) === true)) return false;
  return !rememberRosterOwner(id, player, run);
}

function pollPlayerLeaves() {
  if (!pendingRosterLeaves.size && !pendingRosterChanges.size) {
    rosterPollAt = undefined;
    rosterPollTicks = 0;
    return;
  }
  const now = teamTime();
  // At most one complete roster read per half match-second, or after 60 polls
  // if that clock has paused/failed. Do not count one brief omission twice.
  if (rosterPollAt !== undefined && !(Number.isFinite(now) && now >= rosterPollAt + 0.5) &&
      ++rosterPollTicks < 60) return;
  rosterPollAt = Number.isFinite(now) && now >= 0 ? now : rosterPollAt ?? 0;
  rosterPollTicks = 0;
  const roster = readLeaveRoster();
  for (const [id, change] of pendingRosterChanges) {
    if (++change.tries > 12) {
      pendingRosterChanges.delete(id);
      roundFault("roster_owner_unverified");
      continue;
    }
    const active = corroboratedRosterOwner(id, roster), old = rosterOwners.get(id);
    if (!active || (old && sameRosterPlayer(old.player, active) !== false)) continue;
    if (!change.events.some(event => sameRosterPlayer(event.player, active) === true)) continue;
    adoptRosterOwner(id, active);
  }
  for (const [id, queued] of pendingRosterLeaves) {
    if (rosterOwners.get(id) !== queued.owner) {
      pendingRosterLeaves.delete(id);
      continue;
    }
    if (roster === undefined || roster.has(id) || lookupRosterOwner(id) !== undefined) {
      queued.misses = 0;
      continue;
    }
    if (++queued.misses >= 2) finishPlayerLeave(id, queued.owner);
  }
}

function finishPlayerLeave(eventNumber: number, owner: RosterOwner) {
  if (rosterOwners.get(eventNumber) !== owner) return;
  pendingRosterLeaves.delete(eventNumber);
  rosterOwners.delete(eventNumber);
  tickets.settlePendingDeaths(eventNumber, undefined, true, true);
  dropOobUi(eventNumber);
  const late = lateSlots.get(eventNumber);
  if (late) lateFinish(late, "left");
  const manual = manualSlots.get(eventNumber);
  if (manual && sameRosterPlayer(manual.player, owner.player) === true) releaseTeamGate(manual, "left");
  lateUnlocks.delete(eventNumber); // no retry against a replacement with the same ID
  squadScores.leave(eventNumber);
  tickets.b20Leave(eventNumber);
  mixSeen.delete(eventNumber);
  mixLast.delete(eventNumber);
  playerScores.endLife(eventNumber);
  seenAt.delete(eventNumber);
  joinAt.delete(eventNumber);
  deploymentAudit.delete(eventNumber);
  if (collectingRoster) leftOpening.add(eventNumber);
  teamCancel(eventNumber, "left");
  initialSlots.delete(eventNumber);
  manualSlots.delete(eventNumber);
  manualReadback.delete(eventNumber);
  lateSlots.delete(eventNumber);
  enrolledIds.delete(eventNumber);
  earlyLife.delete(eventNumber);
  ammoResupplyLastUsedByPlayerId.delete(eventNumber);
}
