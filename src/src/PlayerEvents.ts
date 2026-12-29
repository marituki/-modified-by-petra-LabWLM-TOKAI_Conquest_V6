// ============================================================
// PlayerEvents.ts : キル・蘇生・死亡・出撃・参加のときの処理
// ============================================================

function OnPlayerEarnedKill_Earn_Kill_Condition(eventInfo: any): boolean {
  if (!playerScores.validPair(eventInfo)) return false;
  const newState = mod.NotEqualTo(mod.GetTeam(eventInfo.eventPlayer), mod.GetTeam(eventInfo.eventOtherPlayer));
  return newState;
}

function OnPlayerEarnedKill_Earn_Kill(conditionState: any, eventInfo: any) {
  let newState = OnPlayerEarnedKill_Earn_Kill_Condition(eventInfo);
  if (!newState) {
    return;
  }
  playerScores.awardKill(eventInfo);
}

function OnPlayerEarnedKillAssist_Kill_assist_Condition(eventInfo: any): boolean {
  if (!playerScores.validPair(eventInfo)) return false;
  const newState = mod.NotEqualTo(mod.GetTeam(eventInfo.eventPlayer), mod.GetTeam(eventInfo.eventOtherPlayer));
  return newState;
}

function OnPlayerEarnedKillAssist_Kill_assist(conditionState: any, eventInfo: any) {
  let newState = OnPlayerEarnedKillAssist_Kill_assist_Condition(eventInfo);
  if (!newState) {
    return;
  }
  playerScores.awardAssist(eventInfo);
}

function OnRevived_Revive_Counter(conditionState: any, eventInfo: any) {
  let newState = true;
  if (!newState) {
    return;
  }
  playerScores.awardRevive(eventInfo);
}

async function OnPlayerDied_CustomAI_Score_Tracking_Action(eventInfo: any) {
  const life = playerScores.life(eventInfo.eventPlayer);
  const death = life?.death;
  const current = () =>
    !!life &&
    !!death &&
    life.death === death &&
    !life.held &&
    playerScores.life(eventInfo.eventPlayer) === life;
  await mod.Wait(0.1);
  if (!current()) return;
  if (mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OutOfBoundsPlayerVar))) {
    DisableOutOfBounds(eventInfo);
  }
}

async function OnPlayerDied_CustomAI_Score_Tracking(conditionState: any, eventInfo: any) {
  let newState = true;
  if (!newState) {
    return;
  }
  await OnPlayerDied_CustomAI_Score_Tracking_Action(eventInfo);
}

