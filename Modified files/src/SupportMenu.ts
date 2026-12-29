// ============================================================
// SupportMenu.ts : 分隊支援のメニューと照準、要請の操作
// ============================================================

function slClear(name: string) {
  if (!name) return;
  try {
    if (mod.HasUIWidgetWithName(name)) {
      const w = mod.FindUIWidgetWithName(name);
      try {
        mod.SetUIWidgetVisible(w, false);
      } catch {}
      mod.DeleteUIWidget(w);
    }
    slTrash.delete(name);
  } catch {
    slTrash.add(name);
  }
}

function slFree(id: number, p: mod.Player) {
  try {
    if (mod.IsPlayerValid(p)) mod.EnableUIInputMode(false, p);
    slUnlock.delete(id);
  } catch {
    slUnlock.set(id, p);
  }
}

function slClose(o: SLState) {
  if (o.menu) {
    const name = o.menu;
    o.menu = "";
    slFree(o.id, o.p);
    slClear(name);
  }
}

function slHide(o: SLState) {
  if (o.dot) {
    slClear(o.dot + "_ready");
    slClear(o.dot);
    o.dot = "";
    o.flash = -1;
  }
}

function slCancel(o: SLState) {
  o.quote = undefined;
  slClose(o);
  slHide(o);
  o.pick = -1;
}

function slFundsLabel(balance: number) {
  return mod.Message(mod.stringkeys.sr_trial, balance);
}

function slPriceLabel(c: number, balance: number) {
  if (slProhibited(c)) return mod.Message(mod.stringkeys[slOptions[c]]);
  const cost = slPrices[c],
    short = cost - balance;
  return short > 0
    ? mod.Message(mod.stringkeys[slOptions[c] + "_short"], cost, short)
    : mod.Message(mod.stringkeys[slOptions[c] + "_cost"], cost);
}

function slRefreshMenu(o: SLState) {
  const balance = squadScores.balance(o.q);
  if (!o.menu || o.shown === balance) return;
  mod.SetUITextLabel(find(o.menu + "_test"), slFundsLabel(balance));
  for (const c of slOptions.keys()) {
    const ok = squadScores.canPay(o.q, c),
      w = find(o.menu + "_text" + c);
    mod.SetUIButtonEnabled(find(o.menu + "_" + c), ok);
    mod.SetUITextLabel(w, slPriceLabel(c, balance));
    mod.SetUITextColor(w, ok ? slVec(0.93, 0.97, 1) : slVec(1, 0.68, 0.49));
  }
  o.shown = balance;
}

function slMenu(o: SLState) {
  const p = o.p,
    name = "SRMenu_" + o.id + "_" + ++slSeq,
    a = mod.UIAnchor,
    d = mod.UIDepth.AboveGameUI;
  const dark = slVec(0.025, 0.06, 0.09),
    light = slVec(0.93, 0.97, 1),
    accent = slVec(0.3, 0.82, 0.91);
  o.menu = name;
  o.until = slNow() + 30;
  o.shown = undefined;
  try {
    mod.AddUIContainer(
      name,
      slVec(0, 0),
      slVec(520, 98 + 52 * slMenuOrder.length),
      a.Center,
      mod.GetUIRoot(),
      true,
      0,
      dark,
      0.96,
      mod.UIBgFill.Solid,
      d,
      p
    );
    const root = mod.FindUIWidgetWithName(name);
    const label = (
      suffix: string,
      value: mod.Message,
      y: number,
      height: number,
      size: number,
      color: mod.Vector,
      x = 0,
      width = 494
    ) => {
      mod.AddUIText(
        name + suffix,
        slVec(x, y),
        slVec(width, height),
        a.TopCenter,
        root,
        true,
        0,
        dark,
        0,
        mod.UIBgFill.None,
        value,
        size,
        color,
        1,
        a.Center,
        d,
        p
      );
    };
    label("_title", mod.Message(mod.stringkeys.sr_title), 10, 38, 24, light);
    const balance = squadScores.balance(o.q);
    label("_test", slFundsLabel(balance), 49, 28, 17, accent);
    for (const [row, i] of slMenuOrder.entries()) {
      const banned = slProhibited(i),
        b = name + "_" + i,
        y = 86 + 52 * row;
      mod.AddUIButton(
        b,
        slVec(banned ? -70 : 0, y),
        slVec(banned ? 340 : 480, 44),
        a.TopCenter,
        root,
        true,
        0,
        dark,
        0.8,
        mod.UIBgFill.Solid,
        true,
        light,
        i === slCancelId ? 0.06 : 0.14,
        dark,
        0.6,
        accent,
        0.35,
        accent,
        0.45,
        accent,
        0.6,
        d,
        p
      );
      mod.EnableUIButtonEvent(mod.FindUIWidgetWithName(b), mod.UIButtonEvent.ButtonUp, true);
      label(
        "_text" + i,
        i === slCancelId ? mod.Message(mod.stringkeys.sr_cancel) : slPriceLabel(i, balance),
        y,
        44,
        19,
        i === slCancelId ? accent : light,
        banned ? -70 : 0,
        banned ? 340 : 494
      );
      if (banned) label("_ban" + i, mod.Message(mod.stringkeys.sr_prohibited), y, 44, 22, slVec(1, 0.18, 0.18), 170, 140);
    }
    slRefreshMenu(o);
    mod.EnableUIInputMode(true, p);
    slLog("open", { q: o.q, balance, prices: slPrices });
  } catch {
    slCancel(o);
    slLog("menu_error", { q: o.q });
  }
}

