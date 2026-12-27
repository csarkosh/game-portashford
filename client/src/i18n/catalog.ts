import { CREDIT_WORDS } from "../mini/creditsWords.js";
import { audioWords } from "../mini/audioWords.js";
/**
 * Every English string the game translates, with what a translator needs to know of it: the one list each language's table is
 * held to (`client/test/i18n/`), and the list a translation is drafted from.
 *
 * The words and captions are read from the modules that hold them, so a line added there is in the catalog with no change here.
 * A sign's lines are made inside the simulation (`sim/town/port/business/signs.ts`, `game/town/shopSigns.ts`, `sim/town/names.ts`),
 * which this list does not import from, so they are written out below; a test checks each still appears in those files.
 *
 * Kept English on purpose, and so not here: the game's title, every name (streets, businesses, the town, people, gas brands and
 * school mascots), the keys drawn on buttons, and the lettering of the pixel font (`signFont.ts`: STOP, street blades, the rooms'
 * EXIT and posters), which has Latin capitals alone.
 */
import * as WORDS from "../game/words.js";
import * as PEOPLE from "../game/peopleWords.js";
import { TABLES as TALK_TABLES } from "../game/town/talkWords.js";
import { THOUGHTS, ASCENT_WORDS } from "../game/coldOpen/words.js";
import { MINE_ENDING, MINE_SOUNDS, MINE_THOUGHTS, MINE_WORDS } from "../game/forest/mineInside/words.js";
import { RED_CAPTIONS, RED_CLUES, RED_WORDS } from "../game/redhunt/words.js";
import { HER_LINES } from "../game/coldOpen/herLines.js";
import { CREATURE_LINES } from "../game/coldOpen/creatureLines.js";
import { LOAD_WORDS, OPENING_WORDS } from "../game/opening/openingWords.js";
import { ENGINE_WORDS } from "@csarkosh/engine/game/engineWords";
import { GAME_WORDS_ON_ENGINE_SCREENS } from "./settingsWords.js";

export type Kind =
  /** A button, a label or a line of the HUD. */
  | "ui"
  /** A label read only by a screen reader. */
  | "aria"
  /** A line a person in the town says, shown as a caption over their head (nobody is voiced). */
  | "caption"
  /** A voiced line at the foot of the screen, including the two voices in the opening. */
  | "subtitle"
  /** A closed caption of a sound with no speaker, at the foot of the screen. */
  | "heard"
  /** A line of lettering painted on a sign, a notice or a door's plate in the town. */
  | "sign"
  /** A sign's line made from parts: the table gives a pattern instead (`signPatterns`). */
  | "sign-pattern";

export type Entry = {
  text: string;
  kind: Kind;
  /** What the string is, where it is seen and who says it, for a translator. */
  context: string;
  /** A line of the talk tables (`town/talkWords.ts`): its translation is in the language's talk table (`tables/talk/<id>.json`), fetched once the game is running, not in the main table. */
  talk?: true;
};

/** The words of `words.ts` that are not translated: the title stays as it is in every language. */
const KEPT = new Set(["TITLE_LEAD", "TITLE_NAME", "TITLE"]);

/** Which words of `words.ts` a screen reader alone reads. */
const ARIA = new Set(["PAUSE_LABEL", "MAP_BUTTON_LABEL", "SPORT_LABEL", "HORN_LABEL", "MAP_ZOOM_IN", "MAP_ZOOM_OUT", "MAP_CENTRE", "MAP_OPEN"]);

/** Which words of `words.ts` are lines a person says, shown as captions over a head. */
const CAPTION_WORDS = new Set(["CLERK_HELLO", "DETECTIVE_RESERVATION", "CLERK_ROOM_UPSTAIRS", "CLERK_ROOM_CORRIDOR", "CLERK_ENJOY", "ARRIVAL_SAID", "WAIT_SAID", "STORE_WAIT_SAID", "STORE_DONE_SAID", "ONE_MOMENT", "CLERK_MORNING", "CLERK_AFTERNOON", "CLERK_EVENING", "CLERK_LATE", "CLERK_KEY_UPSTAIRS", "CLERK_KEY_WALKWAY", "CLERK_RAIN", "CLERK_FOG", "CLERK_DRY_DAY", "CLERK_DRY_NIGHT", "DETECTIVE_CAREFUL", "DETECTIVE_THANKS", "CLERK_BACK", "CLERK_STILL_UP", "CLERK_STILL_RAIN", "DETECTIVE_BUCKETS"]);

