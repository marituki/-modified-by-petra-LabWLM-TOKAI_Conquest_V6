// ============================================================
// ShuffleRoster.ts : シャッフルの参加者集めと、結果の記録
// ============================================================

let initialStarted = false;
let initialDispatched = false;
let initialEpoch = 0;
let readyAttackClosed = false;

// Dev40. Only first deployment and the last observation before the gate count.
// Keep this separate from the decisions. Never resolve a team or move a player here.
class ShuffleAudit {
  private members = new Map<InitialSlot, { from: number; gate?: number; deploy?: number }>();
  private requests = 0;
  private early = 0;
  private key = 0;
  private gate = false;
  private lastReport = -1;
  reset() {
    this.members.clear();
    this.requests = this.early = 0;
    this.lastReport = -1;
    this.gate = false;
    try { this.key = Date.now(); } catch { this.key = 0; }
  }
  seen(slot: InitialSlot, from: number) {
    if (!this.members.has(slot)) this.members.set(slot, { from });
  }
  send(slot: InitialSlot, early: boolean, balance: boolean, free: number) {
    this.requests++;
    if (early) this.early++;
    this.log("P3SET40", { id: slot.id, from: slot.source, to: slot.target, early, balance, free });
  }
  private log(tag: string, data: object) {
    try { console.log("[" + tag + "] " + JSON.stringify({ key: this.key, ms: Date.now() - this.key, ...data })); } catch {}
  }
  sample(stage: string, size: number, pop: number[][], ready: number, errors: number) {
    this.log("P3PRE40", { stage, size, a: pop[1], b: pop[2], u: pop[0], ready, e: errors, sent: this.requests });
  }
  final(slot: InitialSlot, side: number) {
    const m = this.members.get(slot);
    if (m) m.gate = side;
  }
  finish(humans: number[], unidentified: number, blocked: number) {
    this.gate = true;
    this.report("gate", { humans, unidentified, blocked });
  }
  firstDeploy(slot: InitialSlot, side: number) {
    const m = this.members.get(slot);
    if (!m || m.deploy !== undefined) return;
    m.deploy = side;
    if (this.gate) this.deployReport();
  }
  deployReport(force = false) {
    if (!this.gate) return;
    let deployed = 0, expected = 0;
    for (const m of this.members.values()) {
      if (m.gate) expected++;
      if (m.deploy !== undefined) deployed++;
    }
    if (deployed === this.lastReport || (!force && deployed < expected && deployed !== 1)) return;
    this.lastReport = deployed;
    this.report("deploy", { deployed, expected });
  }
  private report(stage: "gate" | "deploy", extra: object) {
    // Rows = original team, columns = actual team. Failed lookups never enter the denominator.
    const matrix = [[0, 0], [0, 0]];
    let confirmed = 0, unexpected = 0, changedAfterGate = 0, requestedHere = 0;
    for (const [s, m] of this.members) {
      const side = m[stage];
      if (!side || !m.from) continue;
      matrix[m.from - 1][side - 1]++;
      if (s.phase === "sent") {
        requestedHere++;
        if (side === s.target) confirmed++;
      } else if (side !== m.from) unexpected++;
      if (stage === "deploy" && m.gate && side !== m.gate) changedAfterGate++;
    }
    const [[aa, ab], [ba, bb]] = matrix;
    const n = aa + ab + ba + bb, moved = ab + ba;
    const pairs = (aa + ab) * (aa + ab - 1) / 2 + (ba + bb) * (ba + bb - 1) / 2;
    const split = aa * ab + ba * bb;
    const percent = (v: number, d: number) => d ? Math.round(1000 * v / d) / 10 : null;
    const outcome = !n ? "no_data" : n === 1 ? "solo" : !pairs ? "no_pairs" : !moved ? "unchanged"
      : moved === n ? "side_flip" : !split ? "no_split" : !ab || !ba ? "one_way" : "mixed";
    this.log("P3MIX40", { stage, outcome, n, missing: this.members.size - n, matrix, before: [aa + ab, ba + bb],
      after: [aa + ba, ab + bb], sent: this.requests, early: this.early, requestedHere, confirmed,
      unexpected, changedAfterGate, moved, movedPct: percent(moved, n), pairs, split, splitPct: percent(split, pairs), ...extra });
  }
}

const shuffleAudit = new ShuffleAudit();

const OPEN_SETTLE = 2,
  JOIN_SETTLE = 5;

