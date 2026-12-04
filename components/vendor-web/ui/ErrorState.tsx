import Link from "next/link";
import { WifiOff } from "lucide-react";
import { Button } from "./Button";

/**
 * The full-page error. Only for a screen that has nothing to show (no cached answer): plain message, a Retry button
 * and what to do next. When there is cached data the screen keeps it and shows a Notice instead.
 */
export function ErrorState({ message, onRetry, retrying = false }: { message: string; onRetry: () => void; retrying?: boolean }) {
  return (
    <div role="alert" className="flex flex-col items-center rounded-[16px] border border-[#E4E9F2] bg-white px-6 py-10 text-center">
      <span aria-hidden="true" className="mb-3 grid h-12 w-12 place-items-center rounded-full bg-[#FDEEEF] text-[#C33A48]">
        <WifiOff width={22} height={22} />
      </span>
      <p className="text-[16px] font-semibold text-[#0F172A]">This page did not load</p>
      <p className="mx-auto mt-1 max-w-md text-[14px] leading-relaxed text-[#475569]">{message}</p>
      <p className="mx-auto mt-1 max-w-md text-[13px] leading-relaxed text-[#5D6882]">Check your Wi-Fi or mobile data. If it keeps happening, contact support.</p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <Button onClick={onRetry} loading={retrying}>Try again</Button>
        <Link href="/vendor/support" className="vw-press inline-flex min-h-[48px] items-center justify-center rounded-[10px] border border-[#CBD5E1] bg-white px-5 text-[15px] font-semibold text-[#0F1A33] hover:bg-[#F6F8FC]">
          Contact support
        </Link>
      </div>
    </div>
  );
}