/** Which words of `words.ts` are closed captions of a sound, at the foot of the screen. */
const HEARD_WORDS = new Set(["KEY_TAG"]);

const WORD_CONTEXT: Record<string, string> = {
  CHECK_IN: "Shown at a hotel's front desk; clicking checks the player in and gets the room's key. Short.",
  ROOM_LOCKED: "Shown at a hotel room's shut door: the key has to be fetched from the front desk first.",
  CLERK_HELLO: "A hotel clerk (friendly) greeting the detective who walks up to the front desk. A caption.",
  DETECTIVE_RESERVATION: "The detective (a relaxed, plain-spoken man in his mid thirties) answering the clerk at the front desk. Masculine first-person forms are right here. A caption.",
  CLERK_ROOM_UPSTAIRS: "A hotel clerk (friendly) giving the detective his key. {n} is a three-digit room number: keep the slot. The room is up the stairs. A caption.",
  CLERK_ROOM_CORRIDOR: "A hotel clerk (friendly) giving the detective his key. {n} is a three-digit room number: keep the slot. The room is down the corridor. A caption.",
  CLERK_ENJOY: "A hotel clerk (friendly) wishing the detective a good stay as he leaves the desk. A caption.",
  CLERK_MORNING: "Greeting the detective who walks up to the front desk in the morning. The clerk of a small-town motel on the Washington coast: plain, friendly, casual, a local. A short spoken sentence. A caption.",
  CLERK_AFTERNOON: "Greeting the detective who walks up to the front desk in the afternoon. The clerk of a small-town motel on the Washington coast: plain, friendly, casual, a local. A short spoken sentence. A caption.",
  CLERK_EVENING: "Greeting the detective who walks up to the front desk in the evening. The clerk of a small-town motel on the Washington coast: plain, friendly, casual, a local. A short spoken sentence. A caption.",
  CLERK_LATE: "Greeting the detective who walks up to the front desk late at night (mildly surprised at the hour). The clerk of a small-town motel on the Washington coast: plain, friendly, casual, a local. A short spoken sentence. A caption.",
  CLERK_KEY_UPSTAIRS: "Handing the detective his room key; the room is up the stairs, and its number is written on the key's tag (not said). The clerk of a small-town motel on the Washington coast: plain, friendly, casual, a local. A short spoken sentence. A caption.",
  CLERK_KEY_WALKWAY: "Handing the detective his room key; the room is along the motel's outdoor walkway, and its number is written on the key's tag (not said). The clerk of a small-town motel on the Washington coast: plain, friendly, casual, a local. A short spoken sentence. A caption.",
  KEY_TAG: "Closed caption at the foot of the screen as the clerk hands over a room key: the keys jingle and the tag shows the room's number. {n} is a three-digit number: keep the slot. Keep the square brackets.",
  CLERK_RAIN: "Last word at check-in when it is raining hard outside: the lobby's coffee is on all night. The clerk of a small-town motel on the Washington coast: plain, friendly, casual, a local. A short spoken sentence. A caption.",
  CLERK_FOG: "Last word at check-in in fog: the fog came in from the sandbar at the harbour mouth; be careful on the docks. The clerk of a small-town motel on the Washington coast: plain, friendly, casual, a local. A short spoken sentence. A caption.",
  CLERK_DRY_DAY: "Last word at check-in by day: where the ice machine is, and that checkout is at eleven. The clerk of a small-town motel on the Washington coast: plain, friendly, casual, a local. A short spoken sentence. A caption.",
  CLERK_DRY_NIGHT: "Last word at check-in at night: ring the desk bell if you need me, I'm in the back room. The clerk of a small-town motel on the Washington coast: plain, friendly, casual, a local. A short spoken sentence. A caption.",
  DETECTIVE_CAREFUL: "Thanking the clerk for a warning about the rain or the fog. The detective (a relaxed, plain-spoken man in his mid thirties) answering the clerk at the front desk. Masculine first-person forms are right here. A short spoken sentence. A caption.",
  DETECTIVE_THANKS: "Thanking the clerk for a bit of practical information. The detective (a relaxed, plain-spoken man in his mid thirties) answering the clerk at the front desk. Masculine first-person forms are right here. A short spoken sentence. A caption.",
  CLERK_BACK: "To the detective, a guest already checked in, walking up to the desk again by day. The clerk of a small-town motel on the Washington coast: plain, friendly, casual, a local. A short spoken sentence. A caption.",
  CLERK_STILL_UP: "To the detective, a guest already checked in, walking up to the desk again late at night. The clerk of a small-town motel on the Washington coast: plain, friendly, casual, a local. A short spoken sentence. A caption.",
  CLERK_STILL_RAIN: "To the detective, a guest already checked in, coming to the desk while it rains: is it still raining hard? The clerk of a small-town motel on the Washington coast: plain, friendly, casual, a local. A short spoken sentence. A caption.",
  DETECTIVE_BUCKETS: "Answering the clerk: yes, it is pouring (an idiom for very heavy rain; use your language's own). One or two words. The detective (a relaxed, plain-spoken man in his mid thirties) answering the clerk at the front desk. Masculine first-person forms are right here. A short spoken sentence. A caption.",
  ARRIVAL_SAID: "The detective (a relaxed, plain-spoken man in his mid thirties) saying to himself, in his car, first person, on arriving in a small port town. Masculine first-person forms are right here. A caption.",
  WAIT_SAID: "The detective (a relaxed, plain-spoken man in his mid thirties) saying to himself, first person, that the hotel check-in can wait. Masculine first-person forms are right here. A caption.",
  NEW_GAME: "The title page's main button that starts a new game (a fresh start in the town).",
  RESUME: "The title page's first button, shown when the browser has a saved game: continues that game where the player left it.",
  LOADING: "The Play button's label while the world is being built (disabled).",
  WAITING_FOR_HOST: "Shown in Play's place to a player who joined someone else's game.",
  SETTINGS: "Title page button: opens Settings.",
  CREDITS: "Title page button: opens the credits.",
  GAMES: "Title page link with a back arrow before it: leaves this game for the page that lists all the games. One short word.",
  GET_IN: "Shown at a car's door; clicking gets the player into the car.",
  GET_OUT: "Shown while seated; clicking gets the player out of the car.",
  NO_ROOM_TO_GET_OUT: "Shown when the car is parked too close to something to open the door.",
  CAR_RETURNED: "Brief message: the player's car has been brought back to their office (the detective's office).",
  HOST_RETURNS_CAR: "Brief message to a guest in a multiplayer game: only the host may bring the car back.",
  GO_IN: "Shown at the street door of a bar, cafe or hotel; clicking walks in.",
  GO_OUT: "Shown at a room's door; clicking goes back out to the street.",
  TALK: "Shown when the player aims at a person in a shop, cafe or bar; clicking makes the person say something to the detective.",
  HOST_PUTS_IN: "Brief message to a guest: only the host can put a player in a room (a console command).",
  MAP_ZOOM_IN: "Map button (screen reader).",
  MAP_ZOOM_OUT: "Map button (screen reader).",
  MAP_CENTRE: "Map button that centres the map on the player (screen reader).",
  MAP_CLEAR: "Map button that removes the chosen destination.",
  MAP_PLACES: "Title of the map's list of the four places.",
  MAP_OPEN: "The small map in the corner, for a screen reader: activating it opens the large map.",
  MAP_WAYPOINT: "A point the player marked on the map, as its label says.",
  MAP_BAR: "Kind of place in the map's list (short).",
  MAP_CAFE: "Kind of place in the map's list (short).",
  MAP_GROCERY: "Kind of place in the map's list (short).",
  MAP_LODGING: "Kind of place in the map's list: a hotel or inn (short).",
  MAP_OFFICE: "Kind of place in the map's list: the detective's office (short).",
  MAP_BAR_NAME: "A bar's name on the map when it has no name of its own.",
  MAP_GROCERY_NAME: "A grocery's name on the map when it has no name of its own.",
  MAP_CAFE_NAME: "A cafe's name on the map when it has no name of its own.",
  MAP_LODGING_NAME: "A hotel's name on the map when it has no name of its own.",
  BUY: "Line at a village general store's counter: clicking opens the menu to buy a drink or a bite (no money). Short.",
  ONE_MOMENT: "A grocery keeper (friendly, brief) saying to a customer who waits at the counter that they will be with them in a moment, while someone else is being served. A caption.",
  STORE_WAIT_SAID: "A village general store's clerk (friendly, brief) saying that the order is coming, while the player waits at the counter. A caption.",
  STORE_DONE_SAID: "The detective (a relaxed, plain-spoken man in his mid thirties) saying to himself, first person, after the food or drink bought at the store: that was what he needed. A caption.",
  MAP_STORE_NAME: "The name on the menu card of a village's general store (it has no name of its own).",
  MAP_OFFICE_NAME: "The town hall's name on the map when it has no name of its own.",
  ITEM_SALMON: "A dish on the restaurant's menu card (a Pacific Northwest salmon house): salmon smoked on a cedar plank. Keep it short, a dish's name.",
  MENU_NOT_NOW: "Button on the paper menu a waiter hands the player: puts the menu away (the player stays seated). Short.",
  MENU_OPEN: "Button that brings the paper menu back after it was put away. One word.",
  MENU_LINE_BAR_BEER: "One line under 'Beer' on the bar's menu board. Dry and short.",
  MENU_LINE_BAR_WHISKEY: "One line under 'Whiskey' on the bar's menu board.",
  MENU_LINE_BAR_WATER: "One line under 'Water' on the bar's menu board.",
  MENU_LINE_BAR_PRETZELS: "One line under 'Pretzels' on the bar's menu board.",
  MENU_LINE_CAFE_COFFEE: "One line under 'Coffee' on the cafe's chalkboard menu. Friendly and short.",
  MENU_LINE_CAFE_PASTRY: "One line under 'Pastry' on the cafe's chalkboard menu.",
  MENU_LINE_CAFE_SANDWICH: "One line under 'Sandwich' on the cafe's chalkboard menu.",
  MENU_LINE_CAFE_WATER: "One line under 'Water' on the cafe's chalkboard menu.",
  MENU_LINE_RESTAURANT_SALMON: "One line under the salmon dish on the restaurant's printed menu. A little formal.",
  MENU_LINE_RESTAURANT_WINE: "One line under 'Wine' on the restaurant's printed menu.",
  MENU_LINE_RESTAURANT_WATER: "One line under 'Water' on the restaurant's printed menu.",
  PAUSE_LABEL: "Pause button (screen reader).",
  MAP_BUTTON_LABEL: "Button that raises the wristwatch map (screen reader).",
  MAP_SEARCH: "Placeholder in the phone map's search field.",
  GAUGE_REVS: "Lettering on the car's rev counter: thousands of revolutions per minute. Keep very short.",
  GAUGE_MPH: "Unit lettering on the speedometer: miles per hour. Keep the usual abbreviation.",
  GAUGE_KMH: "Unit lettering on the speedometer: kilometres per hour. Keep the usual abbreviation.",
  SPORT_LABEL: "Toggle button for the car's sport mode (screen reader).",
  HORN_LABEL: "Button that sounds the car's horn (screen reader).",
};

