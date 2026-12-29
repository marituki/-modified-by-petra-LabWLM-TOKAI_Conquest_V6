// ============================================================
// Config.ts : 調整用の設定値
//
// ルールの数字を変えたいときは、まずこのファイルを見てください。
// 試合時間・チケット数・マップなどは、Portal のブラウザ側で設定します。
// ============================================================

// ---- 開始時のチームシャッフル ----

/** 参加者の読み込みを待ちながらシャッフルする秒数。この間は出撃できません。 */
const OPEN_ROSTER_SECONDS = 15;

/** シャッフルの細かい動き。通常は変えなくて大丈夫です。 */
const SHUFFLE_ALL = {
  settleMs: 1000,      // 参加した人を対象に入れるまでの確認時間（ミリ秒）
  fullSettleMs: 500,   // 同上。もうすぐ満員になるときは短くする
  ackMs: 1500,         // 移動の結果をこの時間まで待ち、変わらなければ送り直す（ミリ秒）
  attempts: 3,         // 1人につき移動を試す回数
  inFlight: 8,         // 同時に移動させる人数の上限
  extraSteps: 24,      // カウントダウン後に延長できる回数（1回0.25秒、24で最大6秒）
  idleSteps: 8         // 進まなくなったら打ち切る回数（1回0.25秒）
} as const;

// ---- 分隊支援（共通） ----

// 調整用: 分隊支援の消費ポイント
const SUPPORT_COST_PT = {
  supply: 1000, // 弾薬補給
  apc: 3500, // 装甲輸送車
  jb2: 10000, // JB-2ロケット
  smoke: 1500, // 煙幕
  artillery: 5000 // 砲撃
} as const;

// ---- 分隊支援（弾薬補給） ----

// 調整用: 弾薬補給(投下から消滅まで、その場にいる味方の弾薬を補給)
const SUPPLY = {
  delay: 6, // 要請から着地までの秒数
  fall: 3, // そのうち箱が落ちてくる演出の秒数
  height: 60, // 落下開始の高さ(m)
  life: 90, // 箱が残る秒数
  radius: 6, // 補給できる距離(m)
  cooldown: 20 // 同じ人が次に補給を受けられるまでの秒数
};

// ---- 分隊支援（装甲輸送車） ----

// 調整用: 装甲輸送車。types は上から順に試し、そのマップで出せない車両なら次へ進む
const APC = {
  delay: 8, // 要請から投下までの秒数
  types: [mod.VehicleList.Marauder, mod.VehicleList.Vector, mod.VehicleList.Flyer60],
  lift: 3, // 地面からの出現高さ(m)
  perTeam: 2, // 1陣営が同時に持てる台数
  verifySeconds: 2, // 車両が出たかを確認する秒数
  abandonSeconds: 90, // 放置と見なすまでの秒数
  abandonRadius: 60 // この距離に人がいれば放置と見なさない(m)
};

// ---- 分隊支援（JB-2 ロケット） ----

// 調整用: JB-2ロケット。敵だけにダメージが入る(味方・自分・味方車両は0)
const JB2 = {
  delay: 10, // 要請から着弾までの秒数
  damage: 300, // 中心部で敵兵が受けるダメージ(兵士の体力は通常100)
  edgeDamage: 40, // 範囲の端で敵兵が受けるダメージ
  vehicleDamage: 1500, // 中心部で敵車両が受けるダメージ
  vehicleEdgeDamage: 300, // 範囲の端で敵車両が受けるダメージ
  core: 10, // ダメージが減らない中心部の半径(m)
  radius: 25, // ダメージが届く半径(m)。core より大きくする
  flight: 4, // 飛んでくる演出の秒数
  distance: 350, // 飛んでくる水平距離(m)
  height: 250, // 飛んでくる高さ(m)
  audible: 250, // 飛来音が聞こえる距離(m)
  fxScale: 4 // 爆発の見た目の大きさ
};

// ---- 分隊支援（煙幕・砲撃） ----
// 煙幕：要請から着弾までの秒数と、発射の間隔（秒）
const SM_DELAY = 8,
  SM_GAP = 1;

// 砲撃
const ART = {
  delay: 12, // 要請から着弾までの秒数
  spacing: 1, // 着弾の間隔（秒）
  ring: 11.25, // 着弾点が並ぶ円の半径（m）
  range: 5, // 1発の範囲（m）
  timeout: 1.5, // ここから下は、着弾点を調べる処理の上限（変更不要）
  ttl: 12,
  rayBudget: 12
} as const;

// ---- 固定の弾薬箱 ----
// 次に使えるまでの秒数と、お知らせを出す秒数
const AMMO_RESUPPLY_COOLDOWN_SECONDS = 60;
const AMMO_RESUPPLY_NOTICE_SECONDS = 2.5;

// ---- 拠点の保持によるチケットの減り方 ----

// 減る間隔の基準・最短・最長（秒）
const TICKET_BLEED_BASE_INTERVAL_SECONDS = 5;
const TICKET_BLEED_MIN_INTERVAL_SECONDS = 2;
const TICKET_BLEED_MAX_INTERVAL_SECONDS = 8;
// 直近の損失を間隔に反映する重み（自軍・敵軍）と、確認する間隔（秒）
const TICKET_BLEED_RECEIVING_LOSS_WEIGHT = 11;
const TICKET_BLEED_OPPOSING_LOSS_WEIGHT = 26;
const TICKET_BLEED_CHECK_INTERVAL_SECONDS = 0.25;
