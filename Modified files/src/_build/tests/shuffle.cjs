// ============================================================
// チームシャッフルのテスト。4人分隊で固まって参加した人たちが、
// 全員対象で混ざるか、人数の釣り合いと上限が守られるかを確かめます。
// ============================================================
const assert = require("node:assert/strict");
const { load, seeded } = require("./lib/world.cjs");
const E = ["watchAdmission", "takeInitialRoster", "dispatchInitial", "initialEpoch", "initialSlots", "closeOpening"];
async function trial(script, c0, seed) {
  const {
    humans = 48,
    fillTo = 64,
    ack = 0.1,
    fillRate = 4,
    joinSpread = 6,
    early = 0,
    lose = 0,
    aliveBug = 0,
    lead = 8,
  } = c0;
  const s = load(script, E, { seed }),
    { W } = s,
    rnd = seeded(seed + 1000);
  let id = 1;
  const squads = new Map();
  const cnt = (t) => W.players.filter((p) => p.side === t).length;
  const pend = [];
  const q = [];
  W.setTeam = (p, t) => {
    if (rnd() < lose) return;
    q.push({ at: s.now() + ack * 1000, p, t });
  };
  const mk = (ai, side, sq) => ({ id: id++, ai, side, squad: sq, alive: false, pos: { x: 0, y: 0, z: 0 } });
  // premade 4-stacks filled per side
  const arr = [];
  for (let i = 0; i < humans; i++) {
    const g = Math.floor(i / 4);
    const side = (g % 2) + 1;
    if (!squads.has(g)) squads.set(g, { sq: g });
    const p = mk(false, side, squads.get(g));
    p.g = g;
    p.home = side;
    if (rnd() < aliveBug) {
      p.alive = true;
      p.pos = { x: 1e7, y: 0, z: 0 };
      p.nullInv = true;
    }
    arr.push({ p, at: rnd() * joinSpread });
  }
  let nextBot = 2;
  if (c0.full) {
    for (const a of arr) {
      a.in = 1;
      W.players.push(a.p);
    }
    while (W.players.length < 64) W.players.push(mk(true, cnt(1) < 32 ? 1 : 2, null));
  }
  const tick = (t) => {
    for (const a of arr)
      if (!a.in && t >= a.at && cnt(a.p.side) + 0 <= 32) {
        if (cnt(a.p.side) >= 32) {
          const b = W.players.findIndex((x) => x.ai && x.side === a.p.side);
          if (b < 0) continue;
          W.players.splice(b, 1);
        }
        a.in = 1;
        W.players.push(a.p);
      }
    if (t >= nextBot && W.players.length < fillTo) {
      nextBot = t + 1 / fillRate;
      const side = cnt(1) <= cnt(2) ? 1 : 2;
      if (cnt(side) < 32) W.players.push(mk(true, side, null));
    }
    for (let i = 0; i < q.length; i++)
      if (q[i].at <= s.now()) {
        const { p, t: to } = q.splice(i--, 1)[0];
        if (cnt(to) < 32 && p.side !== to) {
          p.side = to;
          p.squad = { sq: "n" + rnd() };
        }
      }
  };
  s.api.watchAdmission();
  await s.advance(lead, tick);
  s.api.takeInitialRoster();
  const run = s.api.dispatchInitial(s.api.initialEpoch, 15).then(() => (run.ok = s.now()));
  const t0 = s.now();
  await s.advance(24, tick);
  const H = arr.filter((a) => a.in).map((a) => a.p);
  const moved = H.filter((p) => p.side !== p.home).length;
  let pairs = 0,
    together = 0;
  for (let i = 0; i < H.length; i++)
    for (let j = i + 1; j < H.length; j++)
      if (H[i].g === H[j].g) {
        pairs++;
        if (H[i].side === H[j].side) together++;
      }
  const h = [1, 2].map((t) => H.filter((p) => p.side === t).length);
  let intact = 0,
    groups = 0;
  for (let g = 0; g * 4 < H.length; g++) {
    const m = H.filter((p) => p.g === g);
    groups++;
    if (m.length > 2 && new Set(m.map((p) => p.side)).size === 1) intact++;
  }
  return {
    moved: moved / H.length,
    together: together / pairs,
    diff: Math.abs(h[0] - h[1]),
    intact: intact / groups,
    extra: (run.ok - t0) / 1000,
    max: Math.max(cnt(1), cnt(2)),
  };
}

const TRIALS = 5;
/** moved: 陣営が変わった人の割合。intact: 3人以上が同じ陣営に残った分隊の割合。 */
const cases = {
  "空席あり（計60人）": { fillTo: 60 },
  BOTが徐々に64人まで増える: { fillTo: 64, fillRate: 3 },
  移動の応答が1秒遅れる: { fillTo: 60, ack: 1 },
  "移動が20%失敗する": { fillTo: 60, lose: 0.2 },
  人間16人: { humans: 16, fillTo: 60 },
  "生存判定が正しくない人が30%": { fillTo: 60, aliveBug: 0.3 },
};
module.exports = async ({ script }) => {
  for (const [name, c] of Object.entries(cases)) {
    const r = [];
    for (let i = 0; i < TRIALS; i++) r.push(await trial(script, c, i + 1));
    const avg = (k) => r.reduce((a, x) => a + x[k], 0) / r.length;
    const text = name + " " + JSON.stringify({ moved: avg("moved"), intact: avg("intact") });
    assert(avg("moved") > 0.35 && avg("moved") < 0.65, "半数前後が動くはず: " + text);
    assert(avg("intact") < 0.15, "分隊が固まったまま残っている: " + text);
    assert(
      r.every((x) => x.diff <= 2),
      "人数差が大きい: " + text + " " + r.map((x) => x.diff),
    );
    assert(
      r.every((x) => x.max <= 32),
      "1チームが32人を超えた: " + text,
    );
    assert(
      r.every((x) => x.extra <= 22),
      "出撃の解禁が遅すぎる: " + text,
    );
    console.log(
      "  シャッフル " +
        name +
        ": 移動 " +
        Math.round(avg("moved") * 100) +
        "%、固まった分隊 " +
        Math.round(avg("intact") * 100) +
        "%",
    );
  }
};
