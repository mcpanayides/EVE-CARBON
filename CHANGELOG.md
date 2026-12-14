# Changelog

All notable changes to EVE Carbon will be documented here.
Each release's GitHub notes are the matching `## [version]` section below —
the release workflow extracts the section for the tag being published.

## Marking a release critical

Because the release notes ARE this section, adding one line here is what turns
the in-app update prompt red, states the reason, and removes "Skip This
Version". Use it when running the old build actively costs the user something —
data loss, a security fix, a broken sync — not merely for a big release:

```markdown
> **CRITICAL UPDATE** — assets are lost when upgrading from 3.2
```

An invisible form is also accepted, for when the notes should not shout in
markdown but the app still should:

```markdown
<!-- eve-carbon:critical: assets are lost when upgrading from 3.2 -->
```

Whatever follows the marker becomes the reason shown to the user, so write it
for them rather than for the changelog. Only a line STARTING with the marker
counts — prose mentioning a "critical bug" further down does not trip it, which
is deliberate: a flag that fires on most releases stops being read.
See `test/updater_critical.test.js`.

---

## [4.1.6] - Unreleased

### Added
- **EVE Carbon for Intel Macs.** Each release now has two Mac downloads:
  `-arm64.dmg` for Apple Silicon (M1 and later) and `-x64.dmg` for Intel Macs. The
  update prompt picks the right one for your Mac, and sends an Intel Mac to the
  downloads page rather than a build it can't run. Needs macOS 12 or later.
- **EVE Carbon for Linux.** Four downloads, one per kind of system: `.deb` for
  Ubuntu and Debian, `.rpm` for Fedora, `.pacman` for Arch (`sudo pacman -U`), and
  an `.AppImage` that runs on any of them. EVE itself runs under Steam's Proton on
  Linux, and EVE Carbon now finds its chat logs there (Steam installed normally, as
  a Flatpak or as a Snap) for Early Warning and live positions; a Steam library on
  another drive can be set in Settings → Fleet Commander. The AppImage updates
  from the update prompt; the packages open the downloads page to pick from.

---

## [4.1.5] - 2026-12-14

Fewer game-data downloads, a chat log folder setting, and up-to-date foundations.

### Added
- **Choose where EVE's chat logs are.** Early Warning, enemy-fleet tracking and your
  characters' live positions all read EVE's chat logs, which EVE Carbon looks for
  under Documents. If yours are somewhere else, they found nothing. Settings → Fleet
  Commander now takes the folder (the Chatlogs folder, or the EVE or logs folder
  above it), shows how many characters and channels it found, and switches over at
  once. "Use default" goes back to finding it automatically.

### Changed
- **Game data (SDE) no longer downloads on most days you start EVE Carbon.** CCP
  publishes a new build almost every weekday, mostly SKINs and translations, and each
  one cost a 95 MB download and two minutes of building. EVE Carbon now reads CCP's
  list of what changed: new ships, modules, traits, blueprints, balance passes and map
  changes still come in straight away, and the small builds wait up to a week.
  Settings → Database shows when one is waiting, and its Update button still fetches
  it at once.
- **Built on Electron 45** (from 43), with current versions of dotenv and the build
  tools. This clears every open security alert in what EVE Carbon ships.
- **The forum remembers your login.** A forum login that lasted only until EVE
  Carbon closed is now kept for 30 days, the way the forum's own "Remember me" would,
  and that box is ticked for you on the forum's login page. Your user name and
  password are never stored, only the forum's own login cookie, as before.
- **Put your Jabber rooms in your own order.** Drag a room up or down the list (a line
  shows where it will land), or move the selected one with Alt+↑ / Alt+↓. The order is
  kept. Broadcasts stays at the top.
- **Your Jabber password is encrypted.** It was kept as plain text in EVE Carbon's
  settings file; it's now encrypted with your Windows account (your Mac's keychain on
  a Mac), and the first launch of this version encrypts the one already saved. Nothing
  changes for you, and you don't need to type it again.
- **The incursion banner can be minimised.** The arrow at the right of the banner's
  heading folds it down to that one strip, so a long incursion no longer pushes the
  dashboard down. It stays folded until you open it again.
- **View is now the first column of the Jabber ping table,** so re-opening a ping
  is the same click wherever the table is scrolled. Column widths you had set move
  with their columns.

### Fixed
- **Jabber rooms you added disappeared** each time Settings was saved. Saving the
  Jabber login replaced everything stored beside it, and the room list went with it.
  Settings now changes only what it shows. Rooms you had already lost need adding
  once more.
- **A Jabber room could go quiet without saying so** when the chat server dropped
  you from it while staying connected. Every room is now checked once a minute and
  rejoined if you've been dropped, as Beehive already was.
- **Nothing on the Director Ping popup could be clicked.** Join, Dismiss, the close
  ✕, and the Comms and Formup buttons all did nothing: a decorative glow at the back
  of the window made Windows treat the whole popup as its title bar, so a click
  started a window drag instead. The buttons work again, and the popup can still be
  dragged by everything else.

---

## [4.1.4] - 2026-11-22

> **CRITICAL UPDATE** — on some PCs, game-data updates get stuck and leave about
> 650 MB behind every time EVE Carbon starts. This stops it and clears the leftovers.

A hotfix for game-data (SDE) updates that never finished, and a clear-out of what
EVE Carbon left behind between versions.

### Changed
- **A smaller app.** The installer is 134 MB instead of 166 MB, and takes 120 MB less
  once installed. The game data was packed twice, along with files only used to build
  and test EVE Carbon.
- **EVE Carbon clears up after itself.** A minute after it starts, it quietly removes
  installers left by earlier updates (up to 160 MB each, and one kept copy), cached
  answers that have expired, and server tags unused for a month. Characters, fits,
  settings, themes, sounds and backgrounds are never touched.

### Fixed
- **Uninstalling and choosing to wipe everything removed nothing.** It looked in the
  wrong folder. It now does what it says, and "No" is the default button. Whatever you
  answer, uninstalling also removes game data EVE Carbon downloaded, the demo profile
  and its own leftovers. Updating never asks and never touches any of this.
- **A chat log could be missed for up to five minutes** when two were created in the
  same instant, as when several clients log in together: its intel, or that
  character's position, came late.
- **A game-data update that was cut off** could leave a half-written file beside the
  installed one. It is removed at the next start.
- **SDE updates got stuck on "Step 1 of 16" for good** when EVE Carbon was installed
  for all users, in Program Files. Windows doesn't let the app write there, and the
  update waited for ever instead of saying so. This goes back well before 4.1.3.
  Updates now save in your own folder (`%APPDATA%\EVE Carbon\sde` on Windows), and
  the app uses whichever is newer, that one or the one it was installed with.
- **Stuck updates left files behind**, about 650 MB in the temp folder each time EVE
  Carbon started. The first launch of this version removes them and shows a card that
  says what it is doing and how much space came back. If you have none, you won't see
  it. Only EVE Carbon's own old update folders are touched; your characters and
  settings are not.
- **An update that fails now says why**: a folder it can't write to (checked before
  the 95 MB download), a lost connection, a download cut short, or a database that
  came out incomplete.
- **The update card noticed nothing when an update died** and kept promising "About 5
  min 30 s left". After a minute with no progress it says so, and after five the
  update stops and says why.
- **A failed or finished update card** still showed the last step and time left.

## [4.1.3] - 2026-11-13

### Added
- **Quality or performance.** Settings → General has a two-way switch. Quality is
  EVE Carbon as designed. Performance (Potato mode 🥔) turns off the glass, the
  wallpaper and every animation, the map's moving light included, and from the
  next launch graphics acceleration, for when EVE Carbon shares a PC with a lot of
  EVE clients. With it on, the app sits at about a tenth of a percent of one CPU
  core when idle, down from 2.5 to 6 percent, uses about 40 percent less memory,
  and uses no graphics memory at all, handing up to 220 MB of it back to your EVE
  clients. Dragging the map is a little less smooth. Pop-out widgets and Early
  Warning follow the switch. Spinners keep turning, so you can still tell when
  something is loading.
- **SDE updates show their progress.** When EVE Carbon fetches a new SDE (CCP's
  static data: every item, system and blueprint), a card at the top right shows
  what it is doing, how far along it is and about how long is left, then offers
  to restart. The estimate covers the whole job: the 95 MB download is the quick
  part, and rebuilding the database takes most of the two minutes.
- **Fractured Skies in the fitting simulator.**
  - The four navy attack battlecruisers (Oracle Navy Issue, Naga Navy Issue,
    Talos Navy Issue and Tornado Fleet Issue) take their battleship guns and
    launchers at 5% of the powergrid and half the CPU, as their role bonus says.
    The Talos sheds 15% of its plate mass per skill level.
  - All 27 Synchronizer rigs, one per ship, in the hull's own rig size. Each gives
    its bonuses, plus a flat 1% more to every one of them for each matching faction
    module you have online; the rig's tooltip counts them. Each also costs its CPU
    penalty, which Synchronization Rigging V halves and the 'Xyston' Synchronization
    Rigging implant cuts further. The pirate rigs bring their own penalties:
    - Dark Blood triples capacitor recharge time.
    - Domination takes 30% off shield, armour and hull.
    - Shadow Serpentis takes 60% off lock range.
    - Dread Guristas takes 60% off drone control range.
    - True Sansha makes afterburners cost five times the capacitor.
  - The 'Vigilant' Vital modules (the new overdrive, shield boost amplifier, drone
    navigation computer and cap recharger) fit online, with their passive bonus.
    Set one active to see its 20-second burst. One of each per ship.

### Changed
- **Pop-up notices sit clear of the refresh and close buttons** at the top right
  of every page, and below the toolbar on the map.

### Fixed
- **Pinned pop-out widgets turned white and unreadable**, in both Quality and
  Performance mode. Switching to Performance mode did the same to any widget
  already popped out. Pinning swaps the glass for a solid dark background, but
  turning the glass off was resetting that colour to white. Pinned or not, pop-outs
  and the Early Warning widget now stay dark in both modes.
- **The fitting simulator ignored every ship's fitting bonuses.** The attack
  battlecruisers showed their guns thousands of MW over the powergrid. T3
  subsystem fitting reductions, cloak CPU bonuses and logistics powergrid bonuses
  did nothing either. They now come from CCP's own data. The Modules tab's "fits"
  filter counts them too, so it no longer hides guns that do fit.
- **Rig drawbacks did nothing in the fitting simulator.** These now apply:
  - armour rigs' inertia;
  - shield rigs' signature;
  - weapon rigs' powergrid;
  - launcher rigs' CPU;
  - drone rigs' CPU;
  - the rest of the drawbacks.

  Each one shrinks with its rigging skill.
- **Several rigs did nothing in the fitting simulator, and some did too much.**
  - Damage rigs added no damage.
  - Velocity, warp speed, capacitor and recharge rigs did nothing.
  - Turret range and tracking rigs boosted every turret, not just their own type.
  - Plate mass ignored Armor Layering.
- **The fitting simulator stacking-penalised modules the game never penalises.**
  - Co-Processors, Reactor Control Units, Cap Rechargers, Reinforced Bulkheads,
    Expanded Cargoholds and cycle-time rigs now multiply in full.
  - A Damage Control no longer takes a penalty from your hardeners.
- **The Total line in Wealth Growth glowed red** whatever your main colour was.
  The line followed the colour picker but its glow never did; now both do.
- **Several clients in one intel channel reported every message many times.**
  Each client writes its own copy of the channel, and the reader kept jumping
  between copies and reading each one again from the top: two clients and 20
  messages came out as over 200 reports. It now follows one copy, and moves to
  another only when that client logs off, carrying on from the last line it read.
- **EVE Carbon slowed down as your Chatlogs folder grew.** The intel reader and
  the position tracker listed every log in the folder once a second, and the
  list of who is online did it again every time any character jumped. With four
  months of logs from 50 clients that kept the app busy almost the whole time.
  They now look at the folder again only when EVE starts a new log, and only at
  each character's newest files: about 3 ms a second instead of a second. Picking
  intel channels and the online list are quick again too.

## [4.1.2] - 2026-11-07

### Added
- **Guided tours.** On your first launch the basics walk the real app: adding a
  character through EVE's sign-in, the first sync, picking your main, the dashboard and
  a widget, then Mail, Industry and Settings. Settings → General lists every tour in
  order, ticks the ones you've finished and runs any of them again, and nothing else
  pops up over one. Each tour offers the next when it ends, and each stop opens the
  tool it's about:
  - **Alliance tools:** Jabber, your forum, your sovereignty upgrades sheet and your
    jump gates.
  - **Industry:** blueprints, jobs, reactions, buying, mining and planets.
  - **Fleet command:** the fleet tracker, recording an op, fits, early warning, routes
    and pings.
- **Alliance packs for more coalitions.** The Goonswarm pack is now **The Imperium**,
  covering its 14 alliances, and **Winter Coalition**, **Brave Collective** and
  **The Initiative** come built in. A pack lists its pages under the picker in Settings
  → Jabber. Picking one fills in its forum in Settings → Forums, and The Imperium's
  fills in its Jabber server, `xmpp://goonfleet.com:5222`. An address you typed yourself
  is never replaced. Goonswarm's own pages (the GEZ topic, the Goon Wiki, the Stargate
  page) stay with Goonswarm pilots. Everyone else sees "sovereignty upgrades" where Goons
  see their GEZ tracker. Packs you make can be exported to share.
