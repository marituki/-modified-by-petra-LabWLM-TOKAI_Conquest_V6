# TOKAI Conquest V6 改良版 開発ガイド

TOKAI Conquest V6（LabWLM、ver261228）に、全員対象のシャッフルと新しい分隊支援を加え、TOKAI-Portal-Builder の形式に分割したものです。

## 1. ふだんの使い方

M-COM battle と同じです。

1. `src` の中のファイルを編集して保存する
2. `D:\TOKAI-Portal-Builder` の `Build.bat` を実行し、「TOKAI Conquest V6」の番号を入力する
3. `PASS build` と出たら、`dist/default` の `script.ts` と `strings.json` を Portal に取り込む

`Dependency contract changed` と出て、意図した変更だけだった場合は次を実行します。

```powershell
node tools/build.cjs lock default "TOKAI Conquest V6"
```

`Review cycles` は警告です。元の1ファイル版がファイル間で互いに呼び合う作りのため必ず出ますが、出力には影響しません。

マップと Portal の設定は、公式の配布版（ver261228）のものをそのまま使います。

## 2. 数字の調整（`src/Config.ts`）

| 変えたいもの | 設定 |
|---|---|
| シャッフルの秒数 | `OPEN_ROSTER_SECONDS` |
| 支援に必要な分隊ポイント | `SUPPORT_COST_PT` |
| 弾薬補給の範囲・残る時間 | `SUPPLY` の `radius`、`life` |
| 輸送車の種類・台数 | `APC` の `types`、`perTeam` |
| JB-2 の威力（兵士） | `JB2` の `damage`（中心）、`edgeDamage`（端） |
| JB-2 の威力（車両） | `JB2` の `vehicleDamage`、`vehicleEdgeDamage` |
| JB-2 の範囲 | `JB2` の `radius`（届く範囲）、`core`（最大威力の範囲） |

## 3. どのファイルに何があるか

| ファイル | 内容 |
|---|---|
| `Config.ts` | 調整用の数字 |
| `strings.json` | 画面に出る文章 |
| `Portal.ts` `Variables.ts` | 共通関数、Portal の変数番号、拠点の一覧 |
| `ShuffleRoster.ts` `Shuffle.ts` `ShuffleHud.ts` | 開始時のシャッフル |
| `TeamMoves.ts` `LateJoin.ts` `TeamSwitch.ts` | 途中参加と手動のチーム変更 |
| `Round.ts` `RoundReset.ts` `RoundEnd.ts` | 試合の開始・切り替わり・終了 |
| `Tickets.ts` `Pressure.ts` `CapturePoints.ts` | チケットと拠点 |
| `PlayerScores.ts` `PlayerEvents.ts` `Roster.ts` | 個人の成績、出撃や死亡、参加者名簿 |
| `SquadPoints.ts` | 分隊ポイント |
| `Support.ts` `SupportMenu.ts` | 分隊支援の共通部分と、メニュー・照準 |
| `SupportSmoke.ts` `SupportArtillery.ts` `SupportWarning.ts` | 煙幕、砲撃、着弾の警告 |
| `SupportDrop.ts` | 投下する支援の共通部分 |
| `SupportSupply.ts` `SupportApc.ts` `SupportJb2.ts` | 弾薬補給、装甲輸送車、JB-2 |
| `HudParts.ts` `PointGauge.ts` `RoundHud.ts` `Scoreboard.ts` `HqMarkers.ts` | 画面表示 |
| `VoiceOver.ts` `Environment.ts` `OutOfBounds.ts` `AmmoStation.ts` | 音声、天候、エリア外、固定の弾薬箱 |
| `Diagnostics.ts` | 動作の記録 |
| `Main.ts` | ゲームからの通知の受付 |

`src/_build/tests` の `shuffle.cjs`・`support.cjs`・`result.cjs` は、Build.bat を実行するたびに動く自動テストです。

## 4. 実機で確認すること

自動テストはニセモノのゲーム環境で動くため、次は実際のゲームで確かめてください。

1. シャッフル後に出撃したとき、割り振られたチームのままか。ログの `[R35-SHUFFLE]` の `failed` と `blocked` が少ないか
2. 装甲輸送車が、使う各マップで出るか。出ない車種は自動で次を試し、全て出なければポイントを返します
3. JB-2 が敵車両にどれくらい効くか。`vehicleDamage` の 1500 は仮の値です
4. 落下中の箱やロケットの見た目と音
5. 試合終了の画面で、チケットが多く残った側が「勝利」になるか。ログの `[RESULT]` に最終の点数と目標が出ます

## 5. 分かっている制約

- 両チームが最初から BOT 込みで 32 人ずつ埋まっていると、誰も移動できません。SDK が満員のチームへの移動を受け付けないためです。
- 誰も乗っていない車両は、SDK では中立として扱われます。そのため JB-2 は無人の車両を壊しません。
- 地下マップ（Subsurface）では、弾薬補給以外の支援を使えません。
