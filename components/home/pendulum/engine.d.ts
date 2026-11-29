export type PendulumQuestion = string | { text: string; link?: string };

export interface PendulumColors {
  /** the page behind the answer */
  bg: string;
  /** the question text */
  ink: string;
  /** the answer text */
  paper: string;
  /** the glossy tile */
  tile: string;
  /** the second background the cord reveals when wipe is on (the question side) */
  bg2: string;
}

export interface PendulumOptions {
  questions: PendulumQuestion[];
  answer: string;
  answerLink?: string;
  colors: PendulumColors;
  wipe?: boolean;
  speed?: number;
  tileScale?: number;
  letters?: string;
  logo?: string;
  uppercase?: boolean;
}

export interface Pendulum {
  update(next?: Partial<PendulumOptions>): void;
  destroy(): void;
}

export const DEFAULTS: PendulumOptions;
export function createPendulum(el: HTMLElement, options?: Partial<PendulumOptions>): Pendulum;
