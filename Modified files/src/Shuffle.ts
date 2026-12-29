// ============================================================
// Shuffle.ts : 試合開始時のチームシャッフル（全員が対象）
//
//   1. 出撃を止めて参加者を待つ（OPEN_ROSTER_SECONDS）
//   2. 人間を全員、無作為に2チームへ割り振る。元の分隊の仲間は交互に分ける
//   3. 空席がある限り並行して移動し、失敗した人は送り直す（最大 attempts 回）
//   4. 人数差が2人以上になったら、動ける人で直す
// 
// 既知の制約：両チームが最初から BOT 込みで満員だと、誰も移動できません。
// ============================================================

let shuffle: OpeningShuffle | undefined;

// The first join may precede OnGameModeStarted by tens of seconds. This observer
// owns no game clock, score, HUD or deploy gate. The official start takes over.
function watchAdmission() {
  if (shuffle || initialStarted || preOpen || roundFinishing || endingStage !== "none") return;
  collectingRoster = true;
  shuffle = new OpeningShuffle();
  void shuffle.beforeStart().catch(() => roundFault("shuffle_before_start"));
}

function takeInitialRoster() {
  if (initialStarted) return;
  initialStarted = true;
  preOpen = false;
  startRosterKnown = true;
  collectingRoster = true;
  if (!shuffle) shuffle = new OpeningShuffle();
  scanOpening("start");
}

function closeOpening() {
  collectingRoster = false;
  shuffle = undefined;
  try {
    for (const slot of initialSlots.values())
      teamRecord(slot, "result", slot.reason ?? "ineligible_or_solo", initialTeam(slot.player));
  } finally {
    initialSlots.clear();
    leftOpening.clear();
  }
}

class OpeningShuffle {
  private readonly epoch = initialEpoch;
  private readonly goal = new Map<InitialSlot, number>();
  private readonly squadOf = new Map<InitialSlot, number>(); // index into squads, -1 = none
  private readonly squads: mod.Squad[] = [];
  private readonly stable = new Map<InitialSlot, number>();
  private readonly qualifiedAt = new Map<InitialSlot, number>();
  private readonly tries = new Map<InitialSlot, { n: number; ms: number }>();
  private sent = 0;
  private settleMs: number = SHUFFLE_ALL.settleMs;

  constructor() { shuffleAudit.reset(); }

  private closeToFull({ size, pop }: OpeningFrame) {
    const free = 2 * TEAM_CAPACITY - size;
    return free > 0 && free <= 7 && pop[1][0] + pop[2][0] > 1;
  }

  private current() {
    return shuffle === this && this.epoch === initialEpoch && !roundFinishing && !preOpen;
  }

  async beforeStart() {
    // Wall time works while GetMatchTimeElapsed is frozen. Always bound stale listeners.
    let fast = 36;
    for (let tick = 0; tick < 240 && this.current() && !initialStarted; tick++) {
      const frame = scanOpening("scan");
      const { ready } = this.observe(frame);
      shuffleAudit.sample("pre", frame.size, frame.pop, ready.length, frame.errors);
      this.advance(frame, ready);
      const busy = fast > 0 && this.closeToFull(frame);
      if (busy) fast--;
      await mod.Wait(busy ? 0.1 : 0.25);
    }
  }

  private valid(slot: InitialSlot) {
    const p = slot.player;
    return initialSlots.get(slot.id) === slot && mod.IsPlayerValid(p) && mod.GetObjId(p) === slot.id &&
      mod.GetVariable(mod.ObjectVariable(p, RuntimeSoldierAvailablePlayerVar)) !== true;
  }

  // IsAlive can stay true on the deploy screen of some servers. Accept the
  // corroborated "no soldier" state too, otherwise those people are never drawn.
  private undeployed(p: mod.Player) {
    return mod.GetSoldierState(p, mod.SoldierStateBool.IsAlive) === false || manualSoldierTransition(p, false);
  }

