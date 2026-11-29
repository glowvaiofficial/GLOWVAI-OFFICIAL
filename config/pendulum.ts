import type { PendulumOptions } from "@/components/home/pendulum/engine";

/**
 * The swinging question section on the home page (components/home/pendulum). Change the words, links and colours here.
 *
 * questions: each one links to its concern page while it is showing. Two to four words fit best.
 * answer:    what the cord turns every question into; answerLink is where the headline goes then.
 * colors:    bg = the page behind the answer, paper = the answer text, ink = the question text, tile = the glossy tile,
 *            bg2 = the background of the question side when wipe is on (the cord flips the background too).
 * logo:      a picture for the tile (the white GLOW VAI mark from public/brand).
 */
export const PENDULUM: PendulumOptions = {
  questions: [
    { text: "Breakouts?", link: "/concerns/breakouts-and-pores" },
    { text: "Dull skin?", link: "/concerns/dullness-and-glow" },
    { text: "Thirsty skin?", link: "/concerns/dehydration" },
    { text: "Dark spots?", link: "/concerns/dark-spots" },
    { text: "Sun worries?", link: "/concerns/sun-protection" },
  ],
  answer: "Start with a scan.",
  answerLink: "/face-analysis",
  colors: { bg: "#0B2F9E", ink: "#0B2F9E", paper: "#FFFFFF", tile: "#1447E6", bg2: "#FAF2E1" },
  wipe: true,
  speed: 0.9,
  tileScale: 1,
  letters: "",
  logo: "/brand/glowvai-mark-white.png",
  uppercase: false,
};

/** Shown under the swing, in the same words the concern section already uses. */
export const PENDULUM_FOOT = {
  line: "Pick a concern and we’ll show what helps.",
  link: { label: "Not sure? Take the 30-second scan", href: "/face-analysis" },
};