function slDot(o: SLState, t: number) {
  if (o.pick < 0 || o.menu || t < o.ready || slBusy.has(o.q) || slReserved.has(o.q) || slBlocked(o.id, t)) {
    slHide(o);
    return;
  }
  if (!o.dot) {
    const name = "SRAim_" + o.id + "_" + ++slSeq,
      a = mod.UIAnchor,
      d = mod.UIDepth.AboveGameUI;
    o.dot = name;
    mod.AddUIContainer(
      name,
      slVec(0, 0),
      slVec(9, 9),
      a.Center,
      mod.GetUIRoot(),
      true,
      0,
      slVec(0, 0),
      1,
      mod.UIBgFill.Solid,
      d,
      o.p
    );
    const root = mod.FindUIWidgetWithName(name);
    mod.AddUIContainer(
      name + "_dot",
      slVec(0, 0),
      slVec(3, 3),
      a.Center,
      root,
      true,
      0,
      slVec(1, 1, 1),
      1,
      mod.UIBgFill.Solid,
      d,
      o.p
    );
    mod.AddUIText(
      name + "_ready",
      slVec(0, 64),
      slVec(392, 34),
      a.Center,
      mod.GetUIRoot(),
      true,
      0,
      slVec(0, 0),
      0.72,
      mod.UIBgFill.Solid,
      mod.Message(mod.stringkeys[slReadyStrings[o.pick]]),
      20,
      slVec(1, 0.25, 0.2),
      1,
      a.Center,
      d,
      o.p
    );
  }
  const phase = Math.floor(t * 2) % 2;
  if (phase !== o.flash) {
    mod.SetUITextAlpha(mod.FindUIWidgetWithName(o.dot + "_ready"), phase ? 0.5 : 1);
    o.flash = phase;
  }
}

function slRefreshScore(q: string) {
  for (const [id, key] of squadScores.members)
    try {
      if (key !== q || squadScores.squadDeparted.has(id)) continue;
      const p = squadScores.squadOwners.get(id);
      if (!p || !mod.IsPlayerValid(p) || squadScores.sqWho(p, id) !== 0) continue;
      const probe: SQProbe = { s: "", a: "-" },
        live = squadScores.readKey(p, probe);
      squadScores.displaySquadScore(p, id, {
        q: live ?? null,
        v: live ? (squadScores.wallet(live)?.points ?? 0) : null,
        s: probe.s,
        a: probe.a,
        valid: probe.valid,
        ui: "init"
      });
    } catch {
      squadScores.recordUiError();
    }
}

type SLKit = {
  p: mod.Player;
  life: ScoreLife;
  dead: boolean;
  revived?: boolean;
  attempted?: boolean;
  confirmed?: boolean;
  tries?: number;
};

const slKits = new Map<number, SLKit>();

