import type { ButtonHTMLAttributes } from "react";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

const BASE =
  "vw-press inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[10px] px-5 text-[15px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0057FB] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-55";

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-[#0057FB] text-white hover:bg-[#0046CC]",
  secondary: "border border-[#CBD5E1] bg-white text-[#0F1A33] hover:bg-[#F6F8FC]",
  ghost: "text-[#0057FB] hover:bg-[#EEF4FF]",
  danger: "bg-[#C33A48] text-white hover:bg-[#A82F3C]",
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  /** Shows a spinner and blocks a second press while a request is in flight. */
  loading?: boolean;
  fullWidth?: boolean;
}

/** Touch target is at least 48px high. `loading` disables the button, so a request cannot be sent twice. */
export function Button({ variant = "primary", loading = false, fullWidth = false, disabled, className = "", children, type = "button", ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`${BASE} ${VARIANTS[variant]} ${fullWidth ? "w-full" : ""} ${className}`.trim()}
      {...rest}
    >
      {loading ? <span aria-hidden="true" className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" /> : null}
      <span>{children}</span>
    </button>
  );
}