const PEOPLE_CONTEXT: Record<string, string> = {
  MEAN: "Shouted at the player by someone who just had to dive out of the way of the player's car. Angry, mild swearing at most.",
  BUMPED: "Said by someone the player (a detective, on foot) walked into. Annoyed.",
  DAZZLED: "Said by someone the player shone a flashlight in the eyes of.",
  DAZZLED_AGAIN: "Said by someone the player keeps shining a flashlight at. More annoyed.",
  TACKLED: "Said by someone the player ran into at a sprint and knocked down.",
  FLEEING: "Said by someone running away from the player in fear.",
  OVERBOARD: "Shouted by someone falling off the harbour's edge into the water.",
  IN_WATER: "Said by someone in the cold harbour water after falling in.",
  SCARED: "Said by a frightened person backing away from the player.",
  STANDING: "Said by someone who stands their ground against the player.",
  SHOVING: "Said by someone shoving the player back.",
  FED_UP: "Said by someone the player keeps bothering. Exasperated.",
  FENCE_SHOCKED: "Said by a bystander when the player's car knocks down a fence.",
  FENCE_ANGRY: "Said angrily by a bystander when the player's car knocks down a fence (maybe theirs).",
  FENCE_SCARED: "Said by a bystander scared by a fence the player's car knocked down nearby.",
  FENCE_GRUMBLE: "Grumbled by a passer-by whose way is blocked by a fallen fence.",
  FENCE_TERROR: "Screamed by someone a fence nearly fell on.",
  HONKED: "Said by someone the player honked the car horn at. One angry word or short phrase.",
  FRIEND_ANGRY: "Said by the friend of someone the player knocked down.",
  STAFF_ANGRY: "Said by a shop or bar worker angry at the player.",
  GREET_MORNING: "A townsperson greeting the player (a detective) in passing, in the morning.",
  GREET_DAY: "A townsperson greeting the player (a detective) in passing, in the afternoon.",
  GREET_EVENING: "A townsperson greeting the player (a detective) in passing, in the evening.",
  GREET_NIGHT: "A townsperson greeting the player (a detective) in passing, late at night.",
  GREET_ANY: "A townsperson greeting the player (a detective) in passing, any time.",
  SMELL_DUE_REMARKS: "Said by a townsperson near the detective (a man), to him or to nobody, when he is overdue for a shower. Mildly rude, short.",
  SMELL_STRONG_REMARKS: "Said by a townsperson near the detective (a man), in place of a greeting, when he has gone far too long without a shower. Rude, short.",
  DRUNK_REMARKS: "Said by a townsperson near the detective when he has had four or more drinks and shows it. Short.",
  HUNGER_REMARKS: "Said by a townsperson to the detective when he has gone a very long time without food. Short.",
  THIRST_REMARKS: "Said by a townsperson to the detective when he has gone a very long time without a drink. Short.",
  SLEEP_REMARKS: "Said by a townsperson to the detective when he has been awake a very long time. Short.",
};