  // Classifies everyone once per sample. "ready" people may be drawn or moved now.
  private observe(frame: OpeningFrame) {
    const now = Date.now(), ready: InitialSlot[] = [];
    this.settleMs = this.closeToFull(frame) ? SHUFFLE_ALL.fullSettleMs : SHUFFLE_ALL.settleMs;
    let waiting = false, matched = 0, open = 0;
    for (const slot of initialSlots.values()) {
      const row = frame.rows.get(slot.id);
      try {
        if (!this.valid(slot)) {
          teamRecord(slot, "result", "invalid_or_deployed");
          initialSlots.delete(slot.id);
          continue;
        }
        const same = !!row && mod.Equals(slot.player, row.player);
        if (same && row.human === false) {
          initialSlots.delete(slot.id);
          continue;
        }
        const goal = this.goal.get(slot);
        if (slot.phase === "sent") {
          if (same && row.side === goal) {
            // Keep the seat. A later overwrite is noticed below and sent again.
            slot.reason = "matched_early";
            matched++;
            continue;
          }
          const last = this.tries.get(slot)!;
          if (slot.reason !== "matched_early" && now - last.ms < SHUFFLE_ALL.ackMs) {
            open++;
            continue;
          }
          slot.phase = "queued"; // releases the reserved seat
          slot.reason = "unconfirmed";
          // Give up on this person and let someone else restore the head count.
          if (same && row.side && last.n >= SHUFFLE_ALL.attempts) this.goal.set(slot, row.side);
        }
        if (!same || !row.human || !row.side || !this.undeployed(slot.player)) {
          this.stable.delete(slot);
          waiting = true;
          continue;
        }
        if (goal === undefined) {
          const n = (row.side === slot.source ? this.stable.get(slot) ?? 0 : 0) + 1;
          if (n === 1) this.qualifiedAt.set(slot, now);
          this.stable.set(slot, n);
          slot.source = row.side;
          if (n >= 3) shuffleAudit.seen(slot, row.side);
          if (n < 3 || now - this.qualifiedAt.get(slot)! < this.settleMs) {
            slot.reason = "joining";
            waiting = true;
            continue;
          }
        }
        ready.push(slot);
      } catch {
        this.stable.delete(slot);
        waiting = true;
      }
    }
    return { ready, waiting, matched, open };
  }

  private squadIndex(slot: InitialSlot) {
    try {
      const squad = mod.GetSquad(slot.player);
      if (squad == null || mod.IsValid(squad) !== true) return -1;
      const i = this.squads.findIndex(s => mod.Equals(s, squad) === true);
      return i >= 0 ? i : this.squads.push(squad) - 1;
    } catch { return -1; }
  }

  // Planned human totals: the drawn side, or the present side for everyone else.
  private totals(frame: OpeningFrame) {
    const total = [0, 0, 0];
    for (const [id, row] of frame.rows) {
      if (!row.human) continue;
      const slot = initialSlots.get(id);
      total[(slot && this.goal.get(slot)) || row.side]++;
    }
    return total;
  }

  private draw(frame: OpeningFrame, ready: InitialSlot[]) {
    const fresh = ready.filter(s => !this.goal.has(s));
    if (!fresh.length || frame.pop[1][0] + frame.pop[2][0] < 2) return;
    const total = this.totals(frame), share = new Map<number, number[]>();
    for (const slot of fresh) {
      this.squadOf.set(slot, this.squadIndex(slot));
      total[slot.source!]--;
    }
    for (const [slot, side] of this.goal) {
      const q = this.squadOf.get(slot) ?? -1;
      if (q < 0 || initialSlots.get(slot.id) !== slot) continue;
      if (!share.has(q)) share.set(q, [0, 0, 0]);
      share.get(q)![side]++;
    }
    // Random order between squads and inside each squad.
    const groupRank = this.squads.map(() => Math.random());
    const keyed = fresh.map(slot => {
      const q = this.squadOf.get(slot)!;
      return { slot, q, group: q < 0 ? Math.random() : groupRank[q], own: Math.random() };
    }).sort((a, b) => a.group - b.group || a.own - b.own);
    for (const { slot, q } of keyed) {
      if (q >= 0 && !share.has(q)) share.set(q, [0, 0, 0]);
      const mates = q >= 0 ? share.get(q)! : [0, 0, 0];
      const lean = mates[1] - mates[2] || total[1] - total[2];
      const side = lean > 0 ? 2 : lean < 0 ? 1 : Math.random() < 0.5 ? 1 : 2;
      this.goal.set(slot, side);
      mates[side]++;
      total[side]++;
    }
  }