- **Jump gates straight from EVE.** EVE Carbon reads your alliance's Ansiblexes every
  hour through your main character. They show green on the map and the jump planner
  routes through them. Other alliances' gates that your other characters can see show
  as red dashed lines, so you can see where a target's bridge comes out. Nothing ever
  routes through those. Characters you add from now on are ready for it. If your main
  signed in before this update, Settings → Jump Gates asks it to log in once more, and
  nobody else has to. Pasted lists read plain "A » B" lines now too, and rows marked not
  friendly go red.
- **Your main character.** The ◆ on a character card picks your main. Its portrait takes
  the top of the menu, the dashboard's banner and skill queue switch to it at once, and
  its card moves to the front. Clicking a card no longer changes it.

### Changed
- **A tidier map toolbar.** It's one row now: Spatial or Schematic, then Layout (or
  Region), with Overlay and Layers as menus whose buttons say what's on, then Plan and
  Find. Every overlay and layer has a one-line description where a tooltip used to hide it.
- **Wormholes are drawn like jump bridges**, in a brighter violet, at the same weight
  with the same end dots. In Spatial the same light runs along them, leaving Thera or
  Turnur.

### Fixed
- **The map's Layout control showing in Schematic**, and the Region picker in Spatial,
  after picking a region.
- **The map's system panel losing its colours.** Your bridges, other alliances' bridges
  and the blue, orange and red standings all showed in plain text.
- **Wiping Jabber messages or deleting a pack** now asks in the app's own dialog.

## [4.1.1] - 2026-11-05

### Changed
- **More of the app follows your palette.** The incursion alert, the dashboard's job
  activity, ready/paused, buy/sell and corp tags, and the Jabber feed's PAP, SIG and
  target badges and its formup and comms buttons all had colours fixed by an older
  theme. They now repaint with everything else when you change your palette. BP Copy
  jobs get their own colour rather than sharing ME Research's purple.
- **No more side stripes** on the warzone tile's "pushing" line or the Top Pilots rows.
  The line carries its militia's colour in a tinted outline instead, and each pilot's
  bar still shows the gap to the leader.

### Security
- **Electron 43.8.7.** The runtime the app ships on is patched against 12 published
  issues, five of them high - among them windows opened from a sandboxed page not
  keeping its sandbox, file and web protocol handlers allowing cross-origin reads, and
  Node.js turning on in workers started from a `<webview>`. js-yaml, which reads the
  signature and Jabber packs, moves to 5.5.0 for one moderate issue; packs read and
  write the same as before.

### Fixed
- **The skill planner's boosters table.** The Serenity festival accelerators, which last
  twenty minutes, came out on top as the strongest booster, shown as "+2026 · NaN × 0h",
  and an expired accelerator could come out fastest. Accelerators the market does not
  carry, ones past their last injection date and ones lasting under an hour are now
  left out.
- **Early Warning showing nobody.** A contact with an ETA but no rate of travel stopped
  the whole contact list from drawing.
- **The industry jobs tile at narrow widths.** "Manufacturing" ran over the time left
  beside it; the activity column now fits its badge.
- **The market orders tile at narrow widths.** Prices ran into the quantity, the side
  ran into the price and the expiry scrolled off the edge. The columns now fit, and as
  the tile narrows the least important go first: character, then expiry, quantity and
  side. A wide tile no longer scrolls sideways either.
- **Demo mode** fills Early Warning and the moon extractions, prices reactions without
  a market as having none, and fits the Muninn with the missiles it is built for.
- **The Jabber light staying red while you were still connected.** When the connection
  dropped for a moment and the server picked the session back up, the light never
  turned green again, although pings kept arriving. It now says "reconnecting" while
  the connection is actually down, goes green as soon as the session is back, and
  checks the real state whenever you switch back to the app.
- **Live pings showing twice** in the Jabber feed, until the page next reloaded its
  history.
- **Null-sec on the welcome banner** was tagged in the accent colour rather than
  null-sec red, and hovering an implant filled its slot with a solid crimson block.
- **The Jabber VIEW button** was white on the accent colour, hard to read on the
  default orchid.
- **"Skills never synced" for most of a big roster on the PI Capacity tab.** SYNC and
  RESYNC ALL never fetched skills: only the background refresh did, and it skips any
  character synced in the last half hour. So right after syncing everyone, most
  characters had no skills on file. A full sync now fetches them (with the NPC
  standings the market tools use). The Capacity tab also fetches any it is still
  missing, and says why when it can't: login expired, no permission, or ESI not
  answering.

## [4.1.0] - 2026-11-02

The map release. Every system on the map now opens out into its own solar system, on
top of everything the map gained through 4.0: Force Projection, the Natural overlay,
region skyboxes and routes that draw themselves in.

### Added
- **A solar system view, for every system.** Select a system on the map and press
  **View solar system**: the camera dives into its star, the light fills the view,
  and the system opens out round its sun - its planets in their real types, moons,
  asteroid belts, NPC stations and stargates, each in the direction CCP's data puts
  it. Drag to orbit and scroll to zoom, as on the Spatial map; zooming in on a planet
  spreads out what sits beside it. Esc or **Back to galaxy** puts you back exactly
  where you were. Distances from the sun are square-rooted so the inner planets have
  room, and the legend says so. Player structures are not in CCP's static data, so
  they are not shown.
- **Stargates say where they lead.** Each is named with its destination and security,
  and the region if it crosses into another. Click one for its distance from the sun
  and the planet it sits beside. With a route plotted, the gates it uses are ringed,
  and the system's card gives how far apart they are.
- **It opens from anywhere on the map.** Pick a system in the Schematic and it works
  the same, handing the Schematic back as you left it. Wormhole systems, found through
  the search box, open under a sky of their own, in the colours of their class.

### Fixed
- **Safest route stays in hi-sec, as the game's Safer does.** Amarr to Jita cut through
  low-sec Ahbazon; it is now 34 jumps, all hi-sec. A route leaves hi-sec only when it
  has to, for as few systems as it can, and takes low-sec before neutral null-sec. Some
  routes get longer, as they are in the game: Jita to 1DQ1-A goes from 47 jumps to 69.
  A trip between two null-sec systems is priced as before, so crossing your own sov
  does not send you round through empire. With **Use EvE-Scout connections** ticked,
  Safest no longer leaves hi-sec for Thera or Turnur when an all hi-sec route exists.
  Shortest is unchanged.
- **Security numbers you can read.** A wormhole's "-1.0" was all but invisible in the
  system panel, and null-sec's dark red faded into the map behind it. As text they are
  now lifted to a readable shade; the dots on the map keep the game's colours.

## [4.0.6] - 2026-10-30

### Added
- **Force Projection.** A new map layer: pick one or more alliances, and every
  system within 20 LY of their sovereignty capitals is ringed by its Ansiblex
  fare zone — free inside 5 LY, then 2×, 6× and 9× out to 20 LY — with spheres
  of influence drawn round each capital in the 3-D view. Capitals come from
  ESI's sovereignty data, so there is nothing to type in, and the layer sits on
  top of whatever overlay is showing.
- **Ansiblex fares in the Stargate planner.** Choose a hull and a fleet size,
  and every bridge on the route shows its capacitor fare, per ship and for the
  whole fleet. The fare is priced from the destination's zone, so heading home
  is cheaper than heading out. A bridge is only used if the hull may take it —
  capitals cannot; Rorquals, freighters and jump freighters can — and if its
  structure holds enough capacitor for the whole fleet. Mark a bridge
  **Out of cap** and the route goes around it until it has recharged, at about
  200 TJ an hour. **Route home** plots to your alliance's capital, and the
  alternative routes follow the same rules.
- **A Natural overlay, now the map's default.** Every system is drawn as a
  glowing star in the colour of its real star and sized by its type — a red
  giant big and red, a white dwarf small and pale, a blue star blue — taken
  from CCP's static data. The legend lists the star types, and the tooltip
  names the star under the cursor. Security, Sovereignty and the other
  overlays are a click away, as before.
- **Region skyboxes on the Spatial map.** Each region has its own nebula behind
  it, painted from the skybox family CCP's data gives it — golds on the Amarr
  side, steel blues for the Caldari, teals for the Gallente, rusts for the
  Minmatar — blending into its neighbours, with a wide starfield tying it all
  together. The clouds drift slowly and carry a fine film grain. They are drawn
  by EVE Carbon itself, not taken from the game client.
- **Jump bridges and wormholes on the Spatial map**, and each bridge shows
  which way it runs: a light travels along it from its start to its end. The
  lights shrink as you zoom out instead of swamping the map.
- **Lens flares, twinkle and drifting dust on the Spatial map.** Stars twinkle
  and pulse; flown in, each throws a small lens flare, and the star you are
  closing on a bigger one. Fine dust in the colour of the surrounding gas
  drifts past the edges of the view as you zoom, pan and orbit, and never
  crosses the middle of it.
- **Routes draw themselves in.** A newly plotted route — from the Stargate
  planner, the Jump planner or a star's right-click menu — grows hop by hop
  from its start: about 1.2 s a hop, and never more than 15 s however long the
  route. Capital jump routes grow along their arcs.
- **The selected system is ringed** in the Spatial view and the Schematic
  overview, the way "You are here" is: in the theme's accent, with its name and
  security beside it, so it can be found at any zoom. The ring goes when the
  system panel closes.
- The drifting clouds, dust, twinkle and bridge lights stop while the window is
  unfocused or the map is hidden, and hold still when reduced motion is on; a
  new route then appears whole instead of drawing in.

### Changed
- **Spatial camera controls.** Dragging sideways now turns the map the way your
  hand moves; it ran backwards. Right-drag and Space + drag pan, and with
  nothing selected the camera orbits Rens. Shift + drag no longer pans in 3-D.
  In Flat, Shift + drag turns the map and Space + drag pans. A right-click
  still opens the system menu; a right-drag never does.
- **Demo mode is one consistent world.** Every page tells the same story — the
  contract on the Contracts page is the one the wallet journal paid for — and
  Jabber pings, the alliance forum, calendar feeds, skill plans, shopping lists
  and a dashboard with every widget are filled in too. No real alliance,
  corporation or player appears, nothing is fetched from the network, and the
  update and donation prompts stay away while you record.

### Fixed
- **Planned routes now show on the Spatial map.** The Stargate planner's route
  was only drawn on the Schematic; it now draws on both, and the Spatial view
  frames it.
- **F refits the view**, as the "Nothing in view — press F to refit" message
  always said. The key did nothing.
- A slow sovereignty update could arrive after a newer one and paint stale
  ownership over the map. Late answers are now dropped.
- **Bloodlines.** Character cards and the dashboard banner named the wrong
  bloodline for most pilots — a Brutor read as Gallente, a Gallente as Amarr.
  They now match CCP's data.
- **PI storage.** Commodity volumes now come from CCP's static data. The
  built-in table predated CCP halving PI volumes and misfiled several
  commodities, so a storage facility of raw Noble Metals could read 100% full
  while holding about 1%.
- **The dashboard banner in narrower windows.** At 1600 px, Born, Sec Status,
  Home and Location showed as labels with no values. The other columns now give
  up room, and the killboard and ship columns step aside in narrower windows
  still.

## [4.0.0] - 2026-10-26

### Added
- **The map is rebuilt from CCP's own map data.** CCP publishes the schematic
  layout the in-game 2D map draws — `mapSolarSystems.position2D` — and the
  galaxy view, the flat view and every region view now come from it directly.
  It is not a projection of the 3-D coordinates and cannot be derived from one,
  which is why every third-party map, this one included, used to approximate it.

  The whole galaxy matches: all 5,485 systems the in-game map shows, each where
  the game puts it. Pochven draws as its triangle because that is what the data
  says, not because it was special-cased.

  Opening a region now shows the same arrangement, in the same orientation, as
  the overview it was opened from. The old layout rotated each region onto its
  long axis and mirrored it when its exits sat low, because its orientation was
  arbitrary and had to be canonicalised; CCP's positions already have the
  orientation the game draws, so neither pass runs.
- **Live ESI layers on every map** — traffic, kills, sovereignty campaigns,
  faction warfare and industry indices — with a detail panel per system:
  traffic over time, a zKillboard log with a time ramp, and sov structures.
- **A true flat 2-D mode** on the spatial map, with System / Constellation /
  Region layout levels matching the in-game control.
- **Click-to-focus**: the camera pivots on the system you click instead of
  always looking at the origin, which made the galaxy's edges unreachable.

### Changed
- The Classic map is no longer in the UI. Its code remains and its API polling
  is disconnected, so nothing fetches for a view that cannot be opened.

### Fixed
- **Pinning the Early Warning widget over a fullscreen game no longer stutters
  the whole desktop.** The pin used the topmost window band, which breaks
  DWM independent flip and forces the entire desktop through composition every
  frame; acrylic then blur-sampled the game's own framebuffer. While pinned the
  widget now sits in the safe band and is opaque.
