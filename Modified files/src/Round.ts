// ============================================================
// Round.ts : ラウンドの状態と、開始時の準備
// ============================================================

// Keep a cursor for each ordered group. Only the throwing step can be retried.
function newOpening() {
  return {
    phase: "globals" as
      | "globals"
      | "scores"
      | "shuffle"
      | "environment"
      | "activate"
      | "live"
      | "blocked"
      | "closed",
    globals: 0,
    scores: 0,
    retries: 0,
    pending: false,
    busy: false,
    wake: 0,
    stage: "globals",
    // Values belong to this state/epoch. Undefined means no trustworthy observation, never zero.
    closedAt: undefined as number | undefined,
    closedRemaining: undefined as number | undefined,
    liveClockSampleAt: undefined as number | undefined,
    liveClockFault: false,
    resetFirst: undefined as number | undefined,
    resetFirstRemaining: undefined as number | undefined,
    resetLast: undefined as number | undefined,
    resetConfirmed: false,
    resetCountdownPolls: 0,
    boundaryWaits: 0,
    deferredStart: false,
    startGraceAt: undefined as number | undefined,
    startGraceTicks: 0,
    guardUntaggedEnd: false,
    pendingEngineEnd: false,
    liveStartSeen: false,
    deferredLifecycle: [] as (() => void)[],
    lifecycleOverflow: false,
    dispatchReady: undefined as { epoch: number } | undefined,
    requested: false
  };
}

let opening = newOpening();

function OngoingGlobal_Initialise_Action() {
  if (opening.phase !== "globals") return;
  const steps: (() => void)[] = [
    () => {
      mod.SetVariable(GameOngoingGlobalVar, false);
    },
    () => {
      mod.SetVariable(EnableCustomAIGlobalVar, false);
    },
    () => {
      mod.SetVariable(MaxCustomAIGlobalVar, P3_ROSTER_TARGET);
    },
    () => {
      mod.SetVariable(AIDifficultyGlobalVar, 2);
    },
    () => {
      mod.SetVariable(AIVehicleSpawnChanceGlobalVar, 50);
    },
    () => {
      mod.SetVariable(EnableTeamSwitchingGlobalVar, true);
    },
    () => {
      mod.SetVariable(TimeLimitGlobalVar, 2700);
    },
    () => {
      mod.SetVariable(StartingScoreGlobalVar, 1500);
    },
    () => {
      mod.SetVariable(LowTicketMusicGlobalVar, 100);
    },
    () => {
      mod.SetVariable(PlayerDeathsBleedGlobalVar, true);
    },
    () => {
      mod.SetVariable(FlagCaptureTimeGlobalVar, 18);
    },
    () => {
      mod.SetVariable(FlagNeutralTimeGlobalVar, 24);
    },
    () => {
      mod.SetVariable(EnableVOGlobalVar, true);
    },
    () => {
      mod.SetVariable(WeatherFXGlobalVar, 100);
    },
    () => {
      mod.SetVariable(EnableFogGlobalVar, 0);
    },
    () => {
      mod.SetVariable(EnableSnowGlobalVar, 0);
    },
    () => {
      mod.SetVariable(ColourFilterGlobalVar, 0);
    },
    () => {
      mod.SetVariable(EnableHeaderUIGlobalVar, true);
    },
    () => {
      mod.SetVariable(EnableTimerUIGlobalVar, true);
    },
    () => {
      mod.SetVariable(NightModeGlobalVar, 0);
    },
    () => {
      mod.SetVariable(CustomNVGGlobalVar, false);
    },
    () => {
      mod.SetVariable(GivePlayersNVGGlobalVar, false);
    },
    () => {
      mod.SetVariable(GivePlayersGasMaskGlobalVar, false);
    },
    () => {
      mod.SetVariable(ConquestAssaultGlobalVar, false);
    },
    () => {
      mod.SetVariable(mod.ObjectVariable(mod.GetTeam(1), CQAssaultTicketsTeamVar), 1500);
    },
    () => {
      mod.SetVariable(mod.ObjectVariable(mod.GetTeam(2), CQAssaultTicketsTeamVar), 1200);
    },
    () => {
      mod.SetVariable(mod.ObjectVariable(mod.GetTeam(1), NecromorphsTeamVar), false);
    },
    () => {
      mod.SetVariable(mod.ObjectVariable(mod.GetTeam(2), NecromorphsTeamVar), false);
    },
    () => {
      mod.SetVariable(mod.ObjectVariable(mod.GetTeam(1), OtherTeamTeamVar), mod.GetTeam(2));
    },
    () => {
      mod.SetVariable(mod.ObjectVariable(mod.GetTeam(2), OtherTeamTeamVar), mod.GetTeam(1));
    },
    () => {
      mod.SetVariable(ScorePositionLeftGlobalVar, mod.CreateVector(-315, 45, 0));
    },
    () => {
      mod.SetVariable(ScorePositionRightGlobalVar, mod.CreateVector(315, 45, 0));
    },
    () => {
      mod.SetVariable(FriendlyTextColourGlobalVar, mod.CreateVector(0, 0.8, 1));
    },
    () => {
      mod.SetVariable(FriendlyBGColourGlobalVar, mod.CreateVector(0, 0.3, 0.5));
    },
    () => {
      mod.SetVariable(EnemyTextColourGlobalVar, mod.CreateVector(1, 0.2, 0.2));
    },
    () => {
      mod.SetVariable(EnemyBGColourGlobalVar, mod.CreateVector(0.6, 0.1, 0.1));
    },
    () => {
      fxOwner = undefined;
    },
    () => {
      mod.SetVariable(FX_ResetingGlobalVar, false);
    },
    () => {
      for (const id of oobUi.keys()) dropOobUi(id);
    },
    () => {
      mod.SetVariable(tempGlobalVar, mod.EmptyArray());
    },
    () => {
      mod.SetVariable(botStatsGlobalVar, mod.EmptyArray());
    },
    () => {
      mod.SetVariable(FXGlobalVar, mod.EmptyArray());
    },
    () => {
      mod.EnableAllPlayerDeploy(false);
    },
    () => {
      ObjectiveLetters();
    },
    () => {
      FlagCalls();
    },
    () => {
      WeaponPackage();
    },
    () => mod.SetVariable(EnableSnowGlobalVar, weatherDraw(mod.GetVariable(EnableSnowGlobalVar))),
    () => mod.SetVariable(NightModeGlobalVar, weatherDraw(mod.GetVariable(NightModeGlobalVar))),
    () => mod.SetVariable(WeatherFXGlobalVar, weatherDraw(mod.GetVariable(WeatherFXGlobalVar))),
    () => mod.SetVariable(EnableFogGlobalVar, weatherDraw(mod.GetVariable(EnableFogGlobalVar)))
  ];
  while (opening.globals < steps.length) {
    opening.stage = "globals_" + opening.globals;
    steps[opening.globals]();
    ++opening.globals;
  }
  opening.phase = "scores";
}