async function OnPlayerDeployed_Add_Equipment_Action(eventInfo: any) {
  const epoch = initialEpoch,
    deployed = playerScores.life(eventInfo.eventPlayer);
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, RuntimeSoldierAvailablePlayerVar), true);
  playerScores.initializeCounters(eventInfo.eventPlayer);
  if (mod.GreaterThan(mod.GetVariable(ColourFilterGlobalVar), 0)) {
    mod.EnableScreenEffect(eventInfo.eventPlayer, mod.ScreenEffects.WhiteBalance, true);
    mod.EnableScreenEffect(eventInfo.eventPlayer, mod.ScreenEffects.ColorCorrection, true);
  }
  if (mod.GetVariable(EnableFogGlobalVar)) {
    mod.EnableScreenEffect(eventInfo.eventPlayer, mod.ScreenEffects.Fog, true);
  }
  if (mod.GetVariable(GivePlayersNVGGlobalVar)) {
    mod.AddEquipment(eventInfo.eventPlayer, mod.Gadgets.Mask_NVG);
  } else if (mod.GetVariable(GivePlayersGasMaskGlobalVar)) {
    mod.AddEquipment(eventInfo.eventPlayer, mod.Gadgets.Mask_Gas);
  } else {
  }
  if (mod.GetVariable(NightModeGlobalVar)) {
    mod.EnableScreenEffect(eventInfo.eventPlayer, mod.ScreenEffects.Night, true);
    if (
      mod.And(
        mod.GetVariable(CustomNVGGlobalVar),
        mod.Not(mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer), NecromorphsTeamVar)))
      )
    ) {
      mod.EnableScreenEffect(eventInfo.eventPlayer, mod.ScreenEffects.ColorCorrection, true);
      mod.EnableScreenEffect(eventInfo.eventPlayer, mod.ScreenEffects.ToneMap, true);
    } else if (
      mod.And(
        mod.GetVariable(CustomNVGGlobalVar),
        mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer), NecromorphsTeamVar))
      )
    ) {
      mod.EnableScreenEffect(eventInfo.eventPlayer, mod.ScreenEffects.ColorCorrection, false);
      mod.EnableScreenEffect(eventInfo.eventPlayer, mod.ScreenEffects.ToneMap, false);
    } else {
    }
  }
  await mod.Wait(0.5);
  const current = () =>
    epoch === initialEpoch && !roundFinishing && deployed !== undefined &&
    playerScores.life(eventInfo.eventPlayer) === deployed && !deployed.death && !deployed.held;
  if (!current()) return;
  const apply = () => {
    if (!current()) return;
    if (mod.GetVariable(mod.ObjectVariable(mod.GetTeam(eventInfo.eventPlayer), NecromorphsTeamVar))) {
      mod.SetSoldierEffect(eventInfo.eventPlayer, mod.SoldierEffects.ShadowSilhouette, true);
      mod.SetSoldierEffect(eventInfo.eventPlayer, mod.SoldierEffects.NecromorphEffects, true);
      mod.RemoveEquipment(eventInfo.eventPlayer, mod.InventorySlots.PrimaryWeapon);
      mod.RemoveEquipment(eventInfo.eventPlayer, mod.InventorySlots.SecondaryWeapon);
      mod.SetPlayerMovementSpeedMultiplier(eventInfo.eventPlayer, 1.5);
      mod.SetPlayerMaxHealth(eventInfo.eventPlayer, 250);
      mod.ForceSwitchInventory(eventInfo.eventPlayer, mod.InventorySlots.MeleeWeapon);
    } else {
      mod.SetPlayerMovementSpeedMultiplier(eventInfo.eventPlayer, 1);
      mod.SetPlayerMaxHealth(eventInfo.eventPlayer, 100);
    }
  };
  if (!deferBoundaryLifecycle(apply)) apply();
}

async function OnPlayerDeployed_Add_Equipment(conditionState: any, eventInfo: any) {
  let newState = true;
  if (!newState) {
    return;
  }
  await OnPlayerDeployed_Add_Equipment_Action(eventInfo);
}

function WeaponPackage() {
  mod.SetVariable(NightWeaponPackageGlobalVar, mod.CreateNewWeaponPackage());
  mod.AddAttachmentToWeaponPackage(
    mod.WeaponAttachments.Bottom_Flashlight,
    mod.GetVariable(NightWeaponPackageGlobalVar)
  );
  mod.AddAttachmentToWeaponPackage(
    mod.WeaponAttachments.Left_Flashlight,
    mod.GetVariable(NightWeaponPackageGlobalVar)
  );
  mod.AddAttachmentToWeaponPackage(
    mod.WeaponAttachments.Right_Flashlight,
    mod.GetVariable(NightWeaponPackageGlobalVar)
  );
}

