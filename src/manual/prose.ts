/**
 * The hand-written part of the player manual. Each section is markdown with `{{gen:name}}` where a generated table goes
 * (src/manual/gen, expanded by build.ts). Write for the player: plain words, U.S. units, no developer talk.
 * Rule (CLAUDE.md): a new player-facing system adds its entry here or a generator for it, then runs `npm run manual`.
 */
export interface ProseSection { id: string; title: string; about: string; md: string }

export const GLOSSARY: ReadonlyArray<readonly [string, string]> = [
  ['Airlock', 'A two-door chamber on a dome. People and vehicles pass through it so the air inside stays sealed.'],
  ['Bedrooms', 'A house has about a bedroom for every two beds. The game puts couples and parents with their little ones together and gives another household its own room while one is free; someone with flu or dysentery gets a spare room. Pick a room yourself in Family, Quarters, Bedrooms. A room shared across households costs morale and sleep, and an illness spreads in it.'],
  ['Board', 'The clipboard drawer (N): vitals, the wave clock, what is different today, the radio and the log.'],
  ['Chip', 'One of the seven status badges in the top bar: threat, cash, food, water, power, needs you, and mood with fuel. Defense rides on the threat chip.'],
  ['Chronicle', 'The family\'s written history: births, deaths, weddings, eras. Find it in the Years drawer.'],
  ['Clinic', 'A clinic building works as a medical bay for the whole place: wounds heal faster, infections are rarer, the sick can be kept apart, and an epidemic spreads a quarter as fast. It also finishes the peace-year clinic project without a trained medic.'],
  ['Comfort pieces', 'Three small buildings in the Build tab\'s Comfort group: a fire pit, a play area and a porch. Each lifts the mood of the household while it stands within about 160 ft of a finished house (a porch must stand against one): a point or so of strain relief a piece, the second of a kind only a quarter as much and a third nothing, and all of them together stop at two and a half points. The play area is for the children most. A lit fire pit shows from the road after the collapse, a small give-away that lights out puts out.'],
  ['Cozy, Standard, Hardcore', 'The three difficulty levels. The Difficulty section lists exactly what each one changes.'],
  ['Defense score', 'A number from 0 to 100 for how hard the place is to take. The Defense drawer (D) shows what builds it and what is missing. It is also called the fortress score.'],
  ['Dome', 'A large enclosure over part of the place: earthen, geodesic, glass or arcology. It shields from weather and fallout and holds its own climate.'],
  ['Drawer', 'A panel that slides in from the right (or left) with its own hotkey. Only one is open at a time.'],
  ['Dynasty score', 'A running score for building a place that lasts. It grows with peace-year projects, long years and good eras, and pays a one-time boon at 250, 500 and 1,000 points. A rich start has none.'],
  ['Era', 'One disaster and what follows it. A family can live through several; the next era is rolled once the world settles.'],
  ['Established, Founded', 'Two long-run marks for a place that lasts. Established comes at year 12 (a small payoff); Founded comes after 20 years, two generations alive and a year of feeding yourselves. See The long game.'],
  ['Face cord', 'A third of a cord of firewood: the unit the Shop sells it in.'],
  ['Fortress reputation', 'What the county road says about the place: a score from the look of the walls, word of raids beaten, guards and warning signs. It keeps looters and burglars away, not organized crews.'],
  ['Fortress score', 'How hard the place is to take, and how hard the county road says it is. Opportunists keep away from a hard place. See Fortress reputation.'],
  ['Gate card', 'The decision that appears when someone arrives at the gate: take in, turn away, parley, warn off, defend and more.'],
  ['Hard choice', 'A rare card (twice a year at most, Standard difficulty only, never during a raid) with a real price on every answer: the last course of antibiotics and a neighbor\'s sick child, a family at the gate in a hard winter, a county man counting stores, a crew that offers to trade, a child alone on the drive, a wounded raider in the ditch, a guard caught stealing, a stranger\'s truck, a hungry boy in the pantry, a fever next door. Each answer shows what it costs and, where chance decides, the odds. Neighbors, humanity, the word on the road and the chronicle all remember. A devout adult is eased by mercy and weighed on by a hard answer; a hardened one the other way. A card nobody answers takes the answer of doing nothing.'],
  ['Hardiness zone', 'The standard gardening rating of how cold the winters get. A lower number is colder. The Regions table lists each region\'s zone.'],
  ['Hookup', 'The wiring or plumbing that joins a building to the power and water networks. The game does it for you within reach.'],
  ['Insider', 'A guard or newcomer who works for someone else and leaks the layout or opens the gate. A background check clears a person for good.'],
  ['Joiner', 'A newcomer who asks to stay. They bring cash, tools, food, sometimes a vehicle or a dog.'],
  ['Kin', 'Relatives who arrive and ask to stay.'],
  ['kW and kWh', 'kW is how fast power is made or used at one moment. kWh is an amount, like gallons in a tank: a 20 kWh battery runs a 1 kW load for twenty hours.'],
  ['Lean year', 'A year the harvest is forecast poor (drought, runaway heat, a famine year) while the shelf will not cover it. A pantry plan card comes up once: stretch rations, set a hunt, fish and forage quota, buy food ahead, or ask the neighbors for a share.'],
  ['Legacy work', 'One of three great stone buildings for an Established place: a chapel, a county library, an observatory. Each is paid for in five stages out of spare cash and takes years. See Years, Works.'],
  ['Lesson card', 'A small card that appears the first time something goes wrong (a thin pantry, low water, someone hurt). It says what happened and what to do, comes once per game and never stops the clock.'],
  ['Meeting hall', 'A plank hall for the table. Votes on house rules can come every 20 days instead of 30, the overruled side feels it less, and everyone is a little less alone.'],
  ['Net worth', 'Checking, savings, the brokerage account, cash in the safe and gold and silver at spot, less what is owed on the card.'],
  ['Operational', 'The five-line checklist: shelter, water, power, food, defense. A compound is operational when all five are in place.'],
  ['Overlay', 'A colored wash or mark drawn over the map: Sightlines, Terrain, Blueprint, Weak spots, Boundary. Open the View box to switch them on.'],
  ['Pantry', 'The stored food, item by item, each with its own shelf life.'],
  ['Parley', 'Talking with a crew at the gate. A good negotiator can send them away for little.'],
  ['Protection factor (PF)', 'How much a shelter cuts the radiation dose from outside: the outside dose is divided by this number. Every building shows its own.'],
  ['Pulpy', 'A disaster that is not grounded in real life (zombies, invasion, asteroid). Marked as such in the lists.'],
  ['Quarters', 'Where each household sleeps. Crowding causes illness and trouble.'],
  ['Quick-buy', 'The Shop\'s helper that fills the order with what the household is missing, without buying a one-time item twice.'],
  ['Rebuilding window', 'The quiet weeks after a wave, when no raids or gate threats roll: longer after a bigger wave and for each person lost; on Standard a lost wave earns a shorter one. See Raids.'],
  ['Ring', 'A line of defense: the outer wall, an inner yard, the house. A raid falls back ring by ring.'],
  ['Sally gate', 'A gate with two doors so a crew cannot rush through at once.'],
  ['Sandbox', 'A run that is not graded: Free build and God Mode, and the rich starts.'],
  ['Shelf life', 'How long a stored good keeps. Past it, food spoils slowly, medicine loses strength and gas goes stale.'],
  ['Standing orders', 'A policy (Off, Caretaker or Steward) that restocks and keeps chores going while you are away from the desk, at a fee. Worse than playing. See Family, skills and courses.'],
  ['Track', 'One of the outside systems that fail in a disaster: grid, fuel, stores, deliveries, hospitals, police, phones, banks.'],
  ['Vetting', 'Checking arrivals at the gates before they come in, to catch a sick person, a thief or a scout.'],
  ['Wave', 'A scheduled raid. The wave clock shows how long until the next one and how big it will be.'],
  ['Word from town', 'After the collapse the county road panel can tell you how the nearby town stands: bare shelves, dry pumps, no patrols or a roadblock at the bridge, a shut clinic, a dark town, a bank line, burned shops. You only know what has reached the place. On Standard and Hardcore that means a passer-by your family saw or a trade at the line within the last three days; with nobody watching, the panel says nothing has come from town. Cozy always shows it. It changes no odds or prices; it is for deciding when to stock up, send a run or stay home.'],
  ['Zoning', 'The county code, or the covenants of a 5-acre subdivision lot, judge what you build and where. Noisy works (forge, mill, workshop, machine yard, barnyard, garage) in view of the road within 160 ft of the drive, and more dwellings than the lot allows, draw complaints that slowly cool neighbors who are not yet friends; a clinic, meeting hall, schoolroom or trade post within 280 ft of the road earns goodwill. Nothing is forbidden. The Compound Board and the stake-out note tell you. More land allows more dwellings; a wall round the yard screens half the complaint.'],
];

