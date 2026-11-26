import { useState, useEffect, useRef } from "react";
import { supabase } from "../supabaseClient";
import TicketDetails from "./TicketDetails";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import {
  FiSearch,
  FiFilter,
  FiTrendingUp,
  FiAlertCircle,
  FiCheckCircle,
  FiClock,
  FiXCircle,
  FiFileText,
  FiInbox,
  FiCalendar,
  FiDownload,
  FiChevronDown,
  FiChevronUp,
  FiTag,
  FiPlus,
  FiX,
} from "react-icons/fi";
import SearchableSelect from "../components/SearchableSelect";
import TicketFormModal from "./TicketFormModal";

function TicketList({ categoryFilter: initialCategoryFilter = "All" }) {
  const [tickets, setTickets] = useState([]);
  const [offices, setOffices] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [officeFilter, setOfficeFilter] = useState("All");
  const [categoryFilter, setCategoryFilter] = useState(initialCategoryFilter);
  const [sortBy, setSortBy] = useState("newest");

  // Date filter states
  const [dateFilter, setDateFilter] = useState("All");
  const [customStartDate, setCustomStartDate] = useState("");
  const [customEndDate, setCustomEndDate] = useState("");
  const [showCustomDatePicker, setShowCustomDatePicker] = useState(false);
  const [showDateDropdown, setShowDateDropdown] = useState(false);
  const [showStatusDropdown, setShowStatusDropdown] = useState(false);
  const [showSortDropdown, setShowSortDropdown] = useState(false);
  const [showOfficeDropdown, setShowOfficeDropdown] = useState(false);
  const [showTicketForm, setShowTicketForm] = useState(false);
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const listScrollRef = useRef(null);
  const topCollapsibleRef = useRef(null);
  const compressedBarRef = useRef(null);
  const isScrolledRef = useRef(false);
  const scrollLockRef = useRef(0);
  const rafRef = useRef(null);

  const handleListScroll = (e) => {
    const top = e.currentTarget.scrollTop;
    const now = Date.now();
    if (now < scrollLockRef.current) return;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      if (!isScrolledRef.current && top > 55) {
        isScrolledRef.current = true;
        scrollLockRef.current = Date.now() + 240;
        topCollapsibleRef.current?.classList.add("collapsed");
        compressedBarRef.current?.classList.add("visible");
      } else if (isScrolledRef.current && top <= 8) {
        isScrolledRef.current = false;
        scrollLockRef.current = Date.now() + 240;
        topCollapsibleRef.current?.classList.remove("collapsed");
        compressedBarRef.current?.classList.remove("visible");
      }
    });
  };

  const scrollToTop = () => {
    if (listScrollRef.current) {
      listScrollRef.current.scrollTo({ top: 0, behavior: "smooth" });
    }
    isScrolledRef.current = false;
    topCollapsibleRef.current?.classList.remove("collapsed");
    compressedBarRef.current?.classList.remove("visible");
  };

  useEffect(() => {
    fetchTickets();
    fetchOffices();
    fetchCategories();

    // Realtime subscription
    const channel = supabase
      .channel("ticket_list_channel")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "tickets" },
        () => {
          fetchTickets(false);
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const fetchTickets = async (showLoading = true) => {
    if (showLoading) setLoading(true);
    try {
      const { data, error } = await supabase
        .from("tickets")
        .select(
          `
          *,
          offices (name),
          categories (name)
        `,
        )
        .order("created_at", { ascending: false });

      if (error) throw error;
      setTickets(data || []);
    } catch (error) {
      console.error("Error fetching tickets:", error);
    } finally {
      if (showLoading) setLoading(false);
    }
  };

  const fetchOffices = async () => {
    try {
      const { data, error } = await supabase
        .from("offices")
        .select("*")
        .eq("is_active", true)
        .order("name");

      if (error) throw error;
      setOffices(data || []);
    } catch (error) {
      console.error("Error fetching offices:", error);
    }
  };

  const fetchCategories = async () => {
    try {
      const { data, error } = await supabase
        .from("categories")
        .select("*")
        .eq("is_active", true)
        .order("name");

      if (error) throw error;
      setCategories(data || []);
    } catch (error) {
      console.error("Error fetching categories:", error);
    }
  };

  const handleTicketClick = (ticket) => {
    setSelectedTicket(ticket);
  };

  const handleCloseDetails = () => {
    setSelectedTicket(null);
    fetchTickets();
  };

  // Calculate statistics
  const stats = {
    total: tickets.length,
    open: tickets.filter((t) => t.status === "Open").length,
    inProgress: tickets.filter((t) => t.status === "In Progress").length,
    resolved: tickets.filter((t) => t.status === "Resolved").length,
    closed: tickets.filter((t) => t.status === "Closed").length,
  };

  // Apply filters
  let filteredTickets = tickets.filter((ticket) => {
    const search = searchTerm.toLowerCase();
    const matchesSearch =
      ticket.ticket_id?.toLowerCase().includes(search) ||
      ticket.full_name?.toLowerCase().includes(search) ||
      ticket.subject?.toLowerCase().includes(search) ||
      ticket.offices?.name?.toLowerCase().includes(search) ||
      ticket.categories?.name?.toLowerCase().includes(search);

    const matchesStatus =
      statusFilter === "All" || ticket.status === statusFilter;
    const matchesOffice =
      officeFilter === "All" || ticket.office_id === officeFilter;

    // Date filtering logic
    let matchesDate = true;
    if (dateFilter !== "All") {
      const ticketDate = new Date(ticket.created_at);
      const now = new Date();

      if (dateFilter === "Today") {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        matchesDate = ticketDate >= today;
      } else if (dateFilter === "1 Week") {
        const oneWeekAgo = new Date(now.setDate(now.getDate() - 7));
        matchesDate = ticketDate >= oneWeekAgo;
      } else if (dateFilter === "1 Month") {
        const oneMonthAgo = new Date(now.setMonth(now.getMonth() - 1));
        matchesDate = ticketDate >= oneMonthAgo;
      } else if (dateFilter === "3 Months") {
        const threeMonthsAgo = new Date(now.setMonth(now.getMonth() - 3));
        matchesDate = ticketDate >= threeMonthsAgo;
      } else if (dateFilter === "1 Year") {
        const oneYearAgo = new Date(now.setFullYear(now.getFullYear() - 1));
        matchesDate = ticketDate >= oneYearAgo;
      } else if (dateFilter === "Custom") {
        if (customStartDate && customEndDate) {
          const startDate = new Date(customStartDate);
          const endDate = new Date(customEndDate);
          endDate.setHours(23, 59, 59, 999); // Include entire end date
          matchesDate = ticketDate >= startDate && ticketDate <= endDate;
        }
      }
    }

    // Category filter: show only Borrowed & Repair categories
    let matchesCategory = true;
    if (categoryFilter === "BorrowedRepair") {
      const catName = ticket.categories?.name?.toLowerCase() || "";
      matchesCategory =
        catName.includes("borrow") || catName.includes("repair");
    }

    return (
      matchesSearch &&
      matchesStatus &&
      matchesOffice &&
      matchesDate &&
      matchesCategory
    );
  });

  // Apply sorting
  if (sortBy === "newest") {
    filteredTickets.sort(
      (a, b) => new Date(b.created_at) - new Date(a.created_at),
    );
  } else if (sortBy === "oldest") {
    filteredTickets.sort(
      (a, b) => new Date(a.created_at) - new Date(b.created_at),
    );
  }

  const getPriorityBadge = (priority) => {
    const className = `badge badge-${priority.toLowerCase()}`;
    const icons = {
      Low: <FiCheckCircle />,
      Medium: <FiAlertCircle />,
      High: <FiTrendingUp />,
    };
    return (
      <span className={className}>
        {icons[priority]}
        {priority}
      </span>
    );
  };

  const getStatusBadge = (status) => {
    const statusKey = status.toLowerCase().replace(" ", "-");
    const className = `badge badge-${statusKey}`;
    const icons = {
      Open: <FiFileText />,
      "In Progress": <FiClock />,
      Resolved: <FiCheckCircle />,
      Closed: <FiXCircle />,
    };
    return (
      <span className={className}>
        {icons[status]}
        {status}
      </span>
    );
  };

  const formatDate = (dateString) => {
    const date = new Date(dateString);
    return date.toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  // PDF Export Function using browser's print dialog
  const exportToPDF = async () => {
    // 1. Fetch all remarks for the filtered tickets
    const ticketIds = filteredTickets.map((t) => t.id);
    let remarksMap = {};

    if (ticketIds.length > 0) {
      try {
        const { data: remarksData } = await supabase
          .from("ticket_comments")
          .select("*")
          .in("ticket_id", ticketIds)
          .order("created_at", { ascending: true });

        if (remarksData) {
          remarksData.forEach((remark) => {
            if (!remarksMap[remark.ticket_id]) {
              remarksMap[remark.ticket_id] = [];
            }
            remarksMap[remark.ticket_id].push(remark);
          });
        }
      } catch (error) {
        console.error("Error fetching remarks for export:", error);
      }
    }

    // 2. Create print content
    const printContent = document.createElement("div");
    printContent.style.cssText =
      "font-family: Arial, sans-serif; font-size: 12px;";

    // Add header
    const header = `
      <div style="text-align: center; margin-bottom: 20px; border-bottom: 2px solid #2563eb; padding-bottom: 10px;">
        <h1 style="color: #2563eb; margin: 0; font-size: 18px;">Ticket Management System</h1>
        <p style="color: #64748b; margin: 4px 0 0 0; font-size: 11px;">Export Date: ${new Date().toLocaleString()}</p>
        <p style="color: #64748b; margin: 2px 0 0 0; font-size: 11px;">Total Tickets: ${filteredTickets.length}</p>
      </div>
    `;
    printContent.innerHTML = header;

    // Add each ticket
    filteredTickets.forEach((ticket, index) => {
      const ticketRemarks = remarksMap[ticket.id] || [];
      const remarksHtml =
        ticketRemarks.length > 0
          ? `
        <div style="margin-top: 8px; border-top: 1px dashed #cbd5e1; padding-top: 6px;">
          <strong style="display: block; margin-bottom: 4px; color: #475569; font-size: 10px; text-transform: uppercase;">REMARKS</strong>
          ${ticketRemarks
            .map(
              (r) => `
            <div style="margin-bottom: 4px; font-size: 11px; line-height: 1.4;">
              <span style="color: #2563eb; font-weight: 600;">${r.author_name || "Admin"}</span>
              <span style="color: #94a3b8; font-size: 10px;">(${new Date(r.created_at).toLocaleString()})</span>: 
              <span style="color: #334155;">${r.content}</span>
            </div>
          `,
            )
            .join("")}
        </div>
      `
          : "";

      const ticketCard = `
      <div style="page-break-inside: avoid; margin-bottom: 15px; border: 1px solid #e2e8f0; border-radius: 6px; overflow: hidden;">
        <div style="background: #2563eb; color: white; padding: 6px 10px; display: flex; justify-content: space-between; align-items: center;">
          <h3 style="margin: 0; font-size: 13px;">#${index + 1}: ${ticket.ticket_id}</h3>
          <span style="font-size: 11px; background: rgba(255,255,255,0.2); padding: 1px 6px; border-radius: 4px;">${ticket.status}</span>
        </div>
        <div style="padding: 10px;">
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 8px; font-size: 11px;">
            <div><strong>Full Name:</strong> ${ticket.full_name || "N/A"}</div>
            <div><strong>Email:</strong> ${ticket.email || "N/A"}</div>
            <div><strong>Office:</strong> ${ticket.offices?.name || "N/A"}</div>
            <div><strong>Category:</strong> ${ticket.categories?.name || "N/A"}</div>
            <div><strong>Priority:</strong> <span style="color: ${ticket.priority === "High" ? "#ef4444" : ticket.priority === "Medium" ? "#f59e0b" : "#10b981"}; font-weight: bold;">${ticket.priority || "N/A"}</span></div>
            <div><strong>Created:</strong> ${new Date(ticket.created_at).toLocaleString()}</div>
          </div>
          
          <div style="margin-bottom: 6px;">
            <strong style="display: block; margin-bottom: 2px; color: #1e40af; font-size: 10px;">SUBJECT</strong>
            <div style="font-size: 12px; font-weight: 500;">${ticket.subject || "N/A"}</div>
          </div>
          
          <div style="background: #f8fafc; padding: 6px; border-radius: 4px;">
            <strong style="display: block; margin-bottom: 2px; color: #1e40af; font-size: 10px;">DESCRIPTION</strong>
            <div style="font-size: 11px; color: #334155;">${ticket.description || "N/A"}</div>
          </div>

          ${remarksHtml}
        </div>
      </div>
    `;
      printContent.innerHTML += ticketCard;
    });

    // Create print window
    const printWindow = window.open("", "_blank");
    printWindow.document.write(`
    <!DOCTYPE html>
    <html>
      <head>
        <title>Tickets Report - ${new Date().toLocaleDateString()}</title>
        <style>
          body { 
            font-family: Arial, sans-serif; 
            padding: 20px; 
            color: #0f172a;
            font-size: 12px;
          }
          @media print {
            body { padding: 0; }
            .page-break { page-break-after: always; }
          }
          h1, h2, h3, h4, h5, h6 { margin: 0; }
        </style>
      </head>
      <body>
        ${printContent.innerHTML}
      </body>
    </html>
  `);
    printWindow.document.close();

    // Wait for content to load, then print
    setTimeout(() => {
      printWindow.print();
      // Close the window after printing
      setTimeout(() => printWindow.close(), 500);
    }, 500);
  };

  if (loading) {
    const SkeletonStatCard = () => (
      <div className="skeleton-shimmer" style={{ background: "white", borderRadius: "var(--radius-lg)", padding: "1.25rem", border: "1px solid var(--border)", height: "100px", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <div style={{ width: "40%", height: "14px", background: "var(--bg-elevated)", borderRadius: "4px" }}></div>
          <div style={{ width: "32px", height: "32px", background: "var(--bg-elevated)", borderRadius: "var(--radius-md)" }}></div>
        </div>
        <div style={{ width: "20%", height: "24px", background: "var(--bg-elevated)", borderRadius: "4px" }}></div>
      </div>
    );

    const SkeletonRow = () => (
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 2fr 1fr 1fr 1fr", gap: "1rem", padding: "1rem", borderBottom: "1px solid var(--border)", alignItems: "center" }}>
        {[...Array(7)].map((_, i) => (
          <div key={i} className="skeleton-shimmer" style={{ height: "16px", background: "var(--bg-elevated)", borderRadius: "4px" }}></div>
        ))}
      </div>
    );

    return (
      <div style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}>
        {/* Stats Grid */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "1rem", marginBottom: "1.5rem", flexShrink: 0 }}>
          <SkeletonStatCard /><SkeletonStatCard /><SkeletonStatCard /><SkeletonStatCard />
        </div>
        
        {/* Filters */}
        <div style={{ display: "flex", gap: "0.75rem", marginBottom: "1rem" }}>
          <div className="skeleton-shimmer" style={{ flex: 1, height: "38px", background: "var(--bg-elevated)", borderRadius: "var(--radius-md)" }}></div>
          <div className="skeleton-shimmer" style={{ width: "100px", height: "38px", background: "var(--bg-elevated)", borderRadius: "var(--radius-md)" }}></div>
          <div className="skeleton-shimmer" style={{ width: "100px", height: "38px", background: "var(--bg-elevated)", borderRadius: "var(--radius-md)" }}></div>
        </div>

        {/* Table */}
        <div style={{ flex: 1, background: "white", borderRadius: "var(--radius-lg)", border: "1px solid var(--border)", display: "flex", flexDirection: "column", overflow: "hidden" }}>
          <div style={{ background: "var(--bg-elevated)", display: "grid", gridTemplateColumns: "1fr 1fr 1fr 2fr 1fr 1fr 1fr", gap: "1rem", padding: "1rem", borderBottom: "1px solid var(--border)" }}>
             {[...Array(7)].map((_, i) => (
               <div key={i} className="skeleton-shimmer" style={{ height: "14px", background: "var(--border)", borderRadius: "4px", width: "70%" }}></div>
             ))}
          </div>
          {[...Array(5)].map((_, i) => <SkeletonRow key={i} />)}
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        minHeight: 0,
      }}
    >
      {/* Collapsible Top Statistics Cards (palayan_transpo style) */}
      <div ref={topCollapsibleRef} className="pt-collapsible-top">
        <div
          className="preview-stats-grid"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
            gap: "0.75rem",
            marginBottom: "0.85rem",
            flexShrink: 0,
          }}
        >
          <div
            className="stat-card"
            onClick={() => setStatusFilter("All")}
            style={{
              cursor: "pointer",
              borderColor: statusFilter === "All" ? "#2563eb" : undefined,
            }}
          >
            <div className="stat-card-header">
              <div className="stat-label">Total Tickets</div>
              <div className="stat-icon" style={{ background: "#eff6ff" }}>
                <FiFileText style={{ color: "#2563eb" }} />
              </div>
            </div>
            <div className="stat-value" style={{ color: "#2563eb" }}>
              {stats.total}
            </div>
          </div>
          <div
            className="stat-card"
            onClick={() => setStatusFilter("Open")}
            style={{
              cursor: "pointer",
              borderColor: statusFilter === "Open" ? "#1e40af" : undefined,
            }}
          >
            <div className="stat-card-header">
              <div className="stat-label">Open</div>
              <div className="stat-icon" style={{ background: "#dbeafe" }}>
                <FiAlertCircle style={{ color: "#1e40af" }} />
              </div>
            </div>
            <div className="stat-value" style={{ color: "#1e40af" }}>
              {stats.open}
            </div>
          </div>
          <div
            className="stat-card"
            onClick={() => setStatusFilter("In Progress")}
            style={{
              cursor: "pointer",
              borderColor: statusFilter === "In Progress" ? "#d97706" : undefined,
            }}
          >
            <div className="stat-card-header">
              <div className="stat-label">In Progress</div>
              <div className="stat-icon" style={{ background: "#fed7aa" }}>
                <FiClock style={{ color: "#92400e" }} />
              </div>
            </div>
            <div className="stat-value" style={{ color: "#92400e" }}>
              {stats.inProgress}
            </div>
          </div>
          <div
            className="stat-card"
            onClick={() => setStatusFilter("Resolved")}
            style={{
              cursor: "pointer",
              borderColor: statusFilter === "Resolved" ? "#059669" : undefined,
            }}
          >
            <div className="stat-card-header">
              <div className="stat-label">Resolved</div>
              <div className="stat-icon" style={{ background: "#d1fae5" }}>
                <FiCheckCircle style={{ color: "#065f46" }} />
              </div>
            </div>
            <div className="stat-value" style={{ color: "#065f46" }}>
              {stats.resolved}
            </div>
          </div>
        </div>
      </div>

      {/* Compressed Sticky Header Bar when Scrolled (palayan_transpo style) */}
      <div ref={compressedBarRef} className="pt-compressed-bar">
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "0.5rem",
            paddingBottom: "0.35rem",
            borderBottom: "1px solid var(--border)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
            <span style={{ fontSize: "0.78rem", fontWeight: 800, color: "#0f172a" }}>
              Tickets
            </span>
            <span
              style={{
                fontSize: "0.68rem",
                fontWeight: 800,
                padding: "0.08rem 0.45rem",
                borderRadius: "9999px",
                background: "#eff6ff",
                color: "#2563eb",
                border: "1px solid #bfdbfe",
              }}
            >
              {filteredTickets.length}
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "0.35rem" }}>
            <button
              type="button"
              onClick={scrollToTop}
              style={{
                height: "28px",
                padding: "0 0.55rem",
                borderRadius: "0.5rem",
                border: "1px solid var(--border)",
                background: "white",
                color: "#475569",
                fontSize: "0.72rem",
                fontWeight: 700,
                display: "inline-flex",
                alignItems: "center",
                gap: "0.25rem",
                cursor: "pointer",
              }}
              title="Expand top metrics"
            >
              <FiChevronUp size={13} /> Top
            </button>
          </div>
        </div>
      </div>

      {/* Search and Filters Row */}
      <div className="preview-filters" style={{ display: "flex", gap: "0.45rem", alignItems: "center", position: "relative", flexWrap: "nowrap", marginBottom: "0.45rem" }}>
        {/* Search Field */}
        <div style={{ position: "relative", flex: "1", minWidth: "160px" }}>
          <FiSearch
            style={{
              position: "absolute",
              left: "0.85rem",
              top: "50%",
              transform: "translateY(-50%)",
              color: "var(--text-muted)",
              width: "15px",
              height: "15px",
            }}
          />
          <input
            type="text"
            className="form-input"
            placeholder="Search ticket ID, requester, office..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{ paddingLeft: "2.25rem", paddingRight: searchTerm ? "2rem" : "0.75rem", margin: 0, height: "36px", fontSize: "0.82rem" }}
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm("")}
              style={{
                position: "absolute",
                right: "0.5rem",
                top: "50%",
                transform: "translateY(-50%)",
                border: "none",
                background: "transparent",
                color: "var(--text-muted)",
                cursor: "pointer",
                display: "flex",
                padding: "2px",
              }}
            >
              <FiX size={14} />
            </button>
          )}
        </div>

        {/* Desktop Filter Buttons — hidden on mobile */}
        <div className="preview-filters-desktop">
          {/* Date Filter */}
          <div style={{ position: "relative" }}>
            <button
              className={`filter-pill ${dateFilter !== "All" ? "active" : ""}`}
              onClick={() => setShowDateDropdown(!showDateDropdown)}
              style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}
            >
              <FiCalendar size={16} />
              {dateFilter === "All" ? "All Time" : dateFilter === "Custom" ? "Custom Range" : dateFilter}
            </button>
            {showDateDropdown && (
              <>
                <div style={{ position: "absolute", top: "100%", left: 0, marginTop: "0.5rem", background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: "var(--radius-md)", boxShadow: "var(--shadow-lg)", zIndex: 50, minWidth: "180px", overflow: "hidden" }}>
                  {[{ value: "All", label: "All Time" }, { value: "Today", label: "Today" }, { value: "1 Week", label: "1 Week" }, { value: "1 Month", label: "1 Month" }, { value: "3 Months", label: "3 Months" }, { value: "1 Year", label: "1 Year" }, { value: "Custom", label: "Custom Range" }].map((option) => (
                    <button key={option.value} onClick={() => { setDateFilter(option.value); setShowCustomDatePicker(option.value === "Custom"); setShowDateDropdown(false); }} style={{ width: "100%", padding: "0.75rem 1rem", border: "none", background: dateFilter === option.value ? "var(--primary)" : "transparent", color: dateFilter === option.value ? "white" : "var(--text-primary)", textAlign: "left", cursor: "pointer", display: "flex", alignItems: "center", gap: "0.5rem", fontSize: "0.875rem", fontWeight: "500" }}>
                      <FiCalendar size={14} />{option.label}
                    </button>
                  ))}
                </div>
                <div style={{ position: "fixed", inset: 0, zIndex: 40 }} onClick={() => setShowDateDropdown(false)} />
              </>
            )}
          </div>

          {/* Status Filter */}
          <div style={{ position: "relative" }}>
            <button className={`filter-pill ${statusFilter !== "All" ? "active" : ""}`} onClick={() => setShowStatusDropdown(!showStatusDropdown)} style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <FiFilter size={16} />
              {statusFilter === "All" ? `All (${stats.total})` : statusFilter === "Open" ? `Open (${stats.open})` : statusFilter === "In Progress" ? `In Progress (${stats.inProgress})` : statusFilter === "Resolved" ? `Resolved (${stats.resolved})` : `Closed (${stats.closed})`}
            </button>
            {showStatusDropdown && (
              <>
                <div style={{ position: "absolute", top: "100%", left: 0, marginTop: "0.5rem", background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: "var(--radius-md)", boxShadow: "var(--shadow-lg)", zIndex: 50, minWidth: "200px", overflow: "hidden" }}>
                  {[{ value: "All", label: "All", count: stats.total, icon: <FiFilter size={14} /> }, { value: "Open", label: "Open", count: stats.open, icon: <FiFileText size={14} /> }, { value: "In Progress", label: "In Progress", count: stats.inProgress, icon: <FiClock size={14} /> }, { value: "Resolved", label: "Resolved", count: stats.resolved, icon: <FiCheckCircle size={14} /> }, { value: "Closed", label: "Closed", count: stats.closed, icon: <FiXCircle size={14} /> }].map((option) => (
                    <button key={option.value} onClick={() => { setStatusFilter(option.value); setShowStatusDropdown(false); }} style={{ width: "100%", padding: "0.75rem 1rem", border: "none", background: statusFilter === option.value ? "var(--primary)" : "transparent", color: statusFilter === option.value ? "white" : "var(--text-primary)", textAlign: "left", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.5rem", fontSize: "0.875rem", fontWeight: "500" }}>
                      <span style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>{option.icon}{option.label}</span>
                      <span style={{ background: statusFilter === option.value ? "rgba(255,255,255,0.2)" : "var(--bg-elevated)", padding: "0.125rem 0.5rem", borderRadius: "9999px", fontSize: "0.75rem", fontWeight: "600" }}>{option.count}</span>
                    </button>
                  ))}
                </div>
                <div style={{ position: "fixed", inset: 0, zIndex: 40 }} onClick={() => setShowStatusDropdown(false)} />
              </>
            )}
          </div>

          {/* Sort */}
          <div style={{ position: "relative" }}>
            <button className="filter-pill" onClick={() => setShowSortDropdown(!showSortDropdown)} style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              {sortBy === "newest" ? "Newest" : "Oldest"}<FiChevronDown size={14} />
            </button>
            {showSortDropdown && (
              <>
                <div style={{ position: "absolute", top: "100%", right: 0, marginTop: "0.5rem", background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: "var(--radius-md)", boxShadow: "var(--shadow-lg)", zIndex: 50, minWidth: "140px", overflow: "hidden" }}>
                  {[{ value: "newest", label: "Newest First" }, { value: "oldest", label: "Oldest First" }].map((option) => (
                    <button key={option.value} onClick={() => { setSortBy(option.value); setShowSortDropdown(false); }} style={{ width: "100%", padding: "0.75rem 1rem", border: "none", background: sortBy === option.value ? "var(--primary)" : "transparent", color: sortBy === option.value ? "white" : "var(--text-primary)", textAlign: "left", cursor: "pointer", fontSize: "0.875rem", fontWeight: "500" }}>
                      {option.label}
                    </button>
                  ))}
                </div>
                <div style={{ position: "fixed", inset: 0, zIndex: 40 }} onClick={() => setShowSortDropdown(false)} />
              </>
            )}
          </div>

          {/* Office Filter */}
          <div className="preview-office-filter" style={{ position: "relative" }}>
            <button className={`filter-pill ${officeFilter !== "All" ? "active" : ""}`} onClick={() => setShowOfficeDropdown(!showOfficeDropdown)} style={{ display: "flex", alignItems: "center", gap: "0.5rem", maxWidth: "150px" }}>
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{officeFilter === "All" ? "All Offices" : offices.find((o) => o.id === officeFilter)?.name || officeFilter}</span>
              <FiChevronDown size={14} style={{ flexShrink: 0 }} />
            </button>
            {showOfficeDropdown && (
              <>
                <div style={{ position: "absolute", top: "100%", right: 0, marginTop: "0.5rem", background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: "var(--radius-md)", boxShadow: "var(--shadow-lg)", zIndex: 50, minWidth: "200px", maxWidth: "300px", maxHeight: "300px", overflow: "auto" }}>
                  {[{ id: "All", name: "All Offices" }, ...offices].map((option) => (
                    <button key={option.id} onClick={() => { setOfficeFilter(option.id); setShowOfficeDropdown(false); }} style={{ width: "100%", padding: "0.75rem 1rem", border: "none", background: officeFilter === option.id ? "var(--primary)" : "transparent", color: officeFilter === option.id ? "white" : "var(--text-primary)", textAlign: "left", cursor: "pointer", fontSize: "0.875rem", fontWeight: "500" }}>
                      {option.name}
                    </button>
                  ))}
                </div>
                <div style={{ position: "fixed", inset: 0, zIndex: 40 }} onClick={() => setShowOfficeDropdown(false)} />
              </>
            )}
          </div>

          {/* Export Button */}
          <button className="filter-pill active" onClick={exportToPDF} style={{ display: "flex", alignItems: "center", gap: "0.5rem", background: "var(--primary)", borderColor: "var(--primary)", color: "white", whiteSpace: "nowrap" }}>
            <FiDownload size={16} />
            Download ({filteredTickets.length})
          </button>
        </div>

        {/* Mobile: Filter toggle button — only visible on small screens */}
        <button
          className="mobile-filter-btn filter-pill"
          onClick={() => setShowMobileFilters(!showMobileFilters)}
          style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexShrink: 0 }}
        >
          <FiFilter size={16} />
          Filters
        </button>

        {/* Mobile filter popup — positioned below the search bar */}
        {showMobileFilters && (
          <>
            <div style={{ position: "absolute", top: "calc(100% + 0.5rem)", right: 0, width: "min(280px, 90vw)", background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: "var(--radius-lg)", padding: "1rem", boxShadow: "var(--shadow-xl)", zIndex: 200, display: "flex", flexDirection: "column", gap: "0.75rem" }}>
              {/* Date */}
              <div style={{ position: "relative" }}>
                <button className={`filter-pill ${dateFilter !== "All" ? "active" : ""}`} onClick={() => setShowDateDropdown(!showDateDropdown)} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", gap: "0.5rem" }}>
                  <span style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}><FiCalendar size={15} /> Date</span>
                  <span style={{ fontSize: "0.8rem", opacity: 0.8 }}>{dateFilter === "All" ? "All Time" : dateFilter === "Custom" ? "Custom" : dateFilter}</span>
                </button>
                {showDateDropdown && (
                  <>
                    <div style={{ position: "absolute", top: "100%", left: 0, marginTop: "0.5rem", background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: "var(--radius-md)", boxShadow: "var(--shadow-lg)", zIndex: 300, minWidth: "100%", overflow: "hidden" }}>
                      {[{ value: "All", label: "All Time" }, { value: "Today", label: "Today" }, { value: "1 Week", label: "1 Week" }, { value: "1 Month", label: "1 Month" }, { value: "3 Months", label: "3 Months" }, { value: "1 Year", label: "1 Year" }, { value: "Custom", label: "Custom Range" }].map((option) => (
                        <button key={option.value} onClick={() => { setDateFilter(option.value); setShowCustomDatePicker(option.value === "Custom"); setShowDateDropdown(false); }} style={{ width: "100%", padding: "0.65rem 1rem", border: "none", background: dateFilter === option.value ? "var(--primary)" : "transparent", color: dateFilter === option.value ? "white" : "var(--text-primary)", textAlign: "left", cursor: "pointer", fontSize: "0.875rem" }}>
                          {option.label}
                        </button>
                      ))}
                    </div>
                    <div style={{ position: "fixed", inset: 0, zIndex: 290 }} onClick={() => setShowDateDropdown(false)} />
                  </>
                )}
              </div>

              {/* Status */}
              <div style={{ position: "relative" }}>
                <button className={`filter-pill ${statusFilter !== "All" ? "active" : ""}`} onClick={() => setShowStatusDropdown(!showStatusDropdown)} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", gap: "0.5rem" }}>
                  <span style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}><FiFilter size={15} /> Status</span>
                  <span style={{ fontSize: "0.8rem", opacity: 0.8 }}>{statusFilter === "All" ? `All (${stats.total})` : `${statusFilter} (${statusFilter === "Open" ? stats.open : statusFilter === "In Progress" ? stats.inProgress : statusFilter === "Resolved" ? stats.resolved : stats.closed})`}</span>
                </button>
                {showStatusDropdown && (
                  <>
                    <div style={{ position: "absolute", top: "100%", left: 0, marginTop: "0.5rem", background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: "var(--radius-md)", boxShadow: "var(--shadow-lg)", zIndex: 300, minWidth: "100%", overflow: "hidden" }}>
                      {[{ value: "All", label: "All", count: stats.total }, { value: "Open", label: "Open", count: stats.open }, { value: "In Progress", label: "In Progress", count: stats.inProgress }, { value: "Resolved", label: "Resolved", count: stats.resolved }, { value: "Closed", label: "Closed", count: stats.closed }].map((option) => (
                        <button key={option.value} onClick={() => { setStatusFilter(option.value); setShowStatusDropdown(false); }} style={{ width: "100%", padding: "0.65rem 1rem", border: "none", background: statusFilter === option.value ? "var(--primary)" : "transparent", color: statusFilter === option.value ? "white" : "var(--text-primary)", textAlign: "left", cursor: "pointer", fontSize: "0.875rem", display: "flex", justifyContent: "space-between" }}>
                          <span>{option.label}</span><span style={{ opacity: 0.7 }}>{option.count}</span>
                        </button>
                      ))}
                    </div>
                    <div style={{ position: "fixed", inset: 0, zIndex: 290 }} onClick={() => setShowStatusDropdown(false)} />
                  </>
                )}
              </div>

              {/* Sort */}
              <button className="filter-pill" onClick={() => { setSortBy(sortBy === "newest" ? "oldest" : "newest"); }} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", gap: "0.5rem" }}>
                <span>Sort</span>
                <span style={{ fontSize: "0.8rem", opacity: 0.8 }}>{sortBy === "newest" ? "Newest First" : "Oldest First"}</span>
              </button>

              {/* Office Filter */}
              <div style={{ position: "relative" }}>
                <button className={`filter-pill ${officeFilter !== "All" ? "active" : ""}`} onClick={() => setShowOfficeDropdown(!showOfficeDropdown)} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", gap: "0.5rem" }}>
                  <span>Office</span>
                  <span style={{ fontSize: "0.8rem", opacity: 0.8, maxWidth: "120px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{officeFilter === "All" ? "All" : offices.find((o) => o.id === officeFilter)?.name || officeFilter}</span>
                </button>
                {showOfficeDropdown && (
                  <>
                    <div style={{ position: "absolute", top: "100%", left: 0, marginTop: "0.5rem", background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: "var(--radius-md)", boxShadow: "var(--shadow-lg)", zIndex: 300, minWidth: "100%", maxHeight: "200px", overflow: "auto" }}>
                      {[{ id: "All", name: "All Offices" }, ...offices].map((option) => (
                        <button key={option.id} onClick={() => { setOfficeFilter(option.id); setShowOfficeDropdown(false); }} style={{ width: "100%", padding: "0.65rem 1rem", border: "none", background: officeFilter === option.id ? "var(--primary)" : "transparent", color: officeFilter === option.id ? "white" : "var(--text-primary)", textAlign: "left", cursor: "pointer", fontSize: "0.875rem" }}>
                          {option.name}
                        </button>
                      ))}
                    </div>
                    <div style={{ position: "fixed", inset: 0, zIndex: 290 }} onClick={() => setShowOfficeDropdown(false)} />
                  </>
                )}
              </div>

              {/* Download */}
              <button className="filter-pill active" onClick={() => { exportToPDF(); setShowMobileFilters(false); }} style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "0.5rem", background: "var(--primary)", borderColor: "var(--primary)", color: "white", width: "100%" }}>
                <FiDownload size={16} />
                Download ({filteredTickets.length})
              </button>
            </div>
            {/* Backdrop to close popup */}
            <div style={{ position: "fixed", inset: 0, zIndex: 199 }} onClick={() => setShowMobileFilters(false)} />
          </>
        )}
      </div>

      {/* Segmented Status Filter Bar (palayan_transpo style) */}
      <div style={{ marginBottom: "0.55rem", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.5rem" }}>
        <div className="pt-segmented-bar">
          {[
            { key: "All", label: "All", count: stats.total },
            { key: "Open", label: "Open", count: stats.open },
            { key: "In Progress", label: "In Progress", count: stats.inProgress },
            { key: "Resolved", label: "Resolved", count: stats.resolved },
            { key: "Closed", label: "Closed", count: stats.closed },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`pt-segmented-tab ${statusFilter === tab.key ? "active" : ""}`}
            >
              <span>{tab.label}</span>
              <span className="pt-segmented-count">{tab.count}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Custom Date Picker - Shows when Custom Range is selected */}
      {showCustomDatePicker && dateFilter === "Custom" && (
        <div
          style={{
            marginBottom: "1rem",
            padding: "1rem",
            background: "var(--bg-card)",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius-md)",
            display: "flex",
            gap: "0.75rem",
            alignItems: "flex-end",
            flexWrap: "wrap",
          }}
        >
          <div style={{ flex: "1", minWidth: "150px" }}>
            <label
              htmlFor="startDate"
              style={{
                display: "block",
                fontSize: "0.875rem",
                fontWeight: "600",
                color: "var(--text-secondary)",
                marginBottom: "0.25rem",
              }}
            >
              Start Date
            </label>
            <input
              id="startDate"
              type="date"
              className="form-input"
              value={customStartDate}
              onChange={(e) => setCustomStartDate(e.target.value)}
              style={{ margin: 0 }}
            />
          </div>
          <div style={{ flex: "1", minWidth: "150px" }}>
            <label
              htmlFor="endDate"
              style={{
                display: "block",
                fontSize: "0.875rem",
                fontWeight: "600",
                color: "var(--text-secondary)",
                marginBottom: "0.25rem",
              }}
            >
              End Date
            </label>
            <input
              id="endDate"
              type="date"
              className="form-input"
              value={customEndDate}
              onChange={(e) => setCustomEndDate(e.target.value)}
              min={customStartDate}
              style={{ margin: 0 }}
            />
          </div>
        </div>
      )}

      {/* Scrollable Tickets Table Container */}
      <div
        ref={listScrollRef}
        onScroll={handleListScroll}
        style={{
          flex: 1,
          overflow: "auto",
          minHeight: 0,
          backgroundColor: "white",
          borderRadius: "0.85rem",
          border: "1px solid var(--border)",
        }}
      >
        {filteredTickets.length === 0 ? (
          <div
            style={{
              padding: "3rem",
              textAlign: "center",
              color: "var(--text-muted)",
            }}
          >
            <FiInbox
              style={{
                width: "64px",
                height: "64px",
                margin: "0 auto 1rem",
                color: "var(--text-muted)",
                opacity: 0.5,
              }}
            />
            <p style={{ fontSize: "1.125rem", fontWeight: "600" }}>
              {searchTerm || statusFilter !== "All" || officeFilter !== "All"
                ? "No tickets found matching your criteria."
                : "No tickets submitted yet."}
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table View */}
            <div
              className="table-container preview-table-desktop"
              style={{
                border: "none",
                background: "transparent",
                height: "100%",
              }}
            >
              <table className="table">
                <thead
                  style={{
                    position: "sticky",
                    top: 0,
                    zIndex: 10,
                  }}
                >
                  <tr>
                    <th style={{ width: "45%" }}>Ticket</th>
                    <th>Requester</th>
                    <th>Category</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTickets.map((ticket) => (
                    <tr
                      key={ticket.id}
                      onClick={() => handleTicketClick(ticket)}
                    >
                      <td>
                        <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem" }}>
                          <span
                            style={{
                              display: "block",
                              maxWidth: "450px",
                              whiteSpace: "nowrap",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              fontWeight: "600",
                              color: "var(--text-primary)",
                            }}
                            title={ticket.subject || "-"}
                          >
                            {ticket.subject || "-"}
                          </span>
                          <span
                            style={{
                              fontFamily: "monospace",
                              fontSize: "0.8rem",
                              color: "var(--primary)",
                            }}
                          >
                            {ticket.ticket_id}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem" }}>
                          <span style={{ fontWeight: "500", color: "var(--text-primary)" }}>{ticket.full_name}</span>
                          <span style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>{ticket.offices?.name || "N/A"}</span>
                        </div>
                      </td>
                      <td>
                        <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem" }}>
                          <span style={{ fontWeight: "500", color: "var(--text-primary)" }}>{ticket.categories?.name || "N/A"}</span>
                          <span style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>{ticket.error_type || "-"}</span>
                        </div>
                      </td>
                      <td>
                        <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem", alignItems: "flex-start" }}>
                          {getStatusBadge(ticket.status)}
                          {getPriorityBadge(ticket.priority)}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Card View (Compact palayan_transpo style) */}
            <div className="preview-mobile-cards">
              {filteredTickets.map((ticket) => (
                <div
                  key={ticket.id}
                  className="preview-ticket-card"
                  onClick={() => handleTicketClick(ticket)}
                >
                  <div className="preview-card-top">
                    <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", minWidth: 0 }}>
                      <span className="preview-card-id">{ticket.ticket_id}</span>
                      <span style={{ fontSize: "0.68rem", color: "var(--text-muted)", whiteSpace: "nowrap" }}>
                        {formatDate(ticket.created_at)}
                      </span>
                    </div>
                    <span className="preview-card-status">
                      {getStatusBadge(ticket.status)}
                    </span>
                  </div>

                  <div
                    style={{
                      fontWeight: 700,
                      fontSize: "0.86rem",
                      color: "var(--text-primary)",
                      marginBottom: "0.3rem",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {ticket.subject || "No Subject"}
                  </div>

                  <div className="preview-card-bottom" style={{ marginBottom: 0 }}>
                    <span style={{ fontWeight: 600, color: "#334155" }}>
                      {ticket.full_name}
                    </span>
                    <span className="preview-card-divider">•</span>
                    <span className="preview-card-office">
                      {ticket.offices?.name || "N/A"}
                    </span>
                    <span className="preview-card-divider">•</span>
                    <span className="preview-card-category">
                      {ticket.categories?.name || "N/A"}
                    </span>
                    <span style={{ marginLeft: "auto" }}>
                      {getPriorityBadge(ticket.priority)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Floating Add Ticket Button */}
      <button
        onClick={() => setShowTicketForm(true)}
        className="btn btn-icon login-btn-anim pt-fab-mobile"
        style={{
          position: "fixed",
          bottom: "2rem",
          right: "2rem",
          background: "var(--success)",
          border: "1px solid var(--border)",
          width: "52px",
          height: "52px",
          boxShadow: "var(--shadow-lg)",
          zIndex: 90,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: "pointer",
          borderRadius: "50%",
        }}
        title="Add Ticket"
      >
        <FiPlus size={24} style={{ color: "white" }} />
      </button>

      {/* Ticket Details Modal */}
      {selectedTicket && (
        <TicketDetails
          ticket={selectedTicket}
          onClose={handleCloseDetails}
          authorName="Admin"
        />
      )}

      {/* Ticket Form Modal */}
      {showTicketForm && (
        <TicketFormModal onClose={() => setShowTicketForm(false)} />
      )}
    </div>
  );
}

export default TicketList;
