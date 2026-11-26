import * as React from "react";
import * as SheetPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "../../lib/utils";

const Sheet = SheetPrimitive.Root;
const SheetTrigger = SheetPrimitive.Trigger;
const SheetClose = SheetPrimitive.Close;
const SheetPortal = SheetPrimitive.Portal;

const SheetOverlay = React.forwardRef(({ className, ...props }, ref) => (
  <SheetPrimitive.Overlay
    ref={ref}
    className={cn("modal-overlay", className)}
    style={{ zIndex: 1000 }}
    {...props}
  />
));
SheetOverlay.displayName = SheetPrimitive.Overlay.displayName;

const SheetContent = React.forwardRef(({ side = "right", className, children, ...props }, ref) => (
  <SheetPortal>
    <SheetOverlay />
    <SheetPrimitive.Content
      ref={ref}
      className={cn("shadcn-sheet-content", className)}
      style={{
        position: "fixed",
        top: 0,
        bottom: 0,
        right: side === "right" ? 0 : undefined,
        left: side === "left" ? 0 : undefined,
        zIndex: 1001,
        width: "100%",
        maxWidth: "500px",
        background: "var(--bg-card)",
        borderLeft: side === "right" ? "1px solid var(--border)" : undefined,
        borderRight: side === "left" ? "1px solid var(--border)" : undefined,
        boxShadow: "-10px 0 30px rgba(0, 0, 0, 0.14)",
        display: "flex",
        flexDirection: "column",
        outline: "none",
      }}
      {...props}
    >
      {children}
      <SheetPrimitive.Close
        style={{
          position: "absolute",
          right: "1.1rem",
          top: "1.1rem",
          width: "32px",
          height: "32px",
          borderRadius: "8px",
          border: "1px solid var(--border)",
          background: "var(--bg-elevated)",
          color: "var(--text-secondary)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: "pointer",
        }}
      >
        <X className="h-4 w-4" />
        <span className="sr-only">Close</span>
      </SheetPrimitive.Close>
    </SheetPrimitive.Content>
  </SheetPortal>
));
SheetContent.displayName = SheetPrimitive.Content.displayName;

const SheetHeader = ({ className, style, ...props }) => (
  <div
    className={cn(className)}
    style={{
      padding: "1.2rem 1.35rem",
      borderBottom: "1px solid var(--border)",
      background: "var(--bg-card)",
      ...style,
    }}
    {...props}
  />
);
SheetHeader.displayName = "SheetHeader";

const SheetFooter = ({ className, style, ...props }) => (
  <div
    className={cn(className)}
    style={{
      padding: "0.95rem 1.35rem",
      borderTop: "1px solid var(--border)",
      background: "var(--bg-card)",
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      gap: "0.5rem",
      ...style,
    }}
    {...props}
  />
);
SheetFooter.displayName = "SheetFooter";

const SheetTitle = React.forwardRef(({ className, style, ...props }, ref) => (
  <SheetPrimitive.Title
    ref={ref}
    className={cn(className)}
    style={{
      fontSize: "1.05rem",
      fontWeight: 800,
      color: "var(--text-primary)",
      margin: 0,
      ...style,
    }}
    {...props}
  />
));
SheetTitle.displayName = SheetPrimitive.Title.displayName;

const SheetDescription = React.forwardRef(({ className, style, ...props }, ref) => (
  <SheetPrimitive.Description
    ref={ref}
    className={cn(className)}
    style={{
      fontSize: "0.78rem",
      color: "var(--text-muted)",
      margin: "0.15rem 0 0",
      ...style,
    }}
    {...props}
  />
));
SheetDescription.displayName = SheetPrimitive.Description.displayName;

export {
  Sheet,
  SheetPortal,
  SheetOverlay,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
};