  // A departure or a refused request can leave the plan uneven. Prefer people who were never sent.
  private level(frame: OpeningFrame, ready: InitialSlot[]) {
    const total = this.totals(frame);
    for (let n = 0; n < 32 && Math.abs(total[1] - total[2]) >= 2; n++) {
      const big = total[1] > total[2] ? 1 : 2;
      const open = ready.filter(s => this.goal.get(s) === big && (this.tries.get(s)?.n ?? 0) < SHUFFLE_ALL.attempts);
      const unsent = open.filter(s => !this.tries.has(s)), pool = unsent.length ? unsent : open;
      if (!pool.length) return;
      const pick = pool[Math.floor(Math.random() * pool.length)];
      this.goal.set(pick, 3 - big);
      total[big]--;
      total[3 - big]++;
    }
  }

  private send(slot: InitialSlot, side: number) {
    const seat = { free: 0 };
    try {
      const team = mod.GetTeam(side);
      if (team == null || !this.current() || !this.valid(slot) || initialHuman(slot.player) !== true ||
          initialTeam(slot.player) !== 3 - side || !this.undeployed(slot.player)) return "skip";
      if (capacityBlock(slot, side, "shuffle", true, seat)) return "full";
      slot.target = side;
      slot.phase = "sent"; // reserve before the void SDK call, even on rejection
      slot.reason = undefined;
      this.tries.set(slot, { n: (this.tries.get(slot)?.n ?? 0) + 1, ms: Date.now() });
      this.sent++;
      shuffleAudit.send(slot, !initialStarted, false, seat.free);
      teamRecord(slot, "set", "shuffle", slot.source);
      mod.SetTeam(slot.player, team);
      if (initialTeam(slot.player) === side) slot.reason = "matched_early";
    } catch { slot.reason = "exception"; }
    return slot.phase === "sent" ? "sent" : "skip";
  }

  private movers(ready: InitialSlot[]) {
    const sides: InitialSlot[][] = [[], [], []]; // indexed by destination
    for (const s of ready) {
      const goal = this.goal.get(s);
      if (goal && initialTeam(s.player) === 3 - goal && (this.tries.get(s)?.n ?? 0) < SHUFFLE_ALL.attempts)
        sides[goal].push(s);
    }
    return sides;
  }

  // Returns the number of requests issued. Seats are checked again for each one.
  private advance(frame: OpeningFrame, ready: InitialSlot[]) {
    if (frame.size < 0 || !this.current()) return 0;
    this.draw(frame, ready);
    this.level(frame, ready);
    const sides = this.movers(ready);
    let open = 0, issued = 0;
    const humans = [0, frame.pop[1][0], frame.pop[2][0]];
    for (const s of initialSlots.values())
      if (s.phase === "sent" && s.reason !== "matched_early") {
        // Count an unconfirmed arrival at its destination, so a burst stays level.
        open++;
        if (frame.rows.get(s.id)?.side === 3 - s.target) { humans[3 - s.target]--; humans[s.target]++; }
      }
    const full = [false, false, false];
    while (open < SHUFFLE_ALL.inFlight && this.current()) {
      // Fill the side with fewer people first. Lead by one only to open a seat elsewhere.
      const first = humans[1] === humans[2] ? (sides[1].length >= sides[2].length ? 1 : 2) : humans[1] < humans[2] ? 1 : 2;
      let done = false;
      for (const to of [first, 3 - first]) {
        const lead = humans[to] - humans[3 - to];
        if (full[to] || !sides[to].length || lead > (full[3 - to] && sides[3 - to].length ? 1 : 0)) continue;
        const slot = sides[to].splice(Math.floor(Math.random() * sides[to].length), 1)[0];
        const result = this.send(slot, to);
        if (result === "full") { full[to] = true; sides[to].push(slot); done = !full[3 - to]; break; }
        done = true;
        if (result === "sent") {
          issued++;
          humans[to]++;
          humans[3 - to]--;
          if (slot.reason !== "matched_early") open++;
          else full[3 - to] = false; // the seat left behind is visible at once
        }
        break;
      }
      if (!done) break;
    }
    return issued;
  }

