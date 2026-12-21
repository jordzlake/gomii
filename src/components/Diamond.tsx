import type { CSSProperties, ReactNode } from "react";

type Variant = "default" | "tint" | "solid" | "dark" | "ghost" | "plain";

/** A diamond with a thin double outline. Content stays upright. */
export default function Diamond({
  size,
  variant = "default",
  tint,
  className = "",
  children,
  style,
  title,
}: {
  size?: number;
  variant?: Variant;
  tint?: string;
  className?: string;
  children?: ReactNode;
  style?: CSSProperties;
  title?: string;
}) {
  const cls = ["dia", variant !== "default" ? `dia--${variant}` : "", className].filter(Boolean).join(" ");
  return (
    <span
      className={cls}
      title={title}
      style={{ ...(size ? { ["--s" as string]: `${size}px` } : {}), ...(tint ? { ["--tint" as string]: tint } : {}), ...style }}
    >
      {children}
    </span>
  );
}
