import React from "react";
import Image from "next/image";
import { MAIN_CTA } from "@/config/app";
import { cn } from "@/lib/utils";

/** Every drawing of the website, with its real size and what it shows. tools/art draws them. */
export const ART = {
  scan: [900, 1000, "Ink drawing of a phone. Its screen shows a woman's face in profile, eyes closed."],
  products: [900, 1000, "Ink drawing of a dropper bottle, a tube and a jar on a shelf, over blue watercolour."],
  delivery: [1000, 900, "Ink drawing of a scooter with a delivery box, in front of low hills."],
  hand: [1100, 860, "Ink drawing of an open hand, palm up, holding a small jar."],
  report: [900, 1000, "Ink drawing of a sheet of paper with a face in profile and short notes beside the forehead and cheek."],
  order: [900, 1000, "Ink drawing of a paper bag with a bottle, a jar and neem leaves showing at the top."],
  shops: [1500, 900, "Line sketch of three small shopfronts in a row, with striped awnings and a potted plant."],
  parlour: [900, 900, "Line sketch of a beauty parlour: a round mirror, a dressing table and a chair."],
  barrage: [1600, 800, "Sketch of the Prakasam Barrage in Vijayawada, with hills behind it and a boat on the Krishna river."],
  letter: [900, 760, "Ink drawing of a sealed envelope with neem leaves tucked behind it."],
  sprig: [900, 420, "Ink drawing of a leafy branch over a pale blue wash."],
  map: [1500, 1000, "Hand-drawn ink map of India with Andhra Pradesh painted blue, beside a larger sketch of the state with Vijayawada marked on the Krishna river."],
  aloe: [720, 860, "Painting of an aloe vera plant."],
  turmeric: [720, 860, "Painting of a turmeric root with two cut slices."],
  rose: [720, 860, "Painting of a rose on its stem."],
  neem: [720, 860, "Painting of a neem branch with small fruits."],
  sandalwood: [720, 860, "Painting of two sandalwood logs with shavings."],
  saffron: [720, 860, "Painting of a saffron crocus with gold threads."],
  honey: [720, 860, "Painting of honeycomb and a dipper with honey running down."],
} as const;

export function Art({ name, sizes = "(max-width: 860px) 92vw, 540px", className, priority, decorative }: { name: keyof typeof ART; sizes?: string; className?: string; priority?: boolean; decorative?: boolean }) {
  const [width, height, alt] = ART[name];
  return <Image src={`/art/${name}.webp`} width={width} height={height} alt={decorative ? "" : alt} sizes={sizes} priority={priority} className={cn("a-art", className)} />;
}

/** The one main button of the website. Its words and link come from config/app.ts. */
export function MainCta({ from, small }: { from: string; small?: boolean }) {
  return (
    <a href={MAIN_CTA.href} target="_blank" rel="noopener noreferrer" data-track="get_app_click" data-track-location={from} className={cn("a-btn", small && "a-btn-s")}>
      {MAIN_CTA.label}
    </a>
  );
}

export const Border = () => <span aria-hidden="true" className="a-border" />;
export const Brush = () => <span aria-hidden="true" className="a-brush" />;

/** The top of an inner page: its title, one short paragraph and its own drawing. */
export function PageTop({ id, title, lead, art, children }: { id: string; title: React.ReactNode; lead?: React.ReactNode; art: keyof typeof ART; children?: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="a-sec-tight">
      <div className="gv-page a-pair">
        <div>
          <h1 id={id} className="a-h1">{title}</h1>
          <Brush />
          {lead && <p className="a-lead mt-7">{lead}</p>}
          {children}
        </div>
        <Art name={art} priority />
      </div>
    </section>
  );
}

/** The last thing on a page: one line, the button, and the painted flowers. */
export function Closing({ id, title, text, from }: { id: string; title: string; text: string; from: string }) {
  return (
    <section aria-labelledby={id} className="a-end">
      <Border />
      <div className="gv-page a-end-words">
        <h2 id={id} className="a-h2">{title}</h2>
        <p className="a-lead mt-5">{text}</p>
        <div className="a-actions"><MainCta from={from} /></div>
      </div>
      <Image src="/art/flowers.webp" alt="" width={760} height={1300} sizes="(max-width: 860px) 72vw, 560px" className="a-end-art" />
    </section>
  );
}