const CHATTER_CONTEXT: Record<string, string> = {
  bar: "Overheard: two locals talking to each other in a bar in a small Pacific Northwest port town.",
  cafe: "Overheard: two locals talking to each other in a cafe in a small Pacific Northwest port town.",
  restaurant: "Overheard: two people talking over a meal in a small-town restaurant.",
  work: "Overheard: two workers talking at work (a shop, a workshop, the docks).",
  shop: "Overheard: two people talking in a shop.",
  street: "Overheard: two locals talking on the street of a small port town.",
};

/** A sign's fixed lines, with where they are seen. */
const SIGN_LINES: readonly (readonly [string, string])[] = [
  ["OPEN", "A shop's open sign or neon in the window."],
  ["CLOSED", "A shop's closed sign, or the door plate's heading."],
  ["NOW OPEN", "A banner over a new shop."],
  ["UNDER NEW MANAGEMENT", "A banner over a shop."],
  ["SALE", "A poster in a shop window."],
  ["NOW HIRING", "A poster in a shop window."],
  ["GRAND OPENING", "A poster in a shop window."],
  ["FOR LEASE", "A sign in an empty shop's window, over a phone number."],
  ["VACANCY", "A motel's sign: rooms free."],
  ["NO VACANCY", "A motel's sign: no rooms free."],
  ["WEEKLY RATES", "A motel's sign."],
  ["FREE WI-FI", "A motel's sign."],
  ["COLOR TV", "An old motel's sign: rooms have colour TV."],
  ["OPEN DAILY 7 TO 3", "Opening hours on a shop's sign."],
  ["MON-FRI 9 TO 5", "Opening hours on a shop's sign."],
  ["TUES-SAT 10 TO 6", "Opening hours on a shop's sign."],
  ["MON-SAT 9 TO 5:30", "Opening hours on a shop's sign."],
  ["CLOSED SUNDAY", "Opening hours on a shop's sign."],
  ["OPEN 7 DAYS 8 TO 8", "Opening hours on a shop's sign."],
  ["WELCOME BACK", "A school's sign, under its team's name."],
  ["EMERGENCY", "A hospital's sign over the emergency entrance."],
  ["CITY HALL", "A sign by a door of the town hall."],
  ["SHERIFF", "A sign by a door of the town hall: the sheriff's office."],
  ["PORT OF ENTRY", "The customs house's sign, under its name."],
  ["TSUNAMI", "A tsunami refuge building's sign, first line."],
  ["VERTICAL EVACUATION", "A tsunami refuge building's sign, second line."],
  ["REFUGE", "A tsunami refuge building's sign, third line."],
  ["FIRE STATION", "A fire station's sign."],
  ["TERMINAL", "The port terminal's sign, under the port's name."],
  ["LOG EXPORT", "The port terminal's sign: what it ships."],
  ["BULK CARGO", "The port terminal's sign: what it ships."],
  ["AUTO IMPORT", "The port terminal's sign: what it ships."],
  ["SEAFOOD LANDING", "The port terminal's sign: what it lands."],
  ["NO ADMITTANCE", "The port terminal's sign: keep out."],
  ["Salmon - Halibut - Crab", "Painted on a seafood packing plant's wall, under its name."],
  ["GRAIN", "Painted on a warehouse wall."],
  ["SOY MEAL", "Painted on a warehouse wall."],
  ["CHIPS", "Painted on a warehouse wall: wood chips."],
  ["AUTO WRECKING", "A scrapyard's sign."],
  ["WE BUY JUNK CARS", "A scrapyard's sign."],
  ["SHAKE & SHINGLE", "Painted on a mill's wall: a cedar shake and shingle mill."],
  ["REGULAR", "A gas station's price sign: the grade of fuel (beside a price)."],
  ["PLUS", "A gas station's price sign: the grade of fuel (beside a price)."],
  ["PREMIUM", "A gas station's price sign: the grade of fuel (beside a price)."],
  ["DIESEL", "A gas station's price sign (beside a price)."],
  ["SUNDAY WORSHIP 10:00 AM", "A church's notice board."],
  ["SUNDAY SCHOOL 9:00 AM", "A church's notice board."],
  ["SUNDAY SERVICE 9:30 & 11:00", "A church's notice board."],
  ["WED BIBLE STUDY 7 PM", "A church's notice board."],
  ["MASS SAT 5 PM - SUN 8 & 10:30 AM", "A Catholic church's notice board."],
  ["CONFESSION SAT 4 PM", "A Catholic church's notice board."],
  ["SUNDAY WORSHIP 11:00 AM", "A church's notice board."],
  ["ALL ARE WELCOME", "A church's notice board."],
  ["LOST CAT", "A paper notice in a shop window, heading."],
  ["Gray tabby, Biscuit", "A lost-cat notice: the cat's colour and its name (Biscuit is a name; keep it)."],
  ["YARD SALE", "A paper notice in a shop window, heading."],
  ["Saturday 8 to 2", "A yard-sale notice: when."],
  ["Fourth Street", "A yard-sale notice: where (a street name; keep it as it is)."],
  ["CHOWDER FEED", "A paper notice: a community chowder dinner, heading."],
  ["Fire hall, Sat 5 pm", "A chowder-dinner notice: where and when."],
  ["$10 a bowl", "A chowder-dinner notice: the price."],
  ["HELP WANTED", "A paper notice in a shop window."],
  ["Apply within", "A help-wanted notice."],
  ["BOAT FOR SALE", "A paper notice, heading."],
  ["16 ft skiff", "A boat-for-sale notice: a small 16-foot boat."],
  ["BAKE SALE", "A paper notice, heading."],
  ["Sunday after church", "A bake-sale notice: when."],
  ["LOST DOG", "A paper notice, heading."],
  ["Brown lab, collar", "A lost-dog notice: a brown Labrador wearing a collar."],
  ["PORT COMMISSION", "A paper notice: a public meeting of the port's commission, heading."],
  ["Thursday 7 pm", "A meeting notice: when."],
  ["Open to all", "A meeting notice."],
  ["FREE KITTENS", "A paper notice."],
  ["Ask inside", "A free-kittens notice."],
  ["TIDE TABLES", "A paper notice: free tide tables."],
  ["Free, this month", "A tide-tables notice."],
  ["SEWING LESSONS", "A paper notice."],
  ["Wednesdays", "A sewing-lessons notice: when."],
  ["FOUND KEYS", "A paper notice."],
  ["Ask at the counter", "A found-keys notice."],
  ["ATM", "A sticker on a shop door: cash machine inside."],
  ["PUSH", "A sticker on a shop door."],
  ["PULL", "A sticker on a shop door."],
  ["WELCOME", "A sticker on a shop door."],
  ["NO SMOKING", "A sticker on a shop door."],
  ["EXIT", "A sticker on a shop door."],
  ["COLD DRINKS", "A sticker on a shop door."],
  ["Mon-Fri 9-5", "Opening hours on a shop door's plate."],
  ["Closed weekends", "Opening hours on a shop door's plate."],
  ["Mon-Sat 10-6", "Opening hours on a shop door's plate."],
  ["Closed Sunday", "Opening hours on a shop door's plate."],
  ["Daily 7-3", "Opening hours on a shop door's plate."],
  ["Tue-Sat 11-7", "Opening hours on a shop door's plate."],
  ["Closed Sun, Mon", "Opening hours on a shop door's plate."],
  ["Mon-Fri 8-4:30", "Opening hours on a shop door's plate."],
  ["Sat 9-noon", "Opening hours on a shop door's plate."],
  ["Daily 6 am-9 pm", "Opening hours on a shop door's plate."],
  ["Back at 1:30", "A closed shop's door plate: the owner will be back at 1:30."],
];

