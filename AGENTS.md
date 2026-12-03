# オート・スカベンジャー (Auto Scavenger)

片付け×自動化の3Dシミュレーション。超巨大なゴミ山に紛れた宝物（妹のおばあちゃんの形見の指輪）を取り戻すとクリア。
その後ゴミ山を爆破して ED（オリジナル曲）を流しながら退勤する。1人用、server.js なし。

## Design principles (owner feedback, 2026-11-29)
- The player decides where every device stands and what it carries where. Never go back to fixed slots or automatic wiring;
  only the auto carrier's "sorted automatically" destination chooses by itself, and that is optional.
- Mountains must look huge next to the player; the mega mountain is the landmark on the horizon.
- A new game opens with the story (five pictures: the sister's ring ends up in a garbage truck) and a fly-over. Keep both skippable.
- Mountains open in three steps and closed ones are not shown at all: 1 mountain at the start; clearing it (<= 5% left) shows 3 more;
  clearing those shows the rest (stage 3), which also brings oil junk, the refinery and the production line.
- The conveyor belt is offered only after the first robo vac. Late game should grow in line complexity (Factorio-like), not just in numbers.
- Drones are autonomous (owner, 2026-11-30): never give them a destination; they find waiting items and machines with room by themselves.
- Junk launchers and sorting hoppers (plain and advanced, plain and long-range) cannot be moved once placed (SPEC `anchored`); they can still be removed.
- Owner's balance (2026-11-30): plain launcher reaches 30 m (about one mountain), the long-range one anything. Used robo vac holds 4,
  super robo vac 48 at twice the speed. No battery. Oil cannot be held by hand; only the refinery makes oil cans; gear = silver block +
  oil can, circuit = copper block + plastic block + oil can, core = gear + circuit. Gears / circuits pay for super jet boots, the big
  vacuum pack, the advanced hopper, the big crane and the long-range launcher.
- Oil is never stocked (owner, 2026-11-30): depots do not take oil cans, spilled / credited oil is lost, the furnace yields no oil.
  Surplus oil goes to the oil disposal plant (`disposer`: oil cans only, never oil junk; holds 10, one per 0.1 s, drone tier last).
  Up to 10 refineries.
  Assemblers also make molotovs from 2 oil cans; depots stock them in slot 6; R (or the 🔥 touch button) throws one at the nearest
  open mountain within 14 m and blows 30 items away (`throwMolotov`, a small blast without materials).
- Robo vacs move on to the nearest open mountain by themselves when theirs runs out of what they collect.
- Throughput targets (owner, 2026-11-30), measured with one device over about 20 m: crane about 184 items/min; a launcher fed by a
  crane must keep up (volleys: `batch` 4, long-range 6, every 0.6 s); one drone about twice a crane (vcap 24, `load` 0.025 s per item;
  speed was 20 m/s, now 40 m/s after the GitHub import). Plain belts run at 0.875 m/s (about 70 items/min); the high-speed belt about 700.
- A clogged hopper shows a big pulsing red sign "油でつまった！油抽出機で吸い出そう！" (`.label.alarm`, kept inside the screen) and
  a one-time toast when it clogs.
- Prefer more kinds of devices and visible spectacle (belts, cranes, flying junk, blasts) over menus and numbers.

## Changes made outside Palcade (imported from GitHub `imy2929/TrashAUTO` main, 2026-11-30)
The owner develops this game in two places. Commits a62fdf7, 313b88c, 84d0af4 and c01c1af were written elsewhere and
imported as they are. When GitHub is ahead of the project, import it and record what changed here.
- High-speed belt `belt2`: basic materials only (`BELT2_COST`), opens after the first advanced hopper. Speed 8.75 m/s, about 700 items/min,
  10x the plain belt and the fastest transport. Use `isBelt` / `isBeltId` from data.js for kind checks.
- Drones now need circuits and open with the assembler (stage 3); speed 40 m/s (twice the earlier 20) and they pick the farthest job first.
- Automatic routing: the auto carrier goes to the nearest valid consumer; drones take the farthest pickup/delivery first (the disposer last);
  psychokinesis and super robo vacs on "auto" deliver in the order press / refinery -> decomposer / furnace -> hopper -> dealer (`importantTier`).
- Loops (`sim.loop`, chosen on the title after clearing: `btn-loop2` / `btn-loop3`, highest cleared loop in save key `clearedLoop`):
  mountains hold 10^(loop-1) times the items (`actualMult`) and the display shows 100^(loop-1) (`displayMult`).
  Loop 2+ shortens the story to 3 pages.
- Loop 2+: the mysterious old man's shop (`MYSTIC_POS`) unlocks psychokinesis (呪力). Processing junk drops 想い (about 10%) and 愛 (about 0.1%,
  pity at 1200, +5 per cleared mountain). [N] opens the upgrade panel (`PSI.upgrades`: duration, power, range up to unlimited, infinite speed,
  curse-infusion of machines, overdrive, auto-psychokinesis, Explosion, tank). Holding the action button near a mountain pulls junk by
  psychokinesis (energy gauge, recharges; about twice a crane at level 0). Infused machines get 4x efficiency, cranes / launchers 1.5x reach,
  drones / hoppers 2x capacity (`infuseCostOf`).