function slOwnsDevice(p: mod.Player) {
  return mod.HasEquipment(p, mod.Gadgets.Misc_PortalGadget) === true;
}

function slHolding(p: mod.Player) {
  return slOwnsDevice(p) && mod.IsInventorySlotActive(p, mod.InventorySlots.GadgetTwo) === true;
}

function slGrant(o: SLState) {
  const p = o.p,
    g = mod.Gadgets.Misc_PortalGadget;
  let kit = slKits.get(o.id);
  if (!kit || kit.life !== o.life) {
    kit = { p, life: o.life, dead: false };
    slKits.set(o.id, kit);
  }
  if (kit.dead || kit.confirmed || (kit.tries ?? 0) >= 4 || !slAuth(o, p, false)) return;
  if (!o.inv) invSample(o, slNow(), "start");
  kit.tries = (kit.tries ?? 0) + 1;
  let have = mod.HasEquipment(p, g);
  if (have === false && !kit.attempted) {
    kit.attempted = true;
    mod.AddEquipment(p, g, mod.InventorySlots.GadgetTwo);
    have = mod.HasEquipment(p, g);
    invSample(o, slNow(), "grant");
  }
  if (have === true) {
    kit.confirmed = true;
    slLog(kit.attempted ? "grant" : "preexisting", { q: o.q, have: true });
  } else if (kit.tries === 4) slLog("unconfirmed", { q: o.q, attempted: kit.attempted === true });
}

function slRevived(p: mod.Player, life: ScoreLife) {
  try {
    if (!squadScores.live || !life.death || life.held || life.ticketAI || !mod.IsPlayerValid(p)) return;
    const id = mod.GetObjId(p),
      kit = slKits.get(id),
      owner = squadScores.squadOwners.get(id);
    if (
      !kit?.dead ||
      kit.life !== life ||
      !slSame(kit.p, p) ||
      squadScores.squadDeparted.has(id) ||
      !owner ||
      !slSame(owner, p) ||
      squadScores.sqWho(p, id) !== 0
    )
      return;
    kit.revived = true;
  } catch {}
}

function slDeath(p: mod.Player) {
  try {
    artHide(mod.GetObjId(p));
  } catch {}
  try {
    const id = mod.GetObjId(p),
      life = playerScores.life(p);
    if (life && squadScores.sqWho(p, id) === 0) slKits.set(id, { p, life, dead: true });
  } catch {}
  slInterrupt(p, "death");
}

function slDeploy(p: mod.Player) {
  try {
    invBirth.set(mod.GetObjId(p), { p, t: slNow() });
  } catch {}
  try {
    const id = mod.GetObjId(p),
      kit = slKits.get(id);
    if (kit && slSame(kit.p, p)) slKits.delete(id);
  } catch {}
  slInterrupt(p, "deploy");
}

function slPermitted(p: mod.Player, id: number) {
  if (
    !squadScores.live ||
    !mod.IsPlayerValid(p) ||
    squadScores.squadDeparted.has(id) ||
    activeMove(id) ||
    squadScores.sqWho(p, id) !== 0
  )
    return;
  const life = playerScores.life(p),
    priorKit = slKits.get(id);
  if (priorKit?.dead && priorKit.life === life && (!priorKit.revived || !slSame(priorKit.p, p))) return;
  if (
    !life ||
    life.held ||
    life.death ||
    life.spawnOOB ||
    life.ticketAI ||
    mod.GetVariable(mod.ObjectVariable(p, RuntimeSoldierAvailablePlayerVar)) !== true
  )
    return;
  const z = mod.SoldierStateBool;
  if (
    mod.GetSoldierState(p, z.IsAISoldier) !== false ||
    mod.GetSoldierState(p, z.IsAlive) !== true ||
    mod.GetSoldierState(p, z.IsManDown) !== false ||
    mod.GetSoldierState(p, z.IsInVehicle) !== false ||
    mod.IsSquadLeader(p) !== true
  )
    return;
  const q = squadScores.readKey(p, { s: "", a: "-" }),
    side = initialTeam(p);
  if (!q || !side || !q.startsWith(side + "/") || squadScores.members.get(id) !== q) return;
  if (priorKit?.dead && priorKit.life === life) {
    priorKit.dead = false;
    priorKit.revived = false;
  }
  return { life, q, side };
}

