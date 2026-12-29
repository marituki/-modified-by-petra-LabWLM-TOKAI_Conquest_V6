// ============================================================
// OutOfBounds.ts : 戦闘エリア外の警告と、壁の押し戻し
// ============================================================

function OnPlayerEnterAreaTrigger_EnterArea_Condition(eventInfo: any): boolean {
  const newState = mod.And(
    mod.NotEqualTo(mod.GetObjId(eventInfo.eventAreaTrigger), 1500),
    mod.Or(
      mod.Or(
        mod.And(
          mod.And(
            mod.GreaterThanEqualTo(mod.GetObjId(eventInfo.eventAreaTrigger), 1100),
            mod.LessThan(mod.GetObjId(eventInfo.eventAreaTrigger), 1200)
          ),
          mod.Equals(mod.GetTeam(eventInfo.eventPlayer), mod.GetTeam(2))
        ),
        mod.And(
          mod.And(
            mod.GreaterThanEqualTo(mod.GetObjId(eventInfo.eventAreaTrigger), 1200),
            mod.LessThan(mod.GetObjId(eventInfo.eventAreaTrigger), 1300)
          ),
          mod.Equals(mod.GetTeam(eventInfo.eventPlayer), mod.GetTeam(1))
        )
      ),
      mod.And(
        mod.GreaterThanEqualTo(mod.GetObjId(eventInfo.eventAreaTrigger), 1300),
        mod.LessThan(mod.GetObjId(eventInfo.eventAreaTrigger), 1400)
      )
    )
  );
  return newState;
}

async function OnPlayerEnterAreaTrigger_EnterArea_Action(eventInfo: any) {
  if (mod.Not(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OutOfBoundsPlayerVar)))) {
    await OutOfBounds(eventInfo);
  }
}

async function OnPlayerEnterAreaTrigger_EnterArea(conditionState: any, eventInfo: any) {
  let newState = OnPlayerEnterAreaTrigger_EnterArea_Condition(eventInfo);
  if (!newState) {
    return;
  }
  await OnPlayerEnterAreaTrigger_EnterArea_Action(eventInfo);
}

function OnPlayerExitAreaTrigger_Exit_Area_Action(eventInfo: any) {
  const p = eventInfo.eventPlayer;
  if (!mod.IsPlayerValid(p)) return;
  const id = mod.GetObjId(eventInfo.eventAreaTrigger);
  if (id === 1500) {
    mod.SetVariable(mod.ObjectVariable(p, InvisibleWallTriggeredPlayerVar), false);
    return;
  }
  if (
    (id >= 1300 && id < 1400) ||
    (id >= 1100 && id < 1200 && mod.Equals(mod.GetTeam(p), mod.GetTeam(2))) ||
    (id >= 1200 && id < 1300 && mod.Equals(mod.GetTeam(p), mod.GetTeam(1))) ||
    !isRuntimeSoldierAvailable(p)
  ) {
    DisableOutOfBounds(eventInfo);
    return;
  }
  if (!mod.GetVariable(mod.ObjectVariable(p, OutOfBoundsPlayerVar))) return;
  let alive: boolean;
  try {
    alive = mod.GetSoldierState(p, mod.SoldierStateBool.IsAlive);
  } catch {
    roundFault("exit_alive_unavailable");
    return;
  }
  if (!alive) DisableOutOfBounds(eventInfo);
}

function OnPlayerExitAreaTrigger_Exit_Area(conditionState: any, eventInfo: any) {
  let newState = true;
  if (!newState) {
    return;
  }
  OnPlayerExitAreaTrigger_Exit_Area_Action(eventInfo);
}

function OnPlayerEnterAreaTrigger_Area_Trigger_Condition(eventInfo: any): boolean {
  const newState = mod.Equals(mod.GetObjId(eventInfo.eventAreaTrigger), 1500);
  return newState;
}

