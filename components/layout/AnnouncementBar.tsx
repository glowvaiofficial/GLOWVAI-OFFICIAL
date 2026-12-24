import React from "react";
import Link from "next/link";
import { ArrowRight, Phone } from "lucide-react";
import { GET_APP_HREF } from "@/config/app";
import { PRIVACY_SHORT } from "@/config/privacy-copy";

interface AnnouncementBarProps {
  city?: string;
}

export function AnnouncementBar({ city = "Vijayawada" }: AnnouncementBarProps) {
  return (
    <div className="bg-[#050D2E] text-white text-[13px] relative z-50">
      <div className="gv-page min-h-11 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2 min-w-0">
          {/* On phones the location is left out so the phone number and the app link never collide. */}
          <span className="hidden sm:inline truncate">Delivering to {city}</span>
          <span aria-hidden="true" className="hidden sm:inline text-white/40">·</span>
          <a href="tel:+918977855998" className="inline-flex min-h-11 items-center gap-1.5 rounded-full hover:text-white/80 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-0 focus-visible:outline-white whitespace-nowrap">
            <Phone className="w-3.5 h-3.5" aria-hidden="true" />
            <span>+91 89778 55998</span>
          </a>
        </div>

        <p className="hidden lg:block text-white/80">{PRIVACY_SHORT}</p>

        <Link
          href={GET_APP_HREF} data-track="get_app_click" data-track-location="top_bar"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full font-semibold hover:text-white/80 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-0 focus-visible:outline-white whitespace-nowrap shrink-0"
        >
          <span>Get the app</span>
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
