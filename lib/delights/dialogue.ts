import { officeEggLines } from "./subscriptions/easter-eggs/lines";

// One scene per moment. Add a string for another possible reply.
// Use \n inside a string for a two-line reply in <BeansproutLine />.
// To add a scene, copy a block and use its key in <BeansproutLine scene="..." />.
// Keep pet reactions short enough for the portrait bubble.
export const dialogue = {
  ...officeEggLines,
  recurringClue: ["A pattern emerges. I am an excellent detective.", "A clue! Fetch my smaller notebook.", "The evidence is compelling."],
  familiarClue: ["I've seen this one before…", "These paw prints look familiar.", "A repeat visitor to my desk."],
  annualSoon: ["This one's been hibernating.", "A whole year between naps. Imagine."],
  moreBeans: ["Excuse me. That was fewer beans last time.", "A larger pawful than last time."],
  confirmedCharge: ["Into the extremely important book.", "Another entry for the archives.", "Officially paw-stamped."],
  addedEntry: ["Filed with exceptional professionalism.", "A fresh page in the bean ledger.", "I used my best ink."],
  unlinkedCharge: ["False alarm. Carry on.", "A loose thread, neatly snipped."],
  noRenewals: ["Suspiciously peaceful.", "No receipts on my line. Can I hang a sock?"],
  filesClear: ["All filed. Time for a nap.", "Wake me if anything becomes monthly.", "The desk is mine again."],
  payday: ["The bean harvest approaches.", "Incoming beans!", "A delivery of great importance."],
  oldFriend: ["An old friend. An expensive friend.", "I know this folder by scent."],
  archives: ["Let me consult the ancient records.", "Somewhere under my emergency pencil…", "Drawer three. Behind the treats."],
  variableBill: ["An unpredictable quantity of beans.", "I shall keep my pencil sharpened."],
  busyDate: ["A very busy day for the bean department.", "I will need both paws for that date."],
  monthlyBill: ["Right on schedule. Again.", "A monthly appointment with my ledger."],
  yearlyBill: ["See you next year, probably.", "An annual visitor to the bean department."],
  ledger: ["I have a paperclip for this.", "Right here in my little book.", "I saved your place."],
  settings: [
    "Can we set lunch to now?",
    "Please enable second breakfast.",
    "Do naps go under Utilities?",
    "I’d like a keyboard of my own.",
    "Can we make yogurt a recurring expense?",
  ],
  pet: ["Purr!", "Meow!", "Mrrp?", "Chin, please.", "Again!"],
  flop: ["Flop!", "Tummy time!", "I surrender."],
  swat: ["Bap!", "Paws off!", "Gotcha!"],
  loaf: ["Loaf!", "Freshly baked.", "No paws here."],
  overload: ["WHO AUTHORIZED THIS?", "TOO MANY BEANS.", "I HAVE LOST CONTROL.", "MY ACCOUNTING!", "THIS IS A WORKPLACE."],
  stretch: ["Biiiiig stretch.", "Another day. Another bean.", "Breakfast first."],
  yawn: ["Mrrr…", "I am on my break.", "Time for a little nap."],
  demands: ["PET ME", "TREATS?", "FEED ME", "MORE BOXES", "EGG PLEASE", "YOGURT PLEASE", "UNION BREAK", "LESS WORK", "HIRE MORE CATS", "I REQUIRE ATTENTION"],
  grooming: ["One moment, please.", "Professional standards."],
  headTilt: ["Hmm?", "Tell me more.", "Most intriguing."],
  napInterrupted: ["Excuse me?", "I was BUSY.", "The audacity.", "You have disturbed the accountant.", "This better be important.", "I will remember this.", "BOMBASTIC SIDE EYE.", "My lawyer will hear about this."],
  blep: ["blep.", "What?", "Nothing to see here.", "You saw nothing."],
  meow: ["Meow.", "Mrrrp?", "MEOW!", "Meeeeeeeeow.", "Yes, human?"],
  pspsps: ["Did you call me?", "Mrrp?", "You rang?"],
  boop: ["Boop!", "Mrrp!", "Again.", "Permitted."],
  egg: ["Is that my egg?", "I call dibs on the yolk.", "Sunny side up, please!"],
  yogurt: ["I heard the lid peel.", "Save me a spoonful!", "I can clean that cup."],
  tuna: ["TUNA?", "I smell something.", "For me?"],
  catnip: ["I AM SPEED.", "THE BEANS ARE ALIVE.", "A perfectly normal Tuesday."],
  sorted: ["Into the box.", "A well-sorted bean.", "Filed with extreme precision."],
  detective: ["Interesting.", "Very suspicious.", "I have questions.", "Enhance.", "The plot thickens."],
  detectiveRecorded: ["Filed for further investigation.", "Another clue.", "I have examined the evidence."],
  loading: [
    "Counting beans…",
    "One bean, two beans…",
    "Doing the math on my paws.",
  ],
  saved: ["Paw approved.", "I have permitted this.", "Filed under finest work."],
  caughtUp: [
    "Back to my box.",
    "My work here is done.\nMy nap begins.",
    "Please forward all calls to the cardboard department.",
  ],
  emptyMonth: ["Suspiciously quiet.", "A whole page to stretch out on."],
  noMatches: ["I checked under the couch.", "Nothing in the box either.", "Even behind the fridge. Nothing."],
} as const satisfies Record<string, readonly [string, ...string[]]>;

export type Scene = keyof typeof dialogue;

// Pick in an event handler (e.g. pickLine("pet")), never during server rendering.
export function pickLine(scene: Scene, random = Math.random, previous?: string): string {
  const all: readonly string[] = dialogue[scene];
  const lines = previous && all.length > 1 ? all.filter(line => line !== previous) : all;
  return lines[Math.floor(random() * lines.length)];
}
