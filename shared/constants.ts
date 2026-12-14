/** Numbers the server and the app must agree on. */

/** The most an amount (a task's, a list's, Today's, the user's cap) can be set to. */
export const MAX_POINTS = 1_000_000_000;

/** What a task written straight into Today earns until the user sets another amount (User.todayPoints's default). */
export const DEFAULT_TODAY_POINTS = 2;

/** How long the page offers to undo a delete, a tick that hides a task, or a press. */
export const UNDO_WINDOW_MS = 10_000;

/**
 * How long a deleted task, list or note can still be brought back: a little past the page's undo, so an undo on a
 * slow connection still arrives in time. After that it is removed for good.
 */
export const RESTORABLE_MS = 60_000;

/** A ticked task stays in its list this long, shown as done so it can still be taken back; after that only the Done page has it. */
export const KEPT_WHEN_DONE_MS = 24 * 60 * 60 * 1000;

/**
 * The hours a reminder or notice can be set for, "HH:MM" on the user's clock: the server is kept awake only then
 * (a health check every 15 minutes from 07:00 to 22:00), and asleep it sends nothing.
 */
export const NOTIFY_FROM = "07:00";
export const NOTIFY_TO = "22:00";

/**
 * The start of a note's title or text sealed on the user's devices (Settings › Theme and design › Encrypt notes,
 * frontend/src/lib/noteCrypto.ts): base64 the server can't read follows it.
 */
export const SEALED_PREFIX = "sealed:v1:";
/**
 * Sent by every request of an app that opens sealed notes. An older one (a device still on a build from before) would
 * show the sealed words as they are and save them back as text: while the notes are encrypted, the server refuses it.
 */
export const OPENS_SEALED_HEADER = "X-Opens-Sealed";

/** The most reminders an account can have, and times a reminder can come in a day. */
export const MAX_REMINDERS = 50;
export const MAX_REMINDER_TIMES = 12;

/**
 * The first day the character can lose health (shared/health.ts): deadlines and rounds missed before it cost nothing,
 * so what was already overdue when health came in doesn't knock anyone out.
 */
export const HEALTH_SINCE = "2026-10-30";