async function OnPlayerEnterAreaTrigger_Area_Trigger_Action(eventInfo: any) {
  mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, InvisibleWallTriggeredPlayerVar), true);
  const p = eventInfo.eventPlayer;
  const position = mod.GetObjectPosition(p),
    v = mod.GetSoldierState(p, mod.SoldierStateVector.GetLinearVelocity);
  const x = mod.XComponentOf(v),
    z = mod.ZComponentOf(v),
    length = Math.sqrt(x * x + z * z);
  if (!Number.isFinite(length) || length < 0.0001) return;
  const rot = mod.GetObjectRotation(p),
    rx = mod.XComponentOf(rot),
    ry = mod.YComponentOf(rot);
  const angle = mod.RoundToInteger(rx) === 0 ? rx + ry : rx - ry;
  if (mod.GetSoldierState(p, mod.SoldierStateBool.IsVaulting)) {
    const epoch = initialEpoch,
      life = playerScores.life(p);
    await mod.Wait(0.35);
    if (
      epoch !== initialEpoch ||
      roundFinishing ||
      !life ||
      playerScores.life(p) !== life ||
      life.death ||
      life.held
    )
      return;
  }
  if (!mod.IsPlayerValid(p) || !mod.GetVariable(mod.ObjectVariable(p, InvisibleWallTriggeredPlayerVar))) return;
  const distance = mod.GetSoldierState(p, mod.SoldierStateBool.IsInVehicle) ? -5 : -0.6;
  const dest = mod.Add(position, mod.CreateVector((distance * x) / length, 0, (distance * z) / length));
  if ([angle, mod.XComponentOf(dest), mod.YComponentOf(dest), mod.ZComponentOf(dest)].every(Number.isFinite))
    mod.Teleport(p, dest, angle);
}

async function OnPlayerEnterAreaTrigger_Area_Trigger(conditionState: any, eventInfo: any) {
  let newState = OnPlayerEnterAreaTrigger_Area_Trigger_Condition(eventInfo);
  if (!newState) {
    return;
  }
  await OnPlayerEnterAreaTrigger_Area_Trigger_Action(eventInfo);
}

function RepelLogic(Time: number, eventInfo: any) {
  if (mod.Equals(mod.RoundToInteger(mod.XComponentOf(mod.GetObjectRotation(eventInfo.eventPlayer))), 0)) {
    mod.SetVariable(
      mod.ObjectVariable(eventInfo.eventPlayer, PlayerRotationPlayerVar),
      mod.Add(
        mod.XComponentOf(mod.GetObjectRotation(eventInfo.eventPlayer)),
        mod.YComponentOf(mod.GetObjectRotation(eventInfo.eventPlayer))
      )
    );
  } else {
    mod.SetVariable(
      mod.ObjectVariable(eventInfo.eventPlayer, PlayerRotationPlayerVar),
      mod.Subtract(
        mod.XComponentOf(mod.GetObjectRotation(eventInfo.eventPlayer)),
        mod.YComponentOf(mod.GetObjectRotation(eventInfo.eventPlayer))
      )
    );
  }
  if (
    mod.GreaterThan(
      mod.YComponentOf(
        mod.GetObjectPosition(mod.GetSpatialObject(mod.Add(mod.GetObjId(eventInfo.eventInteractPoint), 50)))
      ),
      mod.YComponentOf(mod.GetObjectPosition(eventInfo.eventPlayer))
    )
  ) {
  } else {
  }
  mod.Teleport(
    eventInfo.eventPlayer,
    mod.GetObjectPosition(mod.GetSpatialObject(mod.Add(mod.GetObjId(eventInfo.eventInteractPoint), 50))),
    mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, PlayerRotationPlayerVar))
  );
}

async function waitUntil(timeoutSeconds: number, predicate: () => boolean): Promise<void> {
  const pollSeconds = 0.05;
  let elapsed = 0;
  while (elapsed < timeoutSeconds) {
    if (predicate()) return;
    const step = Math.min(pollSeconds, timeoutSeconds - elapsed);
    await mod.Wait(step);
    elapsed += step;
  }
}

async function OutOfBounds(eventInfo: any) {
  const p = eventInfo.eventPlayer,
    life = playerScores.life(p);
  if (
    !life ||
    life.death ||
    life.held ||
    life.oob ||
    mod.GetVariable(mod.ObjectVariable(p, IgnoreOOBPlayerVar)) ||
    mod.GetSoldierState(p, mod.SoldierStateBool.IsAlive) !== true
  )
    return;
  const key = mod.ObjectVariable(p, OutOfBoundsPlayerVar);
  const token = (life.oob = {});
  const current = () =>
    life.oob === token &&
    !life.death &&
    !life.held &&
    playerScores.life(p) === life &&
    mod.GetVariable(key) === true;
  try {
    mod.SetVariable(key, true);
    mod.SkipManDown(p, true);
    const human = initialHuman(p) === true;
    if (human) ensureOobUi(p);
    for (let remaining = 10; remaining > 0; --remaining) {
      if (!current()) return;
      mod.SetVariable(mod.ObjectVariable(p, CaptureTickPlayerVar), remaining);
      if (human) {
        roundStep("oob_ui", () => {
          if (!hasOobUi(p)) return;
          if (remaining === 10) PlayerOOBToggleIUI(true, eventInfo);
          mod.SetUITextLabel(
            mod.GetVariable(mod.ObjectVariable(p, OOBCounterPlayerVar)),
            mod.Message("{}", remaining)
          );
        });
        roundStep("oob_sound", () => mod.PlaySound(mod.GetVariable(OOBSoundGlobalVar), 0.7, p));
      }
      await waitUntil(1, () => !current());
    }
    if (current() && mod.GetSoldierState(p, mod.SoldierStateBool.IsAlive) === true) mod.DealDamage(p, 10000, p);
  } finally {
    if (life.oob === token && playerScores.life(p) === life) DisableOutOfBounds(eventInfo);
  }
}

