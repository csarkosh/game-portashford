// What the town's people say when the detective talks to them or when they remark on what he does: typed English tables, picked from by `room/talkPick.ts` (who, what they are doing, the hour, the weather, the detective's state).
// The lines are shown through `say()` and `setHeard`, which translate them (`tr`); the catalog reads these tables for its entries. Each table has a minimum count (`TABLE_MIN`) the real lines must reach; the lines now in the
// tables are the written lines; the catalog's translations are machine-made (a draft and a check), keyed on the English line.
import type { Doing, HourBand, Venue4 } from "./room/talkPick.js";

/** The kinds of remark a person makes on what the detective does (`room/remarks.ts` decides when). */
export const REMARK_KINDS = ["cut", "close", "block", "loiter", "pestered", "soaked", "drunk", "behind"] as const;
export type RemarkKind = (typeof REMARK_KINDS)[number];

export const KEEPER: Readonly<Record<Venue4, readonly string[]>> = {
  grocery: [
    "Milk's in the back. It's always in the back. Nobody knows why.",
    "My cousin says you're good. My cousin says the mill's coming back.",
    "We've got everything. Not much of it, but everything.",
    "If you don't see it, we're out. If you do see it, check the date.",
    "Bread comes Tuesdays. Today's not Tuesday. I'm sorry.",
    "Twenty-two years I've run this place. The bell's older than me.",
    "People come in for milk and leave with bait. I don't ask.",
    "The coffee's free. It's worth about that.",
    "We close when we close. The sign's more of a suggestion.",
    "My father ran this store. His father too. I'm still deciding.",
    "Somebody stole a wheel of cheese in eighty-one. Still talked about.",
    "You want the good eggs, ask. The ones on the shelf are for tourists.",
    "Don't mind the floor. It's always made that noise.",
    "Cash is fine. Card's fine. The machine has opinions about cards.",
    "Batteries are behind me. People take them. Not paying, just taking.",
    "Need anything? Besides answers. We don't stock those.",
  ],
  cafe: [
    "We have coffee, and we have coffee with milk. Those are the options.",
    "The pastries are from this morning. Some mornings ago.",
    "You look like a double. Most people in this town look like a double.",
    "That table by the window wobbles. Everyone sits there anyway.",
    "We used to have a sign about the wifi. Somebody took the sign.",
    "Sugar's on the counter. Spoons, I make no promises.",
    "I can do a latte. I can't promise it'll look like one.",
    "The fog's good for business. People want something warm.",
    "There's a man who's been nursing one cup since nine. I respect him.",
    "The muffins are big. That's the whole pitch.",
    "Tip jar's for the band. There is no band. It's a long story.",
    "You're the one asking questions. Ask me one about coffee.",
    "Machine's loud. It's also older than the building, probably.",
    "Pick a mug. They're all chipped somewhere. That's character.",
  ],
  bar: [
    "We pour, you drink, nobody asks why. That's the arrangement.",
    "Beer's cold. The heat's on. One of those works.",
    "The jukebox takes quarters and gives nothing back. Like everyone.",
    "Menu? It's the chalkboard. It's been the chalkboard for years.",
    "Pool table leans left. So do half the regulars.",
    "That stool's taken. Not by anyone you can see. Just taken.",
    "First one's the same price as the second one. I checked.",
    "We don't do cocktails. We do drinks with stuff in them.",
    "Fishermen come in at six. You'll smell them before you see them.",
    "I hear things back here. Most of it about the weather.",
    "Last call's whenever I get tired. I'm not tired yet.",
    "You're on the case, aren't you. Every case ends up in here eventually.",
    "Nuts are free. I wouldn't.",
    "The neon's been half out since spring. People find it relaxing.",
  ],
  restaurant: [
    "Table for one? We have a lot of tables for one.",
    "Salmon's local. Everything's local. Where else would it come from?",
    "The chef says the special is special. I'll leave it there.",
    "Window tables fill up when it's clear. It's never clear.",
    "We've been open since the cannery days. The menu remembers.",
    "Chowder's good. Chowder's always good. It's the law here.",
    "The fish was swimming this morning. The fries, I couldn't say.",
    "You eat alone a lot? No judgment. Just noticing.",
    "Dessert's pie. The pie changes. The answer doesn't.",
    "The boat painting? The owner's grandfather. Or a boat he liked.",
    "We take reservations. Nobody makes them.",
    "Sit anywhere. Not there. Anywhere else.",
    "Kitchen closes at nine. The cook leaves at half eight. Plan for it.",
    "Need a minute with the menu? It's two pages. Take two minutes.",
  ],
};
export const KEEPER_HOUR: Readonly<Record<HourBand, readonly string[]>> = {
  morning: [
    "Morning. Coffee's made. That's as far as I've got.",
    "Early, aren't you. Or I'm late. Hard to tell before nine.",
    "Delivery truck's late again. So the shelves are optimistic.",
    "Morning. Don't talk loud. Nothing personal.",
    "Fog'll burn off by noon. It won't, but people like hearing it.",
    "First customer. Usually it's a raccoon at the bins.",
    "Morning, detective. Sleep at all?",
    "Bell's been going since six. Everyone wants the same three things.",
  ],
  afternoon: [
    "Afternoon. The slow part. You're welcome to make it slower.",
    "Lunch crowd's gone. All four of them.",
    "This is when I do the books. Then I stare at the books.",
    "Afternoon. The light comes in nice about now. For ten minutes.",
    "School lets out at three. Then the candy goes.",
    "Quiet today. Quiet every day, honestly.",
    "Afternoon. If you're looking for somebody, they're at the docks.",
    "I'd offer you a chair but I'm sitting on it.",
  ],
  evening: [
    "Evening. Getting dark early again.",
    "Evening crowd's the after-work crowd. Same faces, more tired.",
    "Closing up soon. Not soon soon. Soon-ish.",
    "Evening, detective. Find what you were after?",
    "Lights are on down the street. That's how I know it's evening.",
    "This is when people remember they forgot something.",
    "Evening. Fog's coming in off the water. Mind the steps.",
    "I start counting the till about now. In my head. Hopefully.",
  ],
  night: [
    "Late. You're keeping odd hours, detective.",
    "Night shift. It's just me and the hum of the freezers.",
    "We're open. Barely. Spiritually, we closed an hour ago.",
    "Not many come in this late. The ones who do, I don't ask.",
    "Night. Everything's quieter. Except the fridge.",
    "Careful walking home. The harbor gets strange at night.",
    "You want coffee at this hour? I respect it.",
    "Funny thing about nights here. You get used to them. Mostly.",
  ],
};
export const SHOPPER: Readonly<Record<Doing, readonly string[]>> = {
  browsing: [
    "I came in for one thing. I can't remember what it was.",
    "They moved the coffee again. Every year, the coffee moves.",
    "These used to be a dollar. Everything used to be a dollar.",
    "I'm just looking. Nobody believes that, but I am.",
    "You'd think they'd have more than one kind of rice.",
    "My wife sent me with a list. I left the list in the truck.",
    "Is this the same brand as last week? The box looks guilty.",
    "Oh. Detective. I'm only buying crackers. Nothing suspicious.",
    "Canned peaches. Comfort food. Don't look at me like that.",
    "Have you tried the smoked salmon? Don't. It's addictive.",
    "I always end up in this aisle. I don't need anything in this aisle.",
    "They never have the small ones. Only the big ones or none.",
    "Sorry, am I in your way? I'm always in somebody's way.",
    "I read the label every time. I never remember what it said.",
  ],
  queueing: [
    "She's paying in quarters. We'll be here a while.",
    "Line's long today. Long for here. Three people.",
    "I only have one thing. I always only have one thing.",
    "Go ahead if you're in a hurry. You don't look in a hurry.",
    "The machine's slow. The man's slower. It's a system.",
    "I could've come yesterday. I didn't. Here we are.",
    "Every time I pick a line, it's the wrong line. There's one line.",
    "Got everything? I never get everything.",
    "Don't mind me. I'm just standing here holding soup.",
    "He's telling the story about the boat again. Settle in.",
    "My ice cream is having a hard time in here.",
    "Busy day for the detective, I bet. Busy day for nobody else.",
  ],
  served: [
    "Just this. And maybe a lottery ticket. And maybe not.",
    "Paper's fine. Plastic's fine. I'm not fussy.",
    "Keep the change. It's four cents. I'm generous like that.",
    "Can you break a twenty? Nobody can ever break a twenty.",
    "No bag, thanks. I've got pockets. Lots of pockets.",
    "Put it on my tab. I don't have a tab. Worth a try.",
    "That's more than last time. Everything's more than last time.",
    "Thanks. See you tomorrow, probably. I always forget something.",
  ],
  reading: [
    "Somebody's selling a boat. Barely used. It's always barely used.",
    "Lost cat. Answers to Biscuit. Biscuit does not answer.",
    "Church supper's Friday. The casseroles get competitive.",
    "A flyer for a missing dog. One for a found dog. Different dogs.",
    "Firewood for sale. Dry. They always say dry.",
    "Tide table says low at four. The tide hasn't read it.",
    "Guitar lessons. Same guy's been offering since the eighties.",
    "Somebody pinned a recipe here. Nobody knows who. It's good, though.",
  ],
  coffee: [
    "It's free coffee. You get what you pay for.",
    "I come for the coffee. I stay because it's warm.",
    "Third cup. Don't tell my doctor.",
    "This pot's been on since six. It's developed a personality.",
    "Cream's gone again. Somebody's hoarding the cream.",
    "You want a cup? It'll put hair on your chest. Or remove it.",
    "Best seat in town, right here by the pot.",
    "Coffee here's honest. Bad, but honest.",
    "I bring my own mug. Their cups are thin. Like the coffee.",
    "Stand here long enough and you hear everything.",
  ],
  waiting: [
    "Waiting on my husband. He's in the truck. He's always in the truck.",
    "My ride's late. My ride's always late.",
    "Just waiting for the rain to ease off. Any minute now. Any year.",
    "Don't mind me. I'm holding the door for nobody.",
    "I'm waiting for my order. They said ten minutes. That was an hour.",
    "Kids are outside. I'm in here. It's a strategy.",
    "Just warming up a bit before the walk home.",
    "I'm meeting someone. They don't know it yet.",
  ],
  chatting: [
    "Sorry, we were just talking about the weather. Again.",
    "Have you heard? Oh, you probably have. You hear everything.",
    "We were saying the mill smells different lately. Or it's us.",
    "Don't mind us. We've been talking since nineteen ninety.",
    "She says it's going to clear up. She's said that since June.",
    "We were wondering what you're investigating. Not that we're asking.",
  ],
};
export const REGULAR: readonly string[] = [
  "Fog's in early. Means nothing. Fog's always in early.",
  "Forty years buying bait here. Nothing worth mentioning in thirty.",
  "I knew your type'd turn up eventually. Questions. Always questions.",
  "This counter's held up better than my knees.",
  "Used to be three stores here. Now there's this one and a feeling.",
  "Ask me anything about this town. I'll tell you something. Maybe true.",
  "My grandson wants to leave. They all do. Then they come back.",
  "Boats are coming in light this year. Fish are smart now.",
  "I'm not loitering. I'm a regular. There's a difference. I think.",
  "Saw a light past the point last night. Probably nothing. Usually is.",
  "The coffee's bad but the company's worse. I keep coming back.",
  "Weather's turning. My shoulder says so. My shoulder's never wrong.",
  "You want a story about this place? Pull up a crate.",
  "Same time every day. Somebody's got to keep the bell working.",
];
export const ROUNDS: readonly string[] = [
  "I just straightened that. You can mess it up, it's fine.",
  "Face the cans right and nobody notices. Don't, and everybody does.",
  "Stock's in the back. The back's a mystery.",
  "Mind the box. It's heavier than it looks. Everything is.",
  "I've swept this spot three times. The floor's winning.",
  "Somebody keeps putting the soup with the beans. I'll find them.",
  "Don't ask me where anything is. Ask her. She knows.",
  "Price gun's broken. Everything's free until it's fixed. Kidding.",
  "Part-time. Full-time tired, though.",
  "I'm saving up to leave. Been saving three years.",
  "The good ones are at the back of the shelf. Don't tell anyone.",
  "Excuse me. Just need to get to the shelf you're admiring.",
  "This is my job. Making it look like nobody touched anything.",
  "Busy? No. I'm just moving things from one place to a better place.",
];
export const CUSTOMER: Readonly<Record<"seated" | "standing", readonly string[]>> = {
  seated: [
    "I'm halfway through this. Ask me again after.",
    "Sit down if you like. Not here. Somewhere.",
    "Food's good. The chair is a crime.",
    "I come here every Thursday. It's not Thursday. Don't tell anyone.",
    "Try the chowder. Everyone says that. They're right. It's annoying.",
    "I'm waiting for the check. I've been waiting for it a while.",
    "This is my table. It's not reserved. It's just mine.",
    "Oh, the detective. Should I be worried? I'm just eating.",
    "The view's mostly fog. I like the fog. It doesn't talk.",
    "Don't mind the newspaper. It's last week's. Nothing's changed.",
    "Join me? No. I'm kidding. Unless you're buying.",
    "I tip well. That's my whole personality.",
  ],
  standing: [
    "Just waiting for a table. Or for someone to leave one.",
    "I'm not staying. I say that every time.",
    "Bar's full. It's never full. Something's happening.",
    "One drink, then home. Famous last words.",
    "You're the one everybody's whispering about. Hello.",
    "Busy tonight. Busy for here means seven people.",
    "Excuse me, I'm just reaching for that. Thanks.",
    "Don't stand there. That's where the draft comes in.",
  ],
};
export const HOUR: Readonly<Record<HourBand, readonly string[]>> = {
  morning: [
    "Too early for questions, detective. Ask me after coffee.",
    "Morning. Is it? Feels like a continuation of last night.",
    "Up early. Couldn't sleep. The foghorn was being dramatic.",
    "Morning, detective. Find anything overnight?",
    "Morning. The gulls woke me. The gulls wake everyone.",
    "I'm a morning person. That means I'm awake. Not happy. Awake.",
  ],
  afternoon: [
    "Afternoon already. Where does the day go here? Nowhere. It stays.",
    "Long afternoon. They're all long.",
    "Afternoon, detective. Still at it?",
    "This is when I'd nap, if I were allowed.",
    "Middle of the day. Nothing happens in the middle of the day.",
    "Afternoon. The light's grey. It's always grey. I've stopped noticing.",
  ],
  evening: [
    "Evening. Should be home by now. Should be lots of things.",
    "Getting dark. I don't like walking past the harbor when it's dark.",
    "Evening, detective. Long day?",
    "Dinner's waiting. It can wait a little longer.",
    "Evening. The streetlights on Front Street flicker. Always have.",
    "This time of night, everybody's tired and pretending not to be.",
  ],
  night: [
    "What are you doing out this late? Never mind. Same as me.",
    "Night. Couldn't sleep. You either, by the look of you.",
    "Late, detective. Things look different this late.",
    "It's quiet. It's always quiet. That's not the comfort it sounds like.",
    "Shouldn't be out. Needed milk. Milk doesn't care what time it is.",
    "Night owl? Or just can't go home? Don't answer.",
  ],
};
export const RAIN: readonly string[] = [
  "Raining again. It's not raining, it's just Tuesday.",
  "You get used to the rain. That's a lie. You get used to being wet.",
  "It's coming down sideways. Rain here doesn't respect gravity.",
  "Umbrellas don't work here. The wind takes them personally.",
  "Rain's good for the trees. Bad for my roof. Good for the trees.",
  "My boots have been wet since October.",
  "They say it'll clear by the weekend. They've said that since spring.",
  "Rain like this, the river comes up. Stay off the low road.",
  "I like the sound of it on the roof. That's all I like about it.",
  "You walked here in this? Brave. Or new.",
];
export const STATE: Readonly<Record<"soaked" | "drunk" | "torch", readonly string[]>> = {
  soaked: [
    "Mat's by the door. Not that it helps.",
    "You're dripping, detective. On my floor. That I mopped.",
    "Did you walk through the harbor? You look like you did.",
    "There's a towel in the back. It's not clean. It's dry, though.",
    "Rain got you, huh. It gets everybody eventually.",
    "You might want to wring out before you shop. Just a thought.",
    "Soaked through. Want a coffee? You look like you need a coffee.",
    "I'd lend you an umbrella but I'd never see it again.",
  ],
  drunk: [
    "Had a few, detective? The aisle's narrower than it looks.",
    "Easy. The shelves aren't going anywhere. You might be.",
    "Maybe some water. And some bread. Mostly the water.",
    "You smell like the bar down the street. And a bit like its floor.",
    "Careful. That display took me an hour.",
    "Long night? Long afternoon? It's hard to tell with you.",
    "I'll sell you coffee. That's all I'll sell you right now.",
    "You're swaying. Or the building is. It's an old building.",
  ],
  torch: [
    "The lights are on, detective. You can turn that off.",
    "Do you always carry that indoors? Expecting a blackout?",
    "Point that somewhere else, please. My eyes are old.",
    "It's bright enough in here. Brighter than you'd think.",
    "Is that for the case? Looking for clues in the canned goods?",
    "My son has one like that. He also thinks there's things in the woods.",
    "Careful with that. You'll blind somebody.",
    "You can put the light away. Nothing here hides in corners. Probably.",
  ],
};
/** The detective's own lines in answer (first person; `setHeard`). */
export const DETECTIVE: Readonly<Record<"keeper" | "shopper" | "state", readonly string[]>> = {
  keeper: [
    "Twenty-two years. They'd know everyone. And who stopped coming.",
    "Friendly enough. Friendly's a good way to say nothing.",
    "I should buy something. People talk more when you buy something.",
    "Same tired eyes as everyone else in this town.",
    "They saw me come in. They see everyone come in.",
    "Worth remembering. Probably not worth writing down.",
    "Small talk. In a town this small, it's the only kind.",
    "If something happened here, they'd have heard. They'd never say.",
    "I'll come back. Shopkeepers remember the ones who come back.",
    "Not much to go on. Not much to buy, either.",
  ],
  shopper: [
    "Just a person buying crackers. Probably.",
    "Everyone here has a story. Most of them are about the weather.",
    "They looked away fast. People here look away fast.",
    "Nothing there. Or nothing they'd say to me.",
    "They know who I am. Everyone does by now.",
    "A town where everybody knows everybody. And nobody says anything.",
    "Friendly. Tired. Like the whole coast.",
    "I should stop interrogating people in the cereal aisle.",
    "Another dead end. A polite one.",
    "Funny how quiet a store gets when I walk in.",
  ],
  state: [
    "I'm dripping on their floor. Good first impression.",
    "Maybe I should go home. Maybe I should've gone home an hour ago.",
    "Everyone's looking. Everyone's always looking.",
    "I need coffee. I need sleep. I'll settle for coffee.",
    "That last drink was a mistake. So was the one before it.",
    "Wet socks. The worst part of this job is the wet socks.",
    "Turn the light off. I'm scaring the shoppers.",
    "Keep it together. They're watching.",
  ],
};
export const REMARK: Readonly<Record<RemarkKind, readonly string[]>> = {
  cut: [
    "There's a line, detective. It's the thing we're all standing in.",
    "Excuse me. I was here. I've been here since the bread.",
    "Back of the line. Badge or no badge.",
    "Oh, go ahead. It's only my whole afternoon.",
    "We queue here. It's the one thing this town does well.",
    "Sure. Cut in. I'll just age quietly.",
    "I see how it is. Investigations take priority over soup.",
  ],
  close: [
    "I can hear you breathing.",
    "Personal space, detective. I'd like mine back.",
    "Are you shopping or are you shadowing me?",
    "You're very close. Is this part of the investigation?",
    "I'll be done with this shelf in a minute. You can have it.",
    "If you want the beans that badly, take the beans.",
    "Can I help you? Because you're helping me feel nervous.",
  ],
  block: [
    "Could you scoot? Just a little. Thanks.",
    "You're in the aisle, detective. All of it.",
    "Excuse me. I need to get past. To the rest of my life.",
    "Some of us are trying to get to the milk.",
    "I'll wait. I'm good at waiting. I live here.",
    "Is this aisle closed? Is it a crime scene?",
    "You're standing exactly where I need to be. Typical.",
  ],
  loiter: [
    "Can I help you find something? Anything at all?",
    "You've been here a while. We don't charge rent, but we could.",
    "Browsing, or investigating the browsing?",
    "Still here, detective? The stock hasn't changed since you came in.",
    "If you're waiting for something to happen, it won't. Not here.",
    "You can buy something. It's allowed. Encouraged, even.",
    "Making yourself at home? We close at seven. Just so you know.",
  ],
  pestered: [
    "We've been over this.",
    "I've told you everything. Which was nothing.",
    "Still no. Still the same answer.",
    "Ask me again and I'll say the same thing again.",
    "I'm starting to think you like me.",
    "Third time's not the charm, detective.",
  ],
  soaked: [
    "Shut the door, you're letting the weather in.",
    "Somebody brought the ocean in with them.",
    "Oh, wonderful. Puddles.",
    "Wipe your feet, detective. Both of them.",
    "Mind the floor. I just mopped. I always just mopped.",
    "Look what the rain dragged in.",
  ],
  drunk: [
    "Oh dear. Somebody had a long lunch.",
    "Watch the display. Please. Watch the display.",
    "Detective's been at the bar. The bar's been at the detective.",
    "Steady on. It's a store, not a ship.",
    "Somebody get them a coffee.",
    "Easy now. We don't want a scene. Unless it's a crime scene.",
  ],
  behind: [
    "Customers on the other side, please.",
    "That side's for staff. You're not staff. I'd remember.",
    "Are you looking for something back there? Because it's mine.",
    "Out from behind the counter, detective. Warrant or not.",
    "Nothing back here but the till and my lunch.",
    "Hey. Hey. That's my side.",
  ],
};