- **Jump range used the real light-year.** EVE's is exactly
  9,460,000,000,000,000 m, slightly short of the physical value. Ours read
  distances 0.074% short and offered routes the game refuses — which could only
  ever show up on the jumps sitting right on the range limit.
- The asset valuation rebuild no longer aborts with a UNIQUE constraint on
  `asset_value.item_id` when two characters have synced the same item.
- The intel widget's kill feed no longer stays behind after falling back, and
  CSS animation pauses while a window is covered.

## [3.8.0] - 2026-09-13

### Added
- **PI production model, in two halves.**

  **Colonies → Production shortfalls.** Reads every colony's factories and
  extractors against the real recipe graph and says what the network cannot
  sustain: what you are short of per hour, how many more factories that is, and
  roughly how many planets. Deepest tier first, because fixing a P3 is pointless
  while the P2 under it is also starved. A raw-material deficit is reported
  separately with the planet types that yield it — being short of ore needs
  another extractor, not another factory.

  **Planetary Interaction → PI Planner.** Pick a product and a rate; it solves
  the tree backwards into a bill of factories per tier and the extraction under
  it, then finds real planets near you for each raw material — ranked by how many
  candidates a system holds, with **alternatives one or two jumps out** for when
  the first pick scans badly.

  Shared inputs are solved once against their total demand, which is where a
  branch-by-branch solver quietly under-builds: making a Self-Harmonizing Power
  Core, Oxidizing Compound feeds both Silicate Glass and Polyaramids, and buying
  two half-sized sets meets neither.

  Every commodity carries its EVE item icon, P4 down to P1 — the art tells you
  the tier and the family faster than the name does. And each recommended system
  is a chip you click to **set the autopilot destination in the running client**,
  including the alternatives. It routes the same character the jump counts are
  measured from, because routing a different pilot would make the "3 jumps"
  beside it a lie.

  **What it cannot do, stated on the page:** EVE publishes no per-planet resource
  richness — not in the SDE, not in ESI. The planner recommends planet TYPES in
  LOCATIONS; you still survey in the client and swap what scans poorly. That is
  why the alternatives exist.
- **A status strip across the top of Planetary Networks.** A wide row of lamps
  above the filters — extracting, expiring within 24h, storage full, idle — plus
  the colony total, so the page answers "is anything wrong" before you have
  touched a control. A count of zero shows a DARK lamp and a dimmed figure: a red
  light burning beside a zero reads as an alarm when the news is that everything
  is fine.
- The dashboard's Planetary Industry tile now uses the same lamps, and both read
  from **one shared tally** rather than two copies of the counting logic. The
  dashboard's copy carried a comment promising it matched the PI page, with
  nothing enforcing it — and the two had already drifted: it parsed the character
  DB's `storage_json` and the page only understood the live sync's `storage`
  array, so the same colony could be "storage full" on one screen and "idle" on
  the other.
- **Free planet capacity on Planetary Networks.** A character can run one
  planet plus one per level of Interplanetary Consolidation — up to six — and
  the page now shows who has room. A **FREE CAPACITY** row sits under the status
  strip, one chip per character with an empty slot, widest opening first. Each
  carries a row of pips, hollow for free and filled for used: six discrete slots
  is exactly what pips are for, and the row answers "who?" before you read a
  number. The strip leads with the headline — *7 slots free · 38 colonies* — and
  the shortfall panel closes the loop in one line: *Needs ~3 more planets · you
  have 7 free slots across 3 characters*, turning amber and naming the skill when
  capacity falls short.

  **Characters with no colonies at all now appear.** They were filtered out
  before the page rendered — so an alt with Interplanetary Consolidation V and
  nothing built, six free slots, was the single most invisible thing on it.

  A character whose skills have never synced reads as *unknown*, not as
  untrained. The two arrive looking identical, and guessing zero would put a
  working four-colony alt at a capacity of one.
- **Capacity — a new PI tool for character colony availability.** For when
  chips stop scaling: the row on the colonies page caps at six and spills here
  as *+N more characters*. Every character in one table — planet slots, free
  slots, command centre tier and a **suggested role** — filterable by name and to
  only those with room. Built for accounts running dozens of alts: capacity for
  every character is now read in a single call instead of one round-trip, and
  three hundred skill rows, per character.

  The suggested role is an **allocation, not a ceiling.** Slots and capability
  are two different skills: Interplanetary Consolidation buys *more* planets,
  Command Center Upgrades buys a *bigger* one, and only the second decides
  whether a planet can hold a reactor line. From a Standard command centre
  (CCU II) up, every character can hold every role, so "what can it hold" stops
  telling you anything. Instead the strongest command centres are given the
  demanding work first, in the shape a P4 chain actually has — one high-tech
  planet fed by about three reactor planets — repeating so a large account gets a
  second chain. A weaker character takes the best role it can hold without using
  up one of the chain's reactor slots.

  Four role cards explain it, priced in powergrid and CPU read from the SDE. Two
  of the numbers run against the usual advice. **Extraction is the most
  powergrid-hungry role**, not the cheap one you give a new alt: an Extractor
  Control Unit costs 2,600 PG, the dearest pin in the game. And **a Basic command
  centre (CCU 0) fits no working layout at all** — its 1,675 CPU will not carry a
  single 3,600-CPU launchpad — so a CCU 0 character is flagged rather than
  suggested. P4 is marked as possible **only on Barren and Temperate planets**,
  the only two with a High-Tech Production Plant.

  Link cost grows with the distance between pins, which nothing can know before
  you survey, so every role cost shown is a floor.
- **The PI Planner can plan on top of what you already run.** *Subtract what I
  already produce* nets the target against your colonies' live surplus, and the
  saving cascades down the tree — a P2 you no longer need to build is also a P1
  you no longer make and a P0 you no longer extract. Steps your network already
  covers stay in the list, dimmed, with the amount covered beside them.

  A shortfall is never counted as stock. The network balance runs negative for
  whatever you are already short of, and reading that as inventory would
  understate the build by exactly what is missing. Off by default, so the plain
  cost of a chain does not quietly shift with whatever happens to be running.
- **Raw-material shortfalls are priced in extractors and planets** — *+4
  extractors · ~4 planets* beside each one. EVE publishes no planet richness, and
  output varies by an order of magnitude between a poor planet and a rich one, so
  there is no published average worth borrowing. The estimate uses **the median
  yield of your own live extractors** and how many you actually put on a planet.

  Median rather than mean, because one fresh extractor on a rich planet would
  drag a mean up and understate the answer. Expired extractors are left out — a
  dead one reads as a genuine zero and would roughly halve the estimate. With no
  extractor running there is no figure at all, rather than an invented one.
- **High-resolution planet art** in the colony detail panel, one image per
  planet type in `assets/planets/`. A type with no image falls back to CCP's own
  icon for that planet alone, so art can be added or replaced a planet at a time.
  `npm run planets:build` downscales and re-encodes new art using the image
  encoder already inside Electron — no new dependency — and took the first set
  from 21.6 MB to 1.5 MB with no visible loss at the size it is shown.
