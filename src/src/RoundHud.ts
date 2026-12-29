// ============================================================
// RoundHud.ts : 残り時間・チケット・拠点名の表示
// ============================================================

function ObjectiveLetters() {
  mod.SetVariable(FlagLettersGlobalVar, mod.EmptyArray());
  mod.SetVariable(AppendGlobalVar, mod.EmptyArray());
  AppendToArray("A");
  AppendToArray("B");
  AppendToArray("C");
  AppendToArray("D");
  AppendToArray("E");
  AppendToArray("#");
  AppendToArray("G");
  AppendToArray("H");
  AppendToArray("I");
  AppendToArray("J");
  AppendToArray("K");
  AppendToArray("L");
  AppendToArray("M");
  AppendToArray("N");
  AppendToArray("O");
  AppendToArray("P");
  AppendToArray("Q");
  AppendToArray("R");
  AppendToArray("S");
  AppendToArray("T");
  AppendToArray("U");
  AppendToArray("V");
  AppendToArray("W");
  AppendToArray("X");
  AppendToArray("Y");
  AppendToArray("Z");
  mod.SetVariable(FlagLettersGlobalVar, mod.GetVariable(AppendGlobalVar));
}

function OnPlayerEnterCapturePoint_CapturePoint_UI_Condition(eventInfo: any): boolean {
  const newState = mod.Not(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OnPointPlayerVar)));
  return newState;
}

function OnPlayerEnterCapturePoint_CapturePoint_UI_Action(eventInfo: any) {
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OnPointPlayerVar), true);
}

function OnPlayerEnterCapturePoint_CapturePoint_UI(conditionState: any, eventInfo: any) {
  let newState = OnPlayerEnterCapturePoint_CapturePoint_UI_Condition(eventInfo);
  if (!newState) {
    return;
  }
  OnPlayerEnterCapturePoint_CapturePoint_UI_Action(eventInfo);
}

function OnPlayerExitCapturePoint_Remove_CapturePoint_UI_Condition(eventInfo: any): boolean {
  const newState = mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OnPointPlayerVar));
  return newState;
}

function OnPlayerExitCapturePoint_Remove_CapturePoint_UI_Action(eventInfo: any) {
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OnPointPlayerVar), false);
}

function OnPlayerExitCapturePoint_Remove_CapturePoint_UI(conditionState: any, eventInfo: any) {
  let newState = OnPlayerExitCapturePoint_Remove_CapturePoint_UI_Condition(eventInfo);
  if (!newState) {
    return;
  }
  OnPlayerExitCapturePoint_Remove_CapturePoint_UI_Action(eventInfo);
}

let gaugeSecond = -1;
let timerSecond = -1;

function createTeamHud(teamValue: mod.Team): void {
  const rootName = scoreRootName(teamValue);
  if (mod.HasUIWidgetWithName(rootName)) mod.DeleteUIWidget(find(rootName));
  mod.AddUIContainer(
    rootName,
    mod.CreateVector(0, 0, 0),
    mod.CreateVector(2000, 2000, 0),
    mod.UIAnchor.TopCenter,
    teamValue
  );
  const root = find(rootName);
  mod.SetUIWidgetBgFill(root, mod.UIBgFill.None);
  mod.SetUIWidgetDepth(root, mod.UIDepth.AboveGameUI);
  createPointGaugeHud(teamValue, root, rootName);
}

const retiredPointGaugeRoots = new Map<string, mod.UIWidget>();

function clearPointGaugeHud(): void {
  const ownedRoots = new Map<string, mod.UIWidget>(retiredPointGaugeRoots);
  for (const view of pointGaugeViews.values()) ownedRoots.set(view.name, view.root);
  for (const [name, root] of ownedRoots) {
    if (mod.HasUIWidgetWithName(name)) mod.DeleteUIWidget(root);
  }
  pointGaugeViews.clear();
  retiredPointGaugeRoots.clear();
}

