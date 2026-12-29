import React from "react";
import Image from "next/image";
import { team } from "@/config/team";

export function Team() {
  return (
    <ul className="a-team">
      {team.map((p) => (
        <li key={p.name}>
          <Image src={p.image} alt={`${p.name}, ${p.role}`} width={640} height={800} sizes="(max-width: 720px) 80vw, 320px" style={{ objectPosition: p.position }} />
          <h3 className="a-h3 mt-5">{p.name}</h3>
          <p className="a-grey">{p.role}</p>
          <p className="mt-1">{p.line}</p>
        </li>
      ))}
    </ul>
  );
}
