import * as React from "react";
import { cn } from "../../lib/utils";

const Progress = React.forwardRef(({ className, value = 0, indicatorColor = "var(--primary)", style, ...props }, ref) => {
  const clamped = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <div
      ref={ref}
      className={cn("shadcn-progress", className)}
      style={{
        position: "relative",
        height: "7px",
        width: "100%",
        overflow: "hidden",
        borderRadius: "9999px",
        background: "var(--bg-body)",
        border: "1px solid var(--border)",
        ...style,
      }}
      {...props}
    >
      <div
        style={{
          height: "100%",
          width: `${clamped}%`,
          background: indicatorColor,
          borderRadius: "9999px",
          transition: "width 0.25s ease",
        }}
      />
    </div>
  );
});
Progress.displayName = "Progress";

export { Progress };