async function OnPlayerJoinGame_Sets_Scoreboard_Action(eventInfo: any) {
  const epoch = initialEpoch;
  const current = () => epoch === initialEpoch && !roundFinishing && mod.IsPlayerValid(eventInfo.eventPlayer);
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, CaptureTickPlayerVar), -1);
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OnPointPlayerVar), false);
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OutOfBoundsPlayerVar), false);
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, IgnoreOOBPlayerVar), false);
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, InvisibleWallTriggeredPlayerVar), false);
  await mod.Wait(1);
  if (current()) {
    const customAIState = mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, CustomAIPlayerVar));
    if (customAIState !== undefined && customAIState !== null && mod.IsType(customAIState, mod.Types.Number)) {
      mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, CustomAIPlayerVar), false);
      playerScores.updateScoreboard(eventInfo.eventPlayer);
    } else {
      playerScores.updateScoreboard(eventInfo.eventPlayer);
    }
    if (
      mixObserve(
        eventInfo.eventPlayer,
        mod.GetSoldierState(eventInfo.eventPlayer, mod.SoldierStateBool.IsAISoldier)
      ) === false
    ) {
      mod.SendErrorReport(mod.Message("Player Joined {}", eventInfo.eventPlayer));
      ensureOobUi(eventInfo.eventPlayer);
      await mod.Wait(5);
      if (current() && mod.GetVariable(GameOngoingGlobalVar)) {
        await mod.Wait(0.1);
        if (!current()) return;
        if (mod.GetVariable(EnableHeaderUIGlobalVar)) {
          mod.SetAllObjectivesUIEnabled(true);
        }
        await FX_Reset(eventInfo);
      }
    }
  }
}

async function OnPlayerJoinGame_Sets_Scoreboard(conditionState: any, eventInfo: any) {
  let newState = true;
  if (!newState) {
    return;
  }
  await OnPlayerJoinGame_Sets_Scoreboard_Action(eventInfo);
}

function finishScoreUndeploy(
  eventPlayer: mod.Player,
  marker: ReturnType<typeof mod.ObjectVariable>,
  life: ScoreLife | undefined,
  releaseSide?: number
) {
  if (marker == null || !mod.IsPlayerValid(eventPlayer)) return;
  const id = mod.GetObjId(eventPlayer);
  mod.SetVariable(marker, false);
  slInterrupt(eventPlayer, "release");
  if (!life && lateSlots.has(id)) return;
  if ((initialStarted || collectingRoster) && !preOpen && !playerScores.hasLife(id) && !manualSlots.has(id) && !lateSlots.has(id))
    return;
  rememberFirstLife(eventPlayer, false);
  const eventInfo = { eventPlayer, releaseSide };
  if (life) {
    life.point = undefined;
    if (life.death || life.spawnOOB) {
      if (life.oob) DisableOutOfBounds(eventInfo);
      mod.SetVariable(mod.ObjectVariable(eventPlayer, OutOfBoundsPlayerVar), false);
      mod.SetVariable(mod.ObjectVariable(eventPlayer, InvisibleWallTriggeredPlayerVar), false);
    }
  }
  if (initialUndeployed(eventPlayer)) {
    tickets.noteRelease("initial");
    if (life) life.held = true;
    mod.SetVariable(mod.ObjectVariable(eventPlayer, OnPointPlayerVar), false);
    return;
  }
  if (life && mod.IsPlayerValid(eventPlayer)) tickets.settle(undefined, eventInfo);
}

async function OnPlayerInteract_Team_Switcher_and_Repel_Logic_Action(eventInfo: any) {
  const point = mod.GetObjId(eventInfo.eventInteractPoint);
  if (point === 998 || point === 999) {
    if (mod.GetVariable(EnableTeamSwitchingGlobalVar)) await manualTeamSwitch(eventInfo.eventPlayer, point);
    else manualTeamInput(eventInfo.eventPlayer, point, "E_denied", "disabled");
    return;
  }
  if (
    mod.And(
      mod.GreaterThanEqualTo(mod.GetObjId(eventInfo.eventInteractPoint), 700),
      mod.LessThan(mod.GetObjId(eventInfo.eventInteractPoint), 750)
    )
  ) {
    RepelLogic(
      mod.Divide(
        mod.DistanceBetween(
          mod.GetObjectPosition(eventInfo.eventPlayer),
          mod.GetObjectPosition(mod.GetSpatialObject(mod.Add(mod.GetObjId(eventInfo.eventInteractPoint), 50)))
        ),
        8
      ),
      eventInfo
    );
  }
}

async function OnPlayerInteract_Team_Switcher_and_Repel_Logic(conditionState: any, eventInfo: any) {
  let newState = true;
  if (!newState) {
    return;
  }
  await OnPlayerInteract_Team_Switcher_and_Repel_Logic_Action(eventInfo);
}