function OngoingGlobal_Initialise(conditionState: any) {
  conditionState.update(true);
  const state = opening;
  if (state.busy || roundFinishing || state.phase === "live" || state.phase === "blocked") return;
  if (state.pending) {
    const now = teamTime();
    if (!Number.isFinite(now) || now < state.wake) return;
    state.pending = false;
  }
  if (state.phase === "globals" || state.requested) void OnGameModeStarted_Mode_Setup_Action();
}

// A failed presentation or diagnostic call must not abort the round.
let roundFinishing = false;

function roundFault(stage: string) {
  try {
    console.log("[R22] " + stage);
  } catch {}
}

function roundStep(stage: string, action: () => void) {
  try {
    action();
  } catch {
    roundFault(stage);
  }
}

async function OnGameModeStarted_Mode_Setup_Action() {
  const state = opening,
    epoch = initialEpoch;
  if (state.busy || state.pending || roundFinishing || state.phase === "blocked" || state.phase === "live")
    return;
  const current = () => state === opening && epoch === initialEpoch && !roundFinishing;
  let released = false;
  state.busy = true;
  try {
    OngoingGlobal_Initialise_Action();
    if (!state.requested) return;
    if (state.phase === "scores") {
      tickets.configure();
      state.phase = "shuffle";
      roundStep("presentation", startPresentation);
      await openAfterShuffle(epoch);
      if (!current()) return;
    }
    if (state.phase === "shuffle") state.phase = "environment";
    if (state.phase === "environment") {
      state.stage = "environment";
      await startEnvironment(epoch);
      if (!current()) return;
      state.phase = "activate";
    }
    if (state.phase === "activate") {
      // No await between activation and opening the gate. Periodic work requires live.
      state.stage = "pressure";
      pressure.start();
      squadScores.setRoundActive(true);
      state.stage = "ongoing";
      mod.SetVariable(GameOngoingGlobalVar, true);
      state.stage = "deploy";
      preOpen = allowOpening();
      state.phase = "live";
      roundStep("opening_hud", () => openingHudEnd(epoch));
      if (state.retries) roundFault("start_recovered_" + state.retries);
      await finishPresentation(epoch);
    }
  } catch {
    if (!current()) return;
    if (state.phase === "live") return roundFault("late_setup");
    if (state.phase === "activate") {
      pressure.stop();
      squadScores.setRoundActive(false);
      if (state.stage === "deploy") roundStep("deploy_rollback", () => mod.EnableAllPlayerDeploy(false));
      roundStep("ongoing_rollback", () => mod.SetVariable(GameOngoingGlobalVar, false));
    }
    const n = ++state.retries;
    if (n >= 32) {
      state.phase = "blocked";
      roundStep("opening_hud", () => openingHudEnd(epoch));
      if (preOpen) {
        roundStep("block_incomplete_start", () => {
          mod.EnableAllPlayerDeploy(false);
          preOpen = false;
        });
      }
      roundFault("start_blocked_" + epoch + "_" + state.stage + "_" + n);
      return;
    }
    if (n === 1 || n === 4 || n % 8 === 0) roundFault("start_retry_" + epoch + "_" + state.stage + "_" + n);
    const delay = n <= 4 ? 0.25 : n <= 10 ? 1 : 5;
    state.wake = teamTime() + delay;
    released = true;
    state.busy = false;
    state.pending = true;
    try {
      await mod.Wait(delay);
    } catch {
      if (current() && n === state.retries) state.pending = false;
      roundFault("retry_timer_" + state.stage);
      return;
    }
    if (!current() || !state.pending || n !== state.retries) return;
    state.pending = false;
    return OnGameModeStarted_Mode_Setup_Action();
  } finally {
    if (!released && current()) state.busy = false;
  }
}