function DisableOutOfBounds(eventInfo: any) {
  const p = eventInfo.eventPlayer,
    life = playerScores.life(p);
  if (life) life.oob = undefined;
  const key = mod.ObjectVariable(p, OutOfBoundsPlayerVar);
  if (!mod.GetVariable(key)) return;
  mod.SetVariable(key, false);
  mod.SetVariable(mod.ObjectVariable(p, CaptureTickPlayerVar), -1);
  roundStep("oob_hide", () => {
    if (hasOobUi(p)) PlayerOOBToggleIUI(false, eventInfo);
  });
  mod.SkipManDown(p, false);
}

async function OnPlayerDeployed_Undeploy_Is_OOB_Action(eventInfo: any) {
  const life = playerScores.life(eventInfo.eventPlayer);
  if (!life) return;
  const id = mod.GetObjId(eventInfo.eventPlayer),
    epoch = initialEpoch;
  const current = () =>
    epoch === initialEpoch && playerScores.life(eventInfo.eventPlayer) === life && !life.held && !life.death;
  await mod.Wait(0.1);
  if (current()) {
    if (
      mod.Or(
        mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OutOfBoundsPlayerVar)),
        mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, InvisibleWallTriggeredPlayerVar))
      )
    ) {
      await mod.Wait(0.6);
      if (!current()) return;
      const release = async () => {
        if (!current()) return;
        mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, IgnoreOOBPlayerVar), true);
        mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, InvisibleWallTriggeredPlayerVar), false);
        life.spawnOOB = true;
        try {
          mod.UndeployPlayer(eventInfo.eventPlayer);
        } catch {
          if (current()) {
            life.spawnOOB = false;
            roundStep("oob_rollback", () =>
              mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, IgnoreOOBPlayerVar), false)
            );
          }
          roundFault("spawn_oob_undeploy");
          return;
        }
        miniNote(eventInfo.eventPlayer, "s101");
        await mod.Wait(2);
        if (epoch !== initialEpoch) return;
        const clear = () => {
          if (epoch !== initialEpoch) return;
          life.spawnOOB = false;
          if (
            !mod.IsPlayerValid(eventInfo.eventPlayer) ||
            (playerScores.hasLife(id) && playerScores.lifeById(id) !== life)
          )
            return;
          mod.SetVariable(mod.ObjectVariable(eventInfo.eventPlayer, IgnoreOOBPlayerVar), false);
        };
        if (!deferBoundaryLifecycle(clear)) clear();
      };
      if (!deferBoundaryLifecycle(() => {
        void release().catch(() => roundFault("oob_deploy_replay"));
      })) await release();
    }
  }
}

async function OnPlayerDeployed_Undeploy_Is_OOB(conditionState: any, eventInfo: any) {
  let newState = true;
  if (!newState) {
    return;
  }
  await OnPlayerDeployed_Undeploy_Is_OOB_Action(eventInfo);
}

const oobUi = new Map<number, mod.Player>();

function dropOobUi(id: number) {
  if (!oobUi.delete(id)) return;
  const name = "R22OOB_" + id;
  roundStep("oob_delete", () => {
    if (mod.HasUIWidgetWithName(name)) mod.DeleteUIWidget(mod.FindUIWidgetWithName(name));
  });
}

function hasOobUi(p: mod.Player) {
  if (!mod.IsPlayerValid(p)) return false;
  const id = mod.GetObjId(p),
    owner = oobUi.get(id);
  return owner !== undefined && mod.Equals(owner, p) && mod.HasUIWidgetWithName("R22OOB_" + id);
}