function slAuth(o: SLState, p: mod.Player, held = true) {
  if (slOps.get(o.id) !== o || o.epoch !== initialEpoch || !slSame(o.p, p)) return false;
  const a = slPermitted(p, o.id);
  const valid = !!a && a.life === o.life && a.q === o.q && a.side === o.side;
  o.lastAuthorized = valid;
  return valid && (!held || slHolding(p));
}

function slInput(p: mod.Player) {
  const id = mod.GetObjId(p),
    o = slOps.get(id);
  if (!o || !slSame(o.p, p)) return;
  if (!slAuth(o, p)) {
    slEndOp(id, "permission");
    return;
  }
  return o;
}

function slReleaseRay(ray: SLRay) {
  if (slRays.get(ray.op.id) === ray) slRays.delete(ray.op.id);
  if (slReserved.get(ray.op.q) === ray) slReserved.delete(ray.op.q);
}

function slAbandon(ray: SLRay, why: string) {
  slReleaseRay(ray);
  artStale.add(ray.op.id);
  const until = ray.expires + SL_LATE_GRACE;
  slDraining.set(ray.op.id, { p: ray.op.p, until, n: ray.serial });
  slLog(why, { n: ray.serial, until });
}

function slEndOp(id: number, reason: string) {
  const o = slOps.get(id);
  if (!o) return;
  const ray = slRays.get(id);
  if (ray) slAbandon(ray, reason);
  slOps.delete(id);
  slCancel(o);
}

function slInterrupt(p: mod.Player, why: string) {
  if (!slOps.size) return;
  try {
    const id = mod.GetObjId(p),
      o = slOps.get(id);
    if (o && slSame(p, o.p)) slEndOp(id, why);
  } catch {}
}

// Slot history also guards the single retry after a lost device.
type SLInv = {
  i: number;
  start: number;
  last: number;
  beat: number;
  n: number;
  g: number;
  a: string;
  since: number;
  h: number;
  safe: boolean;
  lost: number;
  grant: number;
};

const invBirth = new Map<number, { p: mod.Player; t: number }>();

let invSerial = 0,
  invNext = 0,
  invUntil = 0,
  invFocus: SLState | undefined;

function invReset() {
  invBirth.clear();
  invSerial = invNext = invUntil = 0;
  try { invLogReset(); } catch { /* Optional counters cannot block squad cleanup. */ }
  invFocus = undefined;
}

function invReady(o: SLState, t: number) {
  const b = invBirth.get(o.id);
  return !b || !slSame(o.p, b.p) || t >= b.t + 1;
}

function invSlots(p: mod.Player) {
  const k = mod.InventorySlots,
    a: string[] = [];
  function test(s: mod.InventorySlots, label: string) {
    const active = mod.IsInventorySlotActive(p, s);
    if (active === true) a.push(label);
    else if (active !== false) a.push("?");
  }
  test(k.GadgetTwo, "G2");
  test(k.PrimaryWeapon, "P");
  test(k.SecondaryWeapon, "S");
  if (!a.length) {
    test(k.GadgetOne, "G1");
    test(k.ClassGadget, "C");
    test(k.MeleeWeapon, "M");
    test(k.Throwable, "T");
    test(k.MiscGadget, "X");
    test(k.Callins, "L");
  }
  return a.join("+") || "-";
}