/** A sign's lines made of parts, by the English pattern a table's `signPatterns` must cover (the captured part is a name or a number, kept). */
const SIGN_PATTERNS: readonly (readonly [string, string])[] = [
  ["HOME OF THE (.+)", "A high school's sign: home of the school's sports team ($1 is the team's name, kept in English)."],
  ["(.+) FIRE DISTRICT No\\. (\\d+)", "A fire station's sign: the county's fire district and its number ($1 is the county's name, kept)."],
  ["No\\. (\\d+)", "A lodge hall's sign under its name: its lodge number."],
  ["TENANT: (.+)", "The port terminal's sign: the company that leases it ($1 is a company name, kept)."],
];

/** Templates: a string with named slots, filled by the code. */
const TEMPLATES: readonly (readonly [string, string])[] = [
  ["{d} m", "A distance on the map in metres ({d} is the number). Keep the slot."],
  ["{d} km", "A distance on the map in kilometres ({d} is the number, already written the language's way). Keep the slot."],
];

function wordEntries(): Entry[] {
  const out: Entry[] = [];
  for (const [name, value] of Object.entries(WORDS)) {
    if (typeof value !== "string" || KEPT.has(name)) continue;
    out.push({ text: value, kind: ARIA.has(name) ? "aria" : CAPTION_WORDS.has(name) ? "caption" : HEARD_WORDS.has(name) ? "heard" : "ui", context: WORD_CONTEXT[name] ?? name });
  }
  for (const text of THOUGHTS) out.push({ text, kind: "subtitle", context: "An isolated woman walking home in the rain, and her family welcoming her back." });
  for (const text of ASCENT_WORDS) out.push({ text, kind: "ui", context: "The Ascent from Darkness menu, stealth hints and route to the next lantern." });
  for (const text of Object.values(audioWords)) out.push({ text, kind: "ui", context: "Audio playback settings of a horror game: which device the sound is mixed for" });
  for (const text of Object.values(MINE_ENDING)) out.push({ text, kind: "subtitle", context: "Down Below victory. A woman and a man speak tenderly, alternating lines." });
  for (const text of Object.values(MINE_THOUGHTS)) out.push({ text, kind: "subtitle", context: "A woman's private thought in the mine. First person. Sadness and confusion give way to quiet resolve." });
  for (const text of Object.values(MINE_SOUNDS)) out.push({ text, kind: "heard", context: "Short closed caption for a sound in an abandoned mine." });
  for (const [name, text] of Object.entries(MINE_WORDS)) {
    const context = name === "sprintLabel" ? "Desktop sprint control. Keep the physical Shift key."
      : name.endsWith("Label") ? "Tooltip and accessible label of the mine posture button."
      : "Brief mine investigation or stealth HUD line. The cage is a mine lift. Keep the physical C key.";
    out.push({ text, kind: "ui", context });
  }
  for (const text of Object.values(LOAD_WORDS)) out.push({ text, kind: "ui", context: "Loading step or progress counter. Keep the slots." });
  for (const { caption: text } of HER_LINES) out.push({ text, kind: "subtitle", context: "A frightened young woman walking home at dusk." });
  for (const text of RED_WORDS) out.push({ text, kind: "ui", context: "The Red Hunt: a quiet story of repairing a village's telephone line at night; prompts and goal lines. Keep the slots." });
  for (const text of RED_CLUES) out.push({ text, kind: "subtitle", context: "The Red Hunt: what a parish record says, or what happens when the player works a mechanism; short, plain, second person. An ordinal (first, second, third, fourth), a direction (upstream) and a count must stay exact." });
  for (const text of RED_CAPTIONS) out.push({ text, kind: "subtitle", context: "The Red Hunt: a daughter repairing a village telephone line at night to hear her mother's voice. Mum (in quotes, heard on the phone) speaks plainly and warmly; the daughter thinks aloud; the shadows whisper. Informal address between mother and child." });
  for (const { caption: text } of CREATURE_LINES) out.push({ text, kind: "subtitle", context: "The creature taunting the young woman as she walks." });
  for (const text of WORDS.DRIVE_IN_SENTENCES) out.push({ text, kind: "subtitle", context: "The detective going over the case aloud while driving into town." });
  out.push({ text: OPENING_WORDS.downloadLabel, kind: "ui", context: "A step of the loading screen: the town's files are downloading (beside a size and a percentage)." });
  out.push({ text: OPENING_WORDS.waiting, kind: "ui", context: "A loading step that has not started yet (beside the step's name). One word." });
  out.push({ text: OPENING_WORDS.start, kind: "ui", context: "The button in the middle of the finished loading screen: clicking it starts the game. A short imperative, like a game's title screen." });
  out.push({ text: OPENING_WORDS.tapStart, kind: "ui", context: "The same button on a phone or tablet." });
  out.push({ text: OPENING_WORDS.settling, kind: "ui", context: "The last step of the loading screen, shown while the game finishes loading the opening scene before it starts. A short step name, like \"Downloading the town\"." });
  return out;
}