  async run(seconds: number) {
    const startMs = Date.now(), last = seconds * 4;
    let step = 0, idle = 0, quiet = 0, checks = 10, seen = -1;
    for (; this.current(); step++) {
      const now = teamTime();
      const frame = scanOpening("scan", step <= last);
      const { size, errors, pop } = frame;
      const { ready, waiting, matched, open } = this.observe(frame);
      if (step <= last && seconds) {
        try {
          console.log("[P3OPEN] " + JSON.stringify({
            epoch: this.epoch, n: step, at: step / 4, ms: Date.now() - startMs, t: Math.round(now * 1000) / 1000,
            size, a: pop[1], b: pop[2], u: pop[0], e: errors, ready: ready.length, sent: this.sent, matched
          }));
        } catch {}
        if (step && step % 4 === 0) openingHudStep(this.epoch, step / 4);
      }
      if (!step) shuffleAudit.sample("start", size, pop, ready.length, errors);
      if (step === last) {
        collectingRoster = false;
        try {
          console.log("[P3TEAM-WINDOW] " + JSON.stringify({
            t: now, seconds, registered: enrolledIds.size, candidates: initialSlots.size
          }));
        } catch {}
      }
      // Never send in the final second: every request needs time to be verified.
      const issued = step < last + SHUFFLE_ALL.extraSteps - 4 ? this.advance(frame, ready) : 0;
      if (step >= last) {
        const left = this.movers(ready);
        const work = open + issued + left[1].length + left[2].length + (waiting && step < last + 8 ? 1 : 0);
        idle = issued || matched !== seen ? 0 : idle + 1;
        quiet = work ? 0 : quiet + 1;
        // One quiet second also catches a server that overwrites a finished move.
        if (quiet >= (this.sent ? 4 : 1) || idle >= SHUFFLE_ALL.idleSteps || step >= last + SHUFFLE_ALL.extraSteps) break;
      }
      seen = matched;
      // Check for backfill between the fixed 250 ms samples, without shifting them.
      if (step < last && checks > 0 && (waiting || open) && this.closeToFull(frame) &&
          (step + 1) * 250 - (Date.now() - startMs) >= 180) {
        checks--;
        await mod.Wait(0.1);
        if (!this.current()) return;
        const check = scanOpening("scan");
        this.advance(check, this.observe(check).ready);
      }
      // 30 Hz rounds a fixed 250 ms delay up to eight ticks. Aim at the next timestamp.
      const next = (step + 1) * 250 - (Date.now() - startMs);
      await mod.Wait(step < last ? Math.max(0.1, Math.min(0.25, next / 1000)) : 0.25);
    }
    if (this.current()) this.finish(Math.max(0, step - last));
  }

  private finish(extra: number) {
    const { rows, pop, errors } = scanOpening("gate", false);
    let confirmed = 0, kept = 0, failed = 0, blocked = 0, undrawn = 0;
    for (const slot of initialSlots.values()) {
      const goal = this.goal.get(slot) ?? 0;
      let actual = 0;
      try {
        const row = rows.get(slot.id);
        if (row?.human && row.side && this.valid(slot) && mod.Equals(slot.player, row.player)) {
          actual = row.side;
          shuffleAudit.seen(slot, slot.source || actual);
          shuffleAudit.final(slot, actual);
          slot.gateSide = actual;
          deploymentAudit.set(slot.id, slot);
        }
      } catch {}
      let reason = slot.reason ?? "ineligible_or_solo";
      if (!goal) undrawn++;
      else if (actual === goal) {
        if (slot.phase === "sent") { confirmed++; reason = "confirmed"; }
        else if (this.tries.has(slot)) failed++;
        else { kept++; reason = "shuffle_keep"; }
      } else if (this.tries.has(slot)) {
        failed++;
        reason = slot.reason === "matched_early" && actual ? "overwritten" : "unconfirmed";
      } else {
        reason = capacityBlock(slot, goal, "shuffle_set", true) || "not_sent";
        blocked++;
      }
      slot.target = goal || actual;
      teamRecord(slot, "result", reason, actual);
    }
    try {
      shuffleAudit.finish([pop[1][0], pop[2][0]], errors + pop[1][2] + pop[2][2] + pop[0].reduce((a, b) => a + b, 0), blocked);
    } catch {}
    try {
      console.log("[R35-SHUFFLE] " + JSON.stringify({
        mode: "all", eligible: this.goal.size, squads: this.squads.length, extra, sent: this.sent,
        confirmed, kept, failed, blocked, undrawn, fullOrUnknown: blocked > 0
      }));
    } catch {}
  }
}

async function dispatchInitial(epoch: number, seconds = 0) {
  if (initialEpoch !== epoch || !initialStarted || preOpen || initialDispatched || !shuffle) return;
  initialDispatched = true;
  await shuffle.run(seconds);
}

async function openAfterShuffle(epoch: number) {
  try {
    openingHudBegin(epoch);
    await dispatchInitial(epoch, OPEN_ROSTER_SECONDS);
  } catch {
    roundFault("shuffle_interrupted");
  } finally {
    if (epoch === initialEpoch && !preOpen) {
      roundStep("close", closeOpening);
    }
  }
}