/** What a cheer can say: picked, not typed, so there is nothing to moderate. */
export const CHEER_LINES = [
    "Keep going!", 
    "Well done!", 
    "You've got this!", 
    "Nice streak!",
    "You avoided the dragon by a hair, you lucky bastard!", 
    "Spirit inside your pc is cheering for you!", 
    "Pick up the sword and keep moving", 
    "Your magic is still inside you... or was that me?", 
    "We are always more afraid than we wish to be, but we can always be braver than we expect.", 
    "The dragon is not as scary as it seems", 
    "Dance a little bit in the morning", 
    "Do fairies have tails or not? Are fairies even real? It's an eternal mystery, and thus an eternal adventure.", 
    "You're in the zone!",
    "Nothing can touch you!",
    "Keep the fire burning!",
    "Zero hesitation!",
    "Keep pushing!",
    "Critical hit!",
    "The bards will sing of this streak!",
    "Not even a mimic could trick you right now.",
    "The ancient windows glow in your favor.",
    "A true hero's pace!",
    "The dungeon trembles before your task.",
    "You dodged that like a seasoned cat.",
    "Not today, little man!",
    "The dragon's tongue can't even singe your boots.",
    "The prophecy spoke of this exact moment.",
    "My cooling fans are spinning faster out of pure excitement!",
    "Are you sure you're not using cheat codes?",
    "I'm just lines of code, and even I'm impressed.",
    "The pixels are aligning in your favor.",
    "I put my virtual popcorn down just to watch this.",
    "Even the bugs are too scared to crash your donegeon right now.",
    "Hold on, let me take a screenshot of this greatness.",
    "The ghost in the machine gives you a standing ovation.",
    "If I had hands, I'd high-five you through the screen.",
    "Jackson loves you, and so do I.",
    "Gravity is optional when you're flying this high.",
    "I hid a secret compliment in the source code just for you.",
    "Your ram is high, and your standards are even higher.",
    "Even the longest journey bends to a persistent heart.",
    "Breathe in courage, breathe out doubt.",
    "Stars can't shine without a little darkness.",
    "Courage doesn't always roar; sometimes it just keeps clicking.",
    "The horizon is closer than it looks.",
    "Let your curiosity lead the way.",
    "You've already survived 100% of your toughest battles.",
    "Patience and timing turn struggle into art.",
    "The wind is at your back—spread your wings.",
    "You don't have to be fearless to be unstoppable.",
    "The best treasures are found just past the point of giving up.",
    "Keep your chin up and your eyes on the stars.",
    "Your focus is a lantern in the fog.",
    "A tiny woodland creature just cheered for you! I saw it!",
    "Do clouds dream of floating, or do they just enjoy the view?",
    "Somewhere, a wizard just nodded in approval.",
    "Do a little jig in your chair!",
    "Remember to drink water, not just soak up success!",
    "A stray cat just licked you for good luck!",
    "If adventure had a soundtrack, your theme song would be playing right now.",
    "A friendly gnome just tossed some fairy dust your way!",
    "Who needs luck when you have vibes like this?",
    "I miss Jackson",
    "That task has extra sparkle on it.",
    "Legend says a four-leaf clover sprouted when I saw you.",
    "You're making magic out of thin air!",
    "Drink some tea...",
    "Not even Internet Explorer could slow down your momentum right now.",
    "System Alert: A wild productivity streak has appeared in your friend’s dungeon!",
    "You bypassed the Firewall of Dread and checked off the impossible!",
    "The dongeon boss just tried to Ctrl+Alt+Delete your progress and failed.",
    "You clicked 'OK' on a task and meant every bit of it.",
    "A rogue pixel just whispered that you’re their favorite adventurer.",
    "This donegeons boss is procrastination, help me beat it?",
    "The dongeon dragon saw your streak and decided to take a sick day.",
    "No wizard's scroll compares to a properly checked-off to-do list.",
    "Behind every gray window frame lies a rolling green hill waiting for you.",
    "You are the quiet light glowing in a dark room, steady and unbroken.",
    "Courage is not the absence of a messy list, but the will to begin anyway.",
    "The weight of a hundred quests fades the moment you do the first.",
    "Every unchecked box is merely an adventure waiting for your signature.",
    "No matter how heavy the armor feels today, you are still moving forward.",
    "You are stronger than the tasks that loom like shadows on the dungeon wall.",
    "Even a single step out of the fog brings the horizon closer.",
    "Your effort today is a gift to the you of tomorrow.",
    "The stars above the pixelated hills shine for those who refuse to surrender.",
    "You hold the key to every locked door on your list.",
    "A gentle pace still explores the donegeon.",
    "Your friend sees the battles you fight in silence! And salutes your strength.",
    "Your focus is a compass that always points toward peace of mind.",
    "Even when the screen feels dim, your spirit illuminates the path ahead.",
    "Small victories, stacked with patience, build unshakable fortresses.",
    "Across the wires and through the dark, someone is rooting for your triumph.",
    "Your resilience is coded deeper than any fear.",
    "The blue sky behind the clouds never truly disappears—it only waits.",
    "With every check you prove to yourself how beautiful you are!",
    "Nothing you accomplish with care is ever wasted.",
    "Your willpower turns daunting labyrinths into familiar roads.",
    "Breathe out the clutter; breathe in the clarity of a fresh start.",
    "Every finished task leaves a little more room for wonder.",
    "The horizon always rewards those who keep walking toward it.",
    "You don't have to slay everything at once; just swing at what's in front of you.",
    "Your friend believes in your magic, even on the days you forget you have it.",
    "Trust the process, respect your pace, and celebrate the progress.",
    "Look how much lighter the air feels with every task you release.",
    "You are doing better than you think, and further along than you feel.",
    "Until the final task is slain, know that you never walk this dongeon alone.",
    "Even the longest winter eventually remembers how to bloom.",
    "Time softens what force cannot break.",
    "You do not have to carry tomorrow's sky on today's shoulders.",
    "Nothing done with genuine presence is ever truly small.",
    "The weight lifts the moment you decide to begin.",
    "The moon does not apologize for taking its time to become full.",
    "Every small resolution frees a little piece of your spirit.",
    "You are learning the art of being kind to your own time.",
    "What feels like a crawl today looks like flight from a distance.",
    "Still water reflects the clearest stars.",
    "The wind never asks permission to change direction and neither should you.",
    "A wandering firefly paused mid-air to admire your focus.",
    "The kettle in an invisible cottage just started whistling for you.",
    "Even the stars leaned in a little closer to see what you'd do next.",
    "Somewhere, an old clockmaker nodded and smiled at your timing.",
    "A friendly moth is tapping softly on the glass to your warmth.",
    "The wind carried a whisper of your progress across three valleys.",
    "A pocket-sized dragon just curled up happily on your shoulder.",
    "If wishes had wings, yours would be soaring right now.",
    "A sleepy owl just opened one eye to give you a slow, approving blink.",
    "A mischievous sprite tried to tangle your thoughts and failed.",
    "The constellations rearranged themselves slightly just to spell your name.",
    "A warm cup of tea is waiting for you at the end of this thought.",
    "An old wizard just closed his heavy book. He knows you've got this.",
    "A stray sunbeam found its way through the clouds just for your desk.",
    "Somewhere, a music box started playing a tune you almost remember.",
    "The sea breeze brings word that you are doing wonderfully.",
    "A tiny brass compass just spun twice and pointed straight at you.",
    "Even the moon looks a little prouder tonight.",
    "The morning dew sparkles a little brighter when you finish a task.",
    "Even the shadows in the room are rooting for you.",
    "An old stone bridge holds steady beneath every step you take.",
    "A tiny cloud floated by shaped suspiciously like a thumbs-up.",
    "A wandering bard forgot his lyrics because he was impressed by you.",
    "Your spirit is lighter than a feather caught in an updraft.",
    "You are taming those wild hourss, cowboy!",
    "I'd make you a cup of tea if I could reach past the glass.",
    "Unclench your jaw, drop your shoulders—you're doing great.",
    "Don't forget to stretch your hands. They've been carrying a lot today.",
    "If pixels could applaud, this whole window would be shaking.",
    "I'm keeping watch over the rest of the list while you take a breath.",
    "You're making room in your mind for things you actually love.",
    "Even a small checkmark feels like opening a window in a stuffy room.",
    "Remember to blink, breathe, and be gentle with yourself today.",
    "I'm just happy to be the little window where you get things done.",
    "You've got a friend in your corner, even when the room is silent.",
    "Look how much lighter the air feels with one less thing on your mind.",
    "Your focus is a warm blanket on a chilly afternoon.",
    "The wires between friends carry more warmth than data.",
    "One less cloud in your sky, one more patch of blue.",
    "Pause for a heartbeat and notice how far you've already come.",
    "Nothing on this list is bigger than the person checking it off.",
    "The world outside can wait a minute while you celebrate this small win.",
    


] as const;
export type CheerLine = (typeof CHEER_LINES)[number];
/** The longest a cheer's face can be, as a data URL: a push holds about 4 KB in all, the rest of a cheer about 300 bytes, and the largest face drawn 2.7 KB. */
export const FACE_ICON_MAX = 3400;
/** The longest the assistant's face (JacksonBot's chip on the tasks it changed) can be, as a PNG data URL: a small pixel picture. */
export const HELPER_ICON_MAX = 60_000;

/**
 * What a Secret Santa group gives each other, any of them (the organizer's pick, at least one): a drawing, a little
 * story written, a gift bought. A group made before there was a pick draws.
 */
export const SANTA_GIFTS = ["draw", "write", "buy"] as const;
export type SantaGift = (typeof SANTA_GIFTS)[number];

/**
 * How long a finished main task stays a task (on the Done page, in the search and the calendar) for an account with
 * User.deleteOldDone on (the default). After that it and its subtasks are swapped for DoneRecords, which keep only what
 * the stats and the level count with (backend/src/lib/archive.ts).
 */
export const DONE_KEPT_DAYS = 90;

/**
 * The most rows of each kind an account can have (live ones; a deleted row stops counting once it is deleted). The
 * tasks count the finished ones too, or creating and ticking would get round it.
 */
export const LIMITS = {
  task: 50_000,
  note: 5_000,
  noteFolder: 500,
  list: 500,
  folder: 100,
  goal: 500,
  tag: 500,
} as const;
export type LimitKind = keyof typeof LIMITS;

/** The most letters to the developers a user can send in a day: each is 1 exp, so this guards the level too. */
export const FEEDBACK_PER_DAY = 10;