/** Who says a talk line and when, for a translator, from the table's id (`keeper.cafe`, `hour.night`, `remark.cut`). */
function talkContext(table: string): string {
  const [group = "", sub = ""] = table.split(".");
  const tone = "Dry, tired, small-town deadpan; a short spoken sentence; the detective is addressed as \"detective\". A caption over the speaker's head.";
  const who: Record<string, string> = {
    keeper: `A shopkeeper or server (${sub}) answering the detective who walks up and talks to them.`,
    keeperHour: `A shopkeeper or server remarking on the time of day (${sub}) to the detective.`,
    shopper: `A shopper in a small grocery, ${sub}, answering the detective who talks to them.`,
    regular: "A regular, at home in the place, answering the detective.",
    rounds: "The grocery's stock clerk, going about the shelves, answering the detective.",
    customer: `A customer who is ${sub} in a cafe, bar or restaurant, answering the detective.`,
    hour: `A shopper or customer remarking on the time of day (${sub}).`,
    rain: "Someone remarking on the rain outside.",
    state: `Someone remarking on the detective, who is ${sub === "torch" ? "carrying a lit torch indoors" : sub}.`,
    detective: `The detective (a relaxed, plain-spoken man in his mid thirties) replying, first person, to a ${sub === "state" ? "remark on his state" : sub === "keeper" ? "shopkeeper or server" : "shopper"}. Masculine first-person forms are right here.`,
    remark: `A person reacting aloud to the detective who ${sub === "cut" ? "cut in front of them" : sub === "close" ? "stands too close" : sub === "block" ? "blocks their way" : sub === "loiter" ? "has been loitering" : sub === "pestered" ? "keeps pestering them" : sub === "soaked" ? "has come in soaked" : sub === "drunk" ? "is drunk" : "is right behind them"}.`,
  };
  return `${who[group] ?? table} ${tone}`;
}