function invSample(o: SLState, t: number, e = "", input = false) {
  try {
    let v = o.inv;
    if (!v) {
      if (e !== "start") return;
      o.inv = v = {
        i: ++invSerial,
        start: t,
        last: t,
        beat: t,
        n: 0,
        g: 0,
        a: "",
        since: t,
        h: -1,
        safe: true,
        lost: -1,
        grant: -1
      };
      if (!invUntil) invUntil = t + 90;
      if (!invFocus && t < invUntil) {
        invFocus = o;
        invNext = t + 0.1;
      }
    }
    if (input) v.safe = false;
    if (e === "grant" || e === "retry") {
      v.g++;
      v.grant = t;
    }
    let a = "?",
      h = -1;
    try {
      a = invSlots(o.p);
    } catch {}
    try {
      const b = mod.HasEquipment(o.p, mod.Gadgets.Misc_PortalGadget);
      h = b === true ? 1 : b === false ? 0 : -1;
    } catch {}
    const was = v.a,
      ms = Math.round((t - v.since) * 1000),
      changed = a !== was || h !== v.h;
    if (a !== "P" || h < 0 || t - v.last > 1.5) v.safe = false;
    if (a !== was) v.since = t;
    v.a = a;
    v.h = h;
    v.last = t;
    v.n++;
    if (h !== 0) v.lost = -1;
    if (!e) e = changed ? "change" : o === invFocus && t - v.beat >= 10 ? "heartbeat" : "";
    if (!e || !invLogAllowed(e, input)) return;
    v.beat = t;
    // Diagnostic snapshot only. Never resolve squad identity from a log sample.
    const ok = o.lastAuthorized === undefined ? -1 : +o.lastAuthorized;
    invRecord(o, v, t, e, was, ms, ok);
  } catch {}
}

function invInput(p: mod.Player, e: string) {
  try {
    const o = slOps.get(mod.GetObjId(p));
    if (o && slSame(o.p, p)) invSample(o, slNow(), e, true);
  } catch {}
}

function invFast(t: number) {
  const o = invFocus;
  if (t > invUntil) {
    invFocus = undefined;
    return;
  }
  if (!o || t < invNext || !Number.isFinite(t)) return;
  invNext = t + 0.1;
  if (slOps.get(o.id) !== o || !o.inv || o.inv.n > 1050) {
    invFocus = undefined;
    return;
  }
  invSample(o, t);
}

function invPoll(o: SLState, kit: SLKit, t: number) {
  try {
    if (!o.inv) invSample(o, t, "start");
    else invSample(o, t);
    const v = o.inv;
    if (
      !v ||
      !kit.attempted ||
      !kit.confirmed ||
      kit.dead ||
      kit.life !== o.life ||
      !v.safe ||
      v.g !== 1 ||
      v.h !== 0 ||
      t - v.grant > 3.25 ||
      t - v.grant < 0.5 ||
      o.menu ||
      o.pick >= 0 ||
      o.aim ||
      o.fire ||
      slRays.has(o.id) ||
      slUnlock.has(o.id)
    )
      return;
    if (v.lost < 0) {
      v.lost = t;
      return;
    }
    if (
      t - v.lost < 0.75 ||
      !slAuth(o, o.p, false) ||
      invSlots(o.p) !== "P" ||
      mod.HasEquipment(o.p, mod.Gadgets.Misc_PortalGadget) !== false
    )
      return;
    v.safe = false;
    try {
      mod.AddEquipment(o.p, mod.Gadgets.Misc_PortalGadget, mod.InventorySlots.GadgetTwo);
    } finally {
      invSample(o, t, "retry");
    }
  } catch {}
}

function slCommit(ray: SLRay, xyz: number[], t: number) {
  const o = ray.op,
    q = o.q,
    n = ray.serial,
    c = ray.choice,
    cost = slPrices[c],
    wallet = ray.wallet;
  if (
    !slAuth(o, o.p) ||
    slBusy.has(q) ||
    slReserved.has(q) ||
    squadScores.wallet(q) !== wallet ||
    !squadScores.canPay(q, c) ||
    (c === SL_APC && apcCount(o.side) >= APC.perTeam)
  ) {
    slLog("failed", { q, n, c, cost, balance: squadScores.balance(q), stage: "accept" });
    return false;
  }
  const delay = [ART.delay, SM_DELAY, SUPPLY.delay, APC.delay, JB2.delay][c];
  const req: SLRequest = {
    cost,
    serial: n,
    choice: c,
    q,
    side: o.side,
    epoch: o.epoch,
    due: t + delay,
    seconds: delay,
    point: xyz
  };
  if (c === 0) req.art = artBegin(xyz, t);
  if (slSmoke(c)) req.sm = smBegin(o, wallet, xyz, t);
  if (c >= SL_SUPPLY) req.drop = dropBegin(o, ray, xyz, t);
  const at = xyz.map((x) => Math.round(x * 100) / 100),
    ledger = squadScores.sqBucket(q),
    before = wallet.points,
    after = before - cost;
  let charged = false;
  try {
    if (cost > 0) {
      squadScores.debit(wallet, ledger, cost);
      charged = true;
    }
    slBusy.set(q, req);
    slAccepted.add(req);
    if (slBusy.get(q) !== req || !slAccepted.has(req)) throw Error("unregistered");
  } catch {
    if (charged) {
      squadScores.refund(wallet, ledger, cost, before);
    }
    if (slBusy.get(q) === req) slBusy.delete(q);
    slAccepted.delete(req);
    slLog(charged ? "refund" : "failed", { q, n, c, cost, before, after: wallet.points, stage: "register" });
    return false;
  }
  slLog("accepted", { q, n, c, variant: slNames[c], team: req.side, at, cost, before, after, due: req.due });
  smAccepted(req, ray);
  if (req.art) artAlertStart(req);
  if (req.drop) dropAccepted(req);
  return true;
}

