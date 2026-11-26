import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { supabase } from "../supabaseClient";
import { useConfirm } from "./ConfirmProvider";
import { useToast } from "./ui/use-toast";
import {
  format, addMonths, subMonths,
  startOfMonth, endOfMonth, eachDayOfInterval,
  isSameDay, isWithinInterval, isAfter, isBefore, differenceInCalendarDays
} from "date-fns";
import {
  FiPlus, FiClock, FiTrash2, FiAlertCircle,
  FiUser, FiCalendar, FiChevronLeft, FiChevronRight, FiChevronDown, FiChevronUp,
  FiFileText, FiEye, FiSearch, FiEdit2, FiPrinter, FiTrendingUp, FiCheck
} from "react-icons/fi";
import {
  Dialog, DialogContent, DialogTitle,
} from "./ui/dialog";
import {
  Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription, SheetFooter,
} from "./ui/sheet";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "./ui/select";
import { Badge } from "./ui/badge";
import { Progress } from "./ui/progress";

const EMPTY_FORM = {
  officer_name: "",
  type: "Offset",
  durationMode: "single",
  start_date: null,
  end_date: null,
  reason: "",
  // Offset fields (Compensatory Time Off / Offset Request Form)
  office_department: "",
  designation: "",
  activity_date: "",
  activity_purpose: "",
  place_of_assignment: "",
  hours_rendered: "",
  hours_used: "",
};

const HOUR_PRESETS = [
  { label: "4h (Half Day)", hours: 4, value: "4 hours", ctoText: "0.5 CTO Day" },
  { label: "8h (1 Day)", hours: 8, value: "8 hours", ctoText: "1.0 CTO Day" },
  { label: "12h (1.5 Days)", hours: 12, value: "12 hours", ctoText: "1.5 CTO Days" },
  { label: "16h (2 Days)", hours: 16, value: "16 hours", ctoText: "2.0 CTO Days" },
  { label: "24h (3 Days)", hours: 24, value: "24 hours", ctoText: "3.0 CTO Days" },
];

export function parseNumericHours(str, fallback = 8) {
  if (str === undefined || str === null || str === "") return fallback;
  const m = String(str).match(/(\d+(?:\.\d+)?)/);
  return m ? parseFloat(m[1]) : fallback;
}

export function calcUsedHoursForRecord(record, parsedOffset) {
  if (!record) return 0;
  if (parsedOffset?.hours_used !== undefined && parsedOffset?.hours_used !== "") {
    return parseNumericHours(parsedOffset.hours_used, 0);
  }
  if (!record.start_date) return 0;
  try {
    const parseLocal = (s) => {
      const [y, m, d] = String(s).split("T")[0].split("-").map(Number);
      return new Date(y, m - 1, d, 12, 0, 0);
    };
    const s = parseLocal(record.start_date);
    const e = record.end_date ? parseLocal(record.end_date) : s;
    const days = Math.max(1, differenceInCalendarDays(e, s) + 1);
    const earned = parseNumericHours(parsedOffset?.hours_rendered, 8);
    if (days === 1 && earned < 8) return earned;
    return days * 8;
  } catch {
    return 8;
  }
}

// Parse structured offset details from `reason` or explicit columns
export function parseOffsetDetails(record) {
  if (!record) return null;

  const details = {
    office_department: record.office_department || "",
    designation: record.designation || "",
    activity_date: record.activity_date || "",
    activity_purpose: record.activity_purpose || "",
    place_of_assignment: record.place_of_assignment || "",
    hours_rendered: record.hours_rendered || "",
    hours_used: record.hours_used || "",
    notes: "",
  };

  const rawReason = (record.reason || "").trim();
  if (!rawReason) {
    return {
      ...details,
      office_department: details.office_department || "ICT - Division",
      designation: details.designation || "ICT Staff",
      hours_rendered: details.hours_rendered || "8 hours",
    };
  }

  if (rawReason.startsWith("{") && rawReason.endsWith("}")) {
    try {
      const parsed = JSON.parse(rawReason);
      return {
        office_department: parsed.office_department || details.office_department || "ICT - Division",
        designation: parsed.designation || details.designation || "ICT Staff",
        activity_date: parsed.activity_date || details.activity_date || "",
        activity_purpose: parsed.activity_purpose || details.activity_purpose || "",
        place_of_assignment: parsed.place_of_assignment || details.place_of_assignment || "",
        hours_rendered: parsed.hours_rendered || details.hours_rendered || "8 hours",
        hours_used: parsed.hours_used || details.hours_used || "",
        notes: parsed.notes || "",
      };
    } catch {
      // fall through
    }
  }

  const lines = rawReason.split("\n");
  let matchedAny = false;
  const extraLines = [];

  for (const line of lines) {
    const idx = line.indexOf(":");
    if (idx === -1) {
      extraLines.push(line);
      continue;
    }
    const key = line.slice(0, idx).trim().toLowerCase();
    const val = line.slice(idx + 1).trim();
    if (key === "office/department" || key === "office") {
      details.office_department = val;
      matchedAny = true;
    } else if (key === "designation") {
      details.designation = val;
      matchedAny = true;
    } else if (key === "date of activity rendered" || key === "activity date") {
      details.activity_date = val;
      matchedAny = true;
    } else if (key === "purpose of activity" || key === "purpose") {
      details.activity_purpose = val;
      matchedAny = true;
    } else if (key === "place of assignment" || key === "place") {
      details.place_of_assignment = val;
      matchedAny = true;
    } else if (key === "total hours rendered" || key === "hours rendered") {
      details.hours_rendered = val;
      matchedAny = true;
    } else if (key === "cto hours used" || key === "hours used") {
      details.hours_used = val;
      matchedAny = true;
    } else if (key === "notes" || key === "remarks") {
      details.notes = val;
      matchedAny = true;
    } else {
      extraLines.push(line);
    }
  }

  if (!matchedAny) {
    details.activity_purpose = rawReason;
  } else if (extraLines.length > 0 && !details.notes) {
    details.notes = extraLines.join(" ").trim();
  }

  details.office_department = details.office_department || "ICT - Division";
  details.designation = details.designation || "ICT Staff";
  details.hours_rendered = details.hours_rendered || "8 hours";
  return details;
}

export function buildOffsetReasonString(formData) {
  const fmtActDate = (() => {
    if (!formData.activity_date) return "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(formData.activity_date)) return formData.activity_date;
    try {
      const [y, m, d] = formData.activity_date.split("-").map(Number);
      if (y && m && d) return format(new Date(y, m - 1, d, 12, 0, 0), "MMMM d, yyyy");
      return formData.activity_date;
    } catch {
      return formData.activity_date;
    }
  })();

  const lines = [
    `Office/Department: ${formData.office_department || "ICT - Division"}`,
    `Designation: ${formData.designation || "ICT Staff"}`,
    `Date of Activity Rendered: ${fmtActDate || "—"}`,
    `Purpose of Activity: ${formData.activity_purpose || "—"}`,
    `Place of Assignment: ${formData.place_of_assignment || "—"}`,
    `Total Hours Rendered: ${formData.hours_rendered || "8 hours"}`,
  ];
  if (formData.hours_used !== "" && formData.hours_used !== undefined) {
    lines.push(`CTO Hours Used: ${formData.hours_used}`);
  }
  if (formData.reason && formData.reason.trim()) {
    lines.push(`Notes: ${formData.reason.trim()}`);
  }
  return lines.join("\n");
}

