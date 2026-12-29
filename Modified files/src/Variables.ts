// ============================================================
// Variables.ts : Portal の変数の番号と、拠点の一覧
// ============================================================

const P3_ROSTER_TARGET = 64;
const EnableSnowGlobalVar = mod.GlobalVariable(0);
const ColourFilterGlobalVar = mod.GlobalVariable(1);
const CustomNVGGlobalVar = mod.GlobalVariable(2);
const ConquestAssaultGlobalVar = mod.GlobalVariable(3);
const NightMapsFogAlterationGlobalVar = mod.GlobalVariable(4);
const EnableHeaderUIGlobalVar = mod.GlobalVariable(5);
const NightModeGlobalVar = mod.GlobalVariable(6);
const GivePlayersNVGGlobalVar = mod.GlobalVariable(7);
const GivePlayersGasMaskGlobalVar = mod.GlobalVariable(8);
const EnableTimerUIGlobalVar = mod.GlobalVariable(9);
const ScorePositionLeftGlobalVar = mod.GlobalVariable(10);
const ScorePositionRightGlobalVar = mod.GlobalVariable(11);
const FriendlyTextColourGlobalVar = mod.GlobalVariable(12);
const FriendlyBGColourGlobalVar = mod.GlobalVariable(13);
const EnemyTextColourGlobalVar = mod.GlobalVariable(14);
const EnemyBGColourGlobalVar = mod.GlobalVariable(15);
const FX_ResetingGlobalVar = mod.GlobalVariable(16);
const UniqueUI_ID_UsedGlobalVar = mod.GlobalVariable(17);
const tempGlobalVar = mod.GlobalVariable(18);
const FlagLettersGlobalVar = mod.GlobalVariable(19);
const GameOngoingGlobalVar = mod.GlobalVariable(20);
const SnowGlobalVar = mod.GlobalVariable(21);
const iteratorGlobalVar = mod.GlobalVariable(22);
const VO1GlobalVar = mod.GlobalVariable(23);
const VO3GlobalVar = mod.GlobalVariable(24);
const VO2GlobalVar = mod.GlobalVariable(25);
const EnableCustomAIGlobalVar = mod.GlobalVariable(26);
const VO4GlobalVar = mod.GlobalVariable(27);
const VO6GlobalVar = mod.GlobalVariable(28);
const VO5GlobalVar = mod.GlobalVariable(29);
const CapturedSoundGlobalVar = mod.GlobalVariable(30);
const botStatsGlobalVar = mod.GlobalVariable(31);
const OOBSoundGlobalVar = mod.GlobalVariable(33);
const EnableFogGlobalVar = mod.GlobalVariable(34);
const iterator4GlobalVar = mod.GlobalVariable(35);
const BotNamesGlobalVar = mod.GlobalVariable(36);
const MaxCustomAIGlobalVar = mod.GlobalVariable(37);
const VehicleSpawnersGlobalVar = mod.GlobalVariable(38);
const EnableTeamSwitchingGlobalVar = mod.GlobalVariable(40);
const NightWeaponPackageGlobalVar = mod.GlobalVariable(42);
const TimeLimitGlobalVar = mod.GlobalVariable(43);
const temp2GlobalVar = mod.GlobalVariable(45);
const FlagAnnounceGlobalVar = mod.GlobalVariable(46);
const PlayerDeathsBleedGlobalVar = mod.GlobalVariable(47);
const StartingScoreGlobalVar = mod.GlobalVariable(48);
const FXGlobalVar = mod.GlobalVariable(49);
const AIDifficultyGlobalVar = mod.GlobalVariable(50);
const AIVehicleSpawnChanceGlobalVar = mod.GlobalVariable(51);
const FlagCaptureTimeGlobalVar = mod.GlobalVariable(52);
const WeatherFXGlobalVar = mod.GlobalVariable(53);
const EndMusicIntensityGlobalVar = mod.GlobalVariable(54);
const LowTicketMusicGlobalVar = mod.GlobalVariable(55);
const FlagNeutralTimeGlobalVar = mod.GlobalVariable(56);
const AppendGlobalVar = mod.GlobalVariable(57);
const ID_PoolGlobalVar = mod.GlobalVariable(58);
const EnableVOGlobalVar = mod.GlobalVariable(60);
const LoopRunningAIReadyForAttackPlayerVar = 0;
const botIDPlayerVar = 1;
const OOBTextPlayerVar = 2;
const OOBCounterPlayerVar = 3;
const AI_DefendingPlayerVar = 4;
const iteratorPlayerVar = 5;
const AI_SpawnPlayerVar = 6;
const ScorePlayerVar = 7;
const OnPointPlayerVar = 8;
const PlayerKillsPlayerVar = 9;
const KillAssistsPlayerVar = 10;
const RevivesPlayerVar = 11;
const OutOfBoundsPlayerVar = 12;
const CustomAIPlayerVar = 13;
const PlayerDeathsPlayerVar = 14;
const AI_TargetPlayerVar = 15;
const IgnoreOOBPlayerVar = 16;
const AI_InActionPlayerVar = 17;
const InvisibleWallTriggeredPlayerVar = 18;
const CaptureTickPlayerVar = 19;
const StartPositionPlayerVar = 20;
const FailMovePlayerVar = 21;
const OOBBackgroundPlayerVar = 22;
const CapturesPlayerVar = 23;
const PlayerPositionPlayerVar = 24;
const PlayerMovementPlayerVar = 25;
const UniqueIDPlayerVar = 26;
const PlayerRotationPlayerVar = 27;
const PushBackDistancePlayerVar = 28;
const RuntimeSoldierAvailablePlayerVar = 29;
const AI_UniformTeamVar = 0;
const StartingScoreTeamVar = 1;
const TeamScoreTeamVar = 2;
const OtherTeamTeamVar = 3;
const FactionTeamVar = 4;
const BotNamesTeamVar = 5;
const NameIndexTeamVar = 6;
const FlagsTeamVar = 7;
const EndingTextTeamVar = 8;
const NecromorphsTeamVar = 9;
const CQAssaultTicketsTeamVar = 10;
const OBJECTIVE_IDS = [200, 201, 202, 203, 204, 205];