function slStartRay(o: SLState, t: number) {
  const p = o.p,
    eye = mod.GetSoldierState(p, mod.SoldierStateVector.EyePosition);
  const aim = mod.Normalize(mod.GetSoldierState(p, mod.SoldierStateVector.GetFacingDirection));
  const start = mod.Add(eye, aim),
    end = mod.Add(start, mod.Multiply(aim, 2000));
  if (![...slXYZ(start), ...slXYZ(end)].every(Number.isFinite)) return;
  const wallet = squadScores.wallet(o.q);
  if (!wallet || o.quote !== wallet || !squadScores.canPay(o.q, o.pick)) {
    slLog("failed", {
      q: o.q,
      c: o.pick,
      stage: "fire",
      balance: squadScores.balance(o.q),
      cost: slPrices[o.pick]
    });
    slCancel(o);
    slNotice(p, "sr_failed");
    return;
  }
  const ray: SLRay = {
    wallet,
    op: o,
    serial: ++slSeq,
    choice: o.pick,
    expires: t + SL_RAY_TIMEOUT,
    start,
    aim
  };
  smBefore(ray, eye);
  slCancel(o);
  slRays.set(o.id, ray);
  slReserved.set(o.q, ray);
  slLog("ray", { q: o.q, n: ray.serial, c: ray.choice });
  try {
    mod.RayCast(p, start, end);
  } catch {
    if (slRays.get(o.id) === ray) {
      slReleaseRay(ray);
      slLog("ray_error", { n: ray.serial });
      slNotice(p, "sr_miss");
    }
  }
}

function slRayReply(p: mod.Player, point?: mod.Vector) {
  if (!slDraining.size && !slRays.size) return false;
  try {
    const id = mod.GetObjId(p),
      late = slDraining.get(id);
    if (late && slSame(late.p, p)) {
      slDraining.delete(id);
      slLog("late", { id, n: late.n });
      return true;
    }
    const ray = slRays.get(id);
    if (!ray || !slSame(ray.op.p, p)) return false;
    const o = ray.op,
      q = o.q,
      t = slNow();
    const reserved = slReserved.get(q) === ray;
    if (!reserved || !Number.isFinite(t) || t >= ray.expires || !slAuth(o, p) || slBusy.has(q)) {
      slReleaseRay(ray);
      slLog("stale", { n: ray.serial });
      return true;
    }
    if (!point) {
      slReleaseRay(ray);
      slNotice(p, "sr_miss");
      slLog("miss", { n: ray.serial });
      return true;
    }
    const xyz = slXYZ(point),
      from = slXYZ(ray.start),
      axis = slXYZ(ray.aim);
    const diff = xyz.map((v, i) => v - from[i]),
      along = diff[0] * axis[0] + diff[1] * axis[1] + diff[2] * axis[2];
    if (
      !xyz.every(Number.isFinite) ||
      !Number.isFinite(along) ||
      along < -0.05 ||
      along > 2000.5 ||
      diff.some((v, i) => Math.abs(v - axis[i] * along) > 0.5)
    ) {
      slLog("bad_point", { n: ray.serial });
      return true;
    }
    slReleaseRay(ray);
    if (!slCommit(ray, xyz, t)) slNotice(p, "sr_failed");
    else slRefreshScore(q);
    return true;
  } catch {
    slLog("reply_error", {});
    return false;
  }
}