function startPresentation() {
  roundStep("diagnostics", () => tickets.b20Begin());
  roundStep("ticker", () => {
    mod.SetHUDTicker(mod.GameModeTicker.Ticker_Conquest);
  });
  roundStep("air", () => {
    mod.SetVehicleCategoryAllowedInSurroundingArea(mod.VehicleCategories.Air_All, true);
  });
  roundStep("faction", () => {
    if (mod.IsFaction(mod.GetTeam(1), mod.Factions.NATO)) {
      mod.SetVariable(mod.ObjectVariable(mod.GetTeam(1), FactionTeamVar), "NATO");
    } else {
      mod.SetVariable(mod.ObjectVariable(mod.GetTeam(1), FactionTeamVar), "PAX");
    }
    if (mod.IsFaction(mod.GetTeam(2), mod.Factions.NATO)) {
      mod.SetVariable(mod.ObjectVariable(mod.GetTeam(2), FactionTeamVar), "NATO");
    } else {
      mod.SetVariable(mod.ObjectVariable(mod.GetTeam(2), FactionTeamVar), "PAX");
    }
  });
  roundStep("main_ui", () => {
    MainUI_ScoreandTime();
  });
  roundStep("scoreboard", () => {
    Scoreboard();
  });
  roundStep("snow", () => {
    if (mod.GetVariable(EnableSnowGlobalVar)) {
      mod.SetVariable(
        SnowGlobalVar,
        mod.SpawnObject(
          mod.RuntimeSpawn_Common.EnvironmentDecalVolume_Winter_Event,
          mod.GetObjectPosition(mod.GetCapturePoint(200)),
          mod.CreateVector(0, 0, 0),
          mod.CreateVector(10000, 10000, 10000)
        )
      );
    }
  });
  roundStep("container", () => {
    mod.AddUIContainer(
      "container2",
      mod.CreateVector(0, 0, 0),
      mod.CreateVector(20000, 20000, 0),
      mod.UIAnchor.TopCenter
    );
    mod.SetUIWidgetBgFill(mod.FindUIWidgetWithName("container2"), mod.UIBgFill.None);
  });
  roundStep("colour", () => {
    if (mod.Equals(mod.GetVariable(ColourFilterGlobalVar), 1)) {
      ColourGrading(0.9, mod.CreateVector(0.8, 1, 1), 4500);
    } else if (mod.Equals(mod.GetVariable(ColourFilterGlobalVar), 2)) {
      ColourGrading(0.9, mod.CreateVector(0.9, 1, 0.8), 10000);
    } else if (mod.Equals(mod.GetVariable(ColourFilterGlobalVar), 3)) {
      ColourGrading(0.6, mod.CreateVector(0.8, 1, 1), 4500);
    } else if (mod.Equals(mod.GetVariable(ColourFilterGlobalVar), 4)) {
      ColourGrading(1.2, mod.CreateVector(1, 1, 0.9), 6000);
    } else if (mod.Equals(mod.GetVariable(ColourFilterGlobalVar), 5)) {
      ColourGrading(0.85, mod.CreateVector(1, 1, 1), 6000);
    } else {
    }
  });
  roundStep("fog", () => {
    if (mod.GetVariable(EnableFogGlobalVar)) {
      FogSetup(40, 350, 150, 5);
    }
  });
  roundStep("nvg", () => {
    if (mod.And(mod.GetVariable(NightModeGlobalVar), mod.GetVariable(CustomNVGGlobalVar))) {
      CustomNVG();
    }
  });
  pressure.prepare();
  roundStep("gauge", () => {
    showRoundGauges();
  });
  roundStep("version", () => {
    Version();
  });
  roundStep("audio_1", () => {
    mod.SetVariable(
      VO1GlobalVar,
      mod.SpawnObject(
        mod.RuntimeSpawn_Common.SFX_VOModule_OneShot2D,
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0)
      )
    );
  });
  roundStep("audio_2", () => {
    mod.SetVariable(
      VO2GlobalVar,
      mod.SpawnObject(
        mod.RuntimeSpawn_Common.SFX_VOModule_OneShot2D,
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0)
      )
    );
  });
  roundStep("audio_3", () => {
    mod.SetVariable(
      VO3GlobalVar,
      mod.SpawnObject(
        mod.RuntimeSpawn_Common.SFX_VOModule_OneShot2D,
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0)
      )
    );
  });
  roundStep("audio_4", () => {
    mod.SetVariable(
      VO4GlobalVar,
      mod.SpawnObject(
        mod.RuntimeSpawn_Common.SFX_VOModule_OneShot2D,
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0)
      )
    );
  });
  roundStep("audio_5", () => {
    mod.SetVariable(
      VO5GlobalVar,
      mod.SpawnObject(
        mod.RuntimeSpawn_Common.SFX_VOModule_OneShot2D,
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0)
      )
    );
  });
  roundStep("audio_6", () => {
    mod.SetVariable(
      VO6GlobalVar,
      mod.SpawnObject(
        mod.RuntimeSpawn_Common.SFX_VOModule_OneShot2D,
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0)
      )
    );
  });
  roundStep("audio_7", () => {
    mod.SetVariable(
      CapturedSoundGlobalVar,
      mod.SpawnObject(
        mod.RuntimeSpawn_Common.SFX_UI_Gamemode_Shared_CaptureObjectives_OnCapturedByFriendly_OneShot2D,
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0)
      )
    );
  });
  roundStep("audio_8", () => {
    mod.SetVariable(
      OOBSoundGlobalVar,
      mod.SpawnObject(
        mod.RuntimeSpawn_Common.SFX_UI_Gamemode_Shared_OutOfBounds_Countdown_OneShot2D,
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0),
        mod.CreateVector(0, 0, 0)
      )
    );
  });
  roundStep("load_music", () => {
    mod.LoadMusic(mod.MusicPackages.Core);
  });
}

async function finishPresentation(openingEpoch: number) {
  roundStep("gauges", () => {
    updateRoundGauges(mod.GetMatchTimeElapsed());
  });
  if (mod.GetVariable(EnableHeaderUIGlobalVar)) {
    await mod.Wait(5);
    if (openingEpoch !== initialEpoch || roundFinishing) return;
    roundStep("header", () => mod.SetAllObjectivesUIEnabled(true));
  }
  roundStep("fog_late", () => {
    if (mod.GetVariable(EnableFogGlobalVar)) {
      FogSetup(40, 350, 150, 5);
    }
  });
}
