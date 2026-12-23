// One scene per moment. Add a string for another possible reply.
// Use \n inside a string for a two-line reply in <BeansproutLine />.
// To add a scene, copy a block and use its key in <BeansproutLine scene="..." />.
// Keep pet reactions short enough for the portrait bubble.
export const dialogue = {
  settings: [
    "Can we set lunch to now?",
    "Please enable second breakfast.",
    "Do naps go under Utilities?",
    "I’d like a keyboard of my own.",
    "Can we make tuna a recurring expense?",
  ],
  pet: ["Purr!", "Meow!", "Mrrp?", "Chin, please.", "Again!"],
  flop: ["Flop!", "Tummy time!", "I surrender."],
  swat: ["Bap!", "Paws off!", "Gotcha!"],
  loaf: ["Loaf!", "Freshly baked.", "No paws here."],
  overload: ["WHO AUTHORIZED THIS?", "TOO MANY BEANS.", "I HAVE LOST CONTROL.", "MY ACCOUNTING!", "THIS IS A WORKPLACE."],
  stretch: ["Biiiiig stretch.", "Another day. Another bean.", "Breakfast first."],
  yawn: ["Mrrr…", "I am on my break.", "Time for a little nap."],
  demands: ["PET ME", "TREATS?", "FEED ME", "MORE BOXES", "TUNA PLEASE", "UNION BREAK", "LESS WORK", "HIRE MORE CATS", "I REQUIRE ATTENTION"],
  grooming: ["One moment, please.", "Professional standards."],
  headTilt: ["Hmm?", "Tell me more.", "Most intriguing."],
  napInterrupted: ["Excuse me?", "I was BUSY.", "The audacity.", "You have disturbed the accountant.", "This better be important.", "I will remember this.", "BOMBASTIC SIDE EYE.", "My lawyer will hear about this."],
  blep: ["blep.", "What?", "Nothing to see here.", "You saw nothing."],
  meow: ["Meow.", "Mrrrp?", "MEOW!", "Meeeeeeeeow.", "Yes, human?"],
  pspsps: ["Did you call me?", "Mrrp?", "You rang?"],
  boop: ["Boop!", "Mrrp!", "Again.", "Permitted."],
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
