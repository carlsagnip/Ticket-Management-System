import * as React from "react";
import { cn } from "../../lib/utils";

const Badge = React.forwardRef(({ className, variant = "default", style, ...props }, ref) => {
  const variantStyles = {
    default: {
      background: "rgba(37, 99, 235, 0.1)",
      color: "var(--primary)",
      border: "1px solid rgba(37, 99, 235, 0.2)",
    },
    secondary: {
      background: "var(--bg-elevated)",
      color: "var(--text-secondary)",
      border: "1px solid var(--border)",
    },
    success: {
      background: "rgba(16, 185, 129, 0.12)",
      color: "#059669",
      border: "1px solid rgba(16, 185, 129, 0.25)",
    },
    warning: {
      background: "rgba(245, 158, 11, 0.12)",
      color: "#d97706",
      border: "1px solid rgba(245, 158, 11, 0.25)",
    },
    destructive: {
      background: "rgba(239, 68, 68, 0.1)",
      color: "var(--danger)",
      border: "1px solid rgba(239, 68, 68, 0.22)",
    },
    outline: {
      background: "transparent",
      color: "var(--text-primary)",
      border: "1px solid var(--border)",
    },
  };

  return (
    <span
      ref={ref}
      className={cn("shadcn-badge", className)}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "0.3rem",
        borderRadius: "9999px",
        padding: "0.2rem 0.6rem",
        fontSize: "0.73rem",
        fontWeight: 700,
        lineHeight: 1.2,
        whiteSpace: "nowrap",
        ...(variantStyles[variant] || variantStyles.default),
        ...style,
      }}
      {...props}
    />
  );
});
Badge.displayName = "Badge";

export { Badge };