function slAimStart(p: mod.Player) {
  let o: SLState | undefined;
  try {
    o = slInput(p);
    if (!o || o.aim) return;
    o.aim = true;
    if (o.menu) {
      slCancel(o);
      slLog("cancel", { q: o.q });
      return;
    }
    if (slBlocked(o.id, slNow())) {
      slNotice(p, "sr_expired");
      return;
    }
    if (slUnlock.has(o.id) || slBusy.has(o.q) || slReserved.has(o.q)) return;
    slCancel(o);
    slMenu(o);
  } catch {
    if (o) slCancel(o);
  }
}

function slStop(p: mod.Player, aim: boolean) {
  try {
    const o = slOps.get(mod.GetObjId(p));
    if (!o || !slSame(p, o.p)) return;
    if (aim) o.aim = false;
    else o.fire = false;
  } catch {}
}

function slButton(p: mod.Player, b: mod.UIWidget, e: mod.UIButtonEvent) {
  let o: SLState | undefined;
  try {
    if (!mod.Equals(e, mod.UIButtonEvent.ButtonUp)) return;
    o = slInput(p);
    if (!o?.menu) return;
    const name = mod.GetUIWidgetName(b);
    let choice = -1;
    for (const i of slMenuOrder) if (name === o.menu + "_" + i) choice = i;
    if (choice < 0) return;
    const t = slNow();
    if (choice < slCancelId && Number.isFinite(t) && t < o.until && !squadScores.canPay(o.q, choice)) {
      slLog("short", {
        q: o.q,
        c: choice,
        stage: "select",
        balance: squadScores.balance(o.q),
        cost: slPrices[choice]
      });
      slRefreshMenu(o);
      return;
    }
    slCancel(o);
    if (choice === SL_APC && apcCount(o.side) >= APC.perTeam) {
      slNotice(p, "sr_apc_limit");
      return;
    }
    if (
      choice === slCancelId ||
      !Number.isFinite(t) ||
      t >= o.until ||
      slUnlock.has(o.id) ||
      slReserved.has(o.q) ||
      slBusy.has(o.q)
    ) {
      slLog("cancel", { q: o.q });
      return;
    }
    o.quote = squadScores.wallet(o.q, REQUEST12_FREE && slPrices[choice] === 0);
    o.pick = choice;
    o.ready = t + 0.5;
    slLog("select", { q: o.q, c: choice, cost: slPrices[choice], balance: squadScores.balance(o.q) });
    slNotice(p, "sr_selected");
  } catch {
    if (o) slCancel(o);
  }
}

function slFireStart(p: mod.Player) {
  let o: SLState | undefined;
  try {
    o = slInput(p);
    if (!o || o.fire) return;
    o.fire = true;
    if (o.menu || o.pick < 0) return;
    const t = slNow();
    if (
      !Number.isFinite(t) ||
      t < o.ready ||
      !o.dot ||
      slUnlock.has(o.id) ||
      slBlocked(o.id, t) ||
      slReserved.has(o.q) ||
      slBusy.has(o.q)
    )
      return;
    slStartRay(o, t);
  } catch {
    if (o) slCancel(o);
  }
}

let invRows = 0, invEdges = 0, invEvents = 0;

function invLogReset() {
  invRows = invEdges = invEvents = 0;
}

function invLogAllowed(e: string, input: boolean) {
  if (input) return ++invEvents <= 16;
  if (e === "change") return ++invEdges <= 32;
  return ++invRows <= 36 || e === "retry";
}

function invRecord(o: SLState, v: SLInv, t: number, e: string, was: string, ms: number, ok: number) {
  try {
    const { a, h } = v;
    console.log(
      "[SQINV] " +
        JSON.stringify({
          r: tickets.b20Round,
          t: Math.round(t * 100) / 100,
          i: v.i,
          q: o.q,
          e,
          a,
          was,
          ms,
          h,
          ok,
          m: +!!o.menu,
          u: +slUnlock.has(o.id),
          n: v.n,
          g: v.g
        })
    );
  } catch {}
}