- Loop 3+: AI robot companion (`AI_BOT_POS`, talk to wake it), part-time workers in five shops (silver, copper, plastic, curse, AI stall),
  [C] opens the allies panel. Workers last 45 s per shift and may be promoted up to Lv 10; Lv 3+ can be robo-ized with robo-medals (made at the
  AI stall) to live forever without promotion. 愛 can be given to raise promotion chances. All tuning is in `MERCHANT`.
  Curse-shop workers at Lv 6+ find blueprints (hyper crane: reach 34 m, 48 per grab; hyper launcher: unlimited range, 16 every 0.35 s;
  Explosion magic [X], 3200 items, 12 s cooldown; autonomous heavy tank, up to 3) and research points (`RESEARCH`: +2 build cap,
  +15% performance, +8% range, +15% psychokinesis per level, up to Lv 15).
- Title cheat code (owner request, 2026-11-30): ↑↓↑↓←→ A B on the title screen shows the loop 2 / loop 3 start buttons and a
  `#cheat-banner` (`cheatKey` in main.js). It is never saved; clearing a loop still records `clearedLoop` as before.
- Loop 2 / 3 openings (owner, 2026-11-30): loop 2 = sister's pendant -> 100x junk -> the mysterious old man; loop 3 = sister's yellow
  hair tie -> about 100 million pieces -> "Bzzzt... gagaga" a strange piece of junk is moving (the AI robot). Pictures are crops of the loop 1
  art (`assets/story_l2_1.jpg`, `story_l2_3.jpg`, `story_l3_1.jpg`, `story_l3_3.jpg`; image credits were 0) picked in `showIntro` per loop.
