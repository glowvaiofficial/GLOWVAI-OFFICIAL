import "@/app/pages-kit.css";
import React from "react";
import { Closing, MainCta } from "@/components/art/art";
import { PageHero as Top } from "./kit";

export type Crumb = { label: string; href?: string };

export function PageHero({ id, title, intro, actions, aside }: { id: string; n?: string; label: string; title: React.ReactNode; intro?: React.ReactNode; crumbs: Crumb[]; actions?: React.ReactNode; aside?: React.ReactNode; size?: "lg" | "md" }) {
  return <Top id={id} title={title} intro={intro} actions={actions}>{aside}</Top>;
}

export const textLink = "a-link inline-flex min-h-11 items-center";

export const ScanButton = () => <MainCta from="page" />;

/** The closing band of a help page. */
export function ScanBand({ id, title = "Not using the app yet?", body = "Send us a message and we will save you a place." }: { id: string; title?: string; body?: string; secondary?: { href: string; label: string } }) {
  return <Closing id={id} title={title} text={body} from={id} />;
}

export function SectionHead({ id, title, intro }: { n?: string; label?: string; id: string; title: React.ReactNode; intro?: React.ReactNode; className?: string }) {
  return (
    <div className="mb-10 max-w-[720px]">
      <h2 id={id} className="a-h2">{title}</h2>
      {intro && <p className="a-lead mt-4">{intro}</p>}
    </div>
  );
}

/** For a list that has nothing in it yet. */
export function EmptyState({ title, body, children }: { title: string; body: string; children?: React.ReactNode }) {
  return <div className="gv-card a-stack px-6 py-12"><h3 className="a-h3">{title}</h3><p>{body}</p>{children}</div>;
}
export { Crumbs } from "./kit";