- **A refresh button on every page, beside the ✕.** Eleven pages had one, four
  had none, and each sat wherever that page happened to put it — so when
  something looked stuck there was nowhere reliable to reach for. It is now
  injected into every page's header action group, which also means a page added
  later gets one without anybody remembering to add it.

  It rebuilds the page you are on by re-running that page's own first-visit
  initialiser — the same path a fresh visit takes, rather than a hand-maintained
  list of per-page reload functions that would go stale the first time a page was
  added — and re-syncs any character whose data is past its staleness gate. Two
  pages keep a warm in-memory cache and drop it first (the dashboard's shared
  industry-job list, Faction Warfare's five-minute public data).

  It does not force a sync past the staleness gate and does not clear the ESI
  caches: those exist to protect a shared error budget, and this app polls each
  endpoint on its own cache TTL by design.

- **The loading spinner is now universal too**, in the slot between the refresh
  button and the ✕ on every page. The element was already there and already in
  that slot — but only two code paths ever lit it, so most pages had a loading
  indicator that never appeared, and pressing refresh lit none of them. Refresh
  now drives it on all 14 pages, and five page initialisers that were dropping
  their render promise on the floor now return it, so first-visit loading reports
  as well.

  It also holds for a beat once shown: a spinner that flashes for 40ms is not
  feedback, it is a glitch — the eye registers that something moved and cannot
  say what.

  The refresh button no longer spins while it works, it just dims. Two spinning
  things side by side is noise; the indicator belongs in one place, and that
  place is the same one a first-visit load uses.

- **Ctrl+R now does that instead of reloading the window.** It was already wired
  — the application menu owns Reload — but a window reload re-renders from the
  same caches, so the numbers came back identical and it read as though the
  shortcut was broken. Shift+Ctrl+R is untouched and still does a real reload,
  which is what you want when the renderer itself is wedged.
- **Killfeed widget**, with three subjects chosen when you add it: every
  character you have added merged into one feed, a single character, or **any
  corporation in EVE**, found by full name or ticker. Newest first, kills edged
  green and losses red, each row opening the killmail on zKillboard.

  Distinct from Top Kills · 90 Days beside it, which is a marquee of your most
  *valuable* kills — this one is ordered by time and answers "what just
  happened". Rows come from the same cached zKillboard fetch the Killboard page
  uses (10-minute cache, 30-day stale fallback), several feeds on the same
  subject are fetched once, and a killmail two of your characters were both on
  appears as one row rather than two.

  Corporation lookup is exact-match on name or ticker, not type-ahead: CCP
  removed the public ESI search endpoint, and its replacement is authenticated
  behind a scope this app does not hold. `/universe/ids` needs no scope and
  matches either, so that is what it uses — and an alliance name says it is an
  alliance rather than silently finding nothing.
- The widget picker can now **search**, not only list. Some subjects can be
  enumerated in advance and some cannot: your characters can, EVE's
  corporations cannot.
- **Page changes cross-fade instead of cutting.** Moving between pages is a class
  swap, so it now runs through the browser's view-transition machinery — a 160ms
  fade, no slide. The nav is a flat list rather than a stack, so there is no
  "forward" for a slide to mean, and a slide on every click gets tiring by the
  tenth one. Turned off entirely under "reduce motion".
- **Modals arrive rather than appear** — a 130ms fade and a 4px rise, on every
  dialog in the app from one rule.
- **The Warzone Control page now draws the tug of war**, not a flat two-tone bar:
  the rope positioned by systems held, the knot, the dead-even tick, and chevrons
  running toward the half being pushed into. It is the same markup and CSS as the
  dashboard's Warzone tile, reading from the same selector — the page had its own
  copy of the control maths, which is exactly how the tile ended up with a 24-hour
  push indicator that the page never got. Only a warzone with a real edge shows a
  direction; inside four points of even it says "evenly matched" and shows none.
  The rope is brightest where the two militias meet and fades toward each end:
  the contested boundary is the part worth looking at, and 0% and 100% are the
  ground nobody is fighting over.
- **Capture progress on the Systems & Plexes table** now uses the same pressure
  ramp as the dashboard tile — gold into red — and only systems that can flip
  *right now* pulse. It was painted in the loss colour, which read as Caldari
  progress when a Caldari system was the one falling.
- **Faction Warfare on the dashboard.** Three tiles, all reading public ESI, so
  none of them needs a character, a scope or a militia:
  - **Top Pilots** — the top five by kills or by victory points, all-time or
    yesterday. Which of the four boards you want is chosen when you add the
    tile, so it carries no dropdown; add it twice for kills and victory points
    side by side. Each row is a bar scaled to the leader, because a leaderboard
    is a distribution as much as a ranking and a tile has no room for both a
    list and a chart.
  - **Capture Pressure** — the six systems closest to changing hands, for one
    warzone or both, most urgent first: vulnerable before merely close, because
    a vulnerable system can flip right now and a system at 90% cannot. The bar
    is coloured by pressure rather than by the owner's militia — filling a
    Caldari system in Caldari blue as it falls reads as Caldari progress.
  - **Warzone** — the tug of war. Where the rope sits comes from systems held;
    which way it is being pulled comes from each militia's share of yesterday's
    victory points, with chevrons running into the half being pushed into. The
    tick at dead-even is the point of it: a two-tone bar shows the split, but
    only the tick shows how far the warzone has been dragged from level. Inside
    four points of even it says so and shows no direction at all, rather than
    picking a side on noise.

  The 24-hour victory-point share is labelled as what it is — who out-plexed
  whom yesterday — not as a forecast that systems are about to flip. All three
  tiles refresh on the endpoints' own ~30-minute cadence, with no sync button,
  and every figure comes from the same selectors the Faction Warfare page uses,
  so a tile and the page cannot disagree about who is winning.
- **Server instability warnings.** EVE Carbon now reads CCP's own status page
  and raises a desktop notification when Tranquility starts misbehaving — *Game
  Server reporting degraded performance. Consider docking anything you cannot
  afford to lose to a disconnect.* It keeps running while the app is minimised
  to the tray, which is exactly when you are in the game and cannot see it.

  It is an OS notification rather than a window of ours on purpose. Forcing
  foreground while a game holds the screen in exclusive fullscreen can crash the
  game, and warning a pilot by crashing their client would be worse than not
  warning them at all.

  Only **Game Server, Tranquility and Login** can raise it — Login because a
  disconnect you cannot log back in from is the very risk being hedged. A website
  or CDN outage turns the nav light red and says nothing aloud. It warns once per
  escalation rather than every minute; never when the status page is unreachable
  (your own connection failing says nothing about Tranquility); never for
  scheduled maintenance, since EVE has a downtime every day; and not twice in
  twenty minutes for a component flapping between states. Recovery gets one
  silent notice. Opening the app into an outage that is already under way does
  warn — that is exactly who this is for. On by default; Settings → General
  turns it off.
- **Collapsing the navigation keeps its indicators**, as badges floating on the
  icons: unread mail as a count, and Forums, Jabber and Tranquility as dots.
  Collapsing used to hide them outright, taking with it the four things worth
  glancing at while you work somewhere else. The collapsed rail is 64px wide, so
  a mail count over 99 shows as `99+` there; the exact figure stays on the
  expanded rail and in the tooltip.
- **Nano mode for popped-out widgets.** A button in a popout's title bar
  collapses the window to just that bar — title, pin and return — to park over
  the game. A widget with a status lamp, Beehive among them, brings the lamp up
  into the bar and keeps it live, so the strip still answers the question you
  popped it out to watch. Height is locked while collapsed and width left free;
  expanding puts the window back exactly where it was and at the size it was. A
  popout used to bottom out at 160px tall however far it was dragged.

### Changed
- The static data export now imports **planetSchematics** — the full P0→P4 recipe
  graph, which was in CCP's export all along and never pulled in. Existing
  installs get it on their next SDE update; until then the PI analysis says so
  rather than rendering an empty model as though it were the truth.
- PI colony syncs now keep **routes** alongside pins. ESI returned them in the
  same response and they were being discarded — without them a factory pin says
  what it *could* make and nothing about whether anything feeds it, so the model
  could only ever report installed capacity, never what is actually running.
- **The STOP signal is a brighter, hotter red** (`#FF3B30`). It used to be a copy
  of the palette's `--pal-red`, which is a data hue tuned to sit quietly in a
  chart beside seven others — the wrong job for the colour that has to say STOP
  across a room. The Beehive stand-down light, the PI strip and the PI tile all
  share one lamp component now, so they cannot drift apart.
- **The app's colour and the "you lost a ship" colour are now two different
  colours.** They were one swatch. The theme's role map named `red` for both
  `accent` and `danger`, so the swatch labelled *Negative — losses, danger,
  alerts* was also driving every `--accent*` token: roughly **470 of the app's
  ~635 colour references**, across 25 stylesheets and 81 more in JS. Every icon,
  hover, focus ring, nav highlight, KPI figure and banner glow moved when you
  adjusted the colour that is only supposed to mean a loss — so you could not
  have red losses and a non-red app, and nothing in the editor said so.

  There is now a **Main** swatch, shown as a full-width bar above the status
  grid in Settings → Colour Palette, because it is not one of five equals — it
  is the colour the others are read against. It defaults to a soft orchid
  (`#E6A5E6`). Negative keeps its crimson and now only paints losses, alerts,
  failed syncs and offline states.

  Themes saved before this change are untouched: they name `red` as their accent
  and have no Main swatch, and the fallback resolves them exactly as before.

- `--accent-dim` now lands on a fixed lightness instead of a fixed step down
  from the accent. It is a background that carries `--accent` as its text
  (`.panel-count`), and a fixed step only produced a dark backdrop because the
  old accent happened to be a mid-lightness crimson — the same maths on a pale
  accent lands mid-tone and the text on it stops being readable. Any Main colour
  you pick now keeps that pair legible.

- Chart.js is vendored locally instead of loaded from cdnjs with an integrity
  hash — the last such load in the app, and the same arrangement that broke
  Gridstack twice (a versioned "immutable" file whose bytes changed under the
  pinned hash, and caches that keep serving the stale copy and never
  revalidate). When it fires, SRI blocks the file and every chart silently stops
  rendering. The vendored copy was verified byte-identical to the pinned hash
  first. The app now needs no network to start.
- A dashboard widget that can be added more than once now names its own subject
  in its header, so two Top Pilots tiles showing different boards are tellable
  apart at a glance.
- Faction Warfare name lookups now resolve only the rows about to be drawn.
  Opening the page used to resolve everything it might ever show — 160 systems
  plus both leaderboards across two metrics and three windows, up to ~1,200 ids
  for a view that displays 25 rows.
- **The EVE Server Status light has a middle state.** It could only ever be
  green or red, because ESI's `/status` is binary — up, VIP, or unreachable —
  and has no notion of "unstable". It now also reads status.eveonline.com, whose
  `minor` indicator is the yellow on that page: amber with a slow pulse (still
  under "reduce motion"), and a tooltip naming the affected components. The
  player count still comes from ESI, which is the only place that has it.

### Security
- **fast-uri 3.1.4 → 3.1.7** (high)
- **js-yaml 4.3.0 → 4.3.2** (high)
- **undici 6.27.0 → 6.28.1, 7.28.0 → 7.29.1** (high)
- **@xmldom/xmldom 0.8.13 → 0.8.15** (medium)

  Fifteen Dependabot alerts across those four, every one of them in build and
  test tooling — electron-builder and Playwright. None of it ships inside the
  app; the exposure was the build machine and CI.
- **Dependabot now opens pull requests**, weekly, for npm and GitHub Actions.
  Alert scanning was switched on with no update configuration, so alerts
  accumulated with nothing to clear them. Minor and patch updates arrive grouped
  as one pull request instead of fifteen; major versions stay separate, so a
  breaking Electron or sqlite3 bump — both carry native modules — is read on its
  own.

### Fixed
- **The Main colour now works on a theme you already had.** Every theme saved
  before the main/negative split names `red` for its accent and carries no Main
  swatch, and the app deliberately keeps painting those exactly as they were so
  that nobody's theme repaints itself on upgrade. That compatibility path had no
  door out of it: Main showed a grey placeholder for a slot the theme did not
  have, the live preview was handed the theme's old roles, and saving wrote those
  roles straight back. You could set Main all day and the app stayed on the
  Negative colour, with nothing on screen saying why.

  The editor now migrates instead. Main is seeded from whichever colour the theme
  is actually painting with, so opening the editor and saving without touching it
  changes nothing, and changing it does what it says. A theme nobody edits is
  still left alone.
- **The palette editor no longer leaves the app wearing colours you did not
  save.** The live preview is an injected stylesheet, and only Cancel and a theme
  switch ever removed it — so picking a colour and then leaving the editor any
  other way left it applied for the rest of the session. The app went on showing
  the preview while the editor correctly reported what the theme file said: pink
  app, red swatch, both right about different things. Leaving now discards the
  preview, and the drawer's own SAVE button — which commits Jabber and calendar
  settings and never touched the palette — says so instead of pocketing the edit.
- Saving a palette no longer redraws the swatches from the theme it just
  replaced: the new theme is activated before the editor reloads, not after.
- Saving OVER the theme you are already using now takes effect immediately. The
  stylesheet link was skipped when the path had not changed, so the commonest
  edit of all did nothing visible until the app was restarted.
- The Wealth Growth chart's **Total** line follows the Main colour instead of the
  Negative one. Net worth going up is not a loss.
- **Deleting a custom theme no longer means editing one.** DELETE lived inside
  the palette editor's save row, shown only in edit mode — so removing a theme
  with a mistyped name meant clicking CUSTOMISE, which enters an edit state and
  arms the live preview, purely to reach the button. It now sits beside the theme
  picker, on the theme you are looking at, and only appears for themes you can
  actually delete. It also asks with the app's own confirm dialog rather than a
  native browser one, and names the theme it is about to remove.
- Deleting a theme you were only browsing no longer switches the app to the
  built-in Default. That now happens only when the theme deleted was in use.
- **Editing one of your own themes offers to update it rather than to spawn a
  copy.** Every save used to prefill "Copy of X" regardless, so saving a theme you
  already owned quietly produced another one — which is how a picker fills up
  with near-identical themes. Built-ins still default to a copy, because a user
  theme named "Default" would shadow the one that ships with the app.
- The donation prompt no longer opens over the end-to-end suite. It shows on the
  first launch of each month, and every test run gets a brand-new profile — so
  on the 1st of any month it opened during the tests and its modal backdrop
  swallowed every subsequent click. A hard release gate was failing one calendar
  day in thirty, with a timeout that pointed nowhere near the cause.
- **Asset values had been silently going stale.** At startup the price refresh
  and a post-sync rebuild could run at the same moment. Both clear the valuation
  table and write it back, and interleaved, the second write collided with the
  first — `SQLITE_CONSTRAINT: UNIQUE constraint failed: asset_value.item_id`. The
  rollback that followed discarded the good rebuild along with the bad one, so
  values stayed at whatever the last clean rebuild had left: on the profile it
  was found on, a week old. Rebuilds now run strictly one at a time. Nothing was
  lost, and the next launch rebuilds correctly.
- **Ship names with symbols in them showed as code** — `u'\u2666 Pegasus'`
  instead of `♦ Pegasus`. That is Python 2's repr of the string, and it is what
  CCP's `/ship/` endpoint hands over; the same name comes back properly encoded
  from `/fittings/`, which is why the fitting window was right all along. It is
  now decoded where it enters, and conservatively: a ship genuinely named
  `u'hello'` is left alone, and a string that will not decode cleanly is kept
  exactly as received rather than half-converted into a plausible wrong name.
  An audit of every stored string found it confined to ship names, but the same
  decoding now covers the other player-authored names from that API — jump
  clones, Upwell structures, character bios and asset names.
- **The colony detail header was blurry.** It asked CCP for a planet *render*,
  which does not exist for planets, so it silently fell back to the 64px icon
  stretched across a 700px header. It now shows the new planet art, or the
  1024px icon where there is none.
- A colony card could show no character name when that character's stored
  profile had an empty one; it now falls back to the account's name, as the
  code always intended.

## [3.7.0] - 2026-09-01

Two numbers this release were wrong in a way you could not see from inside the
app: the early-warning system measured every hostile's distance from a position
that stopped updating the moment you started watching, and a Nyx reported
551,507 less armour than the game gives it. Both were found by checking against
EVE itself rather than against another part of EVE Carbon, and both now
reconcile exactly.

### Fixed
- **The early-warning system measured from where you used to be.** Every jump
  count, ETA and alert is derived from the monitored character's position, and
  that position came from the stored ESI location — refreshed on a 30-minute
  stale gate, from the Dashboard, for the selected character only. Worse, the
  origins were resolved once when you ticked the box and never again, so once
  watching began the position was frozen for the whole session however long it
  ran. Jump a supercarrier to its ratting system and the tool went on warning
  you about the staging system you had left, with nothing on screen admitting
  it. Position now comes from EVE's own Local chat log — the client writes
  `Channel changed to Local : <system>` the instant you arrive — so it updates
  about a second after the gate flash, needs no scope, and covers alts that were
  never authenticated. Verified against 79 real logs rather than assumed.
- **Armour hitpoint rigs were stacking-penalised.** EVE does not penalise them.
  Three Capital Trimark Armor Pump IIs are 1.2 × 1.2 × 1.2 = 1.728, not the
  1.569 a penalised chain gives. Measured against a real Nyx — 3× CONCORD
  25000mm Steel Plates, full High-grade Amulet set, all skills V — the game
  reports 6,006,292 armour and EVE Carbon now reports 6,006,292.4. With both
  Armor Command Bursts running the game reports 6,997,330 and EVE Carbon
  reports 6,997,330.6. A unit test had been asserting the penalty, and passed
  for as long as the engine agreed with it.
- **The Defense panel described two different ships at once.** The resistance
  row was drawn from the command-burst-boosted numbers while the hitpoints and
  EHP beside it were the base ones, so under bursts the stated EHP did not
  follow from the stated hitpoints and resists. Resists now show the base value
  with the boost as a green delta, matching every other figure in the panel.
- **Locally saved fits came back with an empty cargo hold.** Cargo was written
  into the saved fit and then left out of the call that restored it.
- **The monitored-characters dropdown was see-through.** It painted with the
  modal background token, which is tuned for a dialog that always has a dimming
  backdrop behind it; this one floats directly over the contact list, so under
  the glass theme it rendered at 55% opacity with no blur at all. The fitting
  pickers and the bay panels had the same problem over the ship render.
- **The implants panel showed nine of its ten sockets.**

### Added
- **Clones.** A named implant set you put on and take off, the way a jump clone
  works in game. Fits have always stored their implants, which is right for
  reopening one fit and wrong for comparing two — loading the shield version
  wiped the implants the armour version was saved with. A clone is stored
  separately from any fit and outranks a fit's own implants while worn, so you
  can swap hulls around a fixed set of implants. **Your real clones come along
  free**: the app already syncs your active implants and every jump clone with
  its contents, so they can be worn or saved directly, with no extra ESI call.
- **One picker for implants, cargo and fighter squadrons**, on the same dialog
  as Import from Game. Each bay used to carry its own inline search whose
  results dropped on top of the list they were being added to — searching
  "high" for an implant covered all ten sockets. Every row now states what will
  happen before you click it: which slot an implant takes and what it replaces,
  how many more of an item the hold has room for, which tube a squadron loads
  into and how much of it fits. A row that cannot be used is disabled and names
  the limit stopping it.
- **The fighter bay has a way in.** Its chip was inert — the only route to a
  squadron was dragging one onto a tube wedge.
- **Where a character's position came from is shown**, and how fresh it is:
  `LIVE` when it is read from the game log as you jump, `ESI 24m` when it is a
  fallback, `logged off` when the client is not running.

### Changed
- **The monitored-characters list updates while you watch.** A jump is pushed to
  the page rather than polled, and says what moved where.
- **`fit-search` returns volume, category, implant slot and squadron size** with
  each result, so a picker can describe a row without a second round-trip per
  result.

## [3.6.0] - 2026-08-22

The fitting simulator was wrong, and in places badly wrong — a bastioned
Marauder read at half its real damage and a sieged Dreadnought at roughly a
ninth. Every number below was checked against the game rather than against
another tool. The map also now draws the same galaxy on every install.

### Fixed
- **Bastion, Siege, Triage and Industrial Cores did nothing.** None of them were
  modelled, so the module that defines how a Marauder or Dreadnought fights was
  simply absent from the simulation. Bastion halves the turret cycle (×2 damage);
  Siege multiplies turret damage by 9.4. Their resistance, repair, sensor and
  immobilising effects now apply too — all read from the module's own dogma
  attributes, so faction variants and any future re-tune are picked up without a
  code change.
- **T2 specialization skills were dropped.** A T2 gun requires its size skill AND
  a specialization; only the first was applied, silently losing ~10% of the
  damage of every T2 turret in the game. Launcher specializations lost their
  rate-of-fire bonus the same way.
- **Weapon damage and rate-of-fire rigs contributed nothing.** Burst Aerators and
  Collision Accelerators were excluded from the damage path — about 18% of the
  DPS of any fit carrying one.
- **Armour and shield hitpoint rigs contributed nothing**, so Trimarks and Core
  Defence Field Extenders never reached EHP.
- **Drones were about a quarter light**, missing their size and specialization
  skills. **Fighters were worse** — squadrons flew on raw attributes with no
  skills and no carrier hull bonus at all, so a Revenant's two racial bonuses
  counted for nothing.
- **Fighter Support Units were unread**, along with their rate-of-fire bonus.
- **Smartbombs were left out of Offence**, and a **Nosferatu counted as nothing**
  when it is one of the largest capacitor sources on a fit.
- **Micro Jump Drives were charged 16× too much capacitor** — every 12s rather
  than once per 192s duty cycle — and their signature bloom was missing.
- **42.7% of every per-level hull trait in the game was silently discarded**
  (now 35.1%). Capital hitpoint bonuses worth up to 500%, capacitor-use bonuses
  on 93 hulls, inertia, signature and cargo traits all now apply.
- **Two command-burst magnitudes were transposed**, leaving targeting range and
  scan resolution wrong in opposite directions.
- **The curated map layout only existed on one machine.** It lived in a local
  user-data file, so every other install fell back to the algorithm and drew a
  noticeably more spread-out galaxy. It now ships with the app.
- **Regional gateway boxes could be drawn on top of each other** — two gateways
  looking like one, at every zoom level. Gateway placement now reserves the room
  the box actually occupies, without moving a single system.
- **The map's system search was clipped by the page header**, so its results
  list was cut off after the first row.

### Added
- **A cargo hold you can load.** Search or drag anything aboard — modules,
  charges, drones, deployables — to carry a field refit. Volume is tracked
  against the real hold, and the fit round-trips through EFT with its cargo.
  Cargo is weight only and never counts toward damage or tank.
- **Cargo capacity is simulated**: hauler traits, Expanded Cargoholds and
  Cargohold Optimization rigs, including the expander's velocity cost.
- **Saved fits can be deleted**, and in-game fits can be removed from EVE Carbon
  without touching the game — with a way to restore them.

### Changed
- **Boosted stats read `base + boost [combined]`.** Previously only the base and
  the boost were shown, leaving the reader to add them up.
- **"Save to Game" is now "Copy to Clipboard".** EVE imports EFT from the
  clipboard, which is how every other fitting tool hands a fit over, and it
  carries the cargo hold. The ESI write path and its
  `esi-fittings.write_fittings.v1` scope have been removed — the app no longer
  asks for write access to your in-game fittings.

## [3.5.0] - 2026-08-19

Fleet ops get a record and an after-action report, the demo profile now fills
every page, and eleven gas type IDs that were quietly pricing the wrong item are
fixed.

### Added
- **Fleet Tracker records an op.** Start an op alongside fleet tracking and it
  keeps the roster over time, the fleet's movement, the systems it passed
  through, its kills and losses, and its mining — then renders an after-action
  report you can paste straight into a forum post as Markdown, BBCode or text.
  Movement is debounced so gate crossings do not fill the narrative, kills are
  pulled once at the end rather than streamed, and friendly fire scores as a
  loss instead of being counted twice.
- **Op History.** Every past op with its pilots, systems, kills and ISK, and its
  report — reachable after the fleet is over. Previously the report existed only
  inside the live tracking flow, so closing the app put it out of reach.
- **An op closes itself when the FC hands over boss**, ending the record with a
  reason rather than simply going blind.
- **A screenshot pipeline.** `npm run shots` walks all 44 screens in demo mode
  and writes the published image set. Screenshots no longer ship inside the
  installer.

### Changed
- **The demo profile now populates every page**, not just the ones reading from
  disk. Mail, notifications, calendar, killboard, skill queue, market orders,
  industry jobs and early warning all render invented data, so the app can be
  demonstrated without exposing a real account's assets or killboard.
- **Outbound requests are rate-governed per host.** A token bucket paces ESI at
  15/s and zKillboard at 1/s, and the live kill stream backs off from a 100 ms
  step to 400 ms — it is somebody else's free server.
- **Confirmations use the app's own dialog** rather than the operating system's
  grey box, and destructive ones are red with Cancel focused.
- Type icons in list rows are no longer boxed, and the ambient background
  gradient is gone — it cost 130-210% CPU in the GPU process for something the
  glass blur had already hidden.

### Fixed
- **Eleven of the twenty-six gas types were priced as the wrong item.** Prices
  are fetched by type ID, so a wrong ID never errored — Malachite Cytoserocin
  was valued as "The Red Card", Hiemal Tricarboxyl Vapor as an ore, and four
  Mykoserocins pointed at unpublished booster formulas. Only the last group
  looked broken; the rest showed a plausible icon and a plausible, wrong price.
  All four ore/ice/gas/moon tables now verify against the bundled SDE.
- **Eight ice names were years out of date.** Thick Blue Ice, Pristine White
  Glaze, Smooth Glacial Mass and Enriched Clear Icicle were renamed by CCP to
  the "IV-Grade" convention; the ore-hold screen already used the new names, so
  the app disagreed with itself.
- **The online counter under-reported.** Sessions were held in memory by a
  Durable Object that Cloudflare evicts after about 15 seconds, so three clients
  each saw only themselves. The tooltip now also breaks the count down by
  platform.
- **ME and TE bars ignored custom palettes.** EVE's efficiency colours were
  typed into four rules rather than bound to tokens, so a user palette
  recoloured everything around the bars and left the bars behind.
- Settings panels no longer get clipped when the window is not maximised — the
  drawer body guessed at its own height and tall tabs had no way to scroll.
- 197 dead CSS selectors and 6 unused tokens removed.

## [3.4.0] - 2026-08-16

> **CRITICAL UPDATE** — fixes a security flaw in the SDE updater that let a
> tampered download write files outside its folder

A security release, plus the online-user counter finally working in installed
builds and a fix for renaming shopping lists.

### Security
- **The SDE updater could be made to write anywhere on your disk.** The zip
  library it used (`extract-zip`) creates symlink entries from an archive
  without checking where they point, so an archive that had been tampered with
  in transit could place files outside the extraction folder — with whatever
  access the app has. There is no fixed version of that library, so it has been
  removed entirely and replaced with extraction that refuses symlinks, absolute
  paths and anything climbing out of the target directory. (CVE-2026-56876)
- **Cache keys no longer use SHA-1.** ESI responses are cached per character
  using a hash of the access token. Two characters colliding on that hash would
  have meant one pilot briefly seeing another's data; the hash is now SHA-256 at
  twice the width.
- Text from the mining and fitting pages is escaped before it reaches the page,
  closing two cross-site-scripting paths reported by code scanning.
- Release builds now run with least-privilege permissions.

### Fixed
- **Renaming a shopping list did nothing.** The rename button called a browser
  dialog Electron does not implement — it throws rather than returning empty, so
  the click handler died silently. Both creating and renaming a list now use the
  same in-app dialog.
- **Blank dashboard widgets repair themselves again.** The repair pass only ran
  after a character sync, so on the common case — a restart where everything is
  already up to date — it was skipped entirely and widgets that failed during
  startup stayed blank until removed and re-added. It now runs 45 seconds after
  the dashboard loads and whenever a sync finishes, and only re-fetches widgets
  that actually failed.
- **The "N online" counter works in installed builds.** It has never appeared in
  a released version — the address it reports to was empty in every build, so
  the feature disabled itself silently. Hovering the counter now also shows
  which versions people are running.

### Changed
- **Critical releases now look like it.** An update that costs you something to
  postpone shows a red banner stating why, and does not offer "Skip This
  Version". Ordinary updates are unchanged.
- Every ESI request now uses CCP's current unversioned routes with a pinned
  compatibility date. The old versioned routes still work but are undocumented
  and outside that contract, so they were removed before CCP retires them.

## [3.3.0] - 2026-08-15
The Assets page is rebuilt from the database up. It used to load every asset of
every character into the browser, build a table row for each one, and work out
prices afterwards — which on a large account meant about forty-five seconds
before anything appeared, and another forty every time you clicked a column.
Value now lives in the database, the page asks only for what is on screen, and
it builds only the rows inside the window.

Measured on a 90-character, 100,000-item profile:

| | before | after |
|---|---|---|
| page opens | ~42 s | **2.9 s** |
| table rows held | ~100,000 | **120** |
| sort by value | 42 s, every click | **under ½ s** |
| open a 5,000-item hangar | 2.4 s | **0.2 s** |
| search | re-filter everything in the browser | **~0.3 s** |

### Assets
- **Sorting by value now ranks everything you own.** Previously it could only
  order what had already loaded, so a Titan sitting in the ninetieth hangar
  never reached the top. The database ranks every row, and the page shows the
  top of that ordering.
- **Containers are worth what is inside them.** An Asset Safety Wrap's own type
  is worth nothing while it holds a billion ISK of modules — which is exactly
  the number you need to decide whether to pay to get it back. Ships, wraps and
  freight containers now show their contents' value, with a breakdown on hover.
- **Station and character totals match the rows beneath them.** A ship could
  report 57B while the character heading it read 50B, because the two counted
  different things. Verified against real data across 446 groups.
- **Search works by ship class, not just by name.** "Dreadnought" finds every
  dread and every dread blueprint; "carrier" finds carriers, supercarriers and
  their blueprints; "supercarrier" finds only the supers. Plurals work, and so
  do the names the game does not use — mothership, fax, hic, blops, rorq, pod.
- **Columns line up.** Text left, numbers right, headers reading the same way as
  the cells under them. Column widths are applied to every column and a width
  you drag is remembered again — the saved list was being discarded on reload.
- **Prices say how old they are.** Every figure is stored rather than fetched
  while you look at it, so the toolbar states when they were last refreshed and
  warns once they are over a day old. They refresh on their own, after launch
  and after each sync.
- **Assets no longer go missing.** Asset syncing stopped early whenever a page
  came back with fewer items than expected, silently dropping everything after
  it — which is how a supercarrier disappeared from a hangar while the rest of
  the character synced normally.
- **Prices survive a restart** and no longer vanish and reload every time the
  page is opened.

### Under it
- Asset value is materialised into the database with a tiered resolution: CCP's
  reference prices as a baseline for everything, real Jita prices for the types
  that actually carry the value, and explicit values for capital hulls that have
  no open market and that every price source misreports.
- The valuation rebuilds itself after a sync, coalescing a ninety-character sync
  into one rebuild rather than ninety, and builds into staging tables so the
  page never catches it mid-rebuild.

## [3.0.0] - 2026-08-12
Jabber becomes a real chat client, the dashboard gets a kill ticker and honest
resizing, and two installer/database faults that only ever showed up in shipped
builds are fixed.

### Jabber
- **Chat rooms.** A rooms rail beside the broadcast feed: join rooms, read them,
  and talk back. Unread badges count how many *people* have spoken since you last
  looked, not how many messages — one person posting forty lines is not forty
  things to catch up on. Read state lives in the database, so it survives a
  restart.
- **Find rooms.** Service discovery (XEP-0030) against your conference server,
  which is offered as `conference.<your domain>` and stays editable. Name and
  description columns, a filter once a server returns more than a dozen, and
  double-click to join — instead of having to know a room's exact address.
- **Room history.** Archived messages are fetched with MAM (XEP-0313), paged
  backwards from the oldest message held, deduplicated by archive id so a re-pull
  never doubles a room, and dated by when they were *sent*. The MAM namespace is
  negotiated per room, so a server that answers "bad-request" is now reported as
  "this room keeps no archive" rather than as a dead button.
- **Room subject and occupants.** The MOTD banner under the room title with its
  links live, and the occupant roster on the right, ranked by affiliation then
  role. Composer gains emoji, a link builder and formatting.
- **The broadcast feed is broadcasts again.** Room chat was reaching it two ways:
  messages were classified as room chat only if this app had joined the room, and
  the feed's history query had no filter at all. Now routed by stanza type and
  read with `room_jid IS NULL`. A Broadcasts / Alerts / All filter separates
  structure-alert bots from fleet pings.

### Dashboard
- **Top Kills ticker** — a full-width marquee of your most valuable kills over 90
  days, roster-wide or per character, from the same cached zKillboard feed the
  Killboard page uses.
- **Widgets ask what to show when you add them.** Character Wallet, Job Watch and
  Top Kills pick their subject in the add menu rather than carrying a dropdown
  forever in a tile that has no room for one.
- **Widgets resize honestly.** Content compacts through seven measured steps
  instead of being cut off: media shrinks first, then secondary lines, and the
  one fact a widget exists for is the last thing to go. The Active Jobs table
  drops columns by priority rather than scrolling ACTIVITY and PROGRESS off the
  right edge.
- **Latest Ping** now matches the pop-out layout section for section, with the
  formup, comms and doctrine links actually clickable.
- A refresh control beside the ✕, and an unread mail badge that is correct before
  you ever open the Mail page.

### Fixed
- **All-users installs.** `character_information.db` was created inside the
  install directory, which works for a per-user install and fails completely for
  an all-users one — Program Files is not writable and SQLite cannot create its
  WAL sidecar. It also meant every Windows account shared one set of characters,
  and that an update deleted the database. Now in `userData`, with a one-time
  migration that brings an existing database across.
- **Upgrading an existing Jabber database.** The room columns were indexed in the
  same batch that created the table, so on any database that predated chat rooms
  the batch aborted with "no such column: room_jid" and the migration below it
  never ran. Order is now tables → columns → indexes.
- Asset containers are priced by their contents — an Asset Safety Wrap showed
  N/A while holding a fortune. Numeric sorts now order the station and character
  groups too, not just the items inside them.
- Mail and Killboard default to All characters and remember the choice.
- The presence heartbeat says why it is off instead of silently disabling itself,
  and a release build with an empty `PRESENCE_URL` secret is now flagged in CI.

### Testing
- A stress fixture at real-user scale — 90 characters, 100,000 assets, nested
  containers — plus `npm run stress:data` and `npm run stress:render`. It found a
  45-second Assets render on its first run; see TODO.md.
- `e2e/widget-fit.spec.js` measures widget content fit at every size and asserts
  no widget hides content.
- 315 unit tests, 89 e2e.

---

## [2.0.0] - 2026-08-05
Early Warning: a full intel system that reads your in-game channels and tells you
what is coming, how far out, and how long you have. Plus a rebuilt ESI client
after a review from CCP developer relations, and a Fuzzwork fix after their
operator got in touch.

Major, because how the app talks to every external service changed.

### Added
- **Early Warning (Fleet Commander → Early Warning).** Reads your intel channels
  and tracks each contact's distance OVER TIME, so it can tell a gang closing on
  you from one ratting five jumps away. Built for the case where reacting late is
  fatal — barges sieged in a belt need 60–120 seconds to break, align and go.
  Validated against 12 023 real intel messages.
  - **Jumps lead, ETA follows.** Distance comes from the stargate graph and is
    exact; time is inferred from the contact's observed speed, so it is shown as
    "~2m" and dimmed further when that speed has not been measured yet.
  - **Track and trace.** A gang reported by four people across three channels is
    ONE contact, keyed on its membership so the row follows it from gate to gate
    rather than becoming a new contact in every system.
  - **Gang sizing** — solo / gang / large / fleet, with an optional sound above a
    size you choose.
  - **Custom alerts** — watchlist pilots, hulls, threat roles, gang size, bubbles,
    "only when closing", and contact-sheet standings ("a −10 within 8 jumps").
  - **Patterns** — which gates hostiles habitually come through and what hour they
    turn up, and it says nothing until there is enough history to mean something.
  - **Resumes after a restart** by replaying the last five minutes of the log, so
    a relaunch mid-op does not start blind. The replay itself never alerts.
  - **Live killmails (optional)** from zKillboard, which work with EVE closed.
  - Floating pop-out and a dashboard widget, sharing one row layout.
- **Diagnostic log (Settings → General).** Off by default. Records what the app
  does to a file so a bug report can carry evidence. Access tokens, sign-in codes
  and your user folder are stripped BEFORE anything is written, so the file is
  safe to attach — and the bug reporter shows you exactly what will be sent.
- **Demo Mode (Settings → General)** — a separate, fully-populated example profile
  for screenshots and walkthroughs. Your real data is untouched.

### Changed
- **One ESI client.** `ESI_BASE` was declared in eight files with full URLs
  hard-coded in a dozen more; there is now a single definition in
  `src/shared/esi.js` used by every window.
- **Versioned ESI routes are gone.** All 90 `/vN/` calls now use unversioned paths
  with `X-Compatibility-Date`, per CCP's guidance — new ESI routes are
  unversioned-only, so this stops a slow-motion breakage. Verified offline against
  ESI's OpenAPI spec rather than by probing.
- **Colour palette named for the job, not the hue** — Negative, Positive, Caution,
  Contested, Info, Liquid, Assets, Series 1–2 — each with a note on what it drives.
  Three swatches that were wired to nothing are gone.
- **Operational signals are no longer themeable.** The Beehive stand-down light was
  wired to the palette, so recolouring "losses" recoloured STAND DOWN with it.
- **Settings → Background is now "Wallpaper and Colour"**, and Panel opacity is a
  single control that works with glass on or off.

### Fixed
- **Fuzzwork 404 flood.** Every blueprint lookup called a path that does not exist,
  and because Fuzzwork sits behind the local SDE the failure was invisible to us
  while generating a 404 per blueprint at a free service run by one person. The
  parameters were meaningless and the response shape was misread as well. Thanks to
  Steve for getting in touch. The NPC station sync had the same fault twice more
  and now reads from the local SDE — no network at all.
- **Blank Industry page when viewing a second blueprint.** A selector matched an
  inline style by substring; the browser rewrites that attribute the first time
  JavaScript touches it, after which the selector hid the entire page — sub-nav,
  back button and all. It read as a frozen window.
- **UI transparency slider did nothing** in the default configuration, because glass
  redefines the same tokens further down the cascade.
- **ESI error-budget drain.** Structure lookups ran two half-blind rate limiters
  that kept refilling each other's holes, and every queued request resumed in the
  same millisecond after a pause. Speculative lookups now stand down first.
- **Fleet position changes re-measure existing contacts** instead of comparing two
  different rulers.

### Removed
- The public ESI `/search/` endpoint, which CCP has retired and nothing called.

---

## [1.7.3] - 2026-08-02
Map legibility in empire space, three security patches, and a guard so a broken
build on `main` can't go unnoticed again.

### Fixes
- **Region maps no longer overlap their own system names in empire space.** The
  Modern per-region view sizes each name pill from the text it actually contains, and
  once the canvas font fix in 1.7.1 took effect those widths became real for the first
  time. The zoom floor was still the constant tuned for the old (silently ignored)
  font, so long empire names collided — The Forge opened with 16 pairs of pills sitting
  on top of each other. The floor is now measured from the widest label and the closest
  pair in the layout. Null-sec regions are unchanged; empire regions open slightly
  closer in and pan.

### Security
- **js-yaml 5.2.1 → 5.2.3** (high) — denial of service via exponential parsing of flow
  collections. Reached only by the one-time legacy YAML theme migration.
- **tar 7.5.20 → 7.5.22** (medium) — denial of service via uncontrolled recursion on
  crafted long-path archives.
- **brace-expansion 5.0.7 → 5.0.9** (high) — denial of service via unbounded expansion
  causing an out-of-memory crash.

  `npm audit` now reports zero vulnerabilities.

### Maintenance
- **A red CI run on `main` now opens an issue** with a link to the failing run, and
  closes it again once CI is green. A corrupted `postinstall` sat on `main` unnoticed
  through a whole release cycle and cost 1.7.1 its Windows installer; this makes that
  state impossible to miss.

## [1.7.2] - 2026-08-01
Ships the Windows build that 1.7.1 couldn't produce, and fixes the "Start with Windows"
switch. Everything in 1.7.1 (below) is included — if you're on Windows, this is the
1.7.1 release.

### Fixes
- **The Windows installer is back.** 1.7.1 published only the macOS `.dmg`: the
  `postinstall` script in `package.json` had a URL accidentally pasted into the middle
  of it (`electron-builder<url> install-app-deps`), so `npm install` failed on the
  runner. That took out the release pipeline's test gate, and the Windows build job —
  which waits on that gate — never started. The macOS job survived because a POSIX
  shell splits the mangled command on the URL's `&` characters and still exits 0, while
  `cmd.exe` fails outright.
- **"Start with Windows" no longer switches itself back off.** The toggle was writing
  the Windows Run-key entry correctly all along — the *read-back* was wrong. Electron's
  `getLoginItemSettings()` splits the registry value on spaces without honouring the
  quotes around the path, so on any profile whose path contains a space (`C:\Users\Mia
  Panayides\…`, i.e. most people) it failed to match its own entry and reported
  `openAtLogin: false`. Settings then set the switch to "what actually took effect" and
  it flipped straight back off. (`executableWillLaunchAtLogin` is no better — measured
  `true` even with the entry deleted outright.) The preference is now stored in
  `config.json` like Minimize to Tray, with the OS call as the effect rather than the
  source of truth.

## [1.7.1] - 2026-08-01
A galaxy-map release. Sovereignty data is flowing again after CCP retired the endpoint
it came from, there's a new **Influence** overlay that paints alliance territory as a
glowing field, and the per-region view has been rebuilt so a region actually fills the
screen instead of stacking into a narrow column.

### Fixes
- **Sovereignty and Friends & Foes were silently blank.** CCP removed
  `/v1/sovereignty/map/` and `/v1/sovereignty/structures/` in ESI's **2026-05-19**
  compatibility snapshot. Because the app pins a compatibility date, both routes began
  returning 404 and the map quietly fell back to empty sovereignty — so every system
  read as unclaimed, the Sovereignty overlay showed nothing, and Friends & Foes had
  nothing to colour even though your alliance standings were loading fine. Both now
  read from the replacement `/sovereignty/systems`. This also restores the dashboard's
  alliance-space incursion alert, which shares the same data, and the sovereignty
  labels on the Classic map.
- **Sovereignty now refreshes on the endpoint's own 5-minute cadence** instead of being
  held for an hour.

### Features
- **Influence overlay** (Map toolbar → **Influence**) — a Verite-style territory field.
  Every sov system emits influence for its holder, that influence travels outward along
  the gate graph decaying per jump, and the result is painted as interlocking hex tiles
  where the strongest holder takes each cell. Neighbouring tiles won by the same holder
  fuse into one contiguous shape, with a glow pass over the top.
  - **Territory titles** name the holder on their own ground — biggest at the galaxy
    overview, smaller as you zoom in, and only shown once a territory is large enough
    on screen to carry the name, so the overview stays readable.
  - Follows the active overlay: per-alliance colours normally, or your own standings
    (your teal, +5/+10 blues, −5/−10 hostiles) under Friends & Foes.
  - System dots take a lighter tint of the territory they sit in, so dots and ground
    agree; systems outside anyone's reach keep the overlay's own colour. Region names
    step aside while the field is up, since the titles answer the same question.
  - Available on the Classic and Modern galaxy views (not inside a single region,
    where a one-holder wash would say nothing).
- **Region view rebuilt.** Regions were laid out on a layered grid — graph depth on one
  axis, position-within-layer on the other — which turned a chain-shaped region into a
  ribbon tens of layers long and two or three wide, i.e. a narrow vertical stack down
  the middle of a wide canvas. Regions now use the same force layout the galaxy overview
  uses for its clusters, seeded from the systems' true positions, rotated so the
  region's long axis lies across the screen, and fitted on both axes. Insmother went
  from a 550×4400 ribbon to 1630×1110 — all 110 systems on screen and legible at once.
- **Jump Bridges system markers** now mark the endpoints of *your* imported Ansiblex
  network. They previously came from a public IHUB list that ESI has since removed —
  and post-Equinox that list would have meant "every sov system" anyway, because an
  alliance claim now *is* a sovereignty hub.

### Maintenance
- **Map page chrome** — toolbar icons are now Material Symbols in the shared 18px slot
  instead of emoji; the two route planners read as actions rather than layer toggles;
  every control has a visible focus ring, an accessible name and a state a screen
  reader can't disagree with; show/hide is a class rather than an inline style; and the
  spinner respects `prefers-reduced-motion`.
- **The galaxy can now fail visibly.** If the bundled Static Data Export can't be read
  the map explains what happened and offers *Try again* / *Open database settings*,
  instead of a spinner that turns forever.
- Removed the map's manual refresh button (live layers poll on their own ESI cadence).
- Alliance ticker and name now come back from one batched lookup instead of two.
- Retired the unused layered-grid region layout (81 lines) now that nothing consumes
  its positions.

## [1.7.0] - 2026-07-27
A major update: two brand-new top-level tools (Faction Warfare and Mining Ledger), a
rebuilt Finances suite with an LP-store optimiser and trading tools, a Station Checkout
for shopping lists, correct blueprint icons everywhere, and a fitting ship browser that
now mirrors the in-game market tree.

> **Re-authenticate your characters** (Characters page) after updating. This release
> adds three ESI scopes — `esi-industry.read_character_mining.v1`,
> `esi-industry.read_corporation_mining.v1` and `esi-characters.read_fw_stats.v1` —
> and the Mining Ledger and "My Militia" views stay empty until each character grants them.

### Features
- **Faction Warfare tracker** (new nav → Faction War). Five views built on public ESI:
  - **Warzone Control** — both warzones with a live control split and per-militia cards (systems held & %, control tier + LP multiplier, pilots, kills, victory points).
  - **Systems & Plexes** — every FW system with owner/occupier, contested/vulnerable status and a capture-progress bar; filter by warzone or contested-only.
  - **Leaderboards** — top pilots and corporations by kills or victory points, all-time or yesterday.
  - **My Militia** — your faction, rank, enlisted date, kills and VP (needs the FW scope).
  - **LP & Tiers** — the warzone-control tier ladder with live faction highlights and a plex-LP reference that scales to a chosen faction's current tier.
- **Mining Ledger** (Industry → Mining Ledger). Per-character and combined mining yield from ESI, valued as raw ore *or* refined minerals (reusing the ore-reprocessing math), with a daily-yield view and corp moon-extraction timers. Accumulates a longer local history than ESI's 30-day window, and refreshes automatically on the endpoint's cache cadence — no manual sync button.
- **Finances suite** (nav → Finances) rebuilt onto a left tools rail (like Industry):
  - **LP Store optimiser** — ranks a corporation's loyalty-store offers by ISK-per-LP on live Jita prices, with sortable/resizable columns and blueprint build-valuation.
  - **Trading tools** — **Undercut Alerts** (your active orders vs the best competing order at their own station, on buys *and* sells) with an opt-in background watcher that toasts you the moment a new order is undercut; **Per-Item P&L** (realised profit per item, average-cost); **Profit Over Time** (daily/weekly realised profit); and **vs Jita** (every sell order compared to Jita 4-4 — the former standalone Market page, folded in here).
- **Station Checkout** (Industry → Station Checkout). Cross-references a shopping list against what you already hold in a chosen NPC station, Upwell structure, or even a specific container, and lists exactly what's missing with a Jita buy-cost — then copy the shortfall to Multibuy or spin it into its own shopping list.
- **Jabber ping-alert sound** — an audible alert on incoming pings, configurable under Settings → Jabber with bundled presets and custom-file upload.
- **In-app notifications** — non-blocking corner toasts (e.g. undercut alerts) and a centered confirmation toast for actions like "copied to Multibuy", so clipboard/actions no longer confirm only in the status-bar log.

### Fixes
- **Blueprint icons** now render everywhere instead of showing broken images: originals use the BPO icon and copies use the BPC icon (different colours, matching the game) across the Assets list, My Blueprints library/detail/jobs, and the LP store. The Assets list also spells out "Blueprint Original" / "Blueprint Copy" instead of a bare "Blueprint".
- **Fitting ship browser** now groups hulls by the in-game **market tree** (SDE market groups) instead of inventory groups, so special-edition and Alliance-Tournament hulls file correctly — e.g. the Chremoas now sits under *Special Edition Ships → Special Edition Covert Ops*, not under Covert Ops. Group rows also carry icons.
- **New Shopping List** button now works — it opened a `window.prompt()`, which Electron doesn't support; replaced with an in-app modal.
- **Component tree → shopping list** — the tree now has its own "Add this breakdown" button that adds exactly the tier you're viewing (T1 / T2 / raw), separate from the detail view's "Add direct materials", so you no longer get base materials when you meant the T1 breakdown.
- **Send to Game** on a shopping list now shows a clear centered "copied to Multibuy" confirmation instead of confirming silently.
- The blueprint detail view now shows its controls and buttons instantly (they no longer wait on the Jita price fetch).
- **macOS (Apple Silicon) build now launches.** Previous `.dmg` builds installed but the app silently failed to open with no Gatekeeper prompt — an unsigned arm64 binary is killed outright by macOS. The build is now ad-hoc code-signed so it launches. On first run, right-click the app → **Open** (or run `xattr -dr com.apple.quarantine "/Applications/EVE-Carbon.app"`) to clear the download quarantine. (Full one-click launch needs a paid Apple Developer ID + notarization, which isn't set up yet.)

### Maintenance
- Retired the standalone **Market** nav page; its Jita-benchmark view lives on as the "vs Jita" tab inside Finances → Trading.
- Removed a stray probe image from the working tree; extended the automated end-to-end suite to cover the new tools (Faction Warfare, Mining Ledger, Trading, Station Checkout, shopping-list fixes and the fitting market-tree grouping).

## [1.6.1] - 2026-07-25
### Features
- **Skills page — multi-character skill planner** (nav → Skills). Build a plan once and cost it against every character you own, side by side, with the fastest highlighted. Includes:
  - An in-game-style skill browser: 24 skill groups you can expand, each skill showing your current level as pips and I–V buttons to add it at a target level — no need to know skill names.
  - **Plan by goal** — search for a ship (e.g. *Rifter*) and it adds every skill needed to fly it; prerequisites are expanded automatically in training order.
  - Accurate time-to-train using each character's real attributes and **active implants**.
  - **Optimal remap** — brute-forces every legal attribute allocation to find the fastest for a plan, showing the per-attribute change and time saved.
  - **Booster cost optimiser** — prices learning implants and cerebral accelerators at Jita and recommends the most cost-effective route *and* the outright fastest ("money no object"), with total ISK cost.
  - Import a character's live training queue as a plan; export as a Multibuy list (to buy the skillbooks in-game), plain text, or an EVEMon `.emp` file. (ESI's queue is read-only, so no tool can inject a plan into the game.)
- **Contracts browser** (Finances → Contracts) — browse a character's item-exchange, courier and auction contracts with type/status/expiry, reward/collateral/price, and an expandable per-contract item list (included vs requested, with BPC/ME/TE detail). Uses a scope that was already granted, so no re-authentication is needed.

### Maintenance
- Removed accidentally-committed Electron user-data from the repository (a stray profile copy with caches, storage and cookies), and added `.gitignore` rules so it can't recur. Note: it remains in older tagged history pending a separate history rewrite.
- Removed a batch of dead code with no home: two orphaned source files (`wallets.js`, `fleetup.js` — both unloaded and unreachable at runtime), 22 unused preload bridge methods, and 18 superseded IPC handlers. Verified against the full test suite plus a per-page smoke test — no functionality changed.

### Fixes
- The navigation menu now keeps **Dashboard** as the second item (directly under the character selection) after the Skills page was added.

---

## [1.6.0] - 2026-07-24
### Features
- **EVE Mail client** (nav → EVE Mail) — read, reply to and send in-game mail, with folders/labels, unread counts, mailing-list support and a composer that resolves characters, corporations, alliances and mailing lists by name. Mail is fetched live from ESI and never written to disk.
- **Notification feed** (EVE Mail → Notifications tab) — the in-game notification list (structure attacks, war decs, bills, moon extractions, insurance payouts) with category filters and readable, parsed detail for each notification. Read-only, as ESI provides no write route.
- **Bulk appraisal** (Industry → Appraisal) — paste a cargo hold, loot pile or contract and get an instant Jita valuation with per-item breakdown, Jita sell/buy/split totals, m³ volume, and a rate modifier for buyback offers. Handles EVE's paste formats and correctly keeps items whose names end in numbers (e.g. "Cap Booster 400") intact.
- **Killboard** (nav → Killboard) — recent kills and losses with all-time PvP stats (ships/ISK destroyed and lost, ISK efficiency, solo kills, danger ratio, rank), filters for kills/losses/solo, and click-through to zKillboard.
- **Combined killboard overviews** — the killboard source picker now offers *All Characters* and *All Corporations* alongside each individual character and corporation, merging every source's feed into one timeline and aggregating the stats.
- **EVE in-game nav icons** — the navigation menu now uses authentic EVE neocom icons for the game-domain pages, at a larger 28px size, with Material Symbols retained for app-utility items.

### Fixes
- **Fixed the dashboard banner's killboard/rank column being permanently blank.** zKillboard now 302-redirects its stats endpoint and our HTTP helper doesn't follow redirects, so the request silently returned nothing and the column just hid itself. Now requests the redirect target directly.
- Fixed the welcome banner's net-worth figure being able to stick on "Calculating…" — the value is now retained and applied whichever of the calculation or the banner paint finishes last, and a cold cache shows liquid ISK immediately instead of waiting on market prices.

---

## [1.5.0] - 2026-07-21
### Security
- Removed `EVE_CLIENT_SECRET` from the codebase and build entirely — the app's ESI login already uses PKCE and never sent it, but it was still being bundled in plaintext into every shipped installer. Rotated to a new EVE application/client ID as part of this.
- Fixed a critical archive-extraction path-traversal vulnerability (swapped the unmaintained `decompress` package for `extract-zip` in the SDE download pipeline).
- Fixed a ReDoS vulnerability in `brace-expansion` (pinned across the electron-builder toolchain) and a quadratic-CPU vulnerability in `js-yaml`.

### Fixes
- **Re-login is no longer silent or spammy** — a character whose EVE login has actually expired now shows a clear "⚠ RE-LOGIN NEEDED" badge on its card (click to re-authenticate) instead of every feature failing quietly in the background.
- **Fixed SSO tab-spam** — a bulk resync (RESYNC ALL, or the periodic auto-refresh) that hit several characters needing new ESI permissions at once used to pop a browser SSO tab for *each one*, faster than MFA could keep up. Now flagged with the same re-login badge instead of auto-launching anything.
- **Fixed removed characters silently reappearing** — a race between concurrent background token refreshes and a user's "remove account" click could resurrect a character moments after removal.
- **Fixed remove/sync/favourite buttons on character cards being unclickable** — a z-index tie with the card's own hatch-texture layer was silently swallowing clicks in the top corner of every character card.
- **Fixed the Jabber "Wipe Database" button reporting success while doing nothing** — two compounding bugs meant a wipe could silently no-op.
- **Fixed the updater always offering the Windows `.exe`, even on macOS** — it now picks the platform-appropriate installer asset (`.dmg` on Mac, `.AppImage` on Linux).
- Fixed SSO login failing with "redirect URL does not match" after the client rotation above.
- Added a "Delete All Characters" bulk option as a fallback alongside per-character removal.
- Notification toasts no longer stack up unreadably — they now write to the existing console log bar/history instead.

### Features
- **In-app Alliance Pack editor** (Settings → Jabber) — build or edit a pack's SIG/Squad groups and comms channels through a form, no YAML editing required.
- The character-card favourite star is now an exclusive "default character" toggle — only one character can be default at a time, and it's the one auto-selected on every launch.
- The "N ONLINE" anonymous presence counter is always on (removed the opt-out toggle) so it reflects real usage.

### Under the hood
- "Wallets" nav page renamed to "Finances".
- Status bar reordered to Version | SDE | N ONLINE, with a separator between SDE and the presence counter.

## [1.2.1] - 2026-07-20
### Fixes
- **ESI compliance** — every outbound request (main process and renderer) now identifies the app per CCP's ESI best practices: `EVE-Carbon/<version> (contact email; +source repo)`, sent as `User-Agent` from the app and `X-User-Agent` from the browser-side renderer (Chromium drops User-Agent overrides). Previously several endpoints still sent a stale, unidentifiable `EVE-BPC-Calculator/2.0` / `EVE-Carbon/1.0` string with no contact info.
- **ESI rate-limit hardening** — a 420 (error-limited) response now pauses *all* outbound ESI calls until the server's reset window, instead of only backing off the one request that tripped it; the app also backs off proactively when the error budget or a rate-limit bucket runs low, rather than reacting only after being throttled.
- **Nav polish** — corrected icons on the PLEX for Good and Discord buttons.

## [1.2.0] - 2026-07-18
### Features
- **Killboard on the dashboard banner** — all-time zKillboard stats beside your character: ships destroyed/lost with ranks, efficiency, and overall rank for All-time / 90 days / 7 days, each with up/down trend arrows (same ticker style as the wallet widget). Click the section to open your zKill page.
- **"N ONLINE" counter** — anonymous count of running EVE-Carbon apps in the status bar (random per-launch session ID only; opt out in Settings → General). Backed by a tiny Cloudflare worker (`infra/presence-worker`).
- **EVE Server Status** nav button — live Tranquility player count with a green/red status light; opens CCP's status page embedded in-app, with a pop-out to your browser.
- **Fleet Commander → Fleet Fight Notify** — CCP's fleet-fight notification form embedded in the app, so FCs can warn CCP about big brawls without leaving.
- **Blur strength slider** (Settings → Background) — scales the frosted-glass blur of every surface from 0–200%.
- **Discord button** in the nav — joins the EVE-Carbon Discord.

### Fixes
- **Windows tray icon / minimize-to-tray** — the `assets/` folder now ships with the installed app (it was silently excluded from packaging), fixing the "Failed to load image" error and restoring bundled background presets. Icon resolution is now self-healing with fallbacks.
- **Desktop shortcut icon on Windows** — the shortcut's icon path was corrupted by an installer buffer overflow caused by the overlong app description; description shortened and existing shortcuts repair correctly on reinstall.
- **Dashboard legibility** — banner labels/values and Net Worth KPI text now use shared text-role tokens (light-gray labels, bright values) instead of near-invisible dark grays.
- **SSO verify** moved to `login.eveonline.com/v2/oauth/verify` (ESI spring-cleaning migration); no Swagger-era endpoints remain in use.
- **Release notes** — the build pipeline now extracts the changelog section matching the released tag, so every release shows its own notes.

### Under the hood
- **Consolidated data palette** — eight `--pal-*` tokens (+ `--chart-1…8`) in `styles/palette.css` now drive every chart series, KPI value, badge and status colour; built-in themes and the Settings palette editor override them, so re-colouring the app touches one file.

## [1.1.5] - 2026-07-16
### Features
- **Corporation industry jobs** — the Active Jobs list (Industry page), the Active Industry Jobs widget and the Job Watch widget now include your corporation's research/manufacturing jobs alongside personal ones. Corp jobs carry a **CORP** badge and are attributed to their installer; jobs you installed for the corp are deduplicated so they stay listed under your character.
- Corp access is probed gracefully per character (scope on the token **and** the in-game **Factory Manager** role are required) — characters without access simply contribute nothing. Results are cached per corporation, so several alts in the same corp cost one ESI call.

### Notes
- Uses the `esi-industry.read_corporation_jobs.v1` scope (already in the login scope list). If corp jobs don't appear for an older character, remove and re-add them via SSO.
- The in-app version of this build reports **1.1.4**.

## [1.1.3] - 2026-07-15
_Rollup of 1.1.1 – 1.1.3._
### Fixes
- **Beehive status** — classification and MOTD parsing refactored twice for accuracy (explicit status-line detection, fail-safe handling).
- **Dead code removal** — deleted orphaned per-page HTML and theme files (Jabber, Market, Planetary Interaction, Wallets, Carbon/Sirius theme copies); pages are built by the page loader.
### Polish
- New styles for the Industry Cost Index page, the ping alert window, and themes.

## [1.1.0] - 2026-07-14
### Features
- **Spatial glass design** across the whole UI — panels, widgets, modals and forms render as floating glass slabs (new `glass.css`, Windows 11 acrylic behind the window where supported).
- **Widget pop-outs** — dashboard widgets can pop out into standalone glass windows (new pop-out button + `widget-window.html`).
- **Planetary Interaction** — card footer and detail modal redesigned; bug modal modernized to match the glass look.

## [1.0.0] - 2026-07-07
**First official release.** 🎉
### Features
- **Fitting tool** — local-fit indicators, damage bars, and capacitor stability lines.
- **Navigation** — the last visited page persists across restarts.
### Security
- Subresource integrity + `crossorigin` on external scripts; DOM-XSS code-scanning fix; locator certificate-validation fix.

## [0.9.1] - 2026-07-03
### Features
- **Beehive status widget** (GoonFleet beacon status from the room MOTD) and a **Modern view** dashboard toggle.
- **Forum scraping** with an enhanced forum UI.
- **Fitting** — fit browse tree API and fitting UI enhancements.
### Fixes
- Certificate pinning for the Hammertime API (structure locator security).
- Better error handling in asset loading.

## [0.9.0] - 2026-06-29
### Features
- **Widgetized dashboard** — the dashboard is now a configurable grid: **drag, resize, add and remove** widgets, with the layout persisted per session. Widgets snap tight and reflow their contents responsively as you resize them.
- **New dashboard widgets:**
  - **Net Worth** split into three independent widgets — Net Worth (KPIs), **Wealth Growth** (12-month chart), and **Wealth by Character**.
  - **Wallet Balances** with a 24-hour up/down ticker — green ↗ / red ↘ change per character and combined.
  - **Skill Queue** — the selected character's training queue with a live time-remaining countdown (adds the `esi-skills.read_skillqueue.v1` scope).
  - **Market Quicklook** — pin items via local-SDE name autocomplete; live Jita buy/sell plus a 24-hour price-trend badge.
  - **Active Market Orders** — buy/sell orders across all characters with fill bars and expiry.
  - **Job Watch** — pin and monitor a single in-progress industry job with a live countdown; addable any number of times (one per job).
- **Persistent market ticker** — a scrolling bottom bar of top market movers with item icons, Jita prices, and green/red day-over-day change.
- **Always-on incursion banner** — pinned alert at the top of the dashboard when an incursion is active in your alliance's space.
- **Fleet Commander page** — fleet composition tracker and fitting simulator.
- **Calendar** — in-app iCalendar (`.ics`) parsing, plus forum integration.
- **Reactions Profit calculator** — card grid with detailed breakdown modals.
- **Resync All** — one-click background re-sync of every character.
- **Map** — wormhole-connections toggle.
- **Material Symbols icons** across the UI for a consistent look with the navbar.

### Fixes
- **Net-worth asset value** — fixed assets valuing to ~0 ISK when the global market-price fetch was rate-limited during cold start: an empty price map is no longer cached, prices keep a stale fallback, and poisoned values auto-recompute.
- **Wallet balances** — fall back to the latest local snapshot when the live ESI call is rate-limited, so balances never show a false 0 ISK (and a bogus −100% drop).
- **Cold-start self-heal** — Active Jobs, Skill Queue and Wallet widgets refresh automatically once the background sync warms ESI tokens; rate-limited calls fall back to cached data instead of blanking.
- **Asset locations** — fitted ships and their contents now group under their station instead of floating to the top level as "Myrm", "…'s Velator", etc.; fully unknown / inaccessible structures collapse into a single group rather than cluttering the list with raw "Location {id}" rows.
- **Market item search** — replaced the removed public ESI `/search/` endpoint with a local SDE search (with name autocomplete).

### Notes
- New scope `esi-skills.read_skillqueue.v1` (Skill Queue widget) — re-login may be required.

## [0.8.7] - 2026-06-26
### Features
- **Calendar groundwork** — iCalendar (`.ics`) parser, forum IPC handlers, and calendar styles.

## [0.8.6] - 2026-06-25
### Features
- **My Blueprints page** — major overhaul, plus multiple fixes.
- **Reactions Profit calculator** — card grid with detailed breakdown modals.
- **Resync All** — one-click background re-sync of every character.
- Industry buttons switched to **Material Symbols** icons.

## [0.8.5] - 2026-06-24
### Features
- **Automatic data syncing** and improved navigation (smarter nav button handling).
- **Assets** — database wipe function, enhanced sorting, sortable headers restyled (new `assets.css`).

## [0.8.4b] - 2026-06-23
### Features
- **Wormhole connections on the map** — live Thera/Turnur connections from the EvE-Scout API, with a map toggle.

## [0.8.3] - 2026-06-22
### Features
- **Friends & Foes map overlay** — systems colored by alliance standings (adds the `esi-alliances.read_contacts.v1` scope; re-login required for standings).
- **Stargate Planner** — plan sub-cap stargate routes from the map.

## [0.8.2] - 2026-06-22
### Features
- **Settings → General** — Start with Windows and minimize-to-tray options.
- **Jump gate import** — paste a jump gate list with validation for friendly gates; results and counts shown on import.
- **Orehold minerals calculator** — parse orehold contents and value the reprocessed mineral yield.
### Fixes
- Map jump-bridge toggle tooltip corrected.

## [0.8.1] - 2026-06-18
_First packaged release of the 0.8 line — includes the unreleased 0.8.0 and 0.7.6 changes below, plus multiple stability fixes._

## [0.8.0] - 2026-06-18
### Features
- **Trade hubs in Ore/Ice/Gas/Moon calculators** — choose between Jita, Amarr, Dodixie, Rens and Hek; prices come from the selected hub.
- **Skill- & standing-based market tax** — sales tax (Accounting) and broker fee (Broker Relations + faction/corp standing at the hub owner) are pulled from the character's ESI data instead of a flat number. Adds the `esi-characters.read_standings.v1` scope (re-login required for standings).
- **Sell / Buy / Split price method** — realistic fees: Sell = broker + sales tax, Buy = sales tax only, Split = midpoint.
- **Moon Calculator** — new tab. Values moon ore by its full reprocessing output (all moon materials + minerals) read from the local SDE; falls back to a primary-material estimate with a hint when the SDE isn't downloaded.
- **Character favorites** — star characters to pin them to the top of the list.
- **Current location everywhere** — shown on the Dashboard banner, the selected-character card, and each character card.
- **Jump planner → "Show route on map"** — highlights the plotted route on the galaxy map with start/end markers and auto-fit.
- **Map "You are here"** — marks the selected character's current system.

### Fixes
- **Reaction industry jobs** now show "Reaction" instead of "Activity 9" (Dashboard + Industry).
- **Jump freighter fuel & range** corrected to match Dotlan: added the Jump Freighters skill (−10%/level), fixed JF base fuel (8800 → 10000 isotopes/LY) and JDC range bonus (+25% → +20% per level).
- **Map labels** — region names now show (incl. Security overlay) when zoomed out; system names appear later so mid-zoom is no longer a cluttered mess.
- **CharDB transaction race** — serialized writes (`withTx`) to fix "cannot start a transaction within a transaction".
- **Terminal log mojibake** — main-process logs are ASCII-safe regardless of console code page; dotenv startup tip silenced.

### Security / deps
- Resolved **all 18 npm audit vulnerabilities** (2 critical, 10 high) → 0: electron 28 → 42, sqlite3 5 → 6, removed the deprecated `electron-rebuild`.

### Tooling / CI
- New staged CI pipeline: **lint → tests → coverage → build (win/mac/linux)**.
- Zero-dependency unit tests (`node:test`) for the trade and jump math, with coverage tracking.
- Added GitHub issue forms + PR template; `.env.example`; expanded `.gitignore`.
- New IPC: get-hub-prices, get-hub-meta, get-trade-profile, get-moon-reprocessing, get-skill-levels.

## [0.7.6] - 2026-06-18
### Fixes
- Improved asset location resolution and handling of unresolved names.

## [0.7.5] - 2026-06-18
### Features
- **Planet Size Mapper** — region selection with planet details.
- **Jump calc widget.**
- Code structure refactor for readability and maintainability.

## [0.7.4] - 2026-06-17
### Features
- **Market tab** — live sell orders with Jita price comparison.

## [0.7.3] - 2026-06-17
### Features
- **Single-instance lock** — prevents multiple app instances.
- Assets grouped by their resolved station.

## [0.7.2] - 2026-06-15
### Features
- **Wallets** — draggable grid with asset valuation.
- **SDE fetch** — download progress tracking and error handling; fixed the Fuzzwork SDE pull.
- **Assets** — type metadata and structure repair.
### Fixes
- Navigation fixes.

## [0.7.1] - 2026-06-09
### Features
- **Blueprint-aware asset valuation** and a sync queue for character data.

## [0.7.0] - 2026-06-09
### Features
- **SDE-first name resolution** with a persistent name cache for dynamic names.
- **Update modal** with auto-download of new versions.

## [0.6.3] - 2026-06-03
### Features
- **Salvage Calculator** with UI updates.
- YAML file handling (js-yaml).

## [0.6.2] - 2026-06-03
### Fixes
- Build pipeline fixes.

## [0.6.1] - 2026-06-03
### Fixes
- Build workflow now fetches the SDE for Windows and macOS builds.

## [0.6.0] - 2026-06-03
### Features
- **Automatic updates** — updater migrated to GitHub Releases for version checks and downloads.
- **Theme management** — IPC handlers and default themes.

## [0.5.5] - 2026-06-03
### Tooling
- Automated tag builds and releases via GitHub Actions; docs auto-update workflow; release-notes wiring.

## [0.5.4] - 2026-06-03
### Changed
- Automated build and release pipeline via GitHub Actions
- Added CI test build workflow on every push to main
- Added CHANGELOG.md for release notes
- Added Automated updater
- Alliance pack management features with UI integration

## [0.5.3] - 2026-06-03
### Added
- Major Jabber fixes
- Caching layer for SDE lookups
- Tabbed blueprint details views
- Faster blueprint loading

## [0.5.2] - 2026-06-02
### Added
- Fixed major issues with the Blueprint logic, design and calculations
- Added Shopping Lists
- Added draggable widgets to the dashboard

## [0.5.1] - 2026-06-02
### Fixed
- Fixed major issues with the BP Search functions
- Fixed major issues with the BP Calculations

## [0.5.0] - 2026-05-30
### Added
- Secure EVE SSO Integration — authenticate characters via EVE Online SSO
- Blueprint Library Management — sync, browse and organize blueprints from ESI
- Recursive Material Calculator — multi-level manufacturing trees via Fuzzwork
- Asset & Wealth Tracking — liquid wealth, market orders, item locations across character roster
- Built-in Jabber Client — XMPP connection to jabber.eveonline.com with director-only filtering
- Local SDE Database — SQLite EVE Static Data Export for offline item and type lookups
- Dynamic Theming — user-configurable themes saved locally