- Workers (owner, 2026-11-30): Lv 1 hire costs 3 of each basic material (was 30). Every non-robo worker shows a shift-time gauge above the
  head (green -> amber -> red, `makeWorkerBar` in world.js; owner 2026-12-01: white rim, dark track, vivid `WBAR_COL`
  #2ee66b / #ffb300 / #ff2d3d, `toneMapped: false` and no fog so it reads on the asphalt and in golden-hour light) and on its chip in the allies panel. Curse-shop workers pop up what each cycle
  made above their heads (`aiGen` event `made` list -> `ui.popMade`); AI-stall workers show a medal ringed by a gauge that fills until the
  next medal (`.label.medalring`). Robo-medals are also in the stock list at the top left from loop 3 on (`.medalchip`).
- Worker balance (owner, 2026-11-30): promotion chance at shift end by worker level `MERCHANT.promoteByLv` = Lv 1 30%, -3% per level,
  Lv 9 3% (plus the AI stall's education bonus and 愛, under the Lv 7-9 ceilings). Robo-ization costs 100 medals at any level.
  Stall (dealer) processing speed doubles per shop level (`rateMult` 8, 16, ... 4096 x the base 37.5/min): one Lv 1 worker hauls about
  300/min, a Lv 10 worker about 4,700/min, so the stall stays ahead of its crew (measured with a one-worker sim).
- Worker numbers (owner, 2026-12-01): the shared hiring cap starts at 20 and still reaches 140 when all five shops are Lv 10
  (`baseGlobalCap` 20 + about 2.67 per shop level-up). Haul workers, measured from mountain 1 to the silver stall (13 m):
  Lv 1 about 100 items/min, Lv 2 140, Lv 3 200, Lv 4 250, Lv 5 320, Lv 6 400, Lv 7 560, Lv 8 775, Lv 9 1080, Lv 10 1500
  (owner's anchors, 2026-12-01: Lv 1 100 / Lv 3 200 / Lv 6 400 / Lv 10 1500; for comparison hand 24 bag 168, crane 184, big crane ~360)
  (`workerBatch` / `workerGrab` / `workerSpeed`).
- Shopkeeper building (owner, 2026-12-01): when a shopkeeper builds (`runCopperSkill`) or moves (`runSilverSkill`) a crane, it always gets
  a partner to drop into (`ensureCranePartner`): an existing carrier / auto carrier / drone pad / launcher in reach, or a new drone pad,
  launcher or carrier built beside it (launchers and carriers must be wireable). If no partner is possible the new crane is removed again
  (full refund). Never let shopkeepers leave a crane without a destination.
- Load spreading (owner, 2026-12-01): every automatic destination choice prefers the target the fewest other devices already send to
  (`feederCounts` in sim.js; belts do not count): `autoWireDevice` sorts by tier, then that count, then distance; `cranePartner` by count,
  then distance; `ensureCranePartner` uses an existing partner only when nobody feeds it yet, else builds a new one, and shares only as a
  last resort. The player's own wiring is never changed.
- AI robot growth (owner, 2026-12-01): every robo-medal made at the AI stall (workers and the Lv 4+ shopkeeper) adds 1% to the AI robot's
  carrying capacity, move speed and pick / hand-over speed (`MERCHANT.aiBotPerMedal`, `aiBotBoost`). It counts medals earned
  (`sim.medalsEarned`, save key `me`), so spending medals on robo-ization does not weaken it. Its label shows "🏅 +N%".
- Factory floor growth (owner, 2026-12-01): each research level widens the floor 2 m east and 2 m west (`RESEARCH.floorStep`,
  `floorRect(sim)` in sim.js for placement, `setFloor` in world.js rebuilds the floor mesh): 60 m -> 120 m wide at research Lv 15.
- Ending numbers (owner, 2026-12-01): the cleared-junk count in the credits (`credits_3`) and on the result screen uses `fmtBig` (ui.js):
  ja 3万4567 / 2億6000万 / 8兆5000億 (two units), en 1.23 million / 260 million / 8.5 trillion; plain numbers below 10,000 (ja) / 1 million (en).
  The SDK rejects empty translations, so `result_unit` is ' 個' / ' items'.
- Ending order (owner, 2026-12-02): every loop's credits end with "Thank you for playing!" (`credits_11`), which stays alone on screen for
  `THANKS_LINGER` (9 s of game time); then the `#likepop` popup (z-index 46, red ♥) asks "TOPページからいいねをお願いします。励みになります！"
  (`like_ask`); its OK button runs `finishEnding` and opens the result screen with two choices: the next loop (`#btn-next-loop`) or
  back to the title (`#btn-again`, `backToTitle` in main.js: fresh yard, loop buttons for every cleared loop). The skip button jumps to the popup.
  The popup shows once per ending (`showLikePop`, `ending.likeShown`).
- Rankings per loop (owner, 2026-12-02): Palcade has ONE scoreboard per game (`scores.submit/top` take only `order`), so it holds loop 1 times only
  (heading "最短退勤ランキング（1周目）"). Loops 2+ keep the player's own best time per loop in save key `bestTimes` ({ "2": sec, "3": sec }) and the
  result screen shows "自己ベスト（N周目）" with "記録更新！" on a new best. Never submit loop 2+ times to `scores` (it would mix into the loop 1 ranking).
- 愛 is used up by a promotion (owner, 2026-12-01): `promoteWorker` resets `loveBoost` to 0, so the next chance is the new level's base rate.
- Save format is now `v: 5` (adds `loop` and the loop 2/3 state). `tools/simtest.mjs --units` has 150 checks.
- Audio: synthesized jingles (`synth`, e.g. the item-get flourish) go through the SFX bus.

## Art direction
- Style line: chunky toy-diorama low poly, hand-painted flat colours with soft gradients, rounded bevels, warm golden-hour rim light, miniature junkyard
- Palette: #22303a asphalt teal-black, #f2a541 sunset amber, #f4ead2 cream, #c3ccd6 silver, #c8703a copper, #35b8ac plastic teal, #e5484d alarm red, #ffd166 highlight gold
- Material colour code (rules, never break): 銀 = cool grey #c3ccd6, 銅 = orange-brown #c8703a, プラスチック = teal #35b8ac
- Camera: isometric-style follow camera, about 52° down, damped, wheel / pinch zoom
- Light and mood: the workday moves from morning to golden hour as mountains are cleared; long soft shadows, warm haze
- Type: "Dela Gothic One" titles, "M PLUS Rounded 1c" body (Google Fonts, both have Japanese glyphs)
- Sound: 80s city-pop / synth-funk around 112 BPM; chunky plastic and metal clacks, soft rounded SFX, no harsh highs
- Junk items in the piles are deliberate procedural low-poly shapes (small repeated details, thousands of instances);
  characters, machines, stalls and set dressing are generated models finished in Blender (tools/finish_glb.py).

## Layout
- `index.html`, `css/style.css`
- `js/sim.js`: pure simulation (no three.js, also runs in node: `node tools/simtest.mjs`)
- `js/data.js`: constants, costs (`BUILDS`), device specs (`SPEC`), item types, world layout
- `js/i18n.js`: complete ja / en dictionaries (palcade.i18n.create)
- `js/world.js`: three.js scene, piles, device views, ghost / links, effects
- `js/ui.js`: HUD, build menu, device card, manage panel, story / pause / result; `js/audio.js`: Web Audio mixer
- `js/main.js`: boot, Palcade SDK, input, placing and wiring tools, opening, loop, save, ending
- `assets/` models, images, `assets/icons/` build-menu pictures, `assets/story1-5.jpg` opening pictures; `audio/` music and SFX
- `reference/` concept images and `tools/` Blender finishing and test scripts (not loaded by the game)

## World
- The camera looks north (-z). Factory floor (decomposers and furnaces only go here) in the south, the three dealer stalls north of it
  facing south with their hand-over rings beside them, the ten mountains north of the stalls, the mega mountain farthest north.
- A pile is a textured mound with junk instances on its surface. Its radius follows sqrt(remaining / n), so the cover stays even.

## Rules of the game (keep in sync with js/data.js and js/sim.js)
- Items contain 銀/銅/プラ in different amounts. A dealer extracts only their own material at 50%; processed materials go straight to stock.
  Decomposers (per material) extract their material at 100%. The omni furnace extracts everything.
- Devices are placed freely (build menu -> click the ground), can be moved for free (except anchored launchers and hoppers) and removed for a full refund.
- "Inlets" take junk in: dealers, decomposers, furnaces, carrier / drone pads, belt starts, hoppers, launchers. The player hands junk
  over by standing in an inlet's zone.
- Every mover has a destination (`to`) and a material filter chosen by the player. What an inlet accepts (`acc`) follows from the chain
  behind it (`refreshAccepts`), so junk never enters a route that cannot process it; junk left without a route is sold at dealer rate.
  - Carrier / auto carrier: pad -> destination. The auto carrier may also be set to sort every item by itself.
  - Drone (`stepDrone`, `to` is always AUTO): picks up from drone pads, hoppers and machine outputs (`obuf`) and delivers to consumers
    (dealers, decomposers, refinery, furnace, machines, depots) that take the item and have room, reserving room with `inc`. Machines without a
    destination keep their output for drones (`waitPickup`). Its filter only limits junk materials.
  - Belt: start -> end, wired by position (start on a hopper pulls from it; end on an inlet delivers to it). Priced by length.
  - Sorting hopper: takes anything; belts that start on it pull out the materials of their filter. A plain hopper also swallows oil but
    belts and drones cannot take oil out of it; 12 oil junk clog it (`clogged`, takes nothing). An oil extractor within 4.5 m (`d.src`)
    pulls the oil out into its own buffer; belts start on it (or drones pick it up). The advanced hopper (`hopper2`) passes oil on normally.
  - Crane: stands within reach (11 m; big crane 22 m, 20 per grab) of a mountain and of its destination. Junk launcher: 8-30 m;
    long-range launcher: unlimited. Use `isCrane` / `isCannon` / `isHopper` from data.js for kind checks.
  - Robo vac: one mountain, filter, destination; moves on by itself when the mountain runs out (`retarget`). Omni vac: bigger, same behaviour.
  - Blasting drum: removes 160 items of a mountain without giving materials. Jet boots, vacuum and turbo are upgrades.
- Stages (`sim.stage`): 1 = mountain 1 only; 2 = mountains 2-4 (grp 1); 3 = mountains 5-10 (grp 2). Locked mountains are invisible, have no
  collision and block building on their footprint (`why_locked`). Clearing a mountain pays a bonus.
- Stock `sim.mats` has 8 slots: silver, copper, plastic, oil (always 0; #c9a227 amber is still the oil colour), then goods (gear, circuit, molotov, core). Item categories (`NC`=12): 0-3 junk by main
  material, 4-7 goods, 8-11 blocks. `acc` of every inlet is per category; the player and collectors only pick oil junk once something accepts it.
- Production line (stage 3, floor only): Press (4 junk -> silver, plastic or copper block; recipe order [0, 2, 1] keeps old saves), Refinery (`decL`, a machine: oil junk -> oil can; model recoloured
  amber), Assembler (gear / circuit / core / molotov), Depot (goods -> stock), Oil disposal plant (anywhere, not only on the floor). Presses and assemblers hand results to their destination
  (`to`) within 18 m. Goods pay for omni vac, furnace and turbo (`BUILDS` costs 4-7). A belt that mixes items can deadlock a machine: that is intended.
- The treasure is deep in mountain 10. Picked by hand / vacuum: found at once. Picked by a machine: a dealer notices and brings it
  (also after 30 s in transit, so it cannot get lost).

## Notes for later work
- `node tools/simtest.mjs --units` checks belts, hoppers, launchers, drones, blasting, save / load, the unlock stages, oil, drones, anchored devices, robo vac moves and the production line;
  without flags a bot plays the whole game, now with a drone-served line (2 presses, 2 refineries, 2 assemblers, depot) and super robo vacs
  and up to 3 disposal plants (about 50 min; `--lazy`, never rearranging, about 64 min). `--late` logs the late-game devices. Run both after changing rules or costs.
- Models: sources are Palcade assets; finished with `blender -b --python tools/finish_glb.py -- in.glb out.glb` (AO + convex edge bake into base colour,
  1K JPEG textures, double sided; `--rigged` keeps skeleton and clips and only resizes textures). `MODELS` in js/world.js turns each
  model with `yaw` so its front faces +Z (crane 0, launcher PI, most Tripo props -PI/2, carrier PI/2).
- Piles are one InstancedMesh per mountain and item type (culled per mountain, fewer instances when far); removed items are zero-scaled;
  `layout(M)` lays the remaining ones out again when the pile has shrunk by more than about 1.4%.
- Reservations for items on their way are per category (`incC`, `reserve` / `unreserve` in sim.js). Never go back to one shared
  counter: it let one input block the others and stopped circuits (three inputs) from being made.
- Save format `v: 5` (8 stock slots, upgrades bt2 / pk2, loop and loop-2/3 state, devices with positions, filters, recipes and destinations by index). Older saves are ignored.
- The oil extractor and the disposal plant have no models of their own (generation credits were 0): tinted press / furnace (`VARIANT` in world.js);
  big crane, long-range launcher and advanced hopper are tinted, scaled copies too.
- Overlays: `#confirm` (start over?) must stay above `#title` (z-index 30) and the pause menu; it has z-index 45.
- When the save format version changes, bump both `toSave` (`v`) in sim.js and the check in main.js (`data.v === ...`).
- Audio: master gain 1.9 into a limiter (Palcade measured the mix about 6 dB under -24 LUFS).
- `window.__game` test hooks exist only on 127.0.0.1 / localhost (preview harness). Key presses reach the game only after a real click in its frame.
- Ending: red button (east of the stalls) -> ten blasts -> walk west along z = 17.2 with credits -> result (scores.submit time, order asc; save removed; gameservice.finish).
- The ED song (audio/ending.mp3) is an original track; do not replace it with an existing song.