function peopleEntries(): Entry[] {
  const out: Entry[] = [];
  for (const [name, value] of Object.entries(PEOPLE)) {
    if (!Array.isArray(value)) continue;
    for (const line of value as readonly string[]) out.push({ text: line, kind: "caption", context: PEOPLE_CONTEXT[name] ?? name });
  }
  // The detective's own thoughts, by need and by how pressing it is: shown to the player alone in the heard line (`needsSide.ts`).
  for (const [need, levels] of Object.entries(PEOPLE.THOUGHTS)) {
    for (const [level, lines] of Object.entries(levels)) {
      for (const line of lines) out.push({ text: line, kind: "caption", context: `The detective (a relaxed, plain-spoken man in his mid thirties) thinking to himself, first person, when his ${need} need is ${level === "due" ? "starting" : "pressing"}. Shown to the player as a caption. Masculine first-person forms are right here. Short.` });
    }
  }
  for (const [venue, lines] of Object.entries(PEOPLE.CHATTER)) for (const line of lines) out.push({ text: line, kind: "caption", context: CHATTER_CONTEXT[venue] ?? venue });
  for (const line of Object.values(PEOPLE.LIFE_CAPTIONS)) out.push({ text: line, kind: "heard", context: "Closed caption for the murmur of people heard through a building's wall. Keep the square brackets." });
  // What a person says when the player talks to them (`town/talkWords.ts`): one flat list of tables, each with its own speaker.
  for (const [table, lines] of Object.entries(TALK_TABLES)) for (const line of lines) out.push({ text: line, kind: "caption", context: talkContext(table), talk: true });
  return out;
}

/** The catalog: every string once (a string said in two places is translated once, with the first place's context). */
export function catalog(): Entry[] {
  const all = [
    ...wordEntries(),
    ...Object.values(CREDIT_WORDS).map((text): Entry => ({ text, kind: "ui", context: "Heading or label on the episode credits page." })),
    ...ENGINE_WORDS.map(([text, context]): Entry => ({ text, kind: "ui", context: `The engine's screens: ${context}` })),
    ...GAME_WORDS_ON_ENGINE_SCREENS.map(([text, context]): Entry => ({ text, kind: "ui", context })),
    ...TEMPLATES.map(([text, context]): Entry => ({ text, kind: "ui", context })),
    ...peopleEntries(),
    ...SIGN_LINES.map(([text, context]): Entry => ({ text, kind: "sign", context })),
    ...SIGN_PATTERNS.map(([text, context]): Entry => ({ text, kind: "sign-pattern", context })),
  ];
  const seen = new Set<string>();
  return all.filter((e) => (seen.has(e.text) ? false : (seen.add(e.text), true)));
}