function clearRoundHeader() {
  clearPointGaugeHud();
  gaugeSecond = -1;
  timerSecond = -1;
  for (const name of ["container", "container2", "ver", scoreRootName(team(1)), scoreRootName(team(2))]) {
    if (mod.HasUIWidgetWithName(name)) mod.DeleteUIWidget(find(name));
  }
}

function showRoundGauges() {
  if (pointGaugeViews.size || !mod.GetVariable(EnableHeaderUIGlobalVar)) return;
  createTeamHud(team(TEAM_1_ID));
  createTeamHud(team(TEAM_2_ID));
}

function retireRoundGauges(): void {
  for (const view of pointGaugeViews.values()) {
    if (mod.HasUIWidgetWithName(view.name)) mod.SetUIWidgetVisible(view.root, false);
    retiredPointGaugeRoots.set(view.name, view.root);
  }
  pointGaugeViews.clear();
}

function updateRoundGauges(now: number) {
  if (!pressure.active || !pointGaugeViews.size || !Number.isFinite(now)) return;
  const tick = Math.floor(now);
  if (tick === gaugeSecond) return;
  gaugeSecond = tick;
  updatePointGaugeHud();
}

function updateRoundTimer() {
  const remaining = Math.max(0, Math.floor(mod.GetMatchTimeRemaining()));
  if (timerSecond === remaining) return;
  timerSecond = remaining;
  mod.SetUITextLabel(
    find("Timer"),
    message("{} : {}{}", Math.floor(remaining / 60), Math.floor((remaining % 60) / 10), remaining % 10)
  );
}

function MainUI_ScoreandTime() {
  clearRoundHeader();
  mod.AddUIContainer(
    "container",
    mod.CreateVector(0, 0, 0),
    mod.CreateVector(2000, 2000, 0),
    mod.UIAnchor.TopCenter
  );
  mod.SetUIWidgetBgFill(mod.FindUIWidgetWithName("container"), mod.UIBgFill.None);
  mod.SetUIWidgetDepth(mod.FindUIWidgetWithName("container"), mod.UIDepth.AboveGameUI);
  if (mod.Not(mod.GetVariable(EnableHeaderUIGlobalVar))) {
    mod.SetUIWidgetVisible(mod.FindUIWidgetWithName("container"), false);
  }
  mod.AddUIText(
    "Timer",
    mod.CreateVector(0, 40, 0),
    mod.CreateVector(85, 30, 0),
    mod.UIAnchor.TopCenter,
    mod.FindUIWidgetWithName("container"),
    true,
    0,
    mod.CreateVector(0, 0, 0),
    0.8,
    mod.UIBgFill.None,
    mod.Message("{} : {}{}", 0, 0, 0),
    18,
    mod.CreateVector(1, 1, 1),
    1,
    mod.UIAnchor.Center,
    mod.UIDepth.AboveGameUI
  );
  updateRoundTimer();
  if (mod.Not(mod.GetVariable(EnableTimerUIGlobalVar))) {
    mod.SetUIWidgetVisible(mod.FindUIWidgetWithName("Timer"), false);
  }
  mod.SetScoreboardType(mod.ScoreboardType.CustomTwoTeams);
  mod.SetScoreboardColumnWidths(1, 0.5, 0.5, 0.5, 0.7);
}

function Version() {
  mod.AddUIText(
    "ver",
    mod.CreateVector(10, 2, 0),
    mod.CreateVector(300, 30, 0),
    mod.UIAnchor.BottomLeft,
    mod.GetUIRoot(),
    true,
    0,
    mod.CreateVector(0, 0, 0),
    1,
    mod.UIBgFill.None,
    mod.Message("ViperStudiosAndy | andy6170 | Conquest Template V16.1"),
    12,
    mod.CreateVector(1, 1, 1),
    0.5,
    mod.UIAnchor.Center,
    mod.UIDepth.AboveGameUI
  );
}