export const PROSE: readonly ProseSection[] = [
  {
    id: 'welcome', title: 'Welcome', about: 'What the game is and how to use this manual',
    md: `Compound Builder asks you to build the family compound you would want when everything falls apart, then find out whether you were right. Building is the game: where you put the well, how thick the wall is, how far the house sits from the road. The disaster tests the build. It does not replace it.

A run has phases. **Peacetime** is a few years of cozy building under money, jobs, permits and neighbors. **Warning signs** follow: prices climb and the news gets darker. Then the **disaster**, then **survival**, and at the end a **report card** that tells you what your choices were worth. In Surprise mode you do not know which disaster is coming, so a good build hedges.

Fights are not twitch combat. A raid plays out from your walls, your sightlines, your people and your orders. The design is your skill.

This manual is generated from the game itself: every price, building, disaster, key and choice below is read from the same data the game runs on, so it stays current. The same text is in the game as the **Field Guide** (press I). The game is built for desktop browsers (a window of about 1280 by 800 or larger); phones and tablets are not supported.`,
  },
  {
    id: 'wear-and-heirs', title: 'Things wear out, and the people get old', about: 'Roofs, pumps, the generator, fences and trucks wear on Standard; the yearly patch or replace choice; who carries the place in ten years',
    md: `On **Standard**, the things you built get old. A roof lasts 20 to 30 years, a well pump 10 to 15, a generator 12 to 18, a wood or wire fence 15 to 25, a truck 8 to 12. Each has a wear bar on the Board under **What is wearing out**. A warning line comes at about 70 percent of its life and another when it is tired; nothing fails before that.

Each spring the family walks the place and lists what is wearing out. For each you can **Patch** (cheaper, takes about a quarter of a life off, less each time), **Replace** (as new), or wait. Waiting costs nothing now, but the Board prints the chance it fails this year, and every spring you put it off raises that chance by half again. A failure is always a specific thing: a leaking roof (a repair job), a pump that quits, a generator that will not start, a rotted gap in the fence, a truck that breaks down. After the shops close, patching and replacing use hardware, roofing, lumber and vehicle parts from the stockpile.

The Board also asks **Who carries this place in 10 years**: who is still working then, which trades only an older hand knows, and who the heir is. The heir learns from the best older hand a little every day, so a founder's trade is passed on before it is lost. Cozy and Hardcore do not wear out.`,
  },
  {
    id: 'how-it-teaches', title: 'How this game teaches you', about: 'Warnings, lesson cards, books and neighbors, and how to find an answer fast',
    md: `The game does not explain everything before you start. It would be a manual before it was a game. It teaches in four ways, and each of them is written down here, so a lesson you missed is never lost.

### Warnings come first

Every store the family lives on has a number in days: food, water, power, firewood, medicine, ammunition and fuel. The top-bar chips and the Board show them. A chip turns amber well before the shelf is empty and red when it is close. Almost nothing here hurts you without an amber and a red before it. If something did, read the Lesson cards below.

### Lesson cards

The first time something goes wrong (the pantry runs thin, the water runs low, someone falls sick or hurt, the cold gets into a person) a small card says what happened, why, and what to do. It comes once per game, one a day at most, and it never stops the clock. Every lesson the game can give is listed here, so you can read one before it happens:

{{gen:lessons}}

### Books, courses and neighbors

Skills grow with practice, and a course or a set of books (Shop, Courses & evenings) shortens it. A neighbor who knows a thing will often trade the knowledge, or the hands, for a favor. A skilled person changes the outcome of a job: see *Skills* in Family, skills and courses.

### Finding an answer fast

Press **I** for the Field Guide. Type a plain word in the search box (*well*, *tornado*, *gate*), or describe the trouble ("someone has a fever", "my water is bad"): the guide offers the entries that answer it. The page *Find it by need* lists every one of those phrases. When you open the guide from a panel, an **In the game now** strip at the top offers the entries for what you were just looking at (the Water page, a selected clinic). Each entry may end with a **See also** line that links to related entries.

<!-- need: how do I find something in the manual | where is the explanation for this -->
<!-- see: first-hour/Read the goal card | where/Where things are -->`,
  },
  {
    id: 'by-need', title: 'Find it by need', about: 'Say what is wrong in plain words and see what to read',
    md: `Each line is something a player in trouble might say, and the entry that answers it. The same phrases are matched in the Field Guide's search box, so you can type a sentence instead of a keyword. An entry in any section can add phrases of its own, so this list grows with the game.

{{gen:needs}}`,
  },
  {
    id: 'first-hour', title: 'Your first hour', about: 'A walkthrough from an empty lot to an operational compound',
    md: `### Start the game

<!-- need: the clock will not start | the game is paused and nothing moves -->

The new-game screen has three steps, each with a one-line note at the top. **1. Region** sets the weather, the storms and what land costs. **2. Land** is how the family lives (it sets your savings) and, further down the same page, the parcels for sale: acreage, water, soil and whether a house stands on it. **3. Family & play** is the family (a job sets each adult's skills and pay), a mode and a difficulty (see *Starting out* below). In Surprise mode you get several years of peace. In Scenario mode you pick the disaster and the time to prepare.

The game starts **paused** on day 0. A small card gives three short steps (a roof, a look at the food, the clock). The first two have a button that opens the panel the step is about (Build, then Supplies); only the third has **Start**, which runs the clock. **Space** starts it any time, and the **x** skips the tips. Nothing happens while the clock is paused, so look around and read the goal card first. Switching to another browser tab pauses the clock too; press **Space** when you are back.

### Read the goal card

<!-- need: what is the goal card | what does 2 of 5 done mean -->

The top of the screen shows one goal at a time. Under it the **Get operational** line ("2 of 5 done") counts the same five things as the small chips beside it (Shelter, Water, Power, Food, Defense), so the two never disagree. Once the card has moved on to Settle in, the chips show no count of their own, so you never see two. The goal list itself, read from the game on a bare lot:

{{gen:first-hour-goals}}

### The first month

<!-- need: my house is not getting built | an order is stuck | how long until the house is ready -->

Once the house is ordered or going up, the What-to-do card says when it should be done ("Your house is ready about May 14 (31 days)"): the county review days left, any delivery still on the road, then the labor hours over the hired crew of four, or over the family's own pace. A load that a later stage waits for (concrete in mud season) is already in the date, and a small line under it names that load and its day, or the goods still to get. It is an estimate, and it moves when you hire a crew or the family's hours change.

Some lines are nags: people sleeping outside with a motel offered, only a few days of food put by, a stuck order, the permit runner. Each has a **Snooze 7 days** link that hides it for a week. They also hide on their own while something you already set going covers them: a home with a permit in review, supplies on order or a crew on it covers the people-outside line, and food on order covers the thin-shelf line. With plenty in the bank the thin-shelf line offers a one-tap order of a month of staples (the price is on the button; nothing is bought until you press it), and if you leave it alone it folds itself after ten days with one line in the Log: the Board and Supplies keep the count. With a house under way the people-outside line stays quiet unless the wait is ten days or more and the cash covers the motel for the whole wait twice over; then the rent card comes back, and again nothing is rented until you press a button. Hunger that is already hurting is never hidden. A repair on a building that came with the land is not listed as a stuck order, and a stuck count over 60 days reads "over 60 days".

**Fix the basics** (the button reads "Buy staples ($415)" or "Buy staples and a crew ($X)", whichever it buys; under the card and at the top of the Build drawer) is one button for the chores that only cost money: a month of staples for the shelf when under two weeks are put by (what is already on order counts), the cheapest motel when people have no roof, and the crew for the house once its supplies are ordered. When the card already offers the same staples order as its own button, this one is not shown a second time. It shows each step and the total before it does anything; it skips a step the cash does not cover. If a crew is already on the house the game says "A crew is already on it." and does nothing more.

### After that: Settle in

{{gen:settle-in}}

### Peace-year projects and dynasty tiers

{{gen:peace-projects}}

### Elder years

{{gen:elder-years}}

### Legacy works

{{gen:legacy-works}}

### Do these in order

- **A roof.** Open **Build** (B) and stake a house. The Build menu shows what each piece costs if the family builds it and with a hired crew. A county permit can add a wait before work starts.
- **Water.** A hand-dug well is cheap and slow. A drilled well gives far more water but needs power for the pump. A cistern stores rain.
- **Food.** Check **Supplies** (S). Quick-buy in the Shop (M) will top the pantry up to 30 or 90 days. The Food chip is amber under 30 days and red under 7 (see *The top bar*).
- **Power.** Solar, a generator, a battery shed. Buildings join the networks on their own when they are close enough.
- **The way in and a fence.** A drive that works in snow, and a wall or fence with a gate.

### Learn the screen

The bar at the bottom opens the panels, and *Where things are* below says which panel holds what. Three to know on day one: **Build** (B) stakes a house, well or wall; **Supplies** (S) is the food shelf and your orders; **Land** (L) is parcels, fences and boundaries. The bar at the top is the clock and speed (**Space** pauses and plays; **1** to **4** pick 1x to 4x) and the seven chips: threat, cash, food, water, power, things that need you, and mood with fuel. Hover a chip to read what it means and what to do about it; click it to open the page behind it. Hover anything for a card. The **Lay out a starter compound** button only shows a plan (roof, water, power) with its cost; nothing is placed until you press **Place all**. Panels you do not need yet appear as the game decides they matter, so the screen starts small. Press **Esc** to close the top thing. Press **?** for a small card of every key, or **I** or **F1** to open this Field Guide. When two or more things go wrong at once (no food, someone hurt, water short), the goal card turns red and reads **Do this first**: one numbered list, worst first, each with its own button. To move the view, drag to turn it, use the wheel to zoom and right-drag to pan.

### Before the warning signs

Keep a cash reserve. The game warns you before it lets you spend yourself below the money you need to live on. Buy food and water before the shelves empty. Read the news ticker and the Board: warning signs come in three stages, early, middle and the last days.

The checklist rows, as the game words them:

{{gen:operational}}`,
  },
  {
    id: 'pillars', title: 'The four pillars', about: 'Food, water, power and defense',
    md: `Every compound stands on four things. If one fails, the others carry it for a while and then they do not.

### Food

Food is kept item by item in the pantry, and every item has a shelf life: sealed rice and beans last decades, flour about a year, cans two to five years, and frozen food about a year if the freezer has power. Mice get into sacks unless you set traps or build a vault.

Grow what you can: gardens, fields, orchards, a greenhouse, chickens, goats, bees and a fishpond. Crops follow the season and the soil. Put the surplus up by canning, drying or smoking, or keep it in a root cellar. Goats and cows bred on the place build a **line**: after 6, 16 and 30 kept births the herd counts as a settled, a good and a named line, giving 5, 10 and 15 percent more milk and 8, 16 and 24 percent fewer sick days. A line goes with its last animal.

The **food chip** counts days of pantry at the family's pace. On the Get operational list, the **Food** row ticks when something is growing **and** at least 30 days are put by, or when 90 days are put by with nothing growing. A garden alone does not tick it. If the planting is half built because the family's hours ran short, the row offers a hired crew.

If the pantry will run out within 90 days after the collapse, a plan card comes up (stretch rations, a hunt and fish quota, buy ahead, ask the neighbors). It comes again in the same year after four months, but only when the food is out within a month.

Stock for a sensible number of days with Quick-buy, then work toward growing your own.

### Water

A family drinks and washes with far more water than it expects. See the numbers below. A well gives a steady supply if its pump has power; a hand pump works without it; a cistern collects rain; a pond waters the garden but is not for drinking. Ground water can be hard, or carry iron or arsenic, and some regions have deep water tables. A filter makes stored water safe. The **water chip** shows days of stored water, or "Source OK" when a working well keeps the tanks full.

{{gen:utility-facts}}

#### Treating the drinking water

Hauled creek water, a well too near the privy or the barn, and rain off a roof can all carry what gives a family dysentery. On **Standard** the family boils its drinking water by default whenever there is fuel: about 2.4 lb of firewood a person a day (free on a house with power), and a clean drilled well costs nothing because there is nothing to treat. Cozy and Hardcore keep the older rule, where a filter, a filtration shed or firewood on hand counts as treated, until you pick a method on the **Water page** of Utilities (Supplies, then Utilities, then Water).

| Method | Takes out | What it costs and when it fails |
|---|---|---|
| Boil it | 97 % | Firewood. With no wood the family falls back to the next method, and the log says so. |
| Filter it | 90 % | Gravity-filter cartridges wear out (about a year for a family). A reverse-osmosis set counts too. |
| Bleach it | 85 % (70 % in cloudy creek water) | Plain unscented bleach, eight drops a gallon. A gallon bottle is $5 and treats about 9,000 gal. Scented or splashless bleach is not the same. |
| Sun it | 75 % | Clear bottles in full sun for six hours: free, but only on a clear day in the warm half of the year. |
| Do not treat | 0 % | Your choice. The chance of dysentery is whatever the source gives. |

A finished filtration shed treats all of it. When nothing can be done today the log warns that the family is drinking it as it is, and the Water page shows the chance of dysentery a day. Keep two methods stocked: a family with only firewood is one cold, wet week from untreated water.

**Toilets and trash when the pipes stop (Standard).** Nothing needs doing while the toilets flush. After the disaster hits, if the septic is gone or the water ran short, the family uses the privy (one seat serves six people), or a bucket and bags if there is none. When the county stops taking the trash they burn it in a barrel or bury it in a pit. A plan that keeps up costs nothing. A plan that does not builds up over days, and the log and the Most-pressing list warn you at a quarter of the way to bad, well before anything happens: after that come flies and rats at the sacks, a little more dysentery risk and a low mood, never a hard fail, and all of it eases once you fix the plan. Two choices on the **Water page** of Utilities, under *Toilets and trash*: a **pit privy** (free, but it seeps toward any well within 100 ft) or a **compost toilet** (a bucket seat and a bin; it needs about a bale of hay or straw for cover per 50 person-days, seeps a fifth as much toward a well, and works at half strength with no cover); and **burn trash** (handles most of it, but not during a wildfire) or a **trash pit** (always works, handles a little less). Traps and a concrete storeroom keep the rats out of the food. Where the privy stands, 100 ft or more from the well, is still the biggest choice.

The buildings that make and store water and power:

{{gen:utility-buildings}}

### Power

Power runs the pump, the freezer, the lights and the dome's climate. You build sources (solar, a generator, wind or falling water) and storage (batteries), and the game wires buildings to the network when they are within reach. Solar follows the season and the sky. A generator needs fuel, and gasoline goes stale in about six months unless you add a stabilizer. When the grid dies, the **power chip** shows what you can make yourself. When there is not enough, the Power page's priorities decide which loads are cut first.

Two units come up. **kW** is how fast power is made or used at one moment (a 5 kW turbine, a 1 kW pump). **kWh** is an amount, like gallons in a tank: a 20 kWh battery runs a 1 kW load for twenty hours. The power chip shows kW; batteries and daily totals are in kWh.

**Generator care** (Standard difficulty). A generator wears with the hours it runs, and gas past its shelf life wears it faster. Past about 80 run hours since the last service it runs rough and the oil goes dark: the Power section says so, with a **Service it** button (a tenth of a hardware kit and a couple of hours of a mechanic's practice). Someone with Electrical or Mechanics 4 or better does it on their own when it falls due, if a kit is on the shelf. Ignore it past about 140 hours and a running day can seize the engine; a seized generator makes nothing until it is repaired (half a hardware kit, in Projects). A hand with Electrical or Mechanics 2 gets the repair right; below that it can fail and spend the parts (a retry rolls fresh). A hand above level 3 in either also lowers the odds of a seizure. Cozy and Hardcore do not use this.

**The energy ledger.** The Power section sizes a winter day for you: the panels' output at the December sun with a gray-day haircut, against what the place used yesterday, then how many days the batteries and the fuel on hand would cover the gap. Read it in summer, before the first December, and add panels, batteries or fuel while it is cheap.

**Mending tools.** A tool that wears below a quarter of its condition gets a loose-handle warning before it gives out; mend it then. Every mend is an hour of mechanic practice (a better mechanic already mends a tool to a higher condition).

### Heat and firewood

<!-- need: the firewood is low | we are running out of wood | the stove went out | the house is cold at night -->
<!-- see: staff-hiding/Radiation, thirst and cold | family/The wood-gas unit -->
<!-- when: utilities/heat -->
Wood heats the house, and the Heat page in Utilities (T) shows the pile. The Shop sells it by the **face cord** (a third of a cord, about 500 lb). Wood has to season before it burns well: green wood takes about nine months, so wood cut now is wood for next winter. After the collapse the Shop stops selling wood.

From the first warning signs, and for four years after the hit, the What-to-do card works out how much wood a winter needs (with a quarter extra) and compares it with what you have: seasoned wood on the pile plus green wood still drying, which counts as two thirds. It asks you to order wood while the Shop is open and to mark trees to fell months before the cold. A pile that holds one ordinary winter is not enough for a second era that opens with an ash winter or an ice age. Once the seasoned wood is gone the stove burns green wood, half again as much for the same heat, and the house counts as heated while any is left. For what the cold does to people, see *Radiation, thirst and cold*.

### Defense

Defense is layers: a property line, walls and fences, gates, towers, lights, dogs, guards, an armory, a safe room, and the people who use them. The **defense chip** gives one number. The Defense drawer (D) breaks it into pages: the score, staff and reputation, walls and towers, the ground, houses, the road and checks. Higher walls cost more and take longer, and anything that shows food or light also tells the world you have it. A hard place makes opportunists keep away; a place with something to steal draws crews who are willing to try. See *Raids*.`,
  },
  {
    id: 'hud', title: 'Reading the screen', about: 'The top bar, the bottom bar, the drawers and every key',
    md: `### The top bar

<!-- need: what does this chip mean | a chip turned red or amber | what is the top bar for -->
The date and time of day and the speed buttons (pause, then 1x to 4x) sit on the left, then **seven chips**: threat, cash, food, water, power, needs you, and mood with fuel. A chip carries a symbol as well as a color, so you never rely on color alone. Hover for the reasons and a button that opens the right place. Click a chip to open the page behind it.

Two chips hold two things so the bar stays short, which is why the table below lists ten rows for seven chips. The **Threat** chip also shows the defense score when the clock is quiet and your defense is weak. The **Mood and fuel** chip shows whichever of the two is worse. A shared chip takes the worst color of its parts, and its hover card lists every part, so a critical one is never hidden. An **Owed** chip joins after cash only while you owe money on the card.

{{gen:chips}}

The **Food** chip colors:

{{gen:food-chip}}

### The bottom bar and the panels

The bar at the bottom sorts the panels into four captioned groups: **Run the place** (Build, Projects, Supplies, Utilities, Land), **People & world** (Family, Outside), **Protect** (Defense) and **Records** (Years, Board, Log). The Field Guide has no button; press I. Every panel opens at the right edge (the What to do now card stays at the left) and only one is open at a time.

{{gen:drawers}}

### Pages inside the panels

A long panel shows one page at a time, chosen with the row of chips under its title. A page with nothing in it yet has no chip, so a young game shows fewer chips than the lists below (Outside begins with The world and Security; Utilities has no Dome page until you build a dome).

{{gen:drawer-pages}}

### Keys

Letters open panels only in the Diorama camera and not while a tool is armed or a window is up.

{{gen:hotkeys}}

### The Board

{{gen:board}}

**Size of the place.** Once the household is a compound or bigger the Board shows a line for it: the stage (compound, hamlet, walled village, small town), how many points it adds to what the county can see from the road, how much oftener raids come and how much bigger the crews are. A bigger place is easier to find and a better prize, and it is also stronger. Cozy feels half of it, Standard all of it, Hardcore half again as much.

**The last one standing.** When one person is all that is left on the place and the rest of the family is gone, the log and the Years page say so once, plainly, and the Compound board keeps a red line at the top of Threats until it is no longer true. It names what is likeliest to kill them next (wounds, hunger, thirst, the cold, or being alone) and what can still be done: take in whoever comes to the gate, or go to the neighbors. If the last one goes, the run is over.

### Settings and saving

<!-- need: my save is damaged | how do I load an earlier game | I want to back up my game -->

- **Menu (the button at the right end of the top bar):** Compound board, Field Guide, Shop and money, New game, a Save block (Save now, when the game last saved, **Save / Load slots**, Export and Import), and the settings **Layout** (the new layout or Classic; Alt+L switches), **UI size** (a slider that scales the bars and the drawer). Settings are remembered on this device.
- **View box:** weather look, graphics quality, the **Diorama look** (a tilt-shift blur at the top and bottom of the picture; High graphics only), the frame-rate cap (60, 30 or none), the render resolution (Auto, 1x, 1.5x or native; Auto keeps a Retina screen cool and native is the sharpest), an **FPS** readout with frame time and draw calls, and the **Hit cinematic** switch (plays or skips the short film when a disaster hits; any key or click also skips it).
- **Colors (View box):** **Colors: color-blind safe** swaps the red, amber and green status colors for light blue, yellow and orange, which stay apart under red-green and blue-yellow color blindness. It changes the status chips and warnings, the Lanes and Fire overlays (their legends change wording to match) and the raid status dots, where wounded and down also get their own shapes. The standard colors are the default; the choice is remembered on this device.
- **Raid scenes:** **Raid blood** can be set to left out (Restrained): the fall and the grief stay. **Raid names** puts each defender's first name over their head, and **status dots** add a small mark beside it (green fine, amber wounded, red down, cross dead, gray held).
- **Show every tab:** early on the panels appear as they become useful; the small "show all tabs" button in Classic layout reveals them all at once.
- **Saving:** the game saves itself to this browser after most actions, about every minute while the clock runs, and when you hide or close the tab, and picks up where you left off when you reopen it. **Continue** shows the date and time of the last save. **Save now** in the menu saves at once and the line under it says how long ago the last save was; **Export** and **Import** write and read a file, for a backup or another device. Importing replaces the run you are in, after asking.
- **Save slots:** Menu, then **Save / Load slots** (also **Load game** on the title screen and **Load a save** on the game-over card) opens five named slots kept in this browser beside the autosave. Each slot shows its name, the in-game date, the day, how many people are alive, the difficulty and the region, and when you saved it. **Save here** and **Overwrite** ask for a name first (overwrite asks you to confirm), **Rename** changes only the name, **Delete** asks before it empties the slot, and **Export** writes that slot to a file. **Import from file** reads a file you exported. Loading checks the save first: if a slot cannot be read it says so, shows it as Damaged, keeps it as it is (you can still export it) and leaves your other saves and your current game alone. Loading from the menu asks first, then picks the game up paused with the Where we left off card; the game you left becomes the autosave's backup copy. Esc closes one thing at a time: a rename, then a confirm, then the window.

### Views and cameras

The bottom bar also has building views (Walls, Cutaway, X-ray), Underground, and the cameras: Diorama (orbit and pan with the arrow keys), Walk (eye-level, you steer), Fly (a free drone) and Tour (an automatic tour of the finished buildings with captions). The movement keys for Walk and Fly are in the Keys table above. The small compass in the bottom right corner always points its red end north; click it to turn the Diorama view north up. Walk, Fly and Tour close the open panel and the View box and fold the goal card to a one-line chip so the view is clear; H brings the panels back, and Esc leaves the camera and restores what was open. The View box holds the season and weather look, graphics quality, the frame rate cap and the overlays: Blueprint, Sightlines, Terrain, Weak spots and the property line. Photo mode keeps captioned pictures in an album and the chronicle.

### Overlays

{{gen:overlays}}

### Graphics quality

{{gen:quality}}

If the frame rate stays low, the game steps down one tier by itself. It never steps back up; you do that.`,
  },
  {
    id: 'where', title: 'Where things are', about: 'An index of what lives in which panel',
    md: `{{gen:where}}`,
  },
  {
    id: 'starting', title: 'Starting out', about: 'Modes, difficulty, regions and the money you begin with',
    md: `### Modes

{{gen:modes}}

Peace lengths: {{gen:peace}}

### Difficulty

{{gen:difficulty}}

### Regions

Each region has its own weather, land price, soil, water, wildlife, house styles and disaster odds. The hardiness zone is the standard gardening rating of how cold the winters get (lower numbers are colder); it tells you how long the growing season runs and which crops and fruit trees survive.

{{gen:regions}}

### The land

The lot you are offered has a shape: {{gen:lots}}.

**No two places lie alike.** The county road can run along any side of the land: look at the little plan on each listing (north is up; the red mark is the house site, the pale line is the county road, blue is water, dark green is woods) and at its *Lay* row. Some lots sit where two roads meet (the land across the second road is never for sale), on some the road bends away past the corner or stops there in a turnaround (a dead end), and on some another road meets it: across from the place, or at a crossroad down the way. The creek may cross toward the road, run slantwise, lie between the house and the road (the drive then crosses it on a bridge, a culvert or a ford), or run along the back. Woods may screen the road, stand at the back or down one side, be a planted shelterbelt round open ground, or give way to the rows of an old orchard (firewood and shade: it no longer bears). A few places have a farm pond (its own row on the listing): nothing is built in it and the drive goes round it, and it waters the stock, gives a few fish and helps at a fire (see *What the land gives*). Beyond your line the neighbors farm as the region does, wheat and center pivots on the Plains, walled hay fields in New England; land you buy goes back to grass. Compass words everywhere, the north wall or the west forty, are the real ones for your place, and so is the sun: a place whose road is on the north has its back to the south.

**A corner lot can have a second gate.** A corner lot has a second county road along one side. Once the first drive is in, *Land, The place* offers a second gate on that road, priced and built like the first drive: a contractor digs it in peace, and after the collapse a man with a tractor does it in twice the time. It joins the first drive on the way to the yard. Every wall it crosses gets a gate of its own. Deliveries and visitors take whichever gate is nearer to the house. The price is privacy and safety: about half as many people again pass the place, on a road a roadblock at your first drive does not cover, and there is a second way in to wall and watch. You can close it up again for $1,200, and then a corner lot is like any other.

### Buying more land

Late in the game, idle money can buy the forty next door (Land tab). It is optional and works in every difficulty. Each parcel you buy costs more than the last (about 15, 35, 60 and 90 percent over the asking price on the next four), and you can only buy a parcel that shares an edge with land you already own. Signing pays the price plus a survey and recording fee, then the county takes two to eight weeks (longer in a strict county, and longer for each parcel) to record the deed: until then the land is the seller's. If the county and the banks fail first, the deal falls through and the money comes back. What it costs afterward: more property tax (the price goes on the assessment, and Cozy's reassessment applies), a yearly upkeep for the longer property line, and a longer line to wall or patrol. What it brings: pasture for stock, timber to fell, creek bottom and game, hay ground, and room for fields and joiners' homes.

A neighbor in a bad way may offer to sell. When a household next door has a burned barn, a raid, sickness, a poor harvest, an old person alone, or a deep debt to or from you, and one of its parcels shares an edge with your land, one card can come up with the offer (the clock waits for your answer). **Buy the place** signs through the same ladder: the asking price is the going rate for your rung, cut a few points for each trouble they are in (never below 55 percent) and a little higher the more cash you hold, with any favors or debts between you settled in the price and cleared. The survey fee, the closing wait, the tax and the line upkeep are the same. When the deed records, a few cases of food, sometimes a goat or two, and one grown person from the household (who asks at the gate like any arrival, and can be taken in, tried or turned away) come with it. **Decline** cools them a point and they will not offer again for a year. **Not yet** costs nothing, and they may ask again in about six weeks, twice at most. A card nobody answers counts as Not yet.

### How the family lives

{{gen:lifestyles}}

### Their outlook (optional)

On the last setup step you can give the family a lean: Neither (the default, nothing changes), Prepper or Dreamer. It is applied once, when the game starts, and it is written in the chronicle. The trade is small and about even: the cash moves by about a tenth of the budget (less for the prepper, whose stores make up the rest).

{{gen:archetypes}}

A rich start has no outlook to pick.

### Rich starts

{{gen:rich-starts}}`,
  },
  {
    id: 'shop', title: 'The Shop', about: 'Every good for sale, its unit, price and buying advice',
    md: `The Shop (M) sells everything raw. Prices are 2025 rural retail prices, rounded, and they move with the news: they climb in the warning signs and in shortage. Orders arrive after a short wait. After the banks fail you pay cash from the safe, and later it is goods for goods.

**Quick-buy** helps fill an order. It never buys a one-time item twice. Its advice per good is in the last column of each table. These kits fill several shelves at once:

{{gen:shop-presets}}

### Food

Calories here means the food Calories on a nutrition label, for the whole unit sold. A working adult needs about 2,400 a day (a child about 1,700), so a 54,000-Calorie bucket feeds one adult for about three weeks. "Keeps" is how long the food stays good. "Not sold" means you can only grow, hunt or put it up yourself.

{{gen:shop-food}}

### Shelves

Prices are at the start of a game on Standard.

{{gen:shop-goods}}

### Other goods

{{gen:shop-other}}

### Money (the Money tab)

{{gen:money-accounts}}

### What a place costs to keep (Paperwork panel)

{{gen:money-sinks}}

### Gold and silver (the Gold & silver tab)

{{gen:metals}}

### The black market (the Guns & ammo tab)

{{gen:black-market}}`,
  },
  {
    id: 'build', title: 'The build kit', about: 'Every building, wall and line with its cost',
    md: `Open **Build** (B), pick a piece and place it. Rotate with **R**. A building shows its footprint, what it gives, and two bills: the cash if the family builds it themselves (using their own logs and labor) and the cash with a hired crew. Work takes the household's hours, so distance and skill matter. Some pieces need a county permit and a wait.

Prices below are at the start of a game on Standard. Fences, walls and lines are priced per 100 feet.

**Walls and roof looks.** Houses (cabin, log house, cottage, guest house, mom's house, farmhouse, modular home) and wooden outbuildings (outhouse, coop, sheep barn, barn, schoolroom, grain mill, trade post, meeting hall, clinic) let you pick how they look when you place them. A card with swatches appears while the piece is armed: walls in board and batten, lap siding, painted lap siding, log, fieldstone, stucco or cedar shingles (outbuildings skip stucco), and a roof in standing-seam metal, asphalt shingles, cedar shakes or sod. It is a look only: price, hours, fire, cover and heat do not change, and a stone house, adobe house, lodge or container house keeps its own walls. Select the building later (Projects tab, Look and furnishing) to change it for nothing.

**Watching it go up.** A building shows its stage as it is built: lime and stakes, the foundation and slab, the floor deck, the wall frame, rafters, roofing, siding and the finish, then the finished look you chose. While work goes on, a stack of lumber sits by the site and shrinks as the stages use it up, a ladder leans on the wall from framing to the last of the siding, and up to four workers appear while people are on the job: the family hands building it, or a hired crew in its weekday hours (8 to 5). It is a look only: it costs nothing and changes no rule.\n\n**Furnishing sets.** A finished home takes four sets from the same section: Dining and pantry, Bedroom, Sitting room and Workroom. Beds and the stove already come with the house and are what the game counts; a set adds the table, chairs, shelves, dresser, armchairs or workbench against a free wall (it never blocks a door). Each costs one bundle of lumber, the main home (the biggest finished one) gets a tenth of a point of mood relief per set (four sets, 0.4 together), and a small house has room for only some of them. Take them out any time; the lumber is not returned. They show in the cutaway (**V**) view. *Furnish what fits* puts in as many as the floor and the lumber allow.

**Room kits by use.** Six more kits join the four furnishing sets in a finished home's Look and furnishing section: Kitchen (a counter run with a sink, an icebox, jar shelves and a work island with stools), Bunk room (two bunk beds and a trunk), Workshop (a bench with a vise, a pegboard tool wall and a table saw), Sick room (two cots, a washstand, a supply cabinet and an exam lamp), Gun room (two steel racks, ammo cans and a cleaning bench) and Schoolroom corner (a chalkboard, a teacher's table and two school desks). A kit costs one bundle of lumber and gives the same tenth of a point of mood as a set (the four-set cap holds), shows in the cutaway (**V**) and x-ray views, and goes against a free wall clear of doors, walls and the house's own furniture; where no wall run is long enough it stands free in the room with a walkway behind it, or takes a smaller form, and a very full home may still have room for only one or two. *Furnish what fits* now picks by the home's job: a kitchen first, the bunk room when more people live there than there are beds, the schoolroom corner when children live there and no schoolroom stands, the sick room when someone is hurt, the gun room only when the place owns guns. The card lists what the home suggests.

**No two homesteads alike.** Houses and wooden outbuildings are not stamped from one mold. Each building gets its own look from its place on your land and the region you bought in, and keeps it for good, through save and load and rebuilds. The roof is a little steeper or lower (snow country and New England steeper, the desert and Hill Country flatter), the eaves deeper or shallower, with bare rafter tails or small brackets under them. Farmhouses may carry dormers, barns a cupola, and sheds and barns a louvered or round vent in the gable. Porch posts are square, chamfered, turned or plain logs, with picket, cross-braced or rail guards; windows have four, six or no panes, plain or pedimented heads, shutters and flower boxes where there is room; a door may have a small hood and its own color. Chimneys come straight, slim or shouldered, in fieldstone, brick or stucco, with a crown, a rain hood or clay pots; a stovepipe takes a cone, a flat hat or a cowl. Paint follows region and age: clapboard in white, sage, butter, blue or barn red, vinyl and gray on newer houses, stucco in the Southwest, shake roofs in the Northwest and New England. A wall or roof finish you choose (Walls and roof looks) always wins, and the chimney, porch posts and trim follow it: a stone wall gets a fieldstone chimney, a log wall log posts and dark trim. It is a look only: price, hours, cover, heat and fire do not change.\n\n**How old a building looks.** A finished house or outbuilding shows its age: new (under two years), lived-in (two to eight) or worn (eight and over), counting each repair still owed as a year and a half more weather and a lost roof as three. The game's weathering already grays wood and rusts and fades roofs; the age state adds patches on the walls (grime and, when worn, moss at the foot, faded chalky paint and rust streaks under the eaves and windowsills), a slight sag to the eaves, gutters and porch beam, and, when worn, a few roof sheets replaced in a different metal. It is a look only. The selected building's Look and furnishing section has an Age line, for example "Worn: 12 years old, repairs owed".

**What damage looks like.** A building shows what happened to it, and the repair stages. A fire soots the walls and burns a hole in the roof with the charred rafters showing (embers glow there for the first days); wind, a quake or a blast under an open roof job puts a **blue tarp** on the damaged slope; broken windows are boarded up, worst ones first; a house whose windows were shot out and whose crew broke in has its **door forced**, then boarded over once the family starts work. A flood leaves a muddy **waterline** on every wall at the height the water reached, for more than a year; a retaining wall that let go leaves a **heap of earth and stones** against the back wall; a quake cracks the walls. While the family works a repair the tarp shrinks and **pale new boards** go on; they stay bright for about five months and then weather. A building that was destroyed shows its wreck until it is rebuilt. This is how the place looks, not a new rule: what it costs and how long it takes is in Projects. The soot and bullet holes a raid leaves on walls are drawn the same way. In the Cutaway and X-ray views these marks are hidden with the walls.

**Reading a base in Blueprint.** The Blueprint overlay (View box) labels each wall with how much of a crew it stops and whether a crew needs a ladder or a charge to get over it, each tower with its type, how far it sees and any floodlights, gun or turret, and the drive's gate with its kit: double gate, intercom and camera, caged motor, gate house. A floodlight tower says when its lamps come on (at a threat, all night, or switched off); at rest it shows only a faint glow at night. From far away the labels shrink to names and fade so the plan stays readable; bring the cursor near a name, or fly in, to open its full card.

{{gen:build-kit}}`,
  },
  {
    id: 'dome', title: 'Domes', about: 'The four enclosure tiers, air, plant, climate and bunker rooms',
    md: `A dome shelters part of the place from weather and fallout and keeps its own air and climate. It has a buried skirt so tunnelers cannot dig under it, and an airlock and sally port as its main entrance. Size it while placing with **+** and **-**. A sealed dome has a finite air supply until you add an air plant, and it needs power to hold its climate. The Utilities drawer has a Dome page for lockdown, the air clock, filtering, the closed ecology and climate.

{{gen:dome-tiers}}

### The world outside a dome

After a real disaster the land outside the domes goes dead. The sky, the ground and the trees follow the disaster; inside a dome the grass and trees stay green and the sky stays clear, so the shell shows what it is holding out. It is a look only: nothing in the game changes because of it, and it fades in from the impact as the collapse takes hold.

| After | The land outside looks like |
| --- | --- |
| Nuclear war, reactor meltdown | **Fallout:** a gray ash sky, a dim sun, dead gray-black trees and an orange glow on the horizon. |
| Wildfire, runaway heat | **Scorched:** burnt black earth, charred stumps, columns of smoke and a red sky. |
| Ice age | **Ice age:** frozen white land, a blizzard, snow-bound dead trees and a pale blue sky, with an aurora at night. |
| Drought | **Dust:** an ochre wasteland, a small pale sun and dust in the air. |

### Air and water

{{gen:dome-air}}

### The plant

{{gen:dome-plant}}

### Climate and heat

{{gen:dome-climate}}

### The bunker

{{gen:bunker-rooms}}`,
  },
  {
    id: 'farm', title: 'Farm and kitchen', about: 'Crops, seed and soil, livestock, preserving and the table',
    md: `Food you grow beats food you buy. A field is a quarter acre and grows one crop a year; a garden covers the vegetables a field cannot. The Supplies drawer (S) has a page for fields, the kitchen and the animals.

### Field crops

{{gen:crops}}

### Seed, soil and rotation

{{gen:seed-soil}}

### Livestock

{{gen:animals}}

### Pigs, breeding stock
{{gen:swine}}

### This week and the chore calendar
{{gen:weekly}}

### Haying
{{gen:haying}}

### The kitchen garden
{{gen:garden}}

### Orchards
{{gen:orchard-fruits}}

{{gen:orchard-care}}

### Greenhouses and tunnels
{{gen:greenhouse-tiers}}

### Bees
{{gen:bees}}

### The sugar bush
{{gen:sugar-bush}}

### Keeping food

The kitchen puts the day's glut by in jars, on screens, in crocks, in salt or in the freezer. Its capacity depends on the cook's day, lids, fuel, and the gear you own.

**Jars can fail, and the game tells you.** On Standard each jar is checked the morning after canning, and a jar whose lid did not pull down (a wet rim, too little headspace, a chipped lip, a hurried canner) is thrown out: about 8 % of jars for a beginning cook, 5 % at skill 3, 2 % at skill 6, never none. Practice in the kitchen is what lowers it. The jars that pass are safe for the shelf only if the canning method was right: a pressure canner for vegetables and meat, because a water bath can't make a low-acid jar safe from botulism, and the game does not offer it. **Heat spoils what is kept in the house.** On Standard, a heat wave or a desert summer ages oil, flour and the other cool-kept foods faster than the calendar unless you have a root cellar, a basement or a bunker storeroom. The log tells you the first time it happens.

{{gen:kitchen-methods}}

### Weather and the work (Standard difficulty)

Every day has weather: a high, a low, rain in spells, and frost nights in spring and fall. The Season page of the Farm tab (Supplies drawer) shows today and a three-day outlook. You read the outlook from the folk signs, free and right about six times in ten for tomorrow, or from an emergency radio or a ham rig, right about nine in ten. A forecast says its own odds ("about 7 in 10") and is wrong exactly that often. The Season page also keeps the family's tally of how often the signs held: it improves the signs, up to about eight in ten over roughly 150 days. After a satellite loss the radio is no better than the signs.

- **Frost.** The real last frost varies year to year, so a late one can come after the median date. The family sows only when no frost is in tonight's or tomorrow's outlook. A frost on young seedlings costs 12 percent of the field crop (up to 30). A frost on an uncovered garden costs 30 percent (up to 40); the first hard frost of fall takes 10 percent of what is still standing. The Cover the beds button (Season page) spends a bale of hay a bed for tonight and saves the garden.
- **Dry spells.** After 14 days with no real rain in the growing season the garden is watered by hand from the tank, 40 gallons a bed a day, never below a drinking reserve of about nine gallons a head. A graywater system waters it free. Unwatered days cost the garden 1.2 percent each (up to 15) and the fields 0.6 percent (up to 12).
- **Work in the weather.** Outdoor work slows above 90 F (by the hour, so the afternoon, not the dawn, up to 30 percent), below 15 F, in rain or snow (10 to 15 percent) and in mud for hauling, wood and building (10 percent). It never falls below 60 percent. Indoor duties are unaffected.
- **Mud.** Heavy rain in the last three days, or the spring thaw in cold country, makes the drive mud. Without a gravel drive a delivery truck is a day late. A gravel drive ends it. In a cold region the county also keeps heavy loads (concrete, tanks, containers, septic tanks, excavators and drilling rigs) off its roads until about two weeks after the last frost: those wait, and the rest of the order (food, tools, medicine, lumber, hardware) comes on the usual truck.

Cozy and Hardcore do not use any of this.

### The table

{{gen:dishes}}

### What the land gives

Geography decides what the woods and the water give a family. Open the Land drawer and its "What it gives" page. It lists, for this region and this season, the game on your acres, the foraging open now, the water sources and the choices worth buying.

- **Foraging.** Wild greens come in spring, berries in summer, nuts in fall, and mushrooms in spring and fall. The Appalachians, the Ozarks and the Pacific Northwest are rich; the desert and plains are poor. Foragers work from the same Hunt hours as the hunters, a picked-over patch gives less, and it refills over the year. Mushrooms can poison: someone without Hunter 2 skips them unless the family is hungry.
- **Overhunting.** A kill leaves a mark that lasts years. On a small place a few kills thin the woods, and the woods then refill slowly. Rest the land and it recovers over about eight years.
- **Trap line and waterfowl.** A trap line ($140) pays in fall and winter, about three times what loose snares bring. Ducks and geese come down the flyway in fall where the place has a creek or pond.
- **Farm pond.** Some places come with one. **Stock water:** hens and stock drink from it, or from a creek, which takes about 15 percent off the Livestock chore; not in a drought, after fallout, or when the pond is iced over. **Fish:** the pond has its own bass and bluegill, caught with the Hunt hours by a family with fishing gear (and a license in season, in peacetime). Expect a catch every few weeks, never more than a creek on the place gives; fish it hard and it thins, rest it and it comes back in about a year. **Fire:** a building on fire within 300 ft of a pond or creek gets the most help from a bucket line or a hose, and water farther off on the place helps half as much. It is not drinking water, and it does not water the garden: a dug pond from the Build menu does that.
- **Water by terrain.** Snowmelt makes a creek run high and muddy in spring: filter or boil it. A spring runs strong at the melt and thin in late summer; an open spring can make people sick, and a spring box ($450) keeps it clean and catches about a fourth more. After dry years the water table falls: a hand-dug or shallow well can run short or dry, a deep drilled well barely notices. The readout also gives the gallons a 1,000 sq ft roof catches in a year where you live.

Standard only: Cozy and Hardcore keep the older hunting and water rules.`,
  },
  {
    id: 'family', title: 'Family, skills and courses', about: 'Jobs, skills, courses',
    md: `The Family drawer (F) shows everyone on the place. A job drives a person's starting skills and a day's pay; skills rise with use and slip when left alone; courses give a certificate and a floor level.

### Cats, and letting a pet go

A cat ($45 in the Shop, Medical & household) lives in the house or the barn (the Dogs page, under the dogs). A working cat (grown, well, fed) cuts the mouse losses in the sacks, the seed, the fresh food and the feed: one by about a third, two by half, three by 58 percent. A house cat counts for 0.7 of a barn cat. A cat eats about 250 Calories a day: a 40 lb bag of kibble lasts about a year, or it eats the family's scraps. Strays sometimes turn up at the barn (Standard): take one in, put out a dish for a can, or send it on.

On Standard a cat is a pet, not a tool. The yearly vet visit (a clinic bill while the town is open, otherwise a dose of the vet kit or the medicine shelf; vaccines need the clinic or the medicine shelf) keeps the flu and worms away. An unvaccinated stray gets sick far more often. Barn cats get hurt and are lost to owls, coyotes and the road about 7 percent of the time a year (half with a guard dog). From ten years old a cat may get kidney disease: fluids and a diet hold it for about three months at a time, and nothing cures it. On Cozy and Hardcore a cat is a comfort and a mouser only.

When a dog or a cat that is not old has been badly sick or hurt for five days running, one card asks what to do: **let it go** (a vet's bill or a dose from the medicine shelf; it is quick and gentle, and the family says goodbye first), **try one more treatment** (the card states the vet's honest chance and the price; if it fails the card returns in a week), or **wait** (nothing now; the card returns in two weeks, and a pet that has hurt for two weeks and more weighs heavier when it dies). Standard only.

### Temperament, friends and rivals

Everyone has two visible traits under their name (hover for the details). Each does one concrete thing: **cheerful** lifts their own mood a little every day; **worrier** weighs on them more under threat or just after a fight; **night owl** and **early bird** make the roster prefer them for, or off, the night watch; **steady hands** freeze about 15 percent less at the alarm; **tender-hearted** feel a loss about 20 percent more. The same person always has the same two.

People who share work hours become friends, rivals or, at the teaching duty, mentor and pupil. Two rivals put on the same work duty for two hours or more in a day each work at about 94 percent, so the roster tries to keep them apart. A friend or mentor at home steadies a person in a fight (about 15 percent less freezing), and whoever carried you in under fire counts for more. When a friend or mentor dies the loss is grieved like a close relative's.

To keep someone on a job, pin them: the Schedule tab's duty menu, or the "pinned" button under their name in the Family drawer, which hands them back to the planner. The planner honors a pin first whenever there is work of that duty.

Birthdays get a line of their own at 1, 6, 12, 18, 40 and 65 (the 18th is the coming-of-age line); every other birthday is folded into one "This year's birthdays" line late in December. Parties still lift morale.

A line that keeps coming back with nothing new in it is folded in the Log into one counted line, for example "Frost likely tonight (...) (x34, days 20 to 91)": frost warnings, fog and forecast mornings, a standing trade route that stays short ("You were short for ..."), the last of a delivery carried in, mice in the pantry, the motion light and wildlife passing at night, a household that did not show for a load, and small daily-life lines. The line shows the latest wording and moves to the bottom with the newest day each time it comes around again, and a new season starts a fresh line. Warnings that change what you should do, raids, health and every first occurrence still get their own line.

### Habits and household stories

Each person also has one small **habit** (about one in five have none), shown in italics under their traits: a **tinkerer** learns mechanics and electrical work about 25 percent faster, a **bookworm** learns about 20 percent faster while the shelf has a manual or a medical book, a **storyteller** lifts everyone else's mood a little, and someone who **likes quiet** needs an afternoon to themselves and finds a house of eight or more wearing.

Some things happen on their own, and each costs hours or rest rather than punishing:

- **Only one hand.** When a single person is the household's only hand (level 3 or better) at doctoring, mechanics, the garden, hunting, the kitchen, wiring, the animals or building, and that person is laid up or past sixty, the log says so. The Mentor duty leans toward passing that skill on, so put a youth beside them before it matters.
- **Sitting up.** After a fight or a shock, a rested person who is close to the shaken one (a partner or parent first, then a friend) sits up with them. Their trauma and strain ease a little faster and the pair grow closer; the sitter loses about two hours of sleep and never sits more than three nights running, or while strained, tired or breaking.
- **The first anniversary.** A year after a death the people who were close have a quiet day. A family that never held a gathering for them feels it more.
- **A talk at the table.** When two people are at odds, anyone at home who is good at the hard talks (leadership plus bargaining of 4 or more) sits them down. It takes about three hours of everyone's evening and clears most of it. If nobody can, the log says so, and training leadership or bargaining changes that.

### Who is good at what, and the first weeks

Under each name the drawer says what that person is **best for**: the jobs where they are the household's best hand at level 3 or better (the pump and repairs, the garden, the sick). In the first six weeks, and after that while a gap stays open, a card lists what **nobody here can do well yet** (medicine 3, mechanics for the pump and the panels, gardening, carpentry) with the quickest fix: put the closest hand on that work, study it in a class, or take in someone who knows it. Under the bars one line reads the house's mood. Between 35 and 55 morale people are not yet slowed on their chores, but the watch is a little less sharp (up to 10 percent at 35); below 35 work slows as before.

### Sickness, wounds and medicine

<!-- need: someone has a fever | someone is hurt | someone is sick | we need medicine | a wound will not heal | a bone is broken | the flu is going round | we are out of antibiotics | someone has a toothache -->
<!-- see: shop/Medical & household | staff-hiding/Radiation, thirst and cold | Courtship and children -->
<!-- when: family/medical | building:clinic -->
Open Family (F), then the **Medical** page. It names who tends the sick, how many courses of antibiotics, splints and rehydration salts are on the shelf, and what is being done for each case. The one who tends is the best adult medic on the place who is not the patient. A medical book adds a level to that skill, and a clinic or a bunker medical room helps more. With nobody who knows how, the odds are worse. Stock the supplies in the Shop under Medical & household.

What happens, and what it needs:

- **Wounds and burns** are dressed every day from a medical kit. Kept clean they heal. Left alone they turn into an infection.
- **Infection** needs a course of antibiotics. Without one it spreads, and blood poisoning (sepsis) kills most people it reaches.
- **A broken bone** needs a splint and someone who knows how to set it. Set well it heals in 5 to 12 weeks, with heavy work off the list. Set badly it heals crooked for good. A broken hip in an old person means months in bed.
- **Frostbite** needs warming up fast, or fingertips are lost.
- **A toothache** left past a week becomes an abscess. Antibiotics settle it for a while; pulling the tooth ends it (a dental kit, or pliers if you must).
- **Dysentery** comes from bad water and a house without soap: days of cramps and fever, deadly to the little and the old if they dry out. Rehydration salts help, and it spreads.
- **Flu** goes around a house in winter, and the weak get pneumonia.
- **Childbirth** is safer with a medic and a birthing kit, and safest at a hospital. Plan for weeks of recovery afterward.

Antibiotics are the scarce item once the pharmacy shuts. The **Spend antibiotics on** switch decides whether they go to every infection or only to serious cases (the very young, the old, deep infections), which is the default and saves them for when it counts. When flu or dysentery starts to go round, press **Keep the sick apart** to separate them from the rest of the house; a clinic bay does this best. While the county hospital and the banks still work, a very bad case (a deep infection, a broken hip, severe dysentery) goes there for $3,500 if you have the cash.

Lasting harm is listed on the same page: a crooked arm, a stiff hip, a limp, lost fingertips. On Hardcore, untreated sepsis and thirst kill adults too; on Cozy and Standard a healthy adult usually pulls through, but a child or an old person may not.

### Courtship and children

Grown children and other adults of the household (18 to 45) may start seeing someone, from the next farm or from town: a line in the log and the chronicle says so, and a month or two later they are a couple. In a year an unpartnered adult has roughly a 10 percent chance (18 percent with the law about), and a couple who can have a child roughly 10 to 13 percent, with at least a year and a half between babies. Nothing is forced. The **Courtship and children** card lists who is single, courting or expecting with these odds, and one switch, **Leave it to them** or **Not now**, holds new courtships and pregnancies off for the hungry or dangerous years. A medic and a birthing kit make a birth much safer.

**A say in it.** In a quiet stretch of peace, when a grown son or daughter of the house (18 or older, like the one they are seeing) begins a courtship, the family is asked once what it thinks. The card says who it is, what they are good at, how the two suit and the chances:

- **Have them to supper** ($40 of groceries, or 3 cases of canned food where the shops are shut). If it goes well, which depends on how the two suit and how cheerful they are, they marry in half the time left, bring 2 hardware kits and 6 cases of canned food, and start out on good terms with the parents. If not, nothing changes.
- **Give it time.** The wait is about three quarters longer. Some couples part (4 to 40 in 100, fewer the better they suit). Those who last are sure of each other: spirits up for a couple of months, and $500 (or 8 canned) put by.
- **Warn them off.** The less they suit, the likelier it ends there (10 to 85 in 100); your grown child is then low for weeks and sees nobody for a year. If they will not be told, they marry on the same day at odds with the parents, or move to town together, alive and well, and may ask to come home like any other relative.
- **Leave it to them.** Exactly how it goes when nobody asks.

### An apprentice year

A child who turns 14 asks what to learn, and from whom. Every child hopes for one trade in particular, and what they hope for comes about a quarter faster. The card gives the level to expect from each answer:

- **A grown hand of the place** who is level 3 or better and at least two levels ahead: a year beside them. The teacher works about 5 percent slower for the year. On Standard this is also an ordinary apprenticeship (see School and learning), so it can go on to journeyman.
- **A neighbor** on good terms: two afternoons a week for a year, in what that household knows. It uses $120 of favors with them, so you may end up owing them. Lessons stop while there is trouble.
- **A season away** (peace only, while the towns work): $900 for board and 90 days gone, for the biggest step in the trade they hoped for. They cannot come to harm there. The day a warning sounds or the collapse comes, they are driven home.
- **Let it come as it comes.** The child picks up a little of what the house does best, as before.

Until 18 the yearly step a child takes in the household's best trade goes to the chosen one instead, so the choice shapes the adult. The person's page keeps the record. These two cards never come in a warning, a disaster, a raid or the weeks after a death, and never within two months of each other. If nobody is at the desk, a steward answers after three days (supper, or a teacher at home); without one the card is left alone after a week.

### A camp on trial

A camp outside the wall shows two things you can watch: hours worked per grown person a day (a fair hand puts in five or six) and what they have eaten from your stores. After a week the card adds a plain word about it. It never says whether they are honest.

### Standing orders

For a family that builds and then cannot be at the desk, the Family drawer's Daily life block has **Standing orders**: Off (the default), Caretaker or Steward, for the whole place or for each household. They make neglect cost a slice of the output instead of all of it, and they are deliberately worse than playing.

- **Caretaker:** once a week, orders food, soap and paper, and in cold weather firewood from the Shop, to about two weeks of food (about six weeks once the warning signs are up, when it also lays in a winter's wood in any season, up to 24 face cords a visit).
- **Steward:** all of that, to about a month of food (about three months once the warning is up), plus seed ahead of the sowing window, spare hardware kits and a spare pump, the pump and any fried part put right when the kit is on the shelf, the chimney swept in the fall, and a hired hand (four hours a day at 60 percent of a family member's pace, $18 an hour) on whichever crop or repair chore has fallen behind.
- A rich household is stocked deeper: from $100,000 in the account the shelf target rises (a month and a half to two months of food), and in the warning a caretaker keeps up to about six months and a steward up to nine. The steward also answers the weekly ask with a safe choice (keep the books, fix the repair, can the surplus, stock up in town).
- Every standing order carries a 12 percent service fee, the routine spends at most 8 percent (caretaker) or 14 percent (steward) of the cash beyond your living reserve in 30 days, and it never takes the account under that reserve.
- It stops when the shop and the bank stop: no deliveries, no standing orders and no hired hand. It never starts a building, answers a gate card or fights. A prepper's year of food on the shelf, and your own hands in the fields, still beat it.

### Spend it now and the pantry warning

When the warning signs are up and you hold $15,000 or more, the What-to-do card offers **Spend it now**: one click that buys food (up to nine months on a big account), water, medicine, soap, first-aid and plate kits, a first shotgun with four boxes when the house has none, and a contract guard when the cash allows. It never spends more than half of what is left over your living reserve, lists every item and the total on the button, and pressing it twice buys nothing twice. Separately, about 90 days before the shelf and the harvest you can count on run out, in any season, the card says so and offers to top the pantry up to four months.

### Jobs

{{gen:jobs}}

### Skills

{{gen:skills}}

### School, apprentices and learning

Standard difficulty keeps a school record for each child (Family drawer, **School and learning**). Lessons on the Teach duty add hours; 540 hours make a grade, and a child on pace for their age is at grade age minus five. A teacher below level 2 gives thin lessons (70 percent), a schoolroom 130 percent, books 115 percent; a child who is behind catches up 25 percent faster in class. Someone with little schooling learns up to 10 percent slower.

A hand at level 4 or better who leads a youth (12 to 30) by two levels can take them on as an **apprentice** (the button in the same card; two apprentices to a master). The Mentor duty then teaches that trade first, 15 percent faster, and the card counts the hours. After 600 hours with the pupil at level 4 they are a **journeyman**, and that skill never rusts below 4. Ending an apprenticeship costs nothing but the hours already spent.

Past level 5 a hand with no book, no better hand on the place and no course learns 30 percent slower: a master needs a book, a course or a rival to keep rising. The same card lists what each person has practiced lately and how many hours are left to the next level. Cozy and Hardcore keep none of these rules.

### Practice runs and who can use what

Standard difficulty only. In the Projects tab, **Practice runs** offers five optional drills: fire and shelter-in-place, a water-out day, a power-out night, gate and watch, and a bug-out bag check. A drill costs each adult at home an hour or two (a little tiredness) and no money, runs at once and shows the gaps in the plan: a missing good, nobody trained to use it, a pump with no power cable, a generator with no fuel or never started, a dead battery bank, a road drifted shut, a bag short for someone, nobody who has drilled the alarm. A gap you fix drops off the list by itself. A run that finds nothing steadies the household most; a run that finds gaps still helps a little. The steadiness is worth at most two points of mood in all, and it fades about half in six weeks, so run another when you like. Each drill can be run once a week. The power drill starts the generator under load (if it has fuel) and gives your best electrical hand an hour of practice, and the gate drill adds to the readiness the weekly Drill duty builds. With standing orders on, the household may suggest one drill, at most once a season. Nothing is ever required.

Beside the Get operational marks, and above the Shop's quick-buy button, a line reads **Owned, nobody trained** when the place owns something no adult at home can run (skill under 2): medical goods with no medic, a ham rig or radio mast with no operator, a generator with no mechanic or electrician, solar and batteries with no electrical hand, guns with nobody who can shoot, a garden or animals with nobody trained. Cash buys the goods, not the skill: the Practice runs card lists each one with the fix, usually a course or a book.

### Hands for the job

Some pieces want a trained hand: a log house or palisade wants a log builder (Carpentry 4), a stone house or wall a mason (Carpentry 5), an adobe house and a poured wall Carpentry 4, and a steel wall or container house a welder (Mechanics 4). If the best hand on the place is short, the family works that piece at 20 percent less pace for every level short (never under 40 percent) and learns as it goes, so the pace comes back with practice. Nothing is ever blocked. A hired crew brings its own hands and is never slowed. The Projects tab says who is missing and what the pace is.

### The wood-gas unit

A finished generator shed can be fitted with a wood-gas unit ($1,400, 6 hardware kits, 4 coils of pipe) by someone with Mechanics 4. While a Mechanics 4 hand is on the place the generator burns firewood first (a face cord gives about 120 kWh) and only then touches the fuel cans, so power is not tied to the fuel track. It draws the same woodpile as the stove: on a cold night the wood is for heat first, and the generator shed's panel in Projects says when the unit is idle for want of a mechanic.

### Hands to run a building

Four finished buildings give their full effect only with a trained hand on the place: the medical bay (the clinic, a bunker's medical room or a fitted clinic suite) wants a medic (Medicine 3), the forge a smith (Mechanics 3), the sawmill a sawyer (Mechanics 3) and the grain mill house a miller (Mechanics 2). Nobody has to be named a smith or a miller: it is the best Mechanics or Medicine among the grown people at home. For every level the best hand is short, the building gives 20 percent less of what it does, never below 40 percent, and nothing is switched off: an untended sawmill still saws, a little slower, and an untended forge still mends. Every hour at the forge, the saw or the stones is practice, so the effect comes back as the family learns. A joiner, a neighbor who moves in or a grown child with the skill counts. The building's panel in Projects says plainly who is missing and what share it gives. The grain mill house grinds a bucket of wheat into 1.25 sacks with a miller and 0.75 without; the hand mill from the shop needs no miller.

### Trips to town

A county truck brings a big order to the road for the $75 delivery fee. When the truck will not come, somebody goes: if the delivery service has thinned in the collapse, if the order is under $100 of goods and a truck with fuel is at hand, or if you tick "I will fetch it myself" in the Shop. A fetched order has no delivery fee. It costs the family's time (the drive, the counter, loading; a round trip on foot is about three miles an hour), fuel from the tank or the cans, a little wear on the truck, and the usual road risk: a breakdown or a deer can cost a day. The Shop shows what the trip will cost before you order. Orders placed before the run leaves ride the same run and add only a few minutes of handling. The hours come out of the work the family would otherwise do. Orders placed by a caretaker or steward under standing orders are not family trips: their service fee covers the errand.

What you order for a project that has been stuck for want of materials (the button on *What to do now* or in *Projects*) is set aside for that project. Nothing else can use it, on the road or on the shelf; another project that wants the same goods says who they were bought for and asks for its own.

### Wounds, infection and medicine

The Family tab's Medical section shows who tends the sick, what the sick need and every case with its stage. On Standard the rules below apply; Cozy and Hardcore keep the older, simpler ones.

- **First-aid kit.** A household of four or fewer starts with a wound kit (five dressings) and one course of antibiotics, so the first bad wound is not a death sentence. Larger households buy their own in the Shop.
- **A wound goes red first.** Before a wound or burn turns septic it is red, warm and tender for a day. That is your warning: a dressing from the kit (or boiled cloth in a practiced hand, Medicine 3) turns it back, and a medic's skill raises the odds. With no dressings left, or nobody to dress it, it sets in the next day and needs antibiotics.
- **Finish the course.** A course is seven days. The patient feels better by about day 3. With a hand of Medicine 2 or a medical book on the place they are kept on it to the end and are cured. Without, they stop early and the infection comes back about half the time, which costs a second course.
- **Resistance.** A course stopped early, or spent on a mild case under the "everything" setting, makes the household's courses work 12 percent less well for each point (down to half), and a point fades every four months. The Medical section says so. Keep "serious cases" on unless you have plenty.
- **The medic's day.** One medic fully tends three cases a day, one more for every two levels of Medicine, two more with a medical bay, and one for each other adult on their feet (up to three). The worst-off are seen first. The rest are marked "waiting its turn", heal slowly and may go red. After a raid a second trained hand, or a clinic, matters.
- **A toothache is a clock.** On the third day the log says it will turn to an abscess. A dental kit in the hands of anyone with a little Medicine, or Medicine 3 with pliers, pulls it early (about two times in three); a failed pull makes it worse. Left alone it is an abscess on day 7.

### Courses

{{gen:courses}}`,
  },
  {
    id: 'generations', title: 'Children, elders and the old dog', about: 'What the little ones and the oldest hands need (Standard)',
    md: `On Standard, the youngest and the oldest on the place have a daily life of their own. None of it kills anyone outright; it spends an adult's evening or a few points of rest, and the log tells you what helps.

**Children (5 to 15)** have a chore that fits their age and, from 8, it slowly builds gardening or animal skill. Their games echo what they saw lately: a fight, a death, the season. A child under 13 who was badly shaken (a raid, a death seen, a storm) picks up a named **fear**. It shows as an italic line in their Family row. A grown-up or an elder sitting with them in the evening (about an hour of the sitter's rest) ends it in about two weeks, a grandparent fastest. Alone it takes about two months and adds a little strain every day. Someone who is already strained or worn out will not be sent.

**Elders (68 and up)**: the eyes begin to go somewhere between 68 and 77. Falls become possible and get likelier with age. Someone near them (a partner, a child or a grandchild of 14 or more, rested and steady) cuts the risk to a quarter and costs about an hour of their day. With nobody near, the log warns once a month. **An elder who lives entirely alone** has one hope: a neighbor on speaking terms (warm, close by, no grudge) may happen by after a fall. The warmer the neighbor, the likelier (about two in five to four in five); they get the elder up, the hurt is half as bad and a hip break becomes a bruise, and the family owes them a small favor in the ledger. With nobody to call the elder lies there until evening and the usual wound stands. A fall is an ordinary small wound, a bad one when the elder is very frail, so the medical rules apply. Elders also pass on what they know best: a grandchild who follows them around gains that skill. When an elder dies the log says whether anyone was near and, if nobody else here had the skill, what went with them. Children who were close take it hard. An old dog's death is marked too, by the child who was closest to it.

**Glasses and canes** are cheap goods on the Household shelf ($15 and $30). An elder with failing eyes who has a pair of reading glasses does not carry the extra fall risk of poor sight; a cane cuts the fall risk by 40 percent for an elder who walks slowly (about 74 and up, sooner when hurt or on a daily medicine). Stock counts, one per elder, given to whoever needs it most; nothing wears out. The Family row says what each elder is missing.

**Letting an old dog go**: when a dog is old and failing (unwell, sick or hurt) the Dogs tab offers *Let (name) go...*. It opens a short card: a vet's last visit costs $90 while the clinic is open, or a dose from the medicine shelf when it is not. The family says goodbye first and the grief is shorter than after a neglected death. You can always choose *Not yet*; nothing forces it.`
  },
  {
    id: 'armory', title: 'The armory', about: 'Guns, calibers and the law',
    md: `<!-- need: we ran out of ammunition | what gun should I buy | do I need a license for this gun -->
Guns and ammunition are sold on the **Kit & security** shelf of the Shop (M) while the gun shop is open. Fights use up rounds, so the Defense drawer's Checks page counts your ammunition in fights: how many you could fight with what is on the shelf. A range class and drills raise skill and readiness.

### Calibers

{{gen:calibers}}

{{gen:guns}}`,
  },
  {
    id: 'threats', title: 'Disasters and threats', about: 'Every disaster, the storms, and the yearly threats',
    md: `One main disaster hits each era, and some chain into another. The warning signs begin days or weeks before.

### What fails

A disaster is a set of curves on eight outside systems, each of which falls and may come back:

{{gen:tracks}}

### The disasters

{{gen:disasters}}

### Weather

Storms come by region and season, quite apart from the big disaster.

{{gen:storms}}

### Ground hazards: where you build matters

Siting already refuses the worst ground (a flood plain, the foot of a cliff, the lip of a drop). Between refused and safe, the ground and the region still bite, slowly and one building at a time. These hazards never end a run and never come from nowhere: each one is a yearly chance you can read before you build, a warning when there can be one, and a price to cut it. They are part of the Standard game; Cozy and Hardcore leave the ground as it was.

{{gen:ground-hazards}}

How to read it: the listing card has a *Ground hazards* line for each hazard the lot can have, with how much of the flat ground it reaches. The Terrain overlay has a **Hazards** mode: amber and red ground where a slide, rockfall, avalanche, ice jam or flash flood can reach, and a ring on each building by its worst risk, with the odds in the note ("about 1 year in 14"). The Defense tab (*The ground and the tunnels*) lists each building's risks and sells the work. A standing retaining wall cuts a slide to 30% and a drainage channel to 60%. Plain homeowner's insurance excludes earth movement; the **ground rider** (35% of the yearly premium) pays 70% of the materials after one. Moving the pad is free.

### Which disasters each region favors

Every disaster has a base chance; a region multiplies it.

{{gen:region-odds}}

### Yearly threats

If the world has not recovered, a small new threat can arrive each autumn from a year after the hit. The chance and strength of each year's roll depend on the difficulty.

{{gen:yearly-threats}}`,
  },
  {
    id: 'information', title: 'News, scouting and signals', about: 'Who to believe, talking on the radio, walking the road, the alarm',
    md: `After the hit, what you know comes from the radio and from the neighbors, and some of it is wrong. The Board's radio page keeps **What we know**.

**Who to believe.** Send someone to check a rumor and the answer is tallied against where you heard it: the ham nets, the shortwave, or word over the fence. After three checks a source reads reliable, mixed or unreliable. Nobody tells you in advance; the record is what checking buys you.

**Talking on the radio.** A ham set can *listen only* (it hears what comes and nobody knows it is there), *check in* (a short call each evening: a little more news) or work an *open net* (ask around: the most and truest news). Talking shows. It adds an "On the air" line to your give-aways, small when the law still works and large when it has gone, a little more at night. A voice on the net asks who is transmitting from your valley about once a week on an open net and every couple of weeks checking in (less while the law still works): that is the warning.

**Walking the road.** Send one adult out for a day with no rumor to check. If someone is due at your gate within about three days they find fresh sign and the watch goes up for three days (more with a good hunter's eye). A quiet road says only that it is quiet today. It tires the walker and has the usual road risk, and the road needs three days to change, so you cannot walk it every day.

**The alarm for people outside.** Pick a code: a yard bell ($45, works in the dark), whistles ($4 a person, thin at night) or a flag code ($25, silent, useless at night and in fog). When a crew comes for the people at work outside the wall, each one is more likely to run in. A code is worth only what you have practiced it: with no drills about a third of its effect, all of it with the household drilled (Family tab, Classes and drills).

**The family plan** (Standard; Family tab, folded card *Family plan*). Preppers and the agencies agree on one plan: someone out of the area everyone calls, a meeting place near the property and one far from it, and a fixed order of ways to reach each other. The card holds exactly that. *Agree on a plan* fills in sensible defaults (meet at the gate; the far place is the kept town house, else a friendly neighbor; call first, then radio, then a drop note, then send a runner; an out-of-area contact on). Two small arrows move a way up or down the order, and each shows whether it would work right now.

The ways use what you already own. The **phone** works while the phone lines hold and the phones can be charged (the out-of-area contact lets calls through on a jammed line). The **radio** needs a pair of handhelds (5 miles, 10 with a mast) or a powered ham rig with an operator and a handheld (40 miles). A **drop note** needs only a rally point, and the neighborhood watch passes it along faster. A **runner** needs someone on the place and takes the drive or the walk.

It pays off when it hits while someone is away. On the *Caught in town* card the plan decides how long it takes to gather the kids from school and the workers from their jobs (about two hours with a working phone and a place to meet, most of a day with no plan and nothing that reaches), and a live line to the place gives word of the roads, which trims the trouble on the way home. With no way through and no plan they scatter, the road is a little rougher and the people left on the place worry. Anyone out on a scout or a road walk is called in the same day when it hits or a crew is due, if a handheld or a phone reaches them. The card lists who is away and whether they are reachable, out of touch or overdue. An unset plan never fails the run: it only makes reunions slower and rougher.`,
  },
  {
    id: 'raids', title: 'Raids', about: 'Gate cards, parleys, orders and the wave clock',
    md: `Hostile crews arrive in **waves** on a schedule you can read: quiet, then warning signs (smoke on the horizon, chatter on the radio, an empty road), then the wave, then a lull and a bigger one. The wave clock is in the Board and the top bar's threat chip. A wave is an ordinary raid, with an arrival, a battle, an aftermath, and a cutscene you can watch.

Each wave grows with the collapse. A well-defended place draws a somewhat larger and better-equipped crew, but defense is never worse than none: every defensive element adds to the odds.

### A small household and the crews

On Standard and Cozy, for the first two years after the hit, no hostile crew is bigger than a household could ever have had to face: at most two and a half heads for each person who can fight (adults, and teens of 15 and up), and never fewer than three. A family of four meets a crew of ten at the most, not twenty. What a wave loses to that ceiling is not forgotten: the first wave after the two years brings up to half its own size again on top. A place that grows gets bigger crews as it grows, and Hardcore keeps only a looser one for the first six months: three and a half heads for each person who can fight, with nothing owed after. In those six months a crew that comes back also goes through the house but does not track a hiding family into the timber. In Hardcore's first year the crews are hard at worst; the savage ones, who hunt for whoever lives here, start coming in the second.

### Dirty guns and damp ammunition

On Standard a gun counts the rounds fired since it was last cleaned. Past about a hundred it starts to jam, and it gets worse the longer it goes: a bolt-action or a revolver shrugs off a lot of dirt, an AK-pattern rifle a fair amount, a pistol or a sub-gun less, and an AR-pattern rifle or a .22 the least. Each day a household adult cleans the dirtiest guns (a cleaning kit from the Shop, about a year of cleaning); a better shot gets more of the dirt out, and live drills give a fifth of each hour to it. With no kit nothing gets cleaned and the Defense tab says "Guns clean: fouled".

Ammunition kept out of a gun safe goes bad in the damp, a little each month and faster in the wet months. A line in the log tells you when green corrosion shows; the Defense tab shows how much is bad and a **Cull** button throws out the bad share (those rounds are lost, the rest is kept). Bad rounds make the guns that fire them jam. A gun safe is the best fix; shooting the old stock first is the next. Cozy and Hardcore do not have either rule.

### Night eyes, the load-out, the alarm and the wall

Four more Standard rules sit on the Defense tab. **Night eyes**: how well a person sees in the dark goes with age (it starts to slip after forty) and with the person; a poor night shot loses up to two and a half points of aim after dark, floodlights take the dark away, and the night watch goes to the best eyes first. **Load-out**: in a fight a gun uses what its shooter carries (a rifle about six magazines, a revolver a handful), not everything in the safe, so a big stock does not make a small crew stronger. **Trust in the alarm**: a tired or frightened watcher sometimes wakes the house for a fox; each false alarm costs trust, and a house that has stopped believing the alarm freezes longer when a real one sounds. Rested watchers keep it up, and it comes back slowly. **Wall and gate wear**: after the hit the walls and gates wear, faster in the wet months, and a worn line is up to 40% easier to cross. **Repair the line** costs posts, wire and hardware plus the adults' hours (they come away tired). Cozy and Hardcore have none of these.

### After a wave, and word getting out

When a wave is **held** (the line stood), the crews pull back: raids and threat rolls at the gate pause for a rebuilding window of a few weeks, longer after a bigger wave, and the next wave is pushed to the end of it if it was due sooner. On Standard a wave that broke the line also earns a shorter window (about three quarters as long), and every window is longer by about a week for each person the wave killed or carried off, so one lost wave does not run straight into the next. Cozy and Hardcore give no window after a lost wave. The Board's wave card shows the days left. On Standard and Cozy the waves also thin out with time: the quiet between them is longer to begin with, stretches again in the second and third year after the hit (the crews that are left have died, moved on or settled, as the random visits already did), and a second collapse opens at half the waves counted so far, not at the first one's peak. Hardcore keeps the full climb.

A place that is hard to get at, fed, on good terms with its neighbors and has a bed to spare is talked about on the county road. Now and then a family walks up and a normal arrival card appears with a line saying they heard of the place. They go through the same questions, trial stay and vetting as any stranger, so an insider can still be among them. It happens more when you have lost people and still have room, never when you are out of beds, short of food or just raided, and is capped at a few families a year. On Standard the road keeps sending families until the place is 18 strong (12 on Cozy and Hardcore), so a place that has grown to a hamlet can still fill its beds. Cozy is kinder; Hardcore gets a shorter window and fewer, slower arrivals.

### What a raid leaves behind

<!-- need: the raid broke our wall | the gate is off its hinges | what do I repair after a raid -->

A fight that reached the yard leaves marks that stay until the family mends them: a gap in a fence, or a length of a stone, concrete or stacked-container wall fallen in a heap of blocks; the gate off its hinges; rubble where a blast went off; soot on the wall of a building a blast or a fire reached; a house wall chewed up by bullets; and shattered windows (the glass repair). Only the fallen wall, the gap and the gate weaken the line. The rest cost a few hours of work each (a patch needs hardware), show on the Next steps card ("Mend what the raid broke"), and are cleared oldest first when nobody is building. Burned wrecks still need the ground cleared.

### At the gate

When someone arrives, a card asks what to do. The choices you see depend on who they are. Some can be talked to; a crew under a white flag has its own choices; a crew that is spotted early may be scouts.

{{gen:encounter-kinds}}

The buttons on the card, by situation:

{{gen:gate-choices}}

### Newcomers and food

{{gen:take-in-warning}}

**Parties.** Now and then more than a household comes at once: a church group, a work crew or a band of travelers, four to nine people. They only come to a place with at least three free beds and about a month of food, so the way to grow is to build the beds and the fields first, then answer the card (Take them in, Trial, Trade, Turn away). A party brings food, tools and sometimes a truck; one of them may not be what they say, and the three questions at the gate work as they do for anyone. The hamlet stage (15 people) is where the votes and the factions start.

### Scouts

{{gen:scouts}}

### Orders in the fight

You can give orders as the fight plays. {{gen:stages}}

{{gen:orders}}

Each order button on the gate card shows its odds (good, fair, poor or grim). They come from rehearsing this same crew against your place a few times, so they say what usually happens, not what will. When the crew has far more rifles than you, falling back to the barricaded house pays: they need a much bigger edge to break the shorter line, and fewer of their rounds land on you.

### Chain link, the first wave and hiding

A chain-link fence is slow work for a crew. They stop at the wire to cut it, and the watch hears the cutters, so it buys the family seconds under fire before a ram or a ladder is needed. The very first wave on Standard, while the place has no defense at all, opens with a demand (pay, pass, talk, bluff or shoot) and not an unannounced full crew; once you have defense, waves come at full strength. On Cozy only, an undefended place gets that demand on every raid, not just the first wave, and a savage crew softens to hard: a bill to pay, not a wipe. When a wall falls and the crew is far stronger than the rifles at the line, people who can reach a hiding place (a bunker, an escape tunnel, a safe room or an inner ring) go there instead of dying at the posts, and the better the place, the more of them.

### Watching a raid

A raid you do not skip plays as a short film in a letterboxed picture. The bars show the light (Night, Dawn, Day or Dusk), the clock, a scene count when a siege has several scenes, and a caption or the spoken lines. **Skip scene** (a siege has more than one) and **Skip** or **Skip all** are in the top bar; the result is the same as watching. Between the scenes of a siege a card says **They have pulled back** and lets you change what the family does before the next one.

- **Who is who.** A ring on the ground and a small bright dot over each head mark a person: red-orange for a raider, blue for yours. They grow as the camera pulls away, so a crew at the far end of the drive still reads. At night about half the raiders carry a lantern or a flashlight, a warm or white dot.
- **A crew in its own clothes.** A disciplined crew does not wear matching uniforms: each man has his own surplus color, hat or helmet, and may carry a vest, gloves, a scarf or a pack.
- **The ram.** When a truck or a ram goes at the gate or the wall, the camera watches from outside, low and to one side, so the palisade does not hide the run-in.
- **Fire.** When a crew sets a building alight, the camera cuts to it and the flames burn along the real roof ridge, with soft tongues and rising embers, not over the yard.
- **A white flag.** In a parley one man walks to the gate holding a white cloth on a pole, to scale with the people around him, and the crew waits behind him while the family answers (see *Under a white flag*).
- **Orders.** During the last fight scene of a siege the order buttons (hold, fall back, counterattack) are on screen while it plays; see *Orders in the fight*.

### Afterward

The aftermath covers the dead and wounded, burial, cleanup, prisoners and questioning (kind or harsh; each question is shown in the yard, with Skip), loot, hostages and fire. Wounds last, and some of your people may not come back the same.

### Vetting arrivals

With two rings of defense you can check people at one gate, the other, or both. Each look takes guard hours and has a chance to catch a sick person, a thief or a scout; skilled medics and negotiators catch more. An inner-gate check is sharper because the person has been under watch for days.`,
  },
  {
    id: 'staff-hiding', title: 'Guards, hiding and survival', about: 'Hired guards, insiders, stealth, the road post, lockdown, radiation, thirst and cold',
    md: `Some dangers come from outside and some from inside the wire. This section covers the people you hire, how to stay unseen, and the bodies that fail when the basics run out.

### Hired guards

{{gen:guards}}

### Insiders and background checks

{{gen:insider}}

### Fortress reputation

{{gen:reputation}}

### Keeping quiet

{{gen:stealth}}

### The road post

{{gen:road-post}}

### Which way they come

A crew that comes by road comes in from the county road by your drive, so the gate where the drive crosses the wall is the first thing it meets, on every side the road can run along. A truck goes for that gate; men with ladders take the wall beside it. Put the towers, the bollards and the best wall there first. With a second gate on a corner lot, a crew comes by either road, and by the weaker and less watched gate more often: guard both alike. With two roads to watch you see a crew later, unless a tower stands over the gate it comes by, and each gate takes its own set of bollards. The crew you see on the road is on the one it will use. Some raids come another way on purpose: a lane over the land that is much easier than the road, a landing from a lake, your own tunnel door, scouts who got away unseen and found a weaker wall, or a feint on the far side. The Terrain overlay's **Lanes** mode draws the way a crew takes as the bright line.

### The gate in a raid

{{gen:lockdown}}

### Radiation, thirst and cold

{{gen:survival}}

### A neighbor at the door (Standard)

On Standard, the first time someone's health would reach zero from hunger, thirst, cold or an untreated wound or illness, a neighbor or a rider on the road comes by with water, a hot meal and what medicine they can spare, leaves a sack of staples (about three weeks of a household's food), one course of antibiotics, a box of dressings and rehydration salts, and sits the night. That person is pulled back to a weak but standing state once, and never twice: the cause is still there, so use the time and the medicine to fix it, and stock more: most people lost to a wound or a sickness die in a house with no antibiotics, dressings or salts. A small family has one more mercy: after a raid kills or carries off one of its adults, the next raid spares the one left for a full year on Standard (four months on Cozy). A second mercy is for the fight itself: once per person, a defender who would be killed in a raid is dragged to cover by the others and lives, gravely wounded (weeks out of the line, and an untreated wound still kills). The Watch shows it: the man goes down, a second defender kneels to him, takes him up and carries him behind cover, and the report lists him as wounded, not killed. It is not for a captive or a man executed. A place with a clinic (the building, or a clinic suite fitted in the house) and a medic at Medicine 3 or better gives it a second chance: a man already dragged once is dragged again, but not twice in one year. On Cozy wounds and sickness leave people weak, not dead, but about four months without food can still kill, the weakest first, so watch the pantry. Hardcore has none of this.`,
  },
  {
    id: 'neighbors-trade', title: 'Neighbors and trade', about: 'Swap days, favors and debts, seasonal prices, relief and word of mouth',
    md: `Four to six named households live around the place. Open **Outside**, then **Neighbors**, and click a household to see what it has to spare, what it wants and what stands between you.

### Swap days

Each household makes one standing offer a week: what it has to spare comes from who it is (a ranch has meat and firewood, a prepper has meds and fuel), what it lacks from the season. Prices are the barter values, with a markup that shrinks as they come to like you. One swap per household per week, so trading is a rhythm; a fair swap warms them a little, a generous one more.

### Seasonal prices

Once the shops are gone, barter prices follow your region's calendar as well as the supply: food is cheap at harvest and dear in the hungry gap before it, seed is dear just before planting, firewood and fuel are dear in winter and cheap in summer. A note at the top of the Neighbors list says what the season is doing. Nothing moves while the shops still work.

### Favors and debts

A household remembers who owes whom. Dealing generously, or helping a neighbor in a bad way, leaves them owing you; help they bring you unasked leaves you owing them half its worth. **Call in a favor** (a work party, or canned food when your table is thin; once every two weeks) spends what they owe. **Repay** settles a debt in goods. Balances fade by half in about a year. A debt left over two months cools a household a point a week (and they say so only a few times a year), never to the point of enmity, and the Board tells you when one is coming due.

### When the trouble comes

After a raid, pact members and friends within eight miles come the next day with food and hands, twice the hands if you lost; you owe them half of it. When a household you are close to loses its farm to fire, the family sends food and a day's work if it can (it warms them, and humanity rises); a pact member you could not help remembers. None of this changes how a fight is decided: neighbors only add help afterward.

### Debts that turn bitter

A big debt left alone for a long time can sour a household for good, but never in a day. Once you owe a household about $250 or more, and have owed it for about four months, it starts to say so (a line in the log and on the Compound Board). Two weeks later it asks for the money by a date, three weeks off. **Repay** in goods, or **Parley** (go over and talk it down; a good negotiator helps, and you can try again in a week). A won parley takes a quarter off the debt and the household lets the rest lie for about five months before it starts to bring it up again. The Neighbors panel gives the date the money is wanted by. Let the date pass and the household turns hostile: it will not swap with you, it sends no relief when you are in trouble, now and then something goes missing in the night (goods or a goat, never more than they say you owe, and what they take comes off the debt; the dogs and the watch may see them off), and its men may ride with a raiding crew. Pay most of it, or parley, and they make peace. Nobody gets in to steal under a standing, powered arcology. When the head of the family dies, every favor and debt with the neighbors is cut in half.

### Trade and production

The place can make things worth selling. Open **Outside**, **Neighbors**, **Trade and production**: it shows each chain, what it holds and what it is waiting on, what the neighbors would buy and at what price, and your standing orders.

{{gen:trade-chains}}

### The county fair

Once each fall, while the peace holds, the county puts up its tents. Enter what the place makes, leave somebody at home, and see how your hands stand against the neighbors'.

{{gen:county-fair}}

### Word of mouth

A household that owes you a great deal speaks well of you to the others, once a month. One you have left in debt a long time does the opposite. Refusing a neighbor in need still costs you with every household.

### Events move prices, rumors warn you, neighbors can be hired (Standard)

**Events move prices.** A raid makes shells and bandages dear for about a month, a hard storm makes firewood and fuel dear, a flood makes hygiene kits and staples dear, a lost crop makes food dear, an epidemic makes meds dear. The rise begins four to eight days after the event, then fades over the month or so. Hover a price in **Sell and buy** to see what is moving it.

**Rumors.** About every nine days a neighbor passes on word that something will go dear. A true rumor gives you the days before the price moves: buy first. But not every neighbor has it right (a radio operator or the retired nurse usually does; a loner often does not), and a rumor in a quiet spell is more likely to be idle talk. Each rumor is checked a week or two later and the **Trade ledger** keeps each neighbor's record, "rumors right 3 of 4". Learn whose word to believe.

**Standing.** The Trade ledger shows how the neighbors see you: Strangers, Known (30), Trusted (60) or Kin (80), from their goodwill, the favors owed either way and any household with a grudge.

**Hiring a neighbor's trade.** At Known or better, and with a household that likes you (20 or more), you can hire what they are good at, once every two weeks each. A **lesson** from the retired nurse (medicine), the old farmer (gardening), the rancher (hunting), the radio operator (radio) or the mechanic (mechanics) puts four hours of teaching into whoever in the house knows least of it (a day's work off the chores, and nothing if they already know as much as the teacher). It costs about $90 in goods, cash while money works, or favors they owe you. The mechanic will also **mend and sharpen** ($60): the most worn tool comes back to good order (a broken one comes back at 70% and loses a little of its best condition for good) and every dull blade gets an edge. Cozy and Hardcore do not have these.`,
  },
  {
    id: 'long-game', title: 'The long game', about: 'Eras, family, and a world that stays broken',
    md: `<!-- need: someone wants to leave | people are restless and unhappy | the family is splitting into sides -->
When the first disaster has run its course, you can keep playing. The era closes with a grade in the chronicle, and once the world settles, the next disaster is chosen from where this one left the world. Only a wipe-out of the family ends the line. The **Years** drawer (Y) holds the family's chronicle, eras and milestones, and an album.

A world that does not recover brings new threats each year (see *Disasters and threats*). Children grow up, kin arrive, joiners come and go, and neighbors remember how you treated them. Orphans may be taken in by a neighbor. On Cozy, later years bring property tax, insurance and a comfort level.

At the hamlet stage the household can hold votes on house rules (a meeting hall makes them quicker and kinder), and choose how the place is run (Family, *How the place is run*): the whole table votes (the default), one head decides by decree (a patriarch or matriarch: quick, never lost, but everyone who would have voted the other way is sore and the newcomers have no voice), or a small council of up to five decides (the head, the eldest, the best fighter, the best farmer and a newcomer). The form can be changed once every 120 days; whoever loses a voice is sore for two weeks.

**Factions.** From the hamlet stage the place can split along two lines: relatives against newcomers, and fighters against farmers. A line needs two grown people on each side. Its tension rises with a gap in mood between the sides (the house rules count), rivals across the line, a side with no seat under the form in force, and a short table; friends and couples across the line pull it down. At *uneasy* (35 percent) the smaller side loses a little morale; at *split* (65 percent) it loses more, the larger side loses a little too, and newcomers on the smaller side lose loyalty each day. Each step is said in the log and on the Compound board. *Hold a meeting* eases a line by 18 points once every ten days. Nothing here touches the defense.

**People who leave.** A grown resident whose spirits are low, who sits on the smaller side of an uneasy line, whose loyalty is thin (a newcomer) or who is a worrier may become *restless*: the log says so and the Family tab lists them with the reason and their traits. They give it a week. *Talk* eases the pull for ten days and warms a newcomer. If nothing has changed, they go, with a partner and children, taking a share of the canned food, staples, fuel and medicine, and the chronicle records it. The head never leaves, only one party leaves every twelve days, and nobody goes if it would leave fewer than four grown people. Joiners choose where to stay: a spare bed, a rig, a modular home or a place you build.

**Established.** An earlier payoff: at year 12, with at least three people at the table and a 180-day streak of feeding yourselves, the place is established. It pays 75 dynasty points once and nothing else (no resources, no card). The Years drawer shows the next mark and what is missing.

**Heirlooms and epilogues.** When the place becomes established, when it becomes founded, and each time a whole generation of the family has passed with a younger one still on the place, the family keeps one thing from how it lived and the chronicle says so. There are fourteen: the seed box if you saved seed, a shoebox of swapped seed, a beam the neighbors signed at a barn raising, the smith's mended hatchet, the swarm box, the ice saw, the first wool blanket, a pair of knit mittens, the resoled boots, a small anvil, a candlestick, a bread board, and two plain ones every house has (the place ledger and the kitchen table). The pick is the first one your own history earns, in that order. Each is worth 10 dynasty points once and does nothing else. When a generation passes, the chronicle also gets a named epilogue: who they were, how many years they kept the place.

**Founded.** A place is founded when it has been lived on for 20 years, two generations of the family are alive on it, at least three people sit at the table, and it has fed itself for 365 days in a row. "Feeding itself" is judged over the year, not the day: winter days with nothing coming in do not count against you while the year's harvest, meat and livestock cover at least 85 percent of what the table eats, and a long streak survives a bad stretch until the year's average falls under 80 percent. The Years drawer shows how many of those four marks you have. When all four are met (between eras, never over a raid or a decision) the front page reads "The place is founded": your final grade and the best lines of the chronicle. It adds 150 points to the dynasty score, plus 100 more for an A or 50 for a B. Choose **Retire and continue** and the game goes on exactly as it was; the card does not come back. A wipe still ends the line.

**Era epilogues.** Each era ends with a line in the chronicle written for that disaster, how the world ended up (back, thinner or never) and the era's grade, not the same sentence every time. An era that closes with an A pays 40 dynasty points and a B pays 15; an era in which the world only came back thinner pays a quarter more, and one where it never came back pays half again. The payoff is points only: nothing is added to the stores and no threat changes.`,
  },
  {
    id: 'tips', title: 'Strategy tips', about: 'What experienced players do',
    md: `- **Water and food first, defense second, beauty last.** A thirsty family leaves no matter how tall the wall.
- **Keep a reserve.** Never spend below the cash you need to live on, and fill the pantry before prices climb.
- **Hedge.** In Surprise you do not know the disaster. A well that works by hand, a stove and stored fuel help in nearly every case.
- **Make your own power early.** The grid is the first thing to go in several disasters.
- **Layer the defense.** An outer wall, a yard, and a house you can hold. Orders let you fall back ring by ring.
- **Mind the light and the smoke.** A lit greenhouse or a chimney at night tells people you have something.
- **Put towers where the road can be seen,** and read the Sightlines overlay before choosing a spot.
- **Choose people carefully.** Check arrivals at the gate; an unvetted guard can be bought.
- **Let the crew build when time is short, and build yourself when cash is short.**
- **Read the lesson cards.** The first time something goes wrong, a small card says why and what to do. They never stop the clock.
- **Save to a slot before a big call,** such as a crew at the gate or a stranger asking to stay (Menu, Save / Load slots).
- **Check the Board each morning.** It lists what is different today and what waits on you.`,
  },
  {
    id: 'fire_and_drought', title: 'Wildfire and drought: what to do in the warning days', about: 'Preparation and the stand you take (Standard)',
    md: `On Standard the warning days are worth using. **Wildfire:** the Place page offers a wet-down ($120), a trailer pump and hose ($650, it pays off only if you stay) and a firebreak (a dozer for $900, or 14 hours by hand). A line there reads the odds of your house burning in tenths for each stand. When the fire comes, **go** keeps the old odds, **stay** cuts them about in half with two grown-ups (more with a pump, less with one), and a **paid crew** cuts them to under a third. A creek or farm pond near the building cuts the odds a little more for a family that stays. It fills the tubs too: staying takes two jugs of drinking water only on a place with no open water and an empty tank. Staying and still losing the house burns someone. The front is settled when you answer the card, or on the sixth day as a "go". **Drought:** the warning is months long. A rig deepening the well early costs about $3,000 and holds the well near full; after the creek stops the same job costs about half again as much. Lowering the pump by hand buys about a month. Cozy and Hardcore keep the older rules.`,
  },
  {
    id: 'fire_aftermath', title: 'After a fire: the claim, the neighbors and the scar', about: 'The weeks after buildings burn (Standard)',
    md: `On Standard the insurer's check no longer arrives the morning after. A chain of cards runs over the weeks. **Smoke:** masks and a filtered fan ($40 plus $12 a person, free with a HEPA set) or wet cloths cut the coughing in the first two weeks to about a fifth or a half. **What burned:** walk the ground and list it (5 hours) or write a rough list (70 percent of the value). **The claim:** file it yourself (45 days, 80 percent if the papers burned) or hire a public adjuster (30 days, 10 percent fee, 95 percent if the papers burned). If the house is gone it also pays $60 a day for 60 days of living costs. File within 60 days or it lapses. Papers survive only in a fire-rated gun safe or an underground room (root cellar or bunker); otherwise they burn with the house. **Neighbors:** friendly ones bring tools and food (accept and owe them a favor, or pay $150 each); hostile ones circle the salvage, so watch at night (12 hours), chain it up ($90) or lose about 12 percent of the lumber, hardware and roofing for each. **Where to live:** the barn and shop (free, morale down, a chill in winter), a framing crew now (12 percent of the house's materials, at least $1,500) or rent in town for two months ($1,500 a month, and the yard is empty at night). **The scar:** after a wildfire, slides on a sloped lot are up to three times as likely, falling back over two years; mulching the slope cuts the extra by about two thirds. Burned buildings leave a charred patch to clear. Cozy and Hardcore keep the old instant check.`,
  },
  {
    id: 'flood_warning', title: 'Flood: what to do before the water', about: 'Sandbags, the herd and where the family sleeps (Standard)',
    md: `On Standard the siren is not the only warning: the days before a dam or levee flood offer three priced choices on the Place page, with a line that reads how deep the water will be over your house floor and what that does. **Sandbags** ($250 and 20 hours for a ring around the house and yard buildings, $90 and 8 hours for the house only) take about 2 feet off slow water, 1.4 in moving water and little in a torrent, which can drop the damage a level (ruined to major, major to wet floors). **Stock and herd:** $150 moves the stock, vehicles and papers to the bench (the cellar keeps its food); $300 and 5 hours also drives the animals up. Animals left in the low pens drown: about 3 in 10 in a breach, 1 in 10 in a slow levee flood. **The family:** a night on the bench with tarps ($60) cuts the chance someone is swept from a ruined house from 3 in 10 to 3 in 100; sleeping dressed with a bag by the door and a radio on, to about 12 in 100. Cozy and Hardcore keep the older single card.`,
  },
  {
    id: 'ice_storm_prep', title: 'Ice storm and long blackout: what to do before', about: 'Wood, one warm room, pipes, fuel, animals and the neighbors (Standard)',
    md: `On Standard the day before an ice storm, and the warning days of a grid-down, put six priced choices on the Land page. A gauge gives the forecast ice (1/4 to 1 in), the night low in degrees F and the odds in 100. **Wood:** cut deadfall (6 hours, 2 face cords) or have a rush load dropped ($140 a face cord). **One warm room:** everyone in the room with the stove burns about half the wood and halves the cold, but a closed-off house leaves the pipes colder (half again as likely to split). **Pipes:** a split line costs about $2,500 and a day's work. Draining the lines (5 hours, haul water) cuts the chance to a tenth; heat tape ($85) to a quarter, but only with a generator and fuel; a trickle at the taps to about six tenths. **Generator fuel:** the card prices the 5 gallon cans for the essentials (about 6 kWh a day) or the whole place (your usual draw, or 29.6 kWh a day) over the storm. **Animals:** stock left out loses about 4 in 100; dry bedding and a windbreak ($60, 4 hours) cut it to 1 in 100. **The neighbors:** a visit with a face cord, or a call. A heavier coat of ice also makes a tree on a roof more likely. Cozy and Hardcore keep the old, unprepared storm.`,
  },
  {
    id: 'glossary', title: 'Glossary', about: 'Terms used in the game',
    md: `{{gen:glossary}}`,
  },
];
