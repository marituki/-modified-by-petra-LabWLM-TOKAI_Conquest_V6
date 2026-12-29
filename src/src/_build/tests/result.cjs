// ============================================================
// 試合結果のテスト。チケットが多い側が勝者として渡され、結果画面の判定に
// 使われる点数・開始点・目標も同じ側の勝ちを指すかを確かめます。
// 実際の結果画面の表示は、ゲーム内でしか確認できません。
// ============================================================
const assert = require("node:assert/strict");
const { load } = require("./lib/world.cjs");
const E = ["tickets", "OngoingGlobal_End_Game_Action", "TeamScoreTeamVar", "finalResult"];

async function finish(script, left, right) {
  const score = { 1: 0, 2: 0 };
  const sdk = { initial: { 1: 1500, 2: 1500 }, target: 0, ended: [] };
  const s = load(script, E, {
    mod: () => ({
      GetObjId: (o) => o.id ?? o.team,
      ObjectVariable: (o, n) => "o" + (o.team ?? o.id) + "/" + n,
      GetGameModeScore: (t) => score[t.team],
      SetGameModeScore: (t, v) => { score[t.team] = v; },
      // 開始点を変えると点数も戻る、という厳しい側の動きで試す
      SetGameModeInitialScore: (t, v) => { sdk.initial[t.team] = v; score[t.team] = v; },
      SetGameModeTargetScore: (v) => { sdk.target = v; },
      GetMatchTimeRemaining: () => 900,
      EndGameMode: (t) => sdk.ended.push({ winner: t.team, score: { ...score }, initial: { ...sdk.initial }, target: sdk.target }),
    }),
  });
  s.api.tickets.balances.set(1, left);
  s.api.tickets.balances.set(2, right);
  score[1] = left;
  score[2] = right;
  void s.api.OngoingGlobal_End_Game_Action();
  await s.advance(8);
  assert.equal(sdk.ended.length, 1, "終了の指示は1回だけ: " + s.W.logs.join("\n"));
  return sdk.ended[0];
}

module.exports = async ({ script }) => {
  for (const [left, right] of [[1401, 0], [0, 1401], [812, 640], [640, 812], [1, 0]]) {
    const r = await finish(script, left, right);
    const winner = left > right ? 1 : 2, loser = 3 - winner;
    assert.equal(r.winner, winner);
    assert.deepEqual(r.score, { 1: left, 2: right });
    assert.equal(r.score[winner], r.target, "勝者が目標に届いている");
    assert.ok(r.score[loser] < r.target, "敗者は目標に届いていない");
    const progress = (t) => (r.score[t] - r.initial[t]) / (r.target - r.initial[t]);
    assert.ok(progress(winner) > progress(loser), "勝者のほうが目標に近い");
  }
  const draw = await finish(script, 700, 700);
  assert.equal(draw.winner, 0);
  assert.deepEqual(draw.score, { 1: 700, 2: 700 });
};