/** Every table by its id, flat: the picker's and the catalog's way in. */
export const TABLES: Readonly<Record<string, readonly string[]>> = (() => {
  const t: Record<string, readonly string[]> = {};
  for (const [k, v] of Object.entries(KEEPER)) t[`keeper.${k}`] = v;
  for (const [k, v] of Object.entries(KEEPER_HOUR)) t[`keeperHour.${k}`] = v;
  for (const [k, v] of Object.entries(SHOPPER)) t[`shopper.${k}`] = v;
  t.regular = REGULAR;
  t.rounds = ROUNDS;
  for (const [k, v] of Object.entries(CUSTOMER)) t[`customer.${k}`] = v;
  for (const [k, v] of Object.entries(HOUR)) t[`hour.${k}`] = v;
  t.rain = RAIN;
  for (const [k, v] of Object.entries(STATE)) t[`state.${k}`] = v;
  for (const [k, v] of Object.entries(DETECTIVE)) t[`detective.${k}`] = v;
  for (const [k, v] of Object.entries(REMARK)) t[`remark.${k}`] = v;
  return t;
})();

/** The least English lines each table must reach before the lines ship (the total is about 340). */
export const TABLE_MIN: Readonly<Record<string, number>> = (() => {
  const m: Record<string, number> = { regular: 14, rounds: 14, rain: 10 };
  for (const k of ["grocery", "cafe", "bar", "restaurant"]) m[`keeper.${k}`] = 14;
  for (const k of ["morning", "afternoon", "evening", "night"]) {
    m[`keeperHour.${k}`] = 8;
    m[`hour.${k}`] = 6;
  }
  const shopper = { browsing: 14, queueing: 12, served: 8, reading: 8, coffee: 10, waiting: 8, chatting: 6 };
  for (const [k, n] of Object.entries(shopper)) m[`shopper.${k}`] = n;
  m["customer.seated"] = 12;
  m["customer.standing"] = 8;
  for (const k of ["soaked", "drunk", "torch"]) m[`state.${k}`] = 8;
  m["detective.keeper"] = 10;
  m["detective.shopper"] = 10;
  m["detective.state"] = 8;
  const remark = { cut: 7, close: 7, block: 7, loiter: 7, pestered: 6, soaked: 6, drunk: 6, behind: 6 };
  for (const [k, n] of Object.entries(remark)) m[`remark.${k}`] = n;
  return m;
})();