// ── Inline Calendar Picker ────────────────────────────────────────────────────
function CalendarPicker({ mode, startDate, endDate, onChange }) {
  const [viewDate, setViewDate] = useState(startDate || new Date());
  const [hoverDate, setHoverDate] = useState(null);

  const days = eachDayOfInterval({ start: startOfMonth(viewDate), end: endOfMonth(viewDate) });
  const firstDow = startOfMonth(viewDate).getDay();

  const isSelected = (d) => {
    if (!startDate) return false;
    if (mode === "single") return isSameDay(d, startDate);
    if (startDate && endDate) return isSameDay(d, startDate) || isSameDay(d, endDate) || isWithinInterval(d, { start: startDate, end: endDate });
    return isSameDay(d, startDate);
  };

  const isInHoverRange = (d) => {
    if (mode !== "range" || !startDate || endDate || !hoverDate) return false;
    const lo = isAfter(hoverDate, startDate) ? startDate : hoverDate;
    const hi = isAfter(hoverDate, startDate) ? hoverDate : startDate;
    return isWithinInterval(d, { start: lo, end: hi });
  };

  const handleClick = (d) => {
    if (mode === "single") { onChange(d, null); return; }
    if (!startDate || (startDate && endDate)) { onChange(d, null); return; }
    if (isBefore(d, startDate)) { onChange(d, null); return; }
    onChange(startDate, d);
  };

  const DOW = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

  return (
    <div style={{ background: "var(--bg-card)", borderRadius: "var(--radius-lg)", border: "1px solid var(--border)", overflow: "hidden", userSelect: "none" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0.45rem 0.85rem", background: "var(--bg-elevated)", borderBottom: "1px solid var(--border)" }}>
        <button type="button" onClick={() => setViewDate(v => subMonths(v, 1))}
          style={{ background: "none", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", padding: "0.2rem 0.45rem", cursor: "pointer", color: "var(--text-secondary)", display: "flex", alignItems: "center" }}>
          <FiChevronLeft size={14} />
        </button>
        <span style={{ fontWeight: 700, fontSize: "0.84rem", color: "var(--text-primary)" }}>
          {format(viewDate, "MMMM yyyy")}
        </span>
        <button type="button" onClick={() => setViewDate(v => addMonths(v, 1))}
          style={{ background: "none", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", padding: "0.2rem 0.45rem", cursor: "pointer", color: "var(--text-secondary)", display: "flex", alignItems: "center" }}>
          <FiChevronRight size={14} />
        </button>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", padding: "0.4rem 0.65rem 0" }}>
        {DOW.map(d => (
          <div key={d} style={{ textAlign: "center", fontSize: "0.66rem", fontWeight: 700, color: "var(--text-muted)", paddingBottom: "0.25rem", textTransform: "uppercase", letterSpacing: "0.03em" }}>{d}</div>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", padding: "0 0.65rem 0.6rem", gap: "2px" }}>
        {Array.from({ length: firstDow }).map((_, i) => <div key={`e${i}`} />)}
        {days.map((d) => {
          const sel = isSelected(d);
          const hover = isInHoverRange(d);
          const today = isSameDay(d, new Date());
          return (
            <button
              key={d.toISOString()}
              type="button"
              onClick={() => handleClick(d)}
              onMouseEnter={() => setHoverDate(d)}
              onMouseLeave={() => setHoverDate(null)}
              style={{
                textAlign: "center",
                padding: "0.35rem 0",
                fontSize: "0.78rem",
                border: "none",
                borderRadius: "var(--radius-sm)",
                background: sel ? "var(--primary)" : hover ? "rgba(37,99,235,0.12)" : "transparent",
                color: sel ? "#fff" : today ? "var(--primary)" : "var(--text-primary)",
                fontWeight: today && !sel ? 700 : 500,
                cursor: "pointer",
                outline: today && !sel ? "2px solid var(--primary)" : "none",
                outlineOffset: "-2px",
                transition: "background 0.12s, color 0.12s",
              }}
            >
              {format(d, "d")}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ── Main Component (Offsets Only) ─────────────────────────────────────────────
export default function LeaveManagement() {
  const { confirm } = useConfirm();
  const { toast } = useToast();
  const [records, setRecords] = useState([]);
  const [officers, setOfficers] = useState([]);
  const [loading, setLoading] = useState(true);

  // Filters & Sheet / Modal state
  const [searchQuery, setSearchQuery] = useState("");
  const [drawerEmployeeName, setDrawerEmployeeName] = useState(null);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [empScrollState, setEmpScrollState] = useState({ canScrollDown: true, canScrollUp: false });
  const empListRef = useRef(null);

  const handleEmpListScroll = useCallback(() => {
    const el = empListRef.current;
    if (!el) return;
    const canScrollUp = el.scrollTop > 12;
    const canScrollDown = el.scrollTop + el.clientHeight < el.scrollHeight - 12;
    setEmpScrollState(prev =>
      prev.canScrollUp === canScrollUp && prev.canScrollDown === canScrollDown
        ? prev
        : { canScrollUp, canScrollDown }
    );
  }, []);

  // Add / Edit Form modal state
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [recordsRes, officersRes] = await Promise.all([
        supabase.from("leave_offsets").select("*").eq("type", "Offset").order("created_at", { ascending: false }),
        supabase.from("officers").select("name").eq("is_active", true).order("name"),
      ]);
      if (recordsRes.error) throw recordsRes.error;
      if (officersRes.error) throw officersRes.error;
      setRecords(recordsRes.data || []);
      setOfficers(officersRes.data || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
    const ch = supabase
      .channel("leave_offsets_rt")
      .on("postgres_changes", { event: "*", schema: "public", table: "leave_offsets" }, fetchData)
      .subscribe();
    return () => supabase.removeChannel(ch);
  }, [fetchData]);

  // Open modal for adding an Offset (optionally pre-selecting an employee)
  const openAddModal = (presetOfficer = "") => {
    setEditingId(null);
    setFormData({
      ...EMPTY_FORM,
      officer_name: presetOfficer || "",
      type: "Offset",
    });
    setError("");
    setShowModal(true);
  };

  // Open modal for editing an existing Offset record
  const openEditModal = (rec) => {
    const parseLocal = (s) => {
      if (!s) return null;
      const [y, m, d] = String(s).split("T")[0].split("-").map(Number);
      return new Date(y, m - 1, d, 12, 0, 0);
    };
    const sDate = parseLocal(rec.start_date);
    const eDate = parseLocal(rec.end_date);
    const isRange = sDate && eDate && rec.start_date !== rec.end_date;
    const offsetInfo = parseOffsetDetails(rec);

    let actDateInput = "";
    if (offsetInfo?.activity_date) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(offsetInfo.activity_date)) {
        actDateInput = offsetInfo.activity_date;
      } else {
        const parsedD = new Date(offsetInfo.activity_date);
        if (!isNaN(parsedD.getTime())) {
          actDateInput = format(parsedD, "yyyy-MM-dd");
        }
      }
    }

    setEditingId(rec.id);
    setFormData({
      officer_name: rec.officer_name || "",
      type: "Offset",
      durationMode: isRange ? "range" : "single",
      start_date: sDate,
      end_date: isRange ? eDate : null,
      reason: offsetInfo ? (offsetInfo.notes || "") : "",
      office_department: offsetInfo?.office_department || "ICT - Division",
      designation: offsetInfo?.designation || "ICT Staff",
      activity_date: actDateInput,
      activity_purpose: offsetInfo?.activity_purpose || "",
      place_of_assignment: offsetInfo?.place_of_assignment || "Palayan City Hall",
      hours_rendered: offsetInfo?.hours_rendered || "8 hours",
      hours_used: offsetInfo?.hours_used || "",
    });
    setError("");
    setSelectedRecord(null);
    setShowModal(true);
  };

  const renderedHoursNumeric = formData.hours_rendered.trim() ? parseNumericHours(formData.hours_rendered, 0) : 0;
  const ctoDaysEquivalent = renderedHoursNumeric > 0 ? (renderedHoursNumeric / 8).toFixed(renderedHoursNumeric % 8 === 0 ? 0 : 1) : "0";

  const selectedCtoDays = useMemo(() => {
    if (!formData.start_date) return 0;
    if (formData.durationMode === "single" || !formData.end_date) return 1;
    return Math.max(1, differenceInCalendarDays(formData.end_date, formData.start_date) + 1);
  }, [formData.start_date, formData.end_date, formData.durationMode]);

  const autoUsedHours = useMemo(() => {
    if (!formData.start_date) return 0;
    if (selectedCtoDays === 1 && renderedHoursNumeric < 8) return renderedHoursNumeric;
    return selectedCtoDays * 8;
  }, [formData.start_date, selectedCtoDays, renderedHoursNumeric]);

  const isFormValid = (() => {
    if (!formData.officer_name || !formData.start_date) return false;
    if (formData.durationMode === "range" && !formData.end_date) return false;
    if (!formData.activity_date || !formData.activity_purpose.trim() || !formData.place_of_assignment.trim() || !formData.hours_rendered.trim()) {
      return false;
    }
    return true;
  })();

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!isFormValid) return;
    setSubmitting(true);
    setError("");
    try {
      const startStr = format(formData.start_date, "yyyy-MM-dd");
      const endStr = formData.durationMode === "single"
        ? startStr
        : formData.end_date ? format(formData.end_date, "yyyy-MM-dd") : startStr;

      const reasonPayload = buildOffsetReasonString({
        ...formData,
        hours_used: formData.hours_used !== "" ? formData.hours_used : `${autoUsedHours} hours`,
      });

      const payload = {
        officer_name: formData.officer_name,
        type: "Offset",
        start_date: startStr,
        end_date: endStr,
        reason: reasonPayload,
      };

      if (editingId) {
        const { error } = await supabase.from("leave_offsets").update(payload).eq("id", editingId);
        if (error) throw error;
        toast({ title: "Updated", description: "Offset record updated successfully.", variant: "success" });
      } else {
        const { error } = await supabase.from("leave_offsets").insert([payload]);
        if (error) throw error;
        toast({ title: "Success", description: "Offset record added successfully.", variant: "success" });
      }
      setShowModal(false);
      setEditingId(null);
      setFormData(EMPTY_FORM);
    } catch (err) {
      setError(err.message);
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id) => {
    const isConfirmed = await confirm({
      title: "Delete Offset Record",
      message: "Are you sure you want to delete this offset record?",
      isDestructive: true
    });
    if (!isConfirmed) return;
    try {
      const { error } = await supabase.from("leave_offsets").delete().eq("id", id);
      if (error) throw error;
      if (selectedRecord?.id === id) setSelectedRecord(null);
      toast({ title: "Success", description: "Offset record deleted successfully.", variant: "success" });
    } catch {
      toast({ title: "Error", description: "Failed to delete offset record.", variant: "destructive" });
    }
  };

  const fmtRange = (start, end) => {
    if (!start) return "—";
    try {
      const parseLocal = (s) => {
        const [y, m, d] = String(s).split("T")[0].split("-").map(Number);
        return new Date(y, m - 1, d, 12, 0, 0);
      };
      const sDate = parseLocal(start);
      const s = format(sDate, "MMM d, yyyy");
      if (!end || start === end) return s;
      const eDate = parseLocal(end);
      return `${format(sDate, "MMM d")} – ${format(eDate, "MMM d, yyyy")}`;
    } catch { return "—"; }
  };

  // Build per-employee Offset Hours Balance Tracker (Offsets, Earned Hours, Used Hours, Remaining Balance)
  const employeeSummaries = useMemo(() => {
    const map = new Map();
    officers.forEach(o => {
      if (o?.name) {
        map.set(o.name, {
          name: o.name,
          offsetCount: 0,
          earnedHours: 0,
          usedHours: 0,
          remainingHours: 0,
          latestOffset: null,
          records: [],
        });
      }
    });

    records.forEach(r => {
      const name = r.officer_name || "Unknown";
      if (!map.has(name)) {
        map.set(name, {
          name,
          offsetCount: 0,
          earnedHours: 0,
          usedHours: 0,
          remainingHours: 0,
          latestOffset: null,
          records: [],
        });
      }
      const entry = map.get(name);
      entry.records.push(r);
      entry.offsetCount += 1;

      const info = parseOffsetDetails(r);
      const earned = parseNumericHours(info?.hours_rendered, 8);
      const used = calcUsedHoursForRecord(r, info);
      entry.earnedHours += earned;
      entry.usedHours += used;
      if (!entry.latestOffset) entry.latestOffset = { record: r, info };
    });

    for (const entry of map.values()) {
      entry.remainingHours = Math.max(0, entry.earnedHours - entry.usedHours);
    }

    return Array.from(map.values()).sort((a, b) => {
      if (b.earnedHours !== a.earnedHours) return b.earnedHours - a.earnedHours;
      if (b.offsetCount !== a.offsetCount) return b.offsetCount - a.offsetCount;
      return a.name.localeCompare(b.name);
    });
  }, [officers, records]);

  const totalEarnedAll = useMemo(() => employeeSummaries.reduce((s, e) => s + e.earnedHours, 0), [employeeSummaries]);
  const totalUsedAll = useMemo(() => employeeSummaries.reduce((s, e) => s + e.usedHours, 0), [employeeSummaries]);
  const totalRemainingAll = useMemo(() => employeeSummaries.reduce((s, e) => s + e.remainingHours, 0), [employeeSummaries]);

  const activeDrawerEmployee = useMemo(
    () => employeeSummaries.find(e => e.name === drawerEmployeeName) || null,
    [employeeSummaries, drawerEmployeeName]
  );

  // Filtered records for main table
  const filteredRecords = useMemo(() => {
    return records.filter(r => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const info = parseOffsetDetails(r);
        const hay = [
          r.officer_name,
          r.reason,
          info?.activity_purpose,
          info?.place_of_assignment,
          info?.activity_date,
        ].filter(Boolean).join(" ").toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [records, searchQuery]);

  // Print Official Offset Request Form
  const handlePrintOffset = (rec) => {
    const info = parseOffsetDetails(rec);
    if (!info) return;
    const win = window.open("", "_blank", "width=820,height=650");
    if (!win) return;
    win.document.write(`
      <html>
        <head>
          <title>Offset Request Form - ${rec.officer_name}</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 36px; color: #111; }
            h2 { text-align: center; text-transform: uppercase; font-size: 16px; margin-bottom: 24px; }
            .section-title { font-weight: bold; font-size: 14px; margin: 22px 0 6px; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 18px; }
            td { border: 1px solid #222; padding: 8px 12px; font-size: 14px; }
            td.label { width: 45%; font-weight: 600; background: #f8fafc; }
            td.val { width: 55%; font-weight: 500; }
            @media print { body { padding: 12px; } }
          </style>
        </head>
        <body>
          <h2>Compensatory Time Off (Offset) Request Form</h2>
          <table>
            <tr><td class="label">Name of Employee:</td><td class="val">${rec.officer_name}</td></tr>
            <tr><td class="label">Office/Department:</td><td class="val">${info.office_department || "ICT - Division"}</td></tr>
            <tr><td class="label">Designation:</td><td class="val">${info.designation || "ICT Staff"}</td></tr>
          </table>
          <div class="section-title">Details of Request</div>
          <table>
            <tr><td class="label">Date of Activity Rendered:</td><td class="val">${info.activity_date || "—"}</td></tr>
            <tr><td class="label">Purpose of Activity:</td><td class="val">${info.activity_purpose || "—"}</td></tr>
            <tr><td class="label">Place of Assignment:</td><td class="val">${info.place_of_assignment || "—"}</td></tr>
            <tr><td class="label">Total Hours Rendered:</td><td class="val">${info.hours_rendered || "8 hours"}</td></tr>
            <tr><td class="label">Date(s) to Use the Compensatory Time Off:</td><td class="val">${fmtRange(rec.start_date, rec.end_date)}</td></tr>
          </table>
          <script>window.onload = () => { window.print(); }</script>
        </body>
      </html>
    `);
    win.document.close();
  };

  // Label for calendar selection
  const calLabel = () => {
    const { durationMode, start_date, end_date } = formData;
    if (durationMode === "range") {
      if (start_date && end_date) return `${format(start_date, "MMM d")} – ${format(end_date, "MMM d, yyyy")} (${selectedCtoDays} days)`;
      if (start_date) return `Start: ${format(start_date, "MMM d, yyyy")} — now click end date`;
      return "Click to select start date";
    }
    return start_date ? format(start_date, "MMMM d, yyyy") : "Click to select a date";
  };

  useEffect(() => {
    handleEmpListScroll();
  }, [employeeSummaries, handleEmpListScroll]);

  return (
    <div style={{ padding: "1.5rem", display: "flex", flexDirection: "column", gap: "1.35rem" }}>
      <style dangerouslySetInnerHTML={{ __html: `
        .emp-offset-scroll-list {
          max-height: 460px;
          overflow-y: auto;
          padding-right: 0.45rem;
          scroll-behavior: smooth;
        }
        .emp-offset-scroll-list::-webkit-scrollbar {
          width: 7px;
        }
        .emp-offset-scroll-list::-webkit-scrollbar-track {
          background: var(--bg-elevated);
          border-radius: 9999px;
        }
        .emp-offset-scroll-list::-webkit-scrollbar-thumb {
          background: #cbd5e1;
          border-radius: 9999px;
        }
        .emp-offset-scroll-list::-webkit-scrollbar-thumb:hover {
          background: #94a3b8;
        }
        @keyframes scrollBounce {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(3px); }
        }
      `}} />
      {/* Top Action Bar */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end" }}>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => openAddModal("")}
          style={{ fontWeight: 700 }}
        >
          <FiPlus /> New Offset Request
        </button>
      </div>

      {/* Top KPI Summary Cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))", gap: "0.85rem" }}>
        {[
          { label: "Total Offsets", value: records.length, sub: `${employeeSummaries.filter(e => e.offsetCount > 0).length} Active Employees`, color: "var(--primary)" },
          { label: "Earned Offset Hours", value: `${totalEarnedAll}h`, sub: `${(totalEarnedAll / 8).toFixed(1)} CTO Days Earned`, color: "#d97706" },
          { label: "Used CTO Hours", value: `${totalUsedAll}h`, sub: `${(totalUsedAll / 8).toFixed(1)} CTO Days Used`, color: "var(--primary)" },
          { label: "Available CTO Balance", value: `${totalRemainingAll}h`, sub: `${(totalRemainingAll / 8).toFixed(1)} Days Remaining`, color: "#059669" },
        ].map(({ label, value, sub, color }) => (
          <div key={label} className="card" style={{ padding: "1.05rem 1.2rem", display: "flex", flexDirection: "column", gap: "0.2rem" }}>
            <div style={{ fontSize: "0.72rem", color: "var(--text-muted)", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.05em" }}>
              {label}
            </div>
            <div style={{ fontSize: "1.8rem", fontWeight: 800, color, lineHeight: 1.15 }}>
              {value}
            </div>
            <div style={{ fontSize: "0.74rem", color: "var(--text-secondary)", fontWeight: 600 }}>
              {sub}
            </div>
          </div>
        ))}
      </div>

      {/* Employee Offsets & Hours — List View with All Purpose of Activity Listed per Employee */}
      <div className="card" style={{ padding: "1.2rem 1.3rem", display: "flex", flexDirection: "column", gap: "0.95rem" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem" }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <h3 style={{ fontSize: "0.95rem", fontWeight: 800, color: "var(--text-primary)", margin: 0, display: "flex", alignItems: "center", gap: "0.45rem", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                <FiTrendingUp style={{ color: "var(--primary)" }} size={16} /> Employee Offsets & Hours
              </h3>
              <Badge variant="secondary">{employeeSummaries.length} Staff</Badge>
            </div>
            <p style={{ fontSize: "0.77rem", color: "var(--text-muted)", margin: "0.18rem 0 0" }}>
              List of all staff with their rendered events / purpose of activity, hours balance, and quick actions
            </p>
          </div>
          {employeeSummaries.length > 5 && (
            <div style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem", fontSize: "0.74rem", fontWeight: 700, color: "var(--primary)", background: "rgba(37, 99, 235, 0.08)", padding: "0.3rem 0.65rem", borderRadius: "9999px" }}>
              <FiChevronDown size={14} style={{ animation: "scrollBounce 1.6s infinite" }} />
              Scroll list ({employeeSummaries.length} staff)
            </div>
          )}
        </div>

        <div style={{ position: "relative" }}>
          <div
            ref={empListRef}
            onScroll={handleEmpListScroll}
            className="emp-offset-scroll-list"
            style={{ display: "flex", flexDirection: "column", gap: "0.65rem" }}
          >
          {employeeSummaries.map(emp => {
            const isDrawerOpen = drawerEmployeeName === emp.name;
            const initials = emp.name
              .split(" ")
              .filter(Boolean)
              .slice(0, 2)
              .map(n => n[0]?.toUpperCase())
              .join("");

            return (
              <div
                key={emp.name}
                onClick={() => setDrawerEmployeeName(emp.name)}
                style={{
                  background: isDrawerOpen ? "rgba(37, 99, 235, 0.05)" : "var(--bg-elevated)",
                  border: `1.5px solid ${isDrawerOpen ? "var(--primary)" : "var(--border)"}`,
                  borderRadius: "12px",
                  padding: "0.85rem 1.05rem",
                  cursor: "pointer",
                  transition: "all 0.16s ease",
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.7rem",
                }}
              >
                {/* Main Row: Employee Identity (Left) + Listed Purposes of Activity (Center) + Stats & Add Button (Right) */}
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: "1rem" }}>
                  {/* Left: Avatar & Employee Name */}
                  <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", minWidth: "210px", flex: "0 0 230px" }}>
                    <div style={{
                      width: "38px",
                      height: "38px",
                      borderRadius: "10px",
                      background: emp.earnedHours > 0 ? "rgba(245, 158, 11, 0.15)" : "rgba(37, 99, 235, 0.1)",
                      color: emp.earnedHours > 0 ? "#d97706" : "var(--primary)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontWeight: 800,
                      fontSize: "0.82rem",
                      flexShrink: 0,
                    }}>
                      {initials || <FiUser size={15} />}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 800, fontSize: "0.92rem", color: "var(--text-primary)" }}>
                        {emp.name}
                      </div>
                      <div style={{ fontSize: "0.73rem", color: "var(--text-muted)" }}>
                        {emp.latestOffset?.info?.designation || "ICT Staff"} • {emp.latestOffset?.info?.office_department || "ICT - Division"}
                      </div>
                    </div>
                  </div>

                  {/* Center: Listed Purpose of Activity of Each Event */}
                  <div style={{ flex: "1 1 320px", minWidth: "240px", display: "flex", flexDirection: "column", gap: "0.4rem" }}>
                    <div style={{ fontSize: "0.68rem", fontWeight: 800, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                      Purpose of Activity / Events ({emp.records.length})
                    </div>
                    {emp.records.length === 0 ? (
                      <div style={{ fontSize: "0.8rem", color: "var(--text-muted)", fontStyle: "italic" }}>
                        No offset activities recorded yet
                      </div>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem" }}>
                        {emp.records.map((rec, idx) => {
                          const info = parseOffsetDetails(rec);
                          const earned = parseNumericHours(info?.hours_rendered, 8);
                          return (
                            <div
                              key={rec.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedRecord(rec);
                              }}
                              style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                flexWrap: "wrap",
                                gap: "0.5rem",
                                background: "var(--bg-card)",
                                border: "1px solid var(--border)",
                                borderRadius: "8px",
                                padding: "0.42rem 0.7rem",
                                fontSize: "0.81rem",
                              }}
                            >
                              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", minWidth: 0, flex: 1 }}>
                                <span style={{
                                  width: "20px",
                                  height: "20px",
                                  borderRadius: "6px",
                                  background: "rgba(245, 158, 11, 0.14)",
                                  color: "#d97706",
                                  fontWeight: 800,
                                  fontSize: "0.7rem",
                                  display: "inline-flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  flexShrink: 0,
                                }}>
                                  {idx + 1}
                                </span>
                                <span style={{ fontWeight: 700, color: "var(--text-primary)", overflow: "hidden", textOverflow: "ellipsis" }}>
                                  {info?.activity_purpose || "Offset Activity"}
                                </span>
                                {info?.place_of_assignment && (
                                  <span style={{ fontSize: "0.73rem", color: "var(--text-muted)", whiteSpace: "nowrap" }}>
                                    • {info.place_of_assignment}
                                  </span>
                                )}
                              </div>

                              <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", flexShrink: 0 }}>
                                {info?.activity_date && (
                                  <span style={{ fontSize: "0.72rem", color: "var(--text-secondary)", fontWeight: 600 }}>
                                    Rendered: {info.activity_date}
                                  </span>
                                )}
                                <Badge variant="warning" style={{ padding: "0.1rem 0.45rem", fontSize: "0.69rem" }}>
                                  {earned}h
                                </Badge>
                                <Badge variant="default" style={{ padding: "0.1rem 0.45rem", fontSize: "0.69rem" }}>
                                  CTO: {fmtRange(rec.start_date, rec.end_date)}
                                </Badge>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Right: Hours Metrics Summary & Quick Add Button */}
                  <div style={{ display: "flex", alignItems: "center", gap: "0.65rem", flexShrink: 0, marginLeft: "auto" }}>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(4, auto)", gap: "0.55rem", background: "var(--bg-card)", padding: "0.45rem 0.75rem", borderRadius: "10px", border: "1px solid var(--border)", alignItems: "center" }}>
                      <div style={{ textAlign: "center", paddingRight: "0.45rem", borderRight: "1px solid var(--border)" }}>
                        <div style={{ fontSize: "0.95rem", fontWeight: 800, color: emp.offsetCount > 0 ? "#d97706" : "var(--text-muted)", lineHeight: 1.1 }}>
                          {emp.offsetCount}
                        </div>
                        <div style={{ fontSize: "0.6rem", fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase", marginTop: "0.1rem" }}>
                          Offsets
                        </div>
                      </div>
                      <div style={{ textAlign: "center", paddingRight: "0.45rem", borderRight: "1px solid var(--border)" }}>
                        <div style={{ fontSize: "0.95rem", fontWeight: 800, color: emp.earnedHours > 0 ? "#059669" : "var(--text-muted)", lineHeight: 1.1 }}>
                          {emp.earnedHours}h
                        </div>
                        <div style={{ fontSize: "0.6rem", fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase", marginTop: "0.1rem" }}>
                          Earned
                        </div>
                      </div>
                      <div style={{ textAlign: "center", paddingRight: "0.45rem", borderRight: "1px solid var(--border)" }}>
                        <div style={{ fontSize: "0.95rem", fontWeight: 800, color: emp.usedHours > 0 ? "var(--primary)" : "var(--text-muted)", lineHeight: 1.1 }}>
                          {emp.usedHours}h
                        </div>
                        <div style={{ fontSize: "0.6rem", fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase", marginTop: "0.1rem" }}>
                          Used
                        </div>
                      </div>
                      <div style={{ textAlign: "center" }}>
                        <div style={{ fontSize: "0.95rem", fontWeight: 800, color: emp.remainingHours > 0 ? "#059669" : "var(--text-muted)", lineHeight: 1.1 }}>
                          {emp.remainingHours}h
                        </div>
                        <div style={{ fontSize: "0.6rem", fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase", marginTop: "0.1rem" }}>
                          Avail
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      title={`Quick Add Offset for ${emp.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        openAddModal(emp.name);
                      }}
                      style={{
                        height: "36px",
                        padding: "0 0.7rem",
                        borderRadius: "9px",
                        border: "1px solid var(--border)",
                        background: "var(--bg-card)",
                        color: "var(--primary)",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "0.3rem",
                        fontWeight: 700,
                        fontSize: "0.76rem",
                        cursor: "pointer",
                        flexShrink: 0,
                      }}
                    >
                      <FiPlus size={14} /> Add
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
          </div>

          {/* Floating Scroll Down / Scroll Up Indicator Pill */}
          {(empScrollState.canScrollDown || empScrollState.canScrollUp) && employeeSummaries.length > 5 && (
            <div style={{
              position: "sticky",
              bottom: 0,
              left: 0,
              right: 0,
              display: "flex",
              justifyContent: "center",
              paddingTop: "0.5rem",
              paddingBottom: "0.15rem",
              background: "linear-gradient(to top, var(--bg-card) 55%, rgba(255,255,255,0))",
              pointerEvents: "none",
            }}>
              <button
                type="button"
                onClick={() => {
                  const el = empListRef.current;
                  if (!el) return;
                  if (empScrollState.canScrollDown) {
                    el.scrollBy({ top: 260, behavior: "smooth" });
                  } else {
                    el.scrollTo({ top: 0, behavior: "smooth" });
                  }
                }}
                style={{
                  pointerEvents: "auto",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.35rem",
                  padding: "0.32rem 0.85rem",
                  borderRadius: "9999px",
                  border: "1px solid var(--border)",
                  background: "var(--bg-card)",
                  color: "var(--primary)",
                  fontSize: "0.74rem",
                  fontWeight: 700,
                  cursor: "pointer",
                  boxShadow: "0 4px 12px rgba(15, 23, 42, 0.1)",
                }}
              >
                {empScrollState.canScrollDown ? (
                  <>
                    <FiChevronDown size={14} style={{ animation: "scrollBounce 1.6s infinite" }} />
                    Scroll for more employees
                  </>
                ) : (
                  <>
                    <FiChevronUp size={14} />
                    Back to top
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Main Offset Records Table */}
      <div className="card" style={{ overflow: "hidden" }}>
        <div style={{ padding: "1rem 1.25rem", borderBottom: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "0.75rem" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <h3 style={{ fontSize: "0.92rem", fontWeight: 800, color: "var(--text-primary)", margin: 0, textTransform: "uppercase", letterSpacing: "0.04em" }}>
              Offset Requests Log
            </h3>
            <Badge variant="warning">{filteredRecords.length}</Badge>
          </div>

          <div style={{ position: "relative", minWidth: "240px", flex: "0 1 320px" }}>
            <FiSearch size={14} style={{ position: "absolute", left: "0.75rem", top: "50%", transform: "translateY(-50%)", color: "var(--text-muted)" }} />
            <input
              type="text"
              className="form-input"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search employee, purpose, place..."
              style={{ paddingLeft: "2.1rem", height: "36px", fontSize: "0.83rem" }}
            />
          </div>
        </div>

        {loading ? (
          <div style={{ padding: "3rem", textAlign: "center", color: "var(--text-muted)" }}>Loading…</div>
        ) : filteredRecords.length === 0 ? (
          <div style={{ padding: "3rem", textAlign: "center", color: "var(--text-muted)" }}>
            <FiCalendar size={36} style={{ opacity: 0.25, marginBottom: "0.75rem" }} />
            <p>No offset records found. Click <strong>New Offset Request</strong> to add one.</p>
          </div>
        ) : (
          <>
            <div className="table-container preview-table-desktop" style={{ overflowX: "auto", border: "none" }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Activity Rendered</th>
                    <th>Purpose & Place</th>
                    <th>CTO Date(s) Used</th>
                    <th>Hours (Earned / Used)</th>
                    <th style={{ textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRecords.map(r => {
                    const offsetInfo = parseOffsetDetails(r);
                    const earned = parseNumericHours(offsetInfo?.hours_rendered, 8);
                    const used = calcUsedHoursForRecord(r, offsetInfo);
                    return (
                      <tr key={r.id} onClick={() => setSelectedRecord(r)} style={{ cursor: "pointer" }}>
                        <td>
                          <div style={{ display: "flex", alignItems: "center", gap: "0.55rem" }}>
                            <FiUser size={14} style={{ color: "var(--text-muted)", flexShrink: 0 }} />
                            <div>
                              <div style={{ fontWeight: 700, color: "var(--text-primary)" }}>{r.officer_name}</div>
                              <div style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>
                                {offsetInfo?.designation || "ICT Staff"} • {offsetInfo?.office_department || "ICT - Division"}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td style={{ color: "var(--text-secondary)", fontSize: "0.84rem", fontWeight: 600 }}>
                          {offsetInfo?.activity_date || "—"}
                        </td>
                        <td style={{ color: "var(--text-muted)", fontSize: "0.84rem", maxWidth: "330px" }}>
                          <div style={{ display: "flex", flexDirection: "column", gap: "0.12rem" }}>
                            <span style={{ fontWeight: 700, color: "var(--text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {offsetInfo?.activity_purpose || "—"}
                            </span>
                            <span style={{ fontSize: "0.74rem", color: "var(--text-muted)" }}>
                              {offsetInfo?.place_of_assignment || "Palayan City Hall"}
                            </span>
                          </div>
                        </td>
                        <td style={{ color: "var(--text-primary)", fontSize: "0.86rem", fontWeight: 700 }}>
                          {fmtRange(r.start_date, r.end_date)}
                        </td>
                        <td>
                          <div style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}>
                            <Badge variant="warning">{earned}h Earned</Badge>
                            <Badge variant="default">{used}h Used</Badge>
                          </div>
                        </td>
                        <td style={{ textAlign: "right" }} onClick={(e) => e.stopPropagation()}>
                          <div style={{ display: "inline-flex", alignItems: "center", gap: "0.2rem" }}>
                            <button
                              className="btn btn-ghost"
                              style={{ padding: "0.35rem 0.55rem", color: "var(--text-secondary)" }}
                              title="View Form"
                              onClick={() => setSelectedRecord(r)}
                            >
                              <FiEye size={14} />
                            </button>
                            <button
                              className="btn btn-ghost"
                              style={{ padding: "0.35rem 0.55rem", color: "var(--primary)" }}
                              title="Edit Offset"
                              onClick={() => openEditModal(r)}
                            >
                              <FiEdit2 size={14} />
                            </button>
                            <button
                              className="btn btn-ghost"
                              style={{ padding: "0.35rem 0.55rem", color: "var(--danger)" }}
                              title="Delete Offset"
                              onClick={() => handleDelete(r.id)}
                            >
                              <FiTrash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="preview-mobile-cards" style={{ padding: "0.85rem" }}>
              {filteredRecords.map(r => {
                const offsetInfo = parseOffsetDetails(r);
                const earned = parseNumericHours(offsetInfo?.hours_rendered, 8);
                const used = calcUsedHoursForRecord(r, offsetInfo);
                return (
                  <div key={r.id} className="preview-ticket-card" onClick={() => setSelectedRecord(r)} style={{ cursor: "pointer" }}>
                    <div className="preview-card-top">
                      <span className="preview-card-name" style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
                        <FiUser size={14} style={{ color: "var(--text-muted)" }} />
                        {r.officer_name}
                      </span>
                      <span style={{ display: "inline-flex", gap: "0.25rem" }}>
                        <Badge variant="warning">{earned}h</Badge>
                        <Badge variant="default">{used}h used</Badge>
                      </span>
                    </div>
                    <div className="preview-card-bottom" style={{ marginBottom: "0.4rem" }}>
                      <span className="preview-card-date" style={{ fontWeight: 700, color: "var(--text-primary)" }}>
                        CTO Date: {fmtRange(r.start_date, r.end_date)}
                      </span>
                    </div>
                    <div style={{ background: "var(--bg-elevated)", borderRadius: "8px", padding: "0.55rem 0.65rem", marginBottom: "0.6rem", fontSize: "0.78rem", display: "flex", flexDirection: "column", gap: "0.2rem", border: "1px solid var(--border)" }}>
                      <div style={{ fontWeight: 700, color: "var(--text-primary)" }}>{offsetInfo?.activity_purpose || "Offset Activity"}</div>
                      <div style={{ color: "var(--text-secondary)" }}>
                        Rendered: <strong>{offsetInfo?.activity_date || "—"}</strong>
                      </div>
                      {offsetInfo?.place_of_assignment && (
                        <div style={{ color: "var(--text-muted)" }}>Place: {offsetInfo.place_of_assignment}</div>
                      )}
                    </div>
                    <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.35rem" }} onClick={(e) => e.stopPropagation()}>
                      <button className="btn btn-ghost" style={{ padding: "0.3rem 0.55rem", color: "var(--text-secondary)", height: "auto" }} onClick={() => setSelectedRecord(r)}>
                        <FiEye size={14} />
                      </button>
                      <button className="btn btn-ghost" style={{ padding: "0.3rem 0.55rem", color: "var(--primary)", height: "auto" }} onClick={() => openEditModal(r)}>
                        <FiEdit2 size={14} />
                      </button>
                      <button className="btn btn-ghost" style={{ padding: "0.3rem 0.55rem", color: "var(--danger)", height: "auto" }} onClick={() => handleDelete(r.id)}>
                        <FiTrash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* ── Shadcn Sheet Drawer: Employee Offset Balance & History ─────── */}
      <Sheet open={!!activeDrawerEmployee} onOpenChange={(open) => !open && setDrawerEmployeeName(null)}>
        <SheetContent side="right">
          {activeDrawerEmployee && (
            <>
              <SheetHeader>
                <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", paddingRight: "2rem" }}>
                  <div style={{
                    width: "42px",
                    height: "42px",
                    borderRadius: "12px",
                    background: "rgba(37, 99, 235, 0.1)",
                    color: "var(--primary)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontWeight: 800,
                    fontSize: "0.95rem",
                    flexShrink: 0,
                  }}>
                    {activeDrawerEmployee.name.split(" ").filter(Boolean).slice(0, 2).map(n => n[0]).join("")}
                  </div>
                  <div>
                    <SheetTitle>{activeDrawerEmployee.name}</SheetTitle>
                    <SheetDescription>
                      {activeDrawerEmployee.latestOffset?.info?.designation || "ICT Staff"} • {activeDrawerEmployee.latestOffset?.info?.office_department || "ICT - Division"}
                    </SheetDescription>
                  </div>
                </div>
              </SheetHeader>

              <div style={{ flex: 1, overflowY: "auto", padding: "1.15rem 1.35rem", display: "flex", flexDirection: "column", gap: "1.1rem", background: "var(--bg-body)" }}>
                {/* Offset Hours Balance Summary Box */}
                <div style={{ background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: "12px", padding: "1rem", display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <span style={{ fontSize: "0.74rem", fontWeight: 800, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                      Offset Hours Balance Tracker
                    </span>
                    <Badge variant={activeDrawerEmployee.remainingHours > 0 ? "success" : "secondary"}>
                      {(activeDrawerEmployee.remainingHours / 8).toFixed(1)} CTO Days Available
                    </Badge>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "0.6rem" }}>
                    <div style={{ background: "rgba(245, 158, 11, 0.08)", border: "1px solid rgba(245, 158, 11, 0.25)", borderRadius: "10px", padding: "0.65rem", textAlign: "center" }}>
                      <div style={{ fontSize: "1.25rem", fontWeight: 800, color: "#d97706" }}>{activeDrawerEmployee.earnedHours}h</div>
                      <div style={{ fontSize: "0.68rem", fontWeight: 700, color: "var(--text-secondary)", textTransform: "uppercase" }}>Earned</div>
                    </div>
                    <div style={{ background: "rgba(37, 99, 235, 0.08)", border: "1px solid rgba(37, 99, 235, 0.22)", borderRadius: "10px", padding: "0.65rem", textAlign: "center" }}>
                      <div style={{ fontSize: "1.25rem", fontWeight: 800, color: "var(--primary)" }}>{activeDrawerEmployee.usedHours}h</div>
                      <div style={{ fontSize: "0.68rem", fontWeight: 700, color: "var(--text-secondary)", textTransform: "uppercase" }}>Used</div>
                    </div>
                    <div style={{ background: "rgba(16, 185, 129, 0.1)", border: "1px solid rgba(16, 185, 129, 0.25)", borderRadius: "10px", padding: "0.65rem", textAlign: "center" }}>
                      <div style={{ fontSize: "1.25rem", fontWeight: 800, color: "#059669" }}>{activeDrawerEmployee.remainingHours}h</div>
                      <div style={{ fontSize: "0.68rem", fontWeight: 700, color: "var(--text-secondary)", textTransform: "uppercase" }}>Remaining</div>
                    </div>
                  </div>

                  <Progress
                    value={activeDrawerEmployee.earnedHours > 0 ? (activeDrawerEmployee.usedHours / activeDrawerEmployee.earnedHours) * 100 : 0}
                    indicatorColor="#059669"
                  />
                </div>

                {/* Quick Action Button */}
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => openAddModal(activeDrawerEmployee.name)}
                  style={{ width: "100%", justifyContent: "center", fontWeight: 700 }}
                >
                  <FiPlus size={15} /> + Add Offset Request
                </button>

                {/* Employee Offset History List */}
                <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}>
                  <div style={{ fontSize: "0.75rem", fontWeight: 800, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                    Offset History ({activeDrawerEmployee.records.length})
                  </div>

                  {activeDrawerEmployee.records.length === 0 ? (
                    <div style={{ background: "var(--bg-card)", border: "1px dashed var(--border)", borderRadius: "12px", padding: "2rem 1rem", textAlign: "center", color: "var(--text-muted)", fontSize: "0.84rem" }}>
                      No offset requests recorded yet for {activeDrawerEmployee.name}.
                    </div>
                  ) : (
                    activeDrawerEmployee.records.map(rec => {
                      const info = parseOffsetDetails(rec);
                      const earned = parseNumericHours(info?.hours_rendered, 8);
                      const used = calcUsedHoursForRecord(rec, info);
                      return (
                        <div
                          key={rec.id}
                          onClick={() => setSelectedRecord(rec)}
                          style={{
                            background: "var(--bg-card)",
                            border: "1px solid var(--border)",
                            borderRadius: "12px",
                            padding: "0.85rem 0.95rem",
                            cursor: "pointer",
                            display: "flex",
                            flexDirection: "column",
                            gap: "0.45rem",
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.5rem" }}>
                            <span style={{ fontWeight: 700, fontSize: "0.84rem", color: "var(--text-primary)" }}>
                              CTO: {fmtRange(rec.start_date, rec.end_date)}
                            </span>
                            <div style={{ display: "flex", gap: "0.25rem" }}>
                              <Badge variant="warning">{earned}h</Badge>
                              <Badge variant="default">{used}h used</Badge>
                            </div>
                          </div>

                          <div style={{ fontSize: "0.79rem", color: "var(--text-secondary)", display: "flex", flexDirection: "column", gap: "0.15rem" }}>
                            <div style={{ fontWeight: 700, color: "var(--text-primary)" }}>{info?.activity_purpose || "Offset Request"}</div>
                            <div style={{ fontSize: "0.73rem", color: "var(--text-muted)" }}>
                              Rendered: {info?.activity_date || "—"} • {info?.place_of_assignment || "Palayan City Hall"}
                            </div>
                          </div>

                          <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.3rem", marginTop: "0.1rem" }} onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              className="btn btn-ghost"
                              style={{ padding: "0.2rem 0.5rem", fontSize: "0.73rem", height: "auto" }}
                              onClick={() => handlePrintOffset(rec)}
                            >
                              <FiPrinter size={12} /> Print
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost"
                              style={{ padding: "0.2rem 0.5rem", fontSize: "0.73rem", height: "auto", color: "var(--primary)" }}
                              onClick={() => openEditModal(rec)}
                            >
                              <FiEdit2 size={12} /> Edit
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost"
                              style={{ padding: "0.2rem 0.5rem", fontSize: "0.73rem", height: "auto", color: "var(--danger)" }}
                              onClick={() => handleDelete(rec.id)}
                            >
                              <FiTrash2 size={12} />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              <SheetFooter>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setDrawerEmployeeName(null)}
                >
                  Close Drawer
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => openAddModal(activeDrawerEmployee.name)}
                >
                  <FiPlus size={14} /> New Offset for {activeDrawerEmployee.name.split(" ")[0]}
                </button>
              </SheetFooter>
            </>
          )}
        </SheetContent>
      </Sheet>

      {/* ── Add / Edit Offset Modal (Wide 1040px Single-Page Sectioned Layout) ── */}
      <Dialog open={showModal} onOpenChange={setShowModal}>
        <DialogContent
          className="offset-wide-modal"
          style={{
            maxWidth: "1040px",
            width: "96vw",
            padding: 0,
            borderRadius: "1.35rem",
            border: "1px solid #e2e8f0",
            background: "#ffffff",
            boxShadow: "0 25px 50px -12px rgba(15, 23, 42, 0.25)",
            overflow: "hidden",
            display: "flex",
            flexDirection: "column",
            maxHeight: "95vh",
          }}
          onInteractOutside={(e) => e.preventDefault()}
        >
          <style dangerouslySetInnerHTML={{ __html: `
            .offset-wide-modal > button.absolute {
              top: 1.1rem !important;
              right: 1.25rem !important;
              width: 32px;
              height: 32px;
              border-radius: 50%;
              display: flex;
              align-items: center;
              justify-content: center;
            }
            .ofm-section-card {
              border: 1px solid #e2e8f0;
              border-radius: 1rem;
              padding: 0.85rem 1.2rem;
              background: #ffffff;
              display: flex;
              flex-direction: column;
              gap: 0.65rem;
              box-shadow: 0 1px 2px rgba(15, 23, 42, 0.02);
            }
            .ofm-section-header {
              display: flex;
              align-items: center;
              justify-content: space-between;
              gap: 0.75rem;
              flex-wrap: wrap;
            }
            .ofm-section-icon {
              width: 26px;
              height: 26px;
              border-radius: 50%;
              display: flex;
              align-items: center;
              justify-content: center;
              flex-shrink: 0;
            }
            .ofm-section-title {
              font-size: 0.75rem;
              font-weight: 800;
              letter-spacing: 0.05em;
              text-transform: uppercase;
              color: #0f172a;
              margin: 0;
            }
            .ofm-field-label {
              display: block;
              font-size: 0.68rem;
              font-weight: 700;
              text-transform: uppercase;
              letter-spacing: 0.04em;
              color: #475569;
              margin-bottom: 0.28rem;
            }
            .ofm-input {
              width: 100%;
              height: 38px;
              padding: 0 0.85rem;
              border-radius: 0.65rem;
              border: 1px solid #e2e8f0;
              background: #ffffff;
              color: #0f172a;
              font-size: 0.84rem;
              font-weight: 600;
              transition: all 0.15s ease;
            }
            .ofm-input::placeholder {
              color: #94a3b8;
              font-weight: 400;
            }
            .ofm-input:focus {
              outline: none;
              border-color: #2563eb;
              box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.1);
            }
            .ofm-choice-pill {
              height: 38px;
              border-radius: 0.65rem;
              border: 1px solid #e2e8f0;
              background: #f8fafc;
              color: #475569;
              font-size: 0.78rem;
              font-weight: 600;
              cursor: pointer;
              display: inline-flex;
              align-items: center;
              justify-content: center;
              gap: 0.3rem;
              padding: 0 0.75rem;
              transition: all 0.15s ease;
              white-space: nowrap;
            }
            .ofm-choice-pill:hover {
              background: #f1f5f9;
              border-color: #cbd5e1;
            }
            .ofm-choice-pill.active {
              background: #fffbeb;
              border-color: #f59e0b;
              color: #b45309;
              font-weight: 700;
            }
            .ofm-quick-chip {
              display: inline-flex;
              align-items: center;
              gap: 0.2rem;
              padding: 0.22rem 0.6rem;
              border-radius: 9999px;
              background: #f1f5f9;
              border: 1px solid transparent;
              color: #475569;
              font-size: 0.71rem;
              font-weight: 600;
              cursor: pointer;
              transition: all 0.15s ease;
            }
            .ofm-quick-chip:hover {
              background: #e2e8f0;
              color: #0f172a;
            }
            .ofm-grid-3 {
              display: grid;
              grid-template-columns: 1.3fr 1fr 1fr;
              gap: 0.85rem;
            }
            .ofm-grid-activity {
              display: grid;
              grid-template-columns: 0.9fr 1.4fr 1.1fr;
              gap: 0.85rem;
            }
            .ofm-grid-hours {
              display: grid;
              grid-template-columns: 1.55fr 1fr;
              gap: 0.85rem;
              align-items: end;
            }
            .ofm-grid-cto {
              display: grid;
              grid-template-columns: 1.1fr 1.4fr;
              gap: 0.95rem;
              align-items: start;
            }
            @media (max-width: 768px) {
              .offset-wide-modal {
                width: 100vw !important;
                max-width: 100vw !important;
                height: 100dvh !important;
                max-height: 100dvh !important;
                border-radius: 0 !important;
              }
              .ofm-grid-3,
              .ofm-grid-activity,
              .ofm-grid-hours,
              .ofm-grid-cto {
                grid-template-columns: 1fr;
                gap: 0.6rem;
              }
            }
          `}} />

          {/* Header */}
          <div style={{ padding: "0.95rem 1.5rem", borderBottom: "1px solid #f1f5f9", display: "flex", alignItems: "center", justifyContent: "space-between", background: "#ffffff", flexShrink: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.85rem" }}>
              <div style={{
                width: "40px",
                height: "40px",
                borderRadius: "50%",
                background: "linear-gradient(135deg, #f59e0b 0%, #d97706 100%)",
                color: "#ffffff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
                boxShadow: "0 6px 14px -3px rgba(245, 158, 11, 0.35)",
              }}>
                <FiClock size={19} />
              </div>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: "0.55rem" }}>
                  <DialogTitle style={{ fontSize: "1.08rem", fontWeight: 800, color: "#0f172a", margin: 0 }}>
                    {editingId ? "Edit Offset Request" : "New Compensatory Time Off (Offset)"}
                  </DialogTitle>
                  <span style={{ display: "inline-flex", alignItems: "center", padding: "0.14rem 0.55rem", borderRadius: "9999px", background: "#fef3c7", color: "#b45309", fontSize: "0.7rem", fontWeight: 700, border: "1px solid #fde68a" }}>
                    CTO Form
                  </span>
                </div>
                <p style={{ fontSize: "0.75rem", color: "#64748b", margin: "0.1rem 0 0" }}>
                  Palayan City ICT Division • Official Compensatory Time Off Request
                </p>
              </div>
            </div>
          </div>

          {/* Body */}
          <div style={{ padding: "0.85rem 1.5rem", overflowY: "auto", flex: 1, background: "#ffffff" }}>
            <form id="add-record-form" onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "0.7rem" }}>

              {error && (
                <div style={{ background: "rgba(239,68,68,0.08)", border: "1px solid var(--danger)", borderRadius: "0.65rem", padding: "0.55rem 0.85rem", color: "var(--danger)", fontSize: "0.82rem", display: "flex", alignItems: "center", gap: "0.5rem" }}>
                  <FiAlertCircle size={15} /> {error}
                </div>
              )}

              {/* Card 1: Employee Demographics & Office */}
              <div className="ofm-section-card">
                <div className="ofm-section-header">
                  <div style={{ display: "flex", alignItems: "center", gap: "0.55rem" }}>
                    <div className="ofm-section-icon" style={{ background: "#eff6ff", color: "#2563eb" }}>
                      <FiUser size={13} />
                    </div>
                    <h4 className="ofm-section-title">Employee Information & Office</h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFormData(f => ({
                      ...f,
                      office_department: f.office_department || "ICT - Division",
                      designation: f.designation || "ICT Staff",
                    }))}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "0.3rem",
                      background: "transparent",
                      border: "none",
                      color: "#047857",
                      fontSize: "0.73rem",
                      fontWeight: 700,
                      cursor: "pointer",
                      padding: "0.15rem 0.45rem",
                      borderRadius: "0.4rem",
                    }}
                  >
                    ✦ Auto-fill ICT Division Defaults
                  </button>
                </div>

                <div className="ofm-grid-3">
                  <div>
                    <label className="ofm-field-label">
                      Name of Employee <span style={{ color: "var(--danger)" }}>*</span>
                    </label>
                    <Select value={formData.officer_name} onValueChange={v => setFormData(f => ({ ...f, officer_name: v }))}>
                      <SelectTrigger className="w-full" style={{ height: "38px", borderRadius: "0.65rem", border: "1px solid #e2e8f0", fontSize: "0.84rem", fontWeight: 600 }}>
                        <SelectValue placeholder="Select Employee..." />
                      </SelectTrigger>
                      <SelectContent>
                        {officers.map(o => <SelectItem key={o.name} value={o.name}>{o.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>

                  <div>
                    <label className="ofm-field-label">
                      Office / Department <span style={{ color: "var(--danger)" }}>*</span>
                    </label>
                    <input
                      type="text"
                      className="ofm-input"
                      value={formData.office_department}
                      onChange={e => setFormData(f => ({ ...f, office_department: e.target.value }))}
                      placeholder="e.g. ICT - Division"
                      required
                    />
                  </div>

                  <div>
                    <label className="ofm-field-label">
                      Designation <span style={{ color: "var(--danger)" }}>*</span>
                    </label>
                    <input
                      type="text"
                      className="ofm-input"
                      value={formData.designation}
                      onChange={e => setFormData(f => ({ ...f, designation: e.target.value }))}
                      placeholder="e.g. ICT Staff"
                      required
                    />
                  </div>
                </div>
              </div>

              {/* Card 2: Details of Request (Activity Rendered & Hours) */}
              <div className="ofm-section-card">
                <div className="ofm-section-header">
                  <div style={{ display: "flex", alignItems: "center", gap: "0.55rem" }}>
                    <div className="ofm-section-icon" style={{ background: "#fef3c7", color: "#d97706" }}>
                      <FiFileText size={13} />
                    </div>
                    <h4 className="ofm-section-title">Details of Request & Activity Rendered</h4>
                  </div>

                  {renderedHoursNumeric > 0 && (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: "0.3rem", padding: "0.18rem 0.65rem", borderRadius: "9999px", background: "#ecfdf5", color: "#047857", border: "1px solid #a7f3d0", fontSize: "0.71rem", fontWeight: 700 }}>
                      Earned: {renderedHoursNumeric}h ({ctoDaysEquivalent} CTO {Number(ctoDaysEquivalent) === 1 ? "Day" : "Days"})
                    </span>
                  )}
                </div>

                {/* Row 1: Date of Activity Rendered | Purpose of Activity | Place of Assignment */}
                <div className="ofm-grid-activity">
                  <div>
                    <label className="ofm-field-label">
                      Date of Activity Rendered <span style={{ color: "var(--danger)" }}>*</span>
                    </label>
                    <input
                      type="date"
                      className="ofm-input"
                      value={formData.activity_date}
                      onChange={e => setFormData(f => ({ ...f, activity_date: e.target.value }))}
                      required
                    />
                  </div>

                  <div>
                    <label className="ofm-field-label">
                      Purpose of Activity <span style={{ color: "var(--danger)" }}>*</span>
                    </label>
                    <input
                      type="text"
                      className="ofm-input"
                      value={formData.activity_purpose}
                      onChange={e => setFormData(f => ({ ...f, activity_purpose: e.target.value }))}
                      placeholder="e.g. NDYP Preparation - LYDO"
                      required
                    />
                  </div>

                  <div>
                    <label className="ofm-field-label">
                      Place of Assignment <span style={{ color: "var(--danger)" }}>*</span>
                    </label>
                    <input
                      type="text"
                      className="ofm-input"
                      value={formData.place_of_assignment}
                      onChange={e => setFormData(f => ({ ...f, place_of_assignment: e.target.value }))}
                      placeholder="e.g. Palayan City Hall"
                      required
                    />
                  </div>
                </div>

                {/* Row 2: Quick Hours Presets + Total Hours Rendered Input */}
                <div className="ofm-grid-hours">
                  <div>
                    <label className="ofm-field-label">
                      Quick Hours Rendered Presets
                    </label>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: "0.4rem" }}>
                      {HOUR_PRESETS.map(p => {
                        const isPresetActive = renderedHoursNumeric === p.hours;
                        return (
                          <button
                            key={p.value}
                            type="button"
                            className={`ofm-choice-pill ${isPresetActive ? "active" : ""}`}
                            onClick={() => setFormData(f => ({
                              ...f,
                              hours_rendered: p.value,
                              durationMode: p.hours > 8 ? "range" : f.durationMode,
                            }))}
                          >
                            {isPresetActive && <FiCheck size={12} />}
                            {p.label.split(" ")[0]}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="ofm-field-label">
                      Total Hours Rendered <span style={{ color: "var(--danger)" }}>*</span>
                    </label>
                    <input
                      type="text"
                      className="ofm-input"
                      value={formData.hours_rendered}
                      onChange={e => setFormData(f => ({ ...f, hours_rendered: e.target.value }))}
                      placeholder="e.g. 8 hours"
                      required
                    />
                  </div>
                </div>
              </div>

              {/* Card 3: Compensatory Time Off Schedule & Additional Notes */}
              <div className="ofm-section-card">
                <div className="ofm-section-header">
                  <div style={{ display: "flex", alignItems: "center", gap: "0.55rem" }}>
                    <div className="ofm-section-icon" style={{ background: "#ecfdf5", color: "#059669" }}>
                      <FiCalendar size={13} />
                    </div>
                    <h4 className="ofm-section-title">Date(s) to Use the Compensatory Time Off & Remarks</h4>
                  </div>

                  <div style={{ display: "inline-flex", background: "#f1f5f9", borderRadius: "9999px", padding: "0.18rem", gap: "0.18rem" }}>
                    {[{ v: "single", label: "Single Day" }, { v: "range", label: "Multiple Days" }].map(({ v, label }) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setFormData(f => ({
                          ...f,
                          durationMode: v,
                          end_date: v === "single" ? null : f.end_date,
                        }))}
                        style={{
                          padding: "0.22rem 0.75rem",
                          borderRadius: "9999px",
                          border: "none",
                          background: formData.durationMode === v ? "#ffffff" : "transparent",
                          color: formData.durationMode === v ? "#0f172a" : "#64748b",
                          fontWeight: formData.durationMode === v ? 700 : 600,
                          cursor: "pointer",
                          fontSize: "0.72rem",
                          boxShadow: formData.durationMode === v ? "0 1px 2px rgba(0,0,0,0.08)" : "none",
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="ofm-grid-cto">
                  {/* Left: Date Input(s) */}
                  <div style={{ display: "grid", gridTemplateColumns: formData.durationMode === "range" ? "1fr 1fr" : "1fr", gap: "0.65rem" }}>
                    <div>
                      <label className="ofm-field-label">
                        {formData.durationMode === "range" ? "CTO Start Date *" : "Date to Use CTO *"}
                      </label>
                      <input
                        type="date"
                        className="ofm-input"
                        value={formData.start_date ? format(formData.start_date, "yyyy-MM-dd") : ""}
                        onChange={(e) => {
                          if (!e.target.value) {
                            setFormData(f => ({ ...f, start_date: null }));
                            return;
                          }
                          const [y, m, d] = e.target.value.split("-").map(Number);
                          setFormData(f => ({ ...f, start_date: new Date(y, m - 1, d, 12, 0, 0) }));
                        }}
                        required
                      />
                    </div>

                    {formData.durationMode === "range" && (
                      <div>
                        <label className="ofm-field-label">
                          CTO End Date <span style={{ color: "var(--danger)" }}>*</span>
                        </label>
                        <input
                          type="date"
                          className="ofm-input"
                          min={formData.start_date ? format(formData.start_date, "yyyy-MM-dd") : undefined}
                          value={formData.end_date ? format(formData.end_date, "yyyy-MM-dd") : ""}
                          onChange={(e) => {
                            if (!e.target.value) {
                              setFormData(f => ({ ...f, end_date: null }));
                              return;
                            }
                            const [y, m, d] = e.target.value.split("-").map(Number);
                            setFormData(f => ({ ...f, end_date: new Date(y, m - 1, d, 12, 0, 0) }));
                          }}
                          required
                        />
                      </div>
                    )}
                  </div>

                  {/* Right: Additional Notes / Remarks */}
                  <div>
                    <label className="ofm-field-label">
                      Additional Notes / Remarks <span style={{ color: "#94a3b8", fontWeight: 500, textTransform: "none" }}>(Optional)</span>
                    </label>
                    <input
                      type="text"
                      className="ofm-input"
                      value={formData.reason}
                      onChange={e => setFormData(f => ({ ...f, reason: e.target.value }))}
                      placeholder="Enter any additional remarks or schedule notes..."
                    />
                  </div>
                </div>
              </div>

            </form>
          </div>

          {/* Footer */}
          <div style={{ padding: "0.75rem 1.5rem", borderTop: "1px solid #e2e8f0", display: "flex", alignItems: "center", justifyContent: "space-between", background: "#ffffff", flexShrink: 0 }}>
            <button
              type="button"
              onClick={() => setShowModal(false)}
              disabled={submitting}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.35rem",
                background: "transparent",
                border: "none",
                color: "#475569",
                fontSize: "0.84rem",
                fontWeight: 600,
                cursor: "pointer",
                padding: "0.45rem 0.75rem",
                borderRadius: "0.5rem",
              }}
            >
              ✕ Cancel
            </button>
            <button
              type="submit"
              form="add-record-form"
              disabled={submitting || !isFormValid}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.5rem",
                background: "linear-gradient(135deg, #2563eb 0%, #1e40af 100%)",
                color: "#ffffff",
                border: "none",
                borderRadius: "9999px",
                padding: "0.58rem 1.4rem",
                fontSize: "0.84rem",
                fontWeight: 700,
                cursor: submitting || !isFormValid ? "not-allowed" : "pointer",
                opacity: submitting || !isFormValid ? 0.6 : 1,
                boxShadow: "0 4px 12px rgba(37, 99, 235, 0.25)",
              }}
            >
              {submitting ? "Saving…" : editingId ? "Save Changes →" : "Save Offset Request →"}
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── View Offset Details Modal (Official Form Table View + Print & Edit) ── */}
      <Dialog open={!!selectedRecord} onOpenChange={(open) => !open && setSelectedRecord(null)}>
        <DialogContent className="sm:max-w-[620px] p-0 overflow-hidden">
          {selectedRecord && (() => {
            const offsetInfo = parseOffsetDetails(selectedRecord);
            const earned = parseNumericHours(offsetInfo?.hours_rendered, 8);
            const used = calcUsedHoursForRecord(selectedRecord, offsetInfo);
            return (
              <>
                <div style={{ padding: "1rem 1.35rem", borderBottom: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "space-between", background: "var(--bg-card)" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                    <div style={{
                      width: "36px",
                      height: "36px",
                      borderRadius: "10px",
                      background: "rgba(245,158,11,0.14)",
                      color: "#d97706",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}>
                      <FiClock size={18} />
                    </div>
                    <div>
                      <DialogTitle style={{ fontSize: "1.05rem", fontWeight: 800, color: "var(--text-primary)", margin: 0 }}>
                        Compensatory Time Off (Offset) Form
                      </DialogTitle>
                      <p style={{ fontSize: "0.75rem", color: "var(--text-muted)", margin: "0.1rem 0 0" }}>
                        {selectedRecord.officer_name}
                      </p>
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", marginRight: "1.75rem" }}>
                    <Badge variant="success">{Math.max(0, earned - used)}h Left</Badge>
                    <Badge variant="warning">Offset</Badge>
                  </div>
                </div>

                <div style={{ padding: "1.25rem 1.35rem", display: "flex", flexDirection: "column", gap: "1.1rem", background: "var(--bg-body)" }}>
                  {/* Employee Information Table */}
                  <div style={{ background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: "10px", overflow: "hidden" }}>
                    {[
                      { label: "Name of Employee:", value: selectedRecord.officer_name },
                      { label: "Office/Department:", value: offsetInfo?.office_department || "ICT - Division" },
                      { label: "Designation:", value: offsetInfo?.designation || "ICT Staff" },
                    ].map((row, idx, arr) => (
                      <div
                        key={row.label}
                        style={{
                          display: "grid",
                          gridTemplateColumns: "45% 55%",
                          borderBottom: idx < arr.length - 1 ? "1px solid var(--border)" : "none",
                          fontSize: "0.86rem",
                        }}
                      >
                        <div style={{ padding: "0.6rem 0.85rem", fontWeight: 700, color: "var(--text-secondary)", background: "var(--bg-elevated)", borderRight: "1px solid var(--border)" }}>
                          {row.label}
                        </div>
                        <div style={{ padding: "0.6rem 0.85rem", fontWeight: 700, color: "var(--text-primary)" }}>
                          {row.value}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Details of Request Table */}
                  <div>
                    <div style={{ fontSize: "0.76rem", fontWeight: 800, color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "0.45rem" }}>
                      Details of Request
                    </div>
                    <div style={{ background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: "10px", overflow: "hidden" }}>
                      {[
                        { label: "Date of Activity Rendered:", value: offsetInfo?.activity_date || "—" },
                        { label: "Purpose of Activity:", value: offsetInfo?.activity_purpose || "—" },
                        { label: "Place of Assignment:", value: offsetInfo?.place_of_assignment || "—" },
                        { label: "Total Hours Rendered:", value: `${offsetInfo?.hours_rendered || "8 hours"} (${used}h CTO Used)` },
                        { label: "Date(s) to Use the Compensatory Time Off:", value: fmtRange(selectedRecord.start_date, selectedRecord.end_date) },
                        ...(offsetInfo?.notes ? [{ label: "Additional Notes:", value: offsetInfo.notes }] : []),
                      ].map((row, idx, arr) => (
                        <div
                          key={row.label}
                          style={{
                            display: "grid",
                            gridTemplateColumns: "45% 55%",
                            borderBottom: idx < arr.length - 1 ? "1px solid var(--border)" : "none",
                            fontSize: "0.86rem",
                          }}
                        >
                          <div style={{ padding: "0.6rem 0.85rem", fontWeight: 700, color: "var(--text-secondary)", background: "var(--bg-elevated)", borderRight: "1px solid var(--border)" }}>
                            {row.label}
                          </div>
                          <div style={{ padding: "0.6rem 0.85rem", fontWeight: 700, color: "var(--text-primary)" }}>
                            {row.value}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div style={{ padding: "0.85rem 1.35rem", borderTop: "1px solid var(--border)", display: "flex", justifyContent: "space-between", alignItems: "center", background: "var(--bg-card)" }}>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ color: "var(--danger)" }}
                    onClick={() => handleDelete(selectedRecord.id)}
                  >
                    <FiTrash2 size={14} /> Delete
                  </button>
                  <div style={{ display: "flex", gap: "0.5rem" }}>
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() => handlePrintOffset(selectedRecord)}
                    >
                      <FiPrinter size={14} /> Print Form
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() => openEditModal(selectedRecord)}
                    >
                      <FiEdit2 size={14} /> Edit
                    </button>
                    <button type="button" className="btn btn-primary" onClick={() => setSelectedRecord(null)}>
                      Close
                    </button>
                  </div>
                </div>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  );
}
