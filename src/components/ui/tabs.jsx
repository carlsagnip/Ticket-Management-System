import * as React from "react";
import { cn } from "../../lib/utils";

const TabsContext = React.createContext({ value: "", onValueChange: () => {} });

function Tabs({ value, defaultValue, onValueChange, children, className, style }) {
  const [internal, setInternal] = React.useState(defaultValue || "");
  const active = value !== undefined ? value : internal;
  const setVal = (v) => {
    if (value === undefined) setInternal(v);
    onValueChange?.(v);
  };
  return (
    <TabsContext.Provider value={{ value: active, onValueChange: setVal }}>
      <div className={cn(className)} style={style}>
        {children}
      </div>
    </TabsContext.Provider>
  );
}

const TabsList = React.forwardRef(({ className, style, ...props }, ref) => (
  <div
    ref={ref}
    className={cn("shadcn-tabs-list", className)}
    style={{
      display: "inline-flex",
      alignItems: "center",
      background: "var(--bg-elevated)",
      padding: "0.22rem",
      borderRadius: "10px",
      border: "1px solid var(--border)",
      gap: "0.2rem",
      ...style,
    }}
    {...props}
  />
));
TabsList.displayName = "TabsList";

const TabsTrigger = React.forwardRef(({ className, value, style, children, ...props }, ref) => {
  const ctx = React.useContext(TabsContext);
  const isActive = ctx.value === value;
  return (
    <button
      ref={ref}
      type="button"
      onClick={() => ctx.onValueChange(value)}
      className={cn("shadcn-tabs-trigger", className)}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        gap: "0.35rem",
        padding: "0.38rem 0.85rem",
        borderRadius: "8px",
        border: "none",
        background: isActive ? "var(--bg-card)" : "transparent",
        color: isActive ? "var(--primary)" : "var(--text-secondary)",
        fontWeight: isActive ? 700 : 600,
        fontSize: "0.8rem",
        cursor: "pointer",
        boxShadow: isActive ? "var(--shadow-sm)" : "none",
        transition: "all 0.15s ease",
        whiteSpace: "nowrap",
        ...style,
      }}
      {...props}
    >
      {children}
    </button>
  );
});
TabsTrigger.displayName = "TabsTrigger";

const TabsContent = React.forwardRef(({ className, value, children, ...props }, ref) => {
  const ctx = React.useContext(TabsContext);
  if (ctx.value !== value) return null;
  return (
    <div ref={ref} className={cn(className)} {...props}>
      {children}
    </div>
  );
});
TabsContent.displayName = "TabsContent";

export { Tabs, TabsList, TabsTrigger, TabsContent };