const seenAt = new Map<number, number>(),
  joinAt = new Map<number, number>();

const deploymentAudit = new Map<number, InitialSlot>();
let collectingRoster = false;
const leftOpening = new Set<number>();
let preOpen = false;

function canMoveNow(id: number, opening: boolean) {
  const t = (opening ? seenAt : joinAt).get(id);
  return t === undefined || teamTime() - t >= (opening ? OPEN_SETTLE : JOIN_SETTLE);
}

function firstTeamRead(p: mod.Player) {
  if (!deploymentAudit.size || !mod.IsPlayerValid(p)) return;
  const id = mod.GetObjId(p),
    q = deploymentAudit.get(id);
  if (!q || !mod.Equals(p, q.player)) return;
  deploymentAudit.delete(id);
  const actual = initialTeam(p);
  if (!q.late && !q.manual) shuffleAudit.firstDeploy(q, actual);
  void verifyFirstTeam(q, actual).catch(() => {});
  teamRecord(q, "deploy", !actual ? "unknown" : actual === (q.gateSide ?? q.target) ? "matched" : "changed", actual);
}

// Read only once, after the spawn animation. Never correct a live soldier or
// attribute a new life, a new round, or a manual request to the opening draw.
async function verifyFirstTeam(slot: InitialSlot, deployed: number) {
  const epoch = initialEpoch, life = playerScores.lifeById(slot.id);
  if (!life || life.death || life.held) return;
  await mod.Wait(2);
  if (initialEpoch !== epoch || roundFinishing || !preOpen || life !== playerScores.lifeById(slot.id) ||
      life.death || life.held || activeMove(slot.id) || !mod.IsPlayerValid(slot.player) ||
      life.pendingTicketRelease || life.liveRelease ||
      !mod.Equals(slot.player, life.player) || mod.GetObjId(slot.player) !== slot.id) return;
  const actual = initialTeam(slot.player);
  console.log("[P3POST40] " + JSON.stringify({
    t: teamTime(), id: slot.id, kind: slot.late ? "late" : "initial",
    gate: slot.gateSide, deployed, actual,
    result: !actual || !deployed ? "unknown" : actual === deployed ? "stable" : "changed"
  }));
}

function openingMember(p: mod.Player, origin: string, deployed = false, human = initialHuman(p)) {
  if (!mod.IsPlayerValid(p)) return;
  const id = mod.GetObjId(p);
  if (!Number.isInteger(id) || id < 0 || enrolledIds.has(id)) return;
  if (leftOpening.has(id) && origin === "scan") return;
  if (!rosterOwners.has(id)) rosterOwners.set(id, { player: p });
  seenAt.set(id, teamTime());
  enrolledIds.add(id);
  if (human === false || activeMove(id)) return;
  const slot: InitialSlot = { id, player: p, target: 0, phase: "queued", origin, source: initialTeam(p) };
  if (deployed) {
    teamRecord(slot, "result", "already_deployed", slot.source);
    return;
  }
  initialSlots.set(id, slot);
}

// Use a single live roster for both the sample and the eligibility observations.
// a/b/u = Team 1, Team 2, no team. Each row is [human, BOT, unknown type].
function scanOpening(origin: string, enroll = true) {
  const rows = new Map<number, { player: mod.Player; side: number; human: boolean | undefined }>();
  const pop = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  let size = -1, errors = 0;
  try {
    const roster = mod.AllPlayers(), n = mod.CountOf(roster);
    if (!Number.isInteger(n) || n < 0 || n > 64) throw Error("opening roster");
    size = n;
    for (const i of portalIndices(n)) {
      try {
        const player = portalValue<mod.Player>(roster, i);
        if (!mod.IsPlayerValid(player)) { errors++; continue; }
        const id = mod.GetObjId(player);
        if (!Number.isInteger(id) || id < 0 || rows.has(id)) { errors++; continue; }
        const side = initialTeam(player), human = initialHuman(player);
        rows.set(id, { player, side, human });
        pop[side][human === true ? 0 : human === false ? 1 : 2]++;
        if (enroll && !enrolledIds.has(id)) openingMember(player, origin, false, human);
      } catch { errors++; }
    }
    if (enroll && initialStarted) startRosterKnown = true;
  } catch { errors++; }
  return { rows, size, errors, pop };
}

type OpeningFrame = ReturnType<typeof scanOpening>;
