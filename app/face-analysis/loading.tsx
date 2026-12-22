/** Shown while the face analysis page is still on its way (slow networks). No progress figure: we do not have one. */
export default function Loading() {
  return (
    <div role="status" className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-6 text-center">
      <span aria-hidden="true" className="gv-ring h-16 w-16 rounded-full bg-white" />
      <p className="font-semibold text-xl text-ink">Loading the skin check</p>
      <p className="text-[15px] text-ink-muted">A cosmetic skin check, not a medical diagnosis.</p>
    </div>
  );
}