// Static objective fingerprints from the nine published Spatial JSON layouts.
const OBJECTIVE_LAYOUTS = [
  {"name":"Abbasid","key":"Abbasid","count":5,"anchors":[[200,-174.942,64.81074,-26.5188],[201,-155.893,66.79315,55.2006],[202,-80.046,61.98733,-14.1408]]},
  {"name":"Aftermath","key":"Aftermath","count":5,"anchors":[[200,-570.7238,53.9695,-143.9811],[201,-550.8291,58.7115,-31.645],[202,-601.3182,55.5127,-29.2277]]},
  {"name":"Capstone","key":"Capstone","count":6,"anchors":[[200,-152.854,137.613,160.565],[201,-40.3335,134.444,93.8635],[202,28.5975,168.608,231.385]]},
  {"name":"eastwood","key":"Eastwood","count":5,"anchors":[[200,-173.066,233.0919,0.473425],[201,-62.604187,234.34791,173.74081],[202,70.4836,234.3379,24.662]]},
  {"name":"Iberian","key":"Battery","count":5,"anchors":[[200,631.53,75.3772,196.612],[201,708.55,75.0457,97.0605],[202,776.054,82.1937,156.189]]},
  {"name":"Metro","key":"Aftermath","count":3,"anchors":[[200,-117.915423,220.74890004,-2.215008],[201,23.50988,220.7705675,5.744156],[202,149.19833,214.4634844,3.826657]]},
  {"name":"Paradise","key":"Paradise","count":5,"anchors":[[200,-1.6281509,54.940475,290.0548],[201,-249.15775,52.80651,160.06425],[202,-111.671936,45.13394,175.76582]]},
  {"name":"Plaza","key":"Plaza","count":5,"anchors":[[200,45.957279,64.90134724,164.902894],[201,-61.090813,68.0649367,204.319414],[202,26.97435,67.3699218,97.461731]]},
  {"name":"Subsurface","key":"Subsurface","count":5,"anchors":[[200,-201.4094,64.1005,26.9298],[201,-81.9403,65.9698,13.7618],[202,12.9596,65.423,-8.0211]]}
] as const;

type ObjectiveLayout = typeof OBJECTIVE_LAYOUTS[number];
const TEAM_1_ID = 1;
const TEAM_2_ID = 2;
const NEUTRAL_TEAM_ID = 0;
