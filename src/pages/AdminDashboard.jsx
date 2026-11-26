import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../supabaseClient";
import TicketList from "../components/TicketList";
import RepairBorrowed from "../components/RepairBorrowed";
import Inventory from "../components/Inventory";
import IctEvents from "../components/IctEvents";
import Settings from "../components/Settings";
import Overview from "../components/Overview";
import Roulette from "../components/Roulette";
import LeaveManagement from "../components/LeaveManagement";
import CalendarView from "../components/CalendarView";
import {
  FiLogOut,
  FiFileText,
  FiTool,
  FiBox,
  FiCalendar,
  FiChevronLeft,
  FiSettings,
  FiMenu,
  FiX,
  FiHome,
  FiTarget,
  FiClock,
  FiList,
  FiGrid,
} from "react-icons/fi";

const TAB_INDEX = {
  overview: 0,
  tickets: 1,
  repairBorrowed: 2,
  inventory: 3,
  calendar: 4,
  ictEvents: 5,
  leaves: 6,
  roulette: 7,
  settings: 8,
};

function AdminDashboard() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState("overview");
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [isSidebarMinimized, setIsSidebarMinimized] = useState(false);
  const [mountedTabs, setMountedTabs] = useState(["overview"]);
  const [slideDirection, setSlideDirection] = useState("forward");
  const [openTicketCount, setOpenTicketCount] = useState(0);

  const prevTabRef = useRef("overview");
  const mainScrollRef = useRef(null);

  const handleTabChange = (nextTab) => {
    if (nextTab === activeTab) {
      setShowMobileMenu(false);
      return;
    }
    const prevIdx = TAB_INDEX[prevTabRef.current] ?? 0;
    const nextIdx = TAB_INDEX[nextTab] ?? 0;
    setSlideDirection(nextIdx < prevIdx ? "backward" : "forward");
    prevTabRef.current = nextTab;
    setActiveTab(nextTab);
    setShowMobileMenu(false);
    if (mainScrollRef.current) {
      mainScrollRef.current.scrollTop = 0;
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate("/");
  };

  useEffect(() => {
    if (!mountedTabs.includes(activeTab)) {
      setMountedTabs((prev) => [...prev, activeTab]);
    }
  }, [activeTab, mountedTabs]);

  // Fetch open ticket count badge for mobile BottomNav
  useEffect(() => {
    const fetchOpenCount = async () => {
      const { count } = await supabase
        .from("tickets")
        .select("*", { count: "exact", head: true })
        .eq("status", "Open");
      setOpenTicketCount(count || 0);
    };
    fetchOpenCount();

    const channel = supabase
      .channel("nav_ticket_badge")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "tickets" },
        () => fetchOpenCount(),
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const navItems = [
    { id: "overview", label: "Dashboard", shortLabel: "Home", icon: <FiHome size={18} /> },
    { id: "tickets", label: "Tickets", shortLabel: "Tickets", icon: <FiFileText size={18} /> },
    {
      id: "repairBorrowed",
      label: "Repair/Borrowed",
      shortLabel: "Repairs",
      icon: <FiTool size={18} />,
    },
    { id: "inventory", label: "Inventory", shortLabel: "Inventory", icon: <FiBox size={18} /> },
    { id: "calendar", label: "Calendar", shortLabel: "Calendar", icon: <FiCalendar size={18} /> },
    { id: "ictEvents", label: "ICT Events", shortLabel: "Events", icon: <FiList size={18} /> },
    { id: "leaves", label: "Leaves & Offsets", shortLabel: "Leaves", icon: <FiClock size={18} /> },
    { id: "roulette", label: "Roulette", shortLabel: "Roulette", icon: <FiTarget size={18} /> },
  ];

  const bottomTabIds = ["overview", "tickets", "repairBorrowed", "ictEvents"];
  const primaryBottomTabs = bottomTabIds.map((id) => navItems.find((t) => t.id === id));
  const secondaryTabs = navItems.filter((t) => !bottomTabIds.includes(t.id));
  const isSecondaryActive =
    secondaryTabs.some((t) => t.id === activeTab) || activeTab === "settings";

  const activeTitle =
    activeTab === "settings"
      ? "Settings"
      : navItems.find((t) => t.id === activeTab)?.label || "Dashboard";

  // Detect iOS / Android platform for standalone Web App bottom safe-area (matching palayan_transpo BottomNav.jsx)
  const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (typeof navigator !== "undefined" &&
      navigator.platform === "MacIntel" &&
      navigator.maxTouchPoints > 1);
  const isAndroid = /Android/.test(ua);
  const navBarHeight = isIOS ? "4.75rem" : isAndroid ? "3.5rem" : "3.25rem";
  const navPaddingBottom = isIOS
    ? "env(safe-area-inset-bottom, 44px)"
    : isAndroid
      ? "env(safe-area-inset-bottom, 6px)"
      : "0px";

  return (
    <>
      <style
        dangerouslySetInnerHTML={{
          __html: `
        .admin-layout {
          display: flex;
          min-height: 100dvh;
          height: calc(100dvh + env(safe-area-inset-bottom, 0px));
          width: 100vw;
          overflow: hidden;
          background-color: var(--bg-dark);
        }
        .admin-sidebar {
          width: 250px;
          background: white;
          border-right: 1px solid var(--border);
          display: flex;
          flex-direction: column;
          z-index: 50;
          transition: width 0.35s cubic-bezier(0.4, 0, 0.2, 1);
          position: relative;
          flex-shrink: 0;
        }
        .sidebar-toggle-btn {
          position: absolute;
          right: -16px;
          top: 50%;
          transform: translateY(-50%);
          width: 32px;
          height: 32px;
          background: white;
          border: 1px solid var(--border);
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          color: var(--text-secondary);
          z-index: 60;
          box-shadow: 0 2px 4px rgba(0,0,0,0.05);
          transition: all 0.2s ease;
        }
        .sidebar-toggle-btn:hover {
          color: var(--primary);
          border-color: var(--primary);
          background: var(--bg-elevated);
        }
        .admin-sidebar.minimized {
          width: 76px;
        }
        .sidebar-text {
          white-space: nowrap;
          overflow: hidden;
          opacity: 1;
          transition: width 0.35s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.35s cubic-bezier(0.4, 0, 0.2, 1);
        }
        .admin-sidebar.minimized .sidebar-text {
          width: 0;
          opacity: 0;
          pointer-events: none;
        }
        .admin-main-content {
          flex: 1;
          min-width: 0;
          display: flex;
          flex-direction: column;
          overflow: hidden;
          position: relative;
          min-height: 100dvh;
          height: calc(100dvh + env(safe-area-inset-bottom, 0px));
        }
        /* Palayan Transpo-style Compact Sticky Mobile Header */
        .admin-mobile-header {
          display: none;
          position: sticky;
          top: 0;
          background: rgb(245, 247, 250);
          border-bottom: 1px solid rgba(0, 0, 0, 0.07);
          height: calc(3.5rem + env(safe-area-inset-top, 0px));
          padding-top: env(safe-area-inset-top, 0px);
          padding-left: 1rem;
          padding-right: 1rem;
          align-items: center;
          justify-content: space-between;
          z-index: 40;
          flex-shrink: 0;
        }
        /* Palayan Transpo-style BottomNav */
        .admin-bottom-nav {
          display: none;
          background: #f5f7fa;
          border-top: 1px solid rgba(0, 0, 0, 0.07);
          z-index: 40;
          flex-shrink: 0;
          user-select: none;
          -webkit-tap-highlight-color: transparent;
        }
        .admin-bottom-nav-inner {
          display: flex;
          align-items: center;
          justify-content: space-around;
          padding: 0 0.5rem;
          position: relative;
        }
        .bottom-nav-item {
          position: relative;
          flex: 1;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 0.2rem 0;
          border: none;
          background: transparent;
          color: #64748b;
          font-size: 10.5px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.2s ease;
          outline: none;
          -webkit-tap-highlight-color: transparent;
        }
        .bottom-nav-item:active {
          transform: scale(0.9);
        }
        .bottom-nav-item.active {
          color: var(--primary);
        }
        .bottom-nav-pill {
          position: relative;
          display: flex;
          align-items: center;
          justify-content: center;
          width: 2.75rem;
          height: 1.85rem;
          border-radius: 9999px;
          transition: all 0.28s cubic-bezier(0.16, 1, 0.3, 1);
        }
        .bottom-nav-item.active .bottom-nav-pill {
          background: rgba(37, 99, 235, 0.14);
          color: var(--primary);
          transform: scale(1.05);
        }
        .bottom-nav-item.active .bottom-nav-label {
          font-weight: 700;
          color: var(--primary);
        }
        .bottom-nav-badge {
          position: absolute;
          top: -3px;
          right: 2px;
          min-width: 15px;
          height: 15px;
          padding: 0 4px;
          border-radius: 9999px;
          background: #f59e0b;
          color: #fff;
          font-size: 9px;
          font-weight: 800;
          display: flex;
          align-items: center;
          justify-content: center;
          box-shadow: 0 1px 2px rgba(0,0,0,0.15);
        }

        /* Mobile Bottom Sheet for More Modules & Profile */
        .mobile-sheet-overlay {
          display: none;
          position: fixed;
          inset: 0;
          background: rgba(15, 23, 42, 0.45);
          backdrop-filter: blur(3px);
          z-index: 100;
          animation: fadeIn 0.2s ease;
        }
        .mobile-sheet-overlay.open {
          display: block;
        }
        .mobile-bottom-sheet {
          position: fixed;
          left: 0;
          right: 0;
          bottom: 0;
          background: rgba(255, 255, 255, 0.98);
          backdrop-filter: blur(16px);
          border-top: 1px solid var(--border);
          border-radius: 1.5rem 1.5rem 0 0;
          padding: 0.75rem 1.15rem calc(1.25rem + env(safe-area-inset-bottom, 0px));
          z-index: 101;
          box-shadow: 0 -12px 30px rgba(15, 23, 42, 0.15);
          transform: translateY(100%);
          transition: transform 0.3s cubic-bezier(0.16, 1, 0.3, 1);
          max-height: 82dvh;
          overflow-y: auto;
        }
        .mobile-bottom-sheet.open {
          transform: translateY(0);
        }
        .mobile-sheet-grid {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 0.5rem;
          margin-top: 0.75rem;
        }
        .mobile-sheet-tile {
          display: flex;
          align-items: center;
          gap: 0.65rem;
          padding: 0.65rem 0.85rem;
          border-radius: 0.85rem;
          border: 1px solid var(--border);
          background: #f8fafc;
          color: var(--text-primary);
          font-size: 0.8rem;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.15s ease;
          text-align: left;
        }
        .mobile-sheet-tile.active {
          background: #eff6ff;
          border-color: #93c5fd;
          color: var(--primary);
          font-weight: 700;
        }

        .main-scroll-area {
          flex: 1;
          min-height: 0;
          overflow-y: auto;
          overflow-x: hidden;
          display: flex;
          flex-direction: column;
        }

        .nav-button {
          width: 100%;
          padding: 0.75rem 1.15rem;
          border: none;
          background: transparent;
          color: var(--text-secondary);
          text-align: left;
          cursor: pointer;
          display: flex;
          align-items: center;
          gap: 0.75rem;
          font-size: 0.85rem;
          font-weight: 600;
          transition: all 0.2s ease;
          border-left: 3px solid transparent;
          white-space: nowrap;
          overflow: hidden;
        }
        .nav-button svg {
          flex-shrink: 0;
        }
        .nav-button:hover:not(.active) {
          background: var(--bg-elevated);
          color: var(--text-primary);
        }
        .nav-button.active {
          background: rgba(37, 99, 235, 0.08);
          color: var(--primary);
          border-left-color: var(--primary);
          font-weight: 700;
        }
        .admin-sidebar.minimized .nav-button {
          padding-left: 1.6rem;
        }

        /* Palayan Transpo Mobile Slide Animations */
        @keyframes mobile-slide-forward {
          0% {
            opacity: 0.15;
            transform: translate3d(16px, 0, 0);
          }
          100% {
            opacity: 1;
            transform: translate3d(0, 0, 0);
          }
        }
        @keyframes mobile-slide-backward {
          0% {
            opacity: 0.15;
            transform: translate3d(-16px, 0, 0);
          }
          100% {
            opacity: 1;
            transform: translate3d(0, 0, 0);
          }
        }
        @keyframes mobile-title-fade {
          0% {
            opacity: 0.2;
            transform: translateY(-3px);
          }
          100% {
            opacity: 1;
            transform: translateY(0);
          }
        }
        .animate-mobile-title-fade {
          animation: mobile-title-fade 180ms cubic-bezier(0.16, 1, 0.3, 1) both;
        }

        @media (max-width: 1024px) {
          .admin-sidebar {
            display: none !important;
          }
          .admin-mobile-header {
            display: flex;
          }
          .admin-bottom-nav {
            display: block;
          }
          .desktop-page-header {
            display: none !important;
          }
          .dashboard-content {
            padding: 0.45rem 0.55rem;
            flex: 1;
            display: flex;
            flex-direction: column;
            min-height: 0;
            height: 100%;
          }
          .mobile-tab-transition-forward {
            animation: mobile-slide-forward 260ms cubic-bezier(0.22, 1, 0.36, 1) both;
          }
          .mobile-tab-transition-backward {
            animation: mobile-slide-backward 260ms cubic-bezier(0.22, 1, 0.36, 1) both;
          }
        }

        @media (min-width: 1025px) {
          .dashboard-content {
            padding: 1.5rem 2rem;
            flex: 1;
            display: flex;
            flex-direction: column;
            min-height: 0;
          }
        }
      `,
        }}
      />
      <div className="admin-layout">
        {/* Desktop Sidebar */}
        <div
          className={`admin-sidebar ${isSidebarMinimized ? "minimized" : ""}`}
        >
          {/* Branding */}
          <div
            style={{
              height: "3.5rem",
              padding: "0 1rem",
              borderBottom: "1px solid var(--border)",
              display: "flex",
              alignItems: "center",
              gap: "0.65rem",
              overflow: "hidden",
              whiteSpace: "nowrap",
            }}
          >
            <img
              src="/logo.jpg"
              alt="Palayan City ICT Logo"
              style={{
                width: "34px",
                height: "34px",
                borderRadius: "0.6rem",
                objectFit: "cover",
                flexShrink: 0,
                boxShadow: "0 2px 4px rgba(0, 0, 0, 0.08)",
              }}
            />
            <div className="sidebar-text" style={{ flex: 1, minWidth: 0 }}>
              <h1
                style={{
                  margin: 0,
                  fontSize: "0.85rem",
                  fontWeight: "800",
                  color: "var(--text-primary)",
                  letterSpacing: "-0.01em",
                  lineHeight: 1.2,
                }}
              >
                PALAYAN CITY ICT
              </h1>
              <p
                style={{
                  margin: 0,
                  fontSize: "0.65rem",
                  color: "#059669",
                  fontWeight: "700",
                  textTransform: "uppercase",
                  letterSpacing: "0.04em",
                  display: "flex",
                  alignItems: "center",
                  gap: "4px",
                }}
              >
                <span
                  style={{
                    width: "6px",
                    height: "6px",
                    borderRadius: "50%",
                    background: "#10b981",
                    display: "inline-block",
                  }}
                />
                Service Desk Portal
              </p>
            </div>
          </div>

          {/* Navigation Links */}
          <div
            style={{
              flex: 1,
              padding: "0.85rem 0",
              overflowY: "auto",
              display: "flex",
              flexDirection: "column",
              gap: "0.15rem",
            }}
          >
            <div
              className="sidebar-text"
              style={{ padding: "0 1.15rem", marginBottom: "0.35rem" }}
            >
              <span
                style={{
                  fontSize: "0.65rem",
                  fontWeight: "800",
                  color: "var(--text-muted)",
                  textTransform: "uppercase",
                  letterSpacing: "0.08em",
                }}
              >
                Navigation
              </span>
            </div>
            {navItems.map((item) => (
              <button
                key={item.id}
                className={`nav-button ${activeTab === item.id ? "active" : ""}`}
                onClick={() => handleTabChange(item.id)}
                title={isSidebarMinimized ? item.label : undefined}
              >
                {item.icon}
                <span className="sidebar-text">{item.label}</span>
                {item.id === "tickets" && openTicketCount > 0 && !isSidebarMinimized && (
                  <span
                    style={{
                      marginLeft: "auto",
                      background: "rgba(245, 158, 11, 0.15)",
                      color: "#d97706",
                      border: "1px solid rgba(245, 158, 11, 0.35)",
                      fontSize: "0.65rem",
                      fontWeight: 800,
                      padding: "0.05rem 0.45rem",
                      borderRadius: "9999px",
                    }}
                  >
                    {openTicketCount}
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* User & Logout section */}
          <div
            style={{
              padding: "0.75rem 0",
              borderTop: "1px solid var(--border)",
              display: "flex",
              flexDirection: "column",
              gap: "0.2rem",
            }}
          >
            <button
              onClick={() => handleTabChange("settings")}
              className={`nav-button ${activeTab === "settings" ? "active" : ""}`}
              title={isSidebarMinimized ? "Settings" : undefined}
            >
              <FiSettings size={18} />
              <span className="sidebar-text">Settings</span>
            </button>
            <button
              onClick={handleLogout}
              className="nav-button"
              title="Logout"
            >
              <FiLogOut size={18} />
              <span className="sidebar-text">Logout</span>
            </button>
          </div>

          {/* Floating Toggle Button */}
          <button
            className="sidebar-toggle-btn"
            onClick={() => setIsSidebarMinimized(!isSidebarMinimized)}
            title={isSidebarMinimized ? "Expand Menu" : "Collapse Menu"}
          >
            <FiChevronLeft
              size={18}
              style={{
                transform: isSidebarMinimized ? "rotate(180deg)" : "rotate(0)",
                transition: "transform 0.3s",
              }}
            />
          </button>
        </div>

        {/* Main Content */}
        <div className="admin-main-content">
          {/* Palayan Transpo-style Compact Sticky Mobile Header */}
          <header className="admin-mobile-header">
            <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", minWidth: 0 }}>
              <button
                type="button"
                onClick={() => setShowMobileMenu(true)}
                style={{
                  width: "32px",
                  height: "32px",
                  borderRadius: "50%",
                  border: "1px solid var(--border)",
                  padding: 0,
                  overflow: "hidden",
                  background: "white",
                  cursor: "pointer",
                  flexShrink: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
                title="Modules & Account"
              >
                <img
                  src="/logo.jpg"
                  alt="ICT"
                  style={{ width: "100%", height: "100%", objectFit: "cover" }}
                />
              </button>
              <div
                style={{
                  width: "1px",
                  height: "16px",
                  background: "var(--border)",
                  flexShrink: 0,
                }}
              />
              <span
                key={activeTitle}
                className="animate-mobile-title-fade"
                style={{
                  fontSize: "0.875rem",
                  fontWeight: 700,
                  color: "var(--text-primary)",
                  letterSpacing: "-0.01em",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {activeTitle}
              </span>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "0.35rem" }}>
              <button
                type="button"
                onClick={() => handleTabChange("settings")}
                style={{
                  width: "32px",
                  height: "32px",
                  borderRadius: "0.5rem",
                  border: "none",
                  background: activeTab === "settings" ? "rgba(37,99,235,0.12)" : "transparent",
                  color: activeTab === "settings" ? "var(--primary)" : "var(--text-secondary)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                }}
                title="Settings"
              >
                <FiSettings size={16} />
              </button>
              <button
                type="button"
                onClick={() => setShowMobileMenu(true)}
                style={{
                  width: "32px",
                  height: "32px",
                  borderRadius: "0.5rem",
                  border: "none",
                  background: "transparent",
                  color: "var(--text-secondary)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                }}
                aria-label="Open all modules"
              >
                <FiMenu size={18} />
              </button>
            </div>
          </header>

          {/* Scrolling Content Area */}
          <div className="main-scroll-area" ref={mainScrollRef}>
            <div className="dashboard-content">
              {/* Desktop Section Header (hidden on mobile where sticky header shows title) */}
              <div
                className="desktop-page-header"
                style={{
                  marginBottom: "1.15rem",
                  display: "flex",
                  alignItems: "center",
                  gap: "0.65rem",
                  flexShrink: 0,
                }}
              >
                <div
                  style={{
                    padding: "0.45rem",
                    background: "var(--bg-elevated)",
                    borderRadius: "var(--radius-md)",
                    color: "var(--primary)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {activeTab === "settings" ? (
                    <FiSettings size={17} />
                  ) : (
                    navItems.find((t) => t.id === activeTab)?.icon
                  )}
                </div>
                <h2
                  style={{
                    margin: 0,
                    fontSize: "1.35rem",
                    fontWeight: 800,
                    color: "var(--text-primary)",
                  }}
                >
                  {activeTitle}
                </h2>
              </div>

              <div
                style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0 }}
              >
                {mountedTabs.includes("overview") && (
                  <div
                    className={
                      activeTab === "overview"
                        ? slideDirection === "backward"
                          ? "mobile-tab-transition-backward"
                          : "mobile-tab-transition-forward"
                        : ""
                    }
                    style={{ display: activeTab === "overview" ? "block" : "none", height: "100%" }}
                  >
                    <Overview onNavigate={handleTabChange} />
                  </div>
                )}
                {mountedTabs.includes("tickets") && (
                  <div
                    className={
                      activeTab === "tickets"
                        ? slideDirection === "backward"
                          ? "mobile-tab-transition-backward"
                          : "mobile-tab-transition-forward"
                        : ""
                    }
                    style={{ display: activeTab === "tickets" ? "block" : "none", height: "100%" }}
                  >
                    <TicketList />
                  </div>
                )}
                {mountedTabs.includes("settings") && (
                  <div
                    className={
                      activeTab === "settings"
                        ? slideDirection === "backward"
                          ? "mobile-tab-transition-backward"
                          : "mobile-tab-transition-forward"
                        : ""
                    }
                    style={{ display: activeTab === "settings" ? "block" : "none", height: "100%" }}
                  >
                    <Settings />
                  </div>
                )}
                {mountedTabs.includes("repairBorrowed") && (
                  <div
                    className={
                      activeTab === "repairBorrowed"
                        ? slideDirection === "backward"
                          ? "mobile-tab-transition-backward"
                          : "mobile-tab-transition-forward"
                        : ""
                    }
                    style={{ display: activeTab === "repairBorrowed" ? "block" : "none", height: "100%" }}
                  >
                    <RepairBorrowed />
                  </div>
                )}
                {mountedTabs.includes("inventory") && (
                  <div
                    className={
                      activeTab === "inventory"
                        ? slideDirection === "backward"
                          ? "mobile-tab-transition-backward"
                          : "mobile-tab-transition-forward"
                        : ""
                    }
                    style={{ display: activeTab === "inventory" ? "block" : "none", height: "100%" }}
                  >
                    <Inventory />
                  </div>
                )}
                {mountedTabs.includes("calendar") && (
                  <div
                    className={
                      activeTab === "calendar"
                        ? slideDirection === "backward"
                          ? "mobile-tab-transition-backward"
                          : "mobile-tab-transition-forward"
                        : ""
                    }
                    style={{ display: activeTab === "calendar" ? "block" : "none", height: "100%" }}
                  >
                    <CalendarView />
                  </div>
                )}
                {mountedTabs.includes("ictEvents") && (
                  <div
                    className={
                      activeTab === "ictEvents"
                        ? slideDirection === "backward"
                          ? "mobile-tab-transition-backward"
                          : "mobile-tab-transition-forward"
                        : ""
                    }
                    style={{ display: activeTab === "ictEvents" ? "block" : "none", height: "100%" }}
                  >
                    <IctEvents />
                  </div>
                )}
                {mountedTabs.includes("leaves") && (
                  <div
                    className={
                      activeTab === "leaves"
                        ? slideDirection === "backward"
                          ? "mobile-tab-transition-backward"
                          : "mobile-tab-transition-forward"
                        : ""
                    }
                    style={{ display: activeTab === "leaves" ? "block" : "none", height: "100%" }}
                  >
                    <LeaveManagement />
                  </div>
                )}
                {mountedTabs.includes("roulette") && (
                  <div
                    className={
                      activeTab === "roulette"
                        ? slideDirection === "backward"
                          ? "mobile-tab-transition-backward"
                          : "mobile-tab-transition-forward"
                        : ""
                    }
                    style={{ display: activeTab === "roulette" ? "block" : "none", height: "100%" }}
                  >
                    <Roulette />
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Palayan Transpo-style Mobile Bottom Navigation Bar */}
          <nav
            className="admin-bottom-nav"
            aria-label="Mobile navigation"
            style={{ paddingBottom: navPaddingBottom }}
          >
            <div
              className="admin-bottom-nav-inner"
              style={{ height: navBarHeight }}
            >
              {primaryBottomTabs.map((tab) => {
                const isActive = activeTab === tab.id;
                const hasBadge = tab.id === "tickets" && openTicketCount > 0;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleTabChange(tab.id)}
                    className={`bottom-nav-item ${isActive ? "active" : ""}`}
                  >
                    <div className="bottom-nav-pill">
                      {tab.icon}
                      {hasBadge && (
                        <span className="bottom-nav-badge">
                          {openTicketCount > 9 ? "9+" : openTicketCount}
                        </span>
                      )}
                    </div>
                    <span className="bottom-nav-label">{tab.shortLabel}</span>
                  </button>
                );
              })}

              {/* 5th Tab: More Modules / Account Sheet Trigger */}
              <button
                type="button"
                onClick={() => setShowMobileMenu(true)}
                className={`bottom-nav-item ${isSecondaryActive ? "active" : ""}`}
              >
                <div className="bottom-nav-pill">
                  <FiGrid size={18} />
                </div>
                <span className="bottom-nav-label">More</span>
              </button>
            </div>
          </nav>
        </div>

        {/* Mobile Bottom Sheet for More Modules & Account Actions */}
        <div
          className={`mobile-sheet-overlay ${showMobileMenu ? "open" : ""}`}
          onClick={() => setShowMobileMenu(false)}
        />
        <div className={`mobile-bottom-sheet ${showMobileMenu ? "open" : ""}`}>
          {/* Top drag handle pill */}
          <div
            style={{
              width: "36px",
              height: "4px",
              borderRadius: "9999px",
              background: "#cbd5e1",
              margin: "0 auto 0.85rem",
            }}
          />

          {/* Account Header */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              paddingBottom: "0.75rem",
              borderBottom: "1px solid var(--border)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.65rem" }}>
              <img
                src="/logo.jpg"
                alt="Palayan City ICT"
                style={{
                  width: "38px",
                  height: "38px",
                  borderRadius: "0.75rem",
                  objectFit: "cover",
                  border: "1px solid var(--border)",
                }}
              />
              <div>
                <div style={{ fontSize: "0.88rem", fontWeight: 800, color: "#0f172a" }}>
                  Palayan City ICT
                </div>
                <div style={{ fontSize: "0.72rem", color: "#64748b", fontWeight: 500 }}>
                  Service Desk &amp; Operations Portal
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowMobileMenu(false)}
              style={{
                width: "30px",
                height: "30px",
                borderRadius: "50%",
                border: "none",
                background: "#f1f5f9",
                color: "#64748b",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
              }}
            >
              <FiX size={16} />
            </button>
          </div>

          {/* All Modules Grid */}
          <div style={{ marginTop: "0.65rem" }}>
            <div
              style={{
                fontSize: "0.65rem",
                fontWeight: 800,
                textTransform: "uppercase",
                letterSpacing: "0.06em",
                color: "#64748b",
              }}
            >
              All Modules
            </div>
            <div className="mobile-sheet-grid">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`mobile-sheet-tile ${activeTab === item.id ? "active" : ""}`}
                  onClick={() => handleTabChange(item.id)}
                >
                  {item.icon}
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {item.label}
                  </span>
                </button>
              ))}
              <button
                type="button"
                className={`mobile-sheet-tile ${activeTab === "settings" ? "active" : ""}`}
                onClick={() => handleTabChange("settings")}
              >
                <FiSettings size={18} />
                <span>Settings</span>
              </button>
            </div>
          </div>

          {/* Sign Out Button */}
          <div style={{ marginTop: "0.85rem", paddingTop: "0.75rem", borderTop: "1px solid var(--border)" }}>
            <button
              type="button"
              onClick={handleLogout}
              style={{
                width: "100%",
                height: "40px",
                borderRadius: "0.75rem",
                border: "1px solid #fecaca",
                background: "#fef2f2",
                color: "#dc2626",
                fontSize: "0.8rem",
                fontWeight: 700,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "0.45rem",
                cursor: "pointer",
              }}
            >
              <FiLogOut size={15} /> Sign Out
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

export default AdminDashboard;