function ensureOobUi(p: mod.Player) {
  roundStep("oob_create", () => {
    if (initialHuman(p) !== true || hasOobUi(p)) return;
    const id = mod.GetObjId(p);
    if (!Number.isInteger(id) || id < 0) return;
    dropOobUi(id);
    const name = "R22OOB_" + id;
    if (mod.HasUIWidgetWithName(name)) mod.DeleteUIWidget(mod.FindUIWidgetWithName(name));
    mod.SetVariable(mod.ObjectVariable(p, UniqueIDPlayerVar), name);
    PlayerUISetup({ eventPlayer: p });
    oobUi.set(id, p);
  });
}

function PlayerUISetup(eventInfo: any) {
  mod.AddUIContainer(
    mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, UniqueIDPlayerVar)),
    mod.CreateVector(0, 0, 0),
    mod.CreateVector(10000, 10000, 0),
    mod.UIAnchor.TopCenter,
    eventInfo.eventPlayer
  );
  mod.SetUIWidgetBgFill(
    mod.FindUIWidgetWithName(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, UniqueIDPlayerVar))),
    mod.UIBgFill.None
  );
  mod.SetUIWidgetDepth(
    mod.FindUIWidgetWithName(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, UniqueIDPlayerVar))),
    mod.UIDepth.AboveGameUI
  );

  mod.AddUIText(
    "OOBBackground",
    mod.CreateVector(0, 0, 0),
    mod.CreateVector(10000, 10000, 0),
    mod.UIAnchor.TopCenter,
    mod.FindUIWidgetWithName(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, UniqueIDPlayerVar))),
    false,
    1,
    mod.CreateVector(0, 0, 0),
    0.9,
    mod.UIBgFill.Blur,
    mod.Message(""),
    24,
    mod.CreateVector(0, 0, 0),
    1,
    mod.UIAnchor.Center,
    eventInfo.eventPlayer
  );
  mod.AddUIText(
    "OOBText",
    mod.CreateVector(0, 470, 0),
    mod.CreateVector(450, 150, 0),
    mod.UIAnchor.TopCenter,
    mod.FindUIWidgetWithName(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, UniqueIDPlayerVar))),
    false,
    1,
    mod.GetVariable(EnemyBGColourGlobalVar),
    0.8,
    mod.UIBgFill.Blur,
    mod.Message("RETURN TO COMBAT"),
    56,
    mod.GetVariable(EnemyTextColourGlobalVar),
    1,
    mod.UIAnchor.TopCenter,
    eventInfo.eventPlayer
  );
  mod.AddUIText(
    "OOBCounter",
    mod.CreateVector(0, 470, 0),
    mod.CreateVector(450, 150, 0),
    mod.UIAnchor.TopCenter,
    mod.FindUIWidgetWithName(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, UniqueIDPlayerVar))),
    false,
    1,
    mod.CreateVector(0, 0, 0),
    0,
    mod.UIBgFill.None,
    mod.Message("{}", mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, CaptureTickPlayerVar))),
    72,
    mod.GetVariable(EnemyTextColourGlobalVar),
    1,
    mod.UIAnchor.BottomCenter,
    eventInfo.eventPlayer
  );
  mod.SetVariable(
    mod.ObjectVariable(eventInfo.eventPlayer, OOBBackgroundPlayerVar),
    mod.FindUIWidgetWithName(
      "OOBBackground",
      mod.FindUIWidgetWithName(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, UniqueIDPlayerVar)))
    )
  );
  mod.SetVariable(
    mod.ObjectVariable(eventInfo.eventPlayer, OOBTextPlayerVar),
    mod.FindUIWidgetWithName(
      "OOBText",
      mod.FindUIWidgetWithName(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, UniqueIDPlayerVar)))
    )
  );
  mod.SetVariable(
    mod.ObjectVariable(eventInfo.eventPlayer, OOBCounterPlayerVar),
    mod.FindUIWidgetWithName(
      "OOBCounter",
      mod.FindUIWidgetWithName(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, UniqueIDPlayerVar)))
    )
  );
}

function PlayerOOBToggleIUI(Enable: boolean, eventInfo: any) {
  mod.SetUIWidgetVisible(
    mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OOBBackgroundPlayerVar)),
    Enable
  );
  mod.SetUIWidgetVisible(mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OOBTextPlayerVar)), Enable);
  mod.SetUIWidgetVisible(
    mod.GetVariable(mod.ObjectVariable(eventInfo.eventPlayer, OOBCounterPlayerVar)),
    Enable
  );
}
