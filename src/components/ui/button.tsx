import type { ComponentProps } from "react";

type Variant = "primary" | "secondary" | "text";

const base =
  "inline-flex items-center justify-center gap-2 font-semibold transition-colors duration-150";

const variants: Record<Variant, string> = {
  // 52 px: the main action on a screen.
  primary:
    "min-h-[52px] w-full rounded-control bg-pine px-4 text-[17px] leading-6 text-white hover:bg-pine-dark disabled:cursor-not-allowed disabled:bg-sand disabled:text-muted",
  secondary:
    "min-h-[52px] w-full rounded-control border-2 border-pine bg-surface px-4 text-[17px] leading-6 text-pine hover:bg-pine-soft disabled:cursor-not-allowed disabled:border-line-strong disabled:text-muted",
  // Looks like a link, behaves like a button (Back, Change).
  text: "min-h-11 px-1 text-[17px] leading-6 text-pine underline underline-offset-4 hover:text-pine-dark disabled:cursor-not-allowed disabled:text-muted disabled:no-underline",
};

/** Class names for a button look, for use on a link or another element too. */
export function buttonClass(variant: Variant = "primary", extra = ""): string {
  return `${base} ${variants[variant]} ${extra}`.trim();
}

type ButtonProps = ComponentProps<"button"> & { variant?: Variant };

export function Button({ variant = "primary", className, type = "button", ...rest }: ButtonProps) {
  return <button type={type} className={buttonClass(variant, className)} {...rest} />;
}
