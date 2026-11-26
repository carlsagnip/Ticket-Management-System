import { useState, useEffect, useCallback, useRef } from "react";
import { supabase } from "../supabaseClient";
import { useConfirm } from "./ConfirmProvider";
import { useToast } from "./ui/use-toast";
import { format, formatDistanceToNow, isPast, isToday, isFuture } from "date-fns";
import {
  FiPlus,
  FiCalendar,
  FiUser,
  FiCheckSquare,
  FiTrash2,
  FiX,
  FiEdit2,
  FiPlusCircle,
  FiCheck,
  FiSearch,
  FiClock,
  FiRefreshCw,
  FiMapPin,
  FiTag,
  FiFileText,
  FiChevronUp,
} from "react-icons/fi";

const EMPTY_EVENT = {
  title: "",
  person_in_charge: [],
  startDate: "",
  startTime: "",
  endDate: "",
  endTime: "",
  isMultiDay: false,
  location: "",
  event_type: "",
  notes: "",
  checklist: [],
};

const EVENT_TYPES = [
  "Press Conference",
  "Meeting",
  "Technical Support",
  "Training",
  "Seminar",
  "Barangay Activity",
  "City Event",
  "Other",
];

// Parse person_in_charge — handles both old string and new JSON array
const parseOfficers = (val) => {
  if (!val) return [];
  if (Array.isArray(val)) return val;
  try {
    const p = JSON.parse(val);
    return Array.isArray(p) ? p : [val];
  } catch {
    return val ? [val] : [];
  }
};

const displayOfficers = (val) => parseOfficers(val).join(", ") || "—";

// Countdown hook
function useCountdown(targetDate) {
  const [timeLeft, setTimeLeft] = useState("");
  useEffect(() => {
    const calc = () => {
      const diff = new Date(targetDate) - new Date();
      if (diff <= 0) {
        setTimeLeft("Ongoing / Past");
        return;
      }
      const d = Math.floor(diff / 86400000);
      const h = Math.floor((diff % 86400000) / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      setTimeLeft(
        d > 0 ? `${d}d ${h}h ${m}m` : h > 0 ? `${h}h ${m}m` : `${m}m`,
      );
    };
    calc();
    const t = setInterval(calc, 30000);
    return () => clearInterval(t);
  }, [targetDate]);
  return timeLeft;
}

// Returns the "effective end" date for completed/countdown logic
const eventEndDate = (evt) =>
  evt.event_end_date ? new Date(evt.event_end_date) : new Date(evt.event_date);

const getEventStatus = (evt) => {
  const end = eventEndDate(evt);
  const start = new Date(evt.event_date);
  const now = new Date();

  if (isPast(end)) {
    return "completed";
  }

  if (isToday(start) || isToday(end) || (now >= start && now <= end)) {
    return "today";
  }

  const diffMs = start - now;
  const diffHours = diffMs / (1000 * 60 * 60);

  if (diffHours > 0 && diffHours <= 24) {
    return "urgent";
  }
  if (diffHours > 0 && diffHours <= 48) {
    return "near";
  }

  return "upcoming";
};

const getEventCardStyle = (evt, isSelected) => {
  const status = getEventStatus(evt);
  if (status === "completed") {
    return {
      bg: "#ecfdf5",
      borderColor: isSelected ? "#2563eb" : "#a7f3d0",
    };
  }

  const start = new Date(evt.event_date);
  const now = new Date();
  const diffMs = start - now;
  const diffHours = diffMs / (1000 * 60 * 60);

  if (status === "today" || status === "urgent" || status === "near") {
    return {
      bg: "#fee2e2",
      borderColor: isSelected ? "#2563eb" : "#fca5a5",
    };
  }

  if (diffHours > 48 && diffHours <= 120) {
    return {
      bg: "#fef9c3",
      borderColor: isSelected ? "#2563eb" : "#fde047",
    };
  }

  return {
    bg: "#eff6ff",
    borderColor: isSelected ? "#2563eb" : "#bfdbfe",
  };
};

function CountdownBadge({ evt }) {
  const end = eventEndDate(evt);
  const t = useCountdown(end);
  const status = getEventStatus(evt);

  let color = "#1e40af";
  let icon = <FiClock size={10} />;
  let text = t;

  if (status === "completed") {
    color = "#166534";
    icon = <FiCheck size={10} />;
    text = "Completed";
  } else if (status === "today") {
    color = "#92400e";
    const isOngoing = new Date() >= new Date(evt.event_date);
    text = isOngoing ? "Ongoing" : `Today: ${t}`;
  } else {
    const start = new Date(evt.event_date);
    const now = new Date();
    const diffMs = start - now;
    const diffHours = diffMs / (1000 * 60 * 60);

    if (diffHours > 0 && diffHours <= 48) {
      color = "#9f1239";
      text = `Soon: ${t}`;
    } else if (diffHours > 48 && diffHours <= 120) {
      color = "#854d0e";
      text = t;
    } else {
      color = "#1e40af";
      text = t;
    }
  }

  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "3px",
        padding: "1px 7px",
        borderRadius: "999px",
        fontSize: "0.68rem",
        fontWeight: 700,
        background: "#ffffff",
        color: color,
        border: `1px solid ${color}25`,
        whiteSpace: "nowrap",
      }}
    >
      {icon} {text}
    </span>
  );
}

export default function IctEvents() {
  const { confirm } = useConfirm();
  const { toast } = useToast();
  const [events, setEvents] = useState([]);
  const [officers, setOfficers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [formData, setFormData] = useState(EMPTY_EVENT);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [newItemText, setNewItemText] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [selected, setSelected] = useState(null);
  const [tab, setTab] = useState("all");
  const [search, setSearch] = useState("");
  const [officerSearch, setOfficerSearch] = useState("");
  const [showOfficerDD, setShowOfficerDD] = useState(false);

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
      if (!isScrolledRef.current && top > 50) {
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

  const fetchEvents = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from("ict_events")
        .select("*")
        .order("event_date");
      if (error) throw error;
      setEvents(data || []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchEvents();
    supabase
      .from("officers")
      .select("*")
      .eq("is_active", true)
      .order("name")
      .then(({ data }) => setOfficers(data || []));
    const ch = supabase
      .channel("ict_events_rt")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "ict_events" },
        fetchEvents,
      )
      .subscribe();
    return () => supabase.removeChannel(ch);
  }, [fetchEvents]);

  // Keep selected in sync with events
  useEffect(() => {
    if (selected) {
      setSelected(events.find((e) => e.id === selected.id) || null);
    }
  }, [events]);

  const openModal = (evt = null) => {
    let sd = "",
      st = "",
      ed = "",
      et = "",
      multi = false;
    if (evt) {
      if (evt.event_date) {
        const d = new Date(evt.event_date);
        sd = format(d, "yyyy-MM-dd");
        st = format(d, "HH:mm");
      }
      if (evt.event_end_date) {
        const d = new Date(evt.event_end_date);
        ed = format(d, "yyyy-MM-dd");
        et = format(d, "HH:mm");
        if (ed !== sd) multi = true;
      }
    } else {
      sd = format(new Date(), "yyyy-MM-dd");
      st = "08:00";
      ed = sd;
    }

    setFormData(
      evt
        ? {
            title: evt.title,
            person_in_charge: parseOfficers(evt.person_in_charge),
            startDate: sd,
            startTime: st,
            endDate: ed,
            endTime: et,
            isMultiDay: multi,
            location: evt.location || "",
            event_type: evt.event_type || "",
            notes: evt.notes || "",
            checklist: evt.checklist || [],
          }
        : { ...EMPTY_EVENT, startDate: sd, startTime: st, endDate: sd },
    );
    setEditingId(evt?.id || null);
    setOfficerSearch("");
    setShowOfficerDD(false);
    setNewItemText("");
    setError("");
    setShowModal(true);
  };

  const closeModal = () => {
    setShowModal(false);
    setFormData(EMPTY_EVENT);
    setEditingId(null);
    setShowOfficerDD(false);
    setOfficerSearch("");
  };

  const addItem = () => {
    if (!newItemText.trim()) return;
    setFormData((p) => ({
      ...p,
      checklist: [
        ...p.checklist,
        { id: Date.now().toString(), text: newItemText.trim(), checked: false },
      ],
    }));
    setNewItemText("");
  };

  const toggleItem = (id) =>
    setFormData((p) => ({
      ...p,
      checklist: p.checklist.map((i) =>
        i.id === id ? { ...i, checked: !i.checked } : i,
      ),
    }));

  const removeItem = (id) =>
    setFormData((p) => ({
      ...p,
      checklist: p.checklist.filter((i) => i.id !== id),
    }));

  const toggleInDb = async (evtId, itemId) => {
    const evt = events.find((e) => e.id === evtId);
    if (!evt) return;
    const item = evt.checklist.find((i) => i.id === itemId);
    const updated = evt.checklist.map((i) =>
      i.id === itemId ? { ...i, checked: !i.checked } : i,
    );
    setEvents((prev) =>
      prev.map((e) => (e.id === evtId ? { ...e, checklist: updated } : e)),
    );
    try {
      const { error } = await supabase
        .from("ict_events")
        .update({ checklist: updated })
        .eq("id", evtId);
      if (error) throw error;
      toast({
        title: "Checklist Updated",
        description: `"${item?.text || "Item"}" has been ${!item?.checked ? "checked" : "unchecked"}.`,
        variant: "success",
      });
    } catch (err) {
      console.error("Error updating checklist:", err);
      toast({
        title: "Error",
        description: "Failed to update checklist item.",
        variant: "destructive",
      });
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const officersList = Array.isArray(formData.person_in_charge)
      ? formData.person_in_charge
      : [];
    if (!formData.title || officersList.length === 0 || !formData.startDate)
      return setError("Fill in all required fields.");

    const evDateStr = `${formData.startDate}T${formData.startTime || "00:00"}`;
    const evDate = new Date(evDateStr);
    let evEndDate = null;

    if (formData.isMultiDay || formData.endTime) {
      const eDate =
        formData.isMultiDay && formData.endDate
          ? formData.endDate
          : formData.startDate;
      const eTime = formData.endTime || "23:59";
      evEndDate = new Date(`${eDate}T${eTime}`);
      if (evEndDate < evDate) {
        return setError("End date/time cannot be before start date/time.");
      }
    }

    setSubmitting(true);
    setError("");
    try {
      const payload = {
        title: formData.title,
        person_in_charge: JSON.stringify(officersList),
        event_date: evDate.toISOString(),
        event_end_date: evEndDate ? evEndDate.toISOString() : null,
        location: formData.location || null,
        event_type: formData.event_type || null,
        notes: formData.notes || null,
        checklist: formData.checklist,
      };
      if (editingId) {
        const { error } = await supabase
          .from("ict_events")
          .update(payload)
          .eq("id", editingId);
        if (error) throw error;
        toast({
          title: "Event Updated",
          description: `Event "${formData.title}" has been updated successfully.`,
          variant: "success",
        });
      } else {
        const { error } = await supabase.from("ict_events").insert([payload]);
        if (error) throw error;
        toast({
          title: "Event Created",
          description: `Event "${formData.title}" has been created successfully.`,
          variant: "success",
        });
      }
      closeModal();
      fetchEvents();
    } catch (err) {
      setError("Failed to save. Try again.");
      toast({
        title: "Error",
        description: err.message || "Failed to save event. Try again.",
        variant: "destructive",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id) => {
    const isConfirmed = await confirm({
      title: "Delete Event",
      message: "Delete this event?",
      isDestructive: true,
    });
    if (!isConfirmed) return;
    try {
      const { error } = await supabase.from("ict_events").delete().eq("id", id);
      if (error) throw error;
      toast({
        title: "Event Deleted",
        description: "Event has been deleted successfully.",
        variant: "success",
      });
      if (selected?.id === id) setSelected(null);
      fetchEvents();
    } catch (err) {
      console.error("Error deleting event:", err);
      toast({
        title: "Error",
        description: "Failed to delete event.",
        variant: "destructive",
      });
    }
  };

  // Stats — use end date if available for completed logic
  const upcoming = events.filter(
    (e) => isFuture(new Date(e.event_date)) && !isPast(eventEndDate(e)),
  );
  const pastEvents = events.filter((e) => isPast(eventEndDate(e)));
  const today = events.filter(
    (e) =>
      !isPast(eventEndDate(e)) &&
      (isToday(new Date(e.event_date)) ||
        (e.event_end_date && isToday(new Date(e.event_end_date)))),
  );
  const completed = pastEvents;
  const activeCount = events.filter((e) => !isPast(eventEndDate(e))).length;

  // Filtered list
  const filtered = events.filter((e) => {
    const isCompleted = isPast(eventEndDate(e));
    const isEvtToday =
      !isCompleted &&
      (isToday(new Date(e.event_date)) ||
        (e.event_end_date && isToday(new Date(e.event_end_date))));
    const matchTab =
      tab === "all"
        ? !isCompleted
        : tab === "upcoming"
          ? isFuture(new Date(e.event_date)) && !isCompleted
          : tab === "today"
            ? isEvtToday
            : isCompleted;
    const officersStr = displayOfficers(e.person_in_charge).toLowerCase();
    const matchSearch =
      !search ||
      e.title.toLowerCase().includes(search.toLowerCase()) ||
      officersStr.includes(search.toLowerCase()) ||
      (e.location || "").toLowerCase().includes(search.toLowerCase());
    return matchTab && matchSearch;
  });

  const CARD = {
    background: "white",
    borderRadius: "10px",
    border: "1px solid #e2e8f0",
    boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
  };
  const INPUT_STYLE = {
    width: "100%",
    padding: "7px 11px",
    border: "1px solid #e2e8f0",
    borderRadius: "8px",
    fontSize: "0.85rem",
    outline: "none",
    fontFamily: "inherit",
  };

  const renderDetailContent = (evt) => (
    <>
      <div
        style={{
          padding: "12px 16px",
          borderBottom: "1px solid #e2e8f0",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          background: "#f8fafc",
          flexShrink: 0,
        }}
      >
        <span style={{ fontWeight: 800, fontSize: "0.9rem", color: "#0f172a" }}>
          Event Details
        </span>
        <button
          onClick={() => setSelected(null)}
          style={{
            background: "#f1f5f9",
            border: "none",
            borderRadius: "50%",
            width: "28px",
            height: "28px",
            cursor: "pointer",
            color: "#64748b",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <FiX size={15} />
        </button>
      </div>
      <div style={{ padding: "14px 16px", overflowY: "auto", flex: 1 }}>
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: "8px",
            marginBottom: "6px",
            flexWrap: "wrap",
          }}
        >
          <h3
            style={{
              margin: 0,
              fontSize: "1rem",
              fontWeight: 800,
              color: "#0f172a",
              flex: 1,
            }}
          >
            {evt.title}
          </h3>
          <CountdownBadge evt={evt} />
        </div>
        {evt.event_type && (
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
              padding: "2px 8px",
              background: "#f1f5f9",
              color: "#475569",
              borderRadius: "999px",
              fontSize: "0.7rem",
              fontWeight: 700,
              marginBottom: "10px",
            }}
          >
            <FiTag size={10} /> {evt.event_type}
          </span>
        )}
        <div
          style={{
            marginTop: "8px",
            display: "flex",
            flexDirection: "column",
            gap: "8px",
          }}
        >
          <div
            style={{
              display: "flex",
              gap: "8px",
              alignItems: "flex-start",
              fontSize: "0.8rem",
              color: "#475569",
            }}
          >
            <FiCalendar
              size={13}
              color="#2563eb"
              style={{ marginTop: "2px", flexShrink: 0 }}
            />
            <div>
              <div style={{ fontWeight: 700, fontSize: "0.72rem", textTransform: "uppercase", color: "#64748b" }}>
                {evt.event_end_date ? "Date Range" : "Date"}
              </div>
              <div style={{ fontWeight: 600, color: "#0f172a" }}>
                {format(new Date(evt.event_date), "EEE, MMM d, yyyy h:mm a")}
              </div>
              {evt.event_end_date && (
                <div style={{ color: "#64748b", fontSize: "0.75rem" }}>
                  to{" "}
                  {format(
                    new Date(evt.event_end_date),
                    "EEE, MMM d, yyyy h:mm a",
                  )}
                </div>
              )}
            </div>
          </div>
          {evt.location && (
            <div
              style={{
                display: "flex",
                gap: "8px",
                alignItems: "center",
                fontSize: "0.8rem",
                color: "#475569",
              }}
            >
              <FiMapPin size={13} color="#2563eb" />
              <div>
                <div style={{ fontWeight: 700, fontSize: "0.72rem", textTransform: "uppercase", color: "#64748b" }}>
                  Location
                </div>
                <div style={{ fontWeight: 600, color: "#0f172a" }}>{evt.location}</div>
              </div>
            </div>
          )}
          <div
            style={{
              display: "flex",
              gap: "8px",
              alignItems: "flex-start",
              fontSize: "0.8rem",
              color: "#475569",
            }}
          >
            <FiUser
              size={13}
              color="#2563eb"
              style={{ marginTop: "2px", flexShrink: 0 }}
            />
            <div>
              <div
                style={{
                  fontWeight: 700,
                  fontSize: "0.72rem",
                  textTransform: "uppercase",
                  color: "#64748b",
                  marginBottom: "3px",
                }}
              >
                Officers In Charge
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "4px" }}>
                {parseOfficers(evt.person_in_charge).map((name, i) => (
                  <span
                    key={i}
                    style={{
                      padding: "1px 7px",
                      background: "#eff6ff",
                      color: "#2563eb",
                      borderRadius: "999px",
                      fontSize: "0.72rem",
                      fontWeight: 700,
                    }}
                  >
                    {name}
                  </span>
                ))}
              </div>
            </div>
          </div>
          {!isPast(eventEndDate(evt)) && (
            <div
              style={{
                display: "flex",
                gap: "8px",
                alignItems: "center",
                fontSize: "0.8rem",
                color: "#475569",
              }}
            >
              <FiClock
                size={13}
                color={
                  getEventStatus(evt) === "urgent"
                    ? "#ef4444"
                    : getEventStatus(evt) === "near"
                      ? "#f97316"
                      : getEventStatus(evt) === "today"
                        ? "#f59e0b"
                        : "#3b82f6"
                }
              />
              <div>
                <div style={{ fontWeight: 700, fontSize: "0.72rem", textTransform: "uppercase", color: "#64748b" }}>
                  Time Until {evt.event_end_date ? "End" : "Event"}
                </div>
                <div style={{ fontWeight: 600, color: "#0f172a" }}>
                  {formatDistanceToNow(eventEndDate(evt), { addSuffix: true })}
                </div>
              </div>
            </div>
          )}
          {evt.notes && (
            <div
              style={{
                display: "flex",
                gap: "8px",
                alignItems: "flex-start",
                fontSize: "0.8rem",
                color: "#475569",
              }}
            >
              <FiFileText
                size={13}
                color="#2563eb"
                style={{ marginTop: "2px", flexShrink: 0 }}
              />
              <div>
                <div style={{ fontWeight: 700, fontSize: "0.72rem", textTransform: "uppercase", color: "#64748b" }}>
                  Notes
                </div>
                <div style={{ whiteSpace: "pre-wrap", lineHeight: "1.45" }}>
                  {evt.notes}
                </div>
              </div>
            </div>
          )}
        </div>

        <div
          style={{
            marginTop: "14px",
            paddingTop: "12px",
            borderTop: "1px solid #f1f5f9",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "6px",
              marginBottom: "8px",
              fontWeight: 800,
              fontSize: "0.78rem",
              color: "#0f172a",
              textTransform: "uppercase",
              letterSpacing: "0.03em",
            }}
          >
            <FiCheckSquare size={13} color="#2563eb" /> Requirements Checklist
          </div>

          {!evt.checklist || evt.checklist.length === 0 ? (
            <p
              style={{
                fontSize: "0.78rem",
                color: "#94a3b8",
                fontStyle: "italic",
                margin: 0,
              }}
            >
              No items added.
            </p>
          ) : (
            <ul
              style={{
                listStyle: "none",
                padding: 0,
                margin: 0,
                display: "flex",
                flexDirection: "column",
                gap: "6px",
              }}
            >
              {evt.checklist.map((item) => (
                <li
                  key={item.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    fontSize: "0.82rem",
                    cursor: "pointer",
                    padding: "4px 6px",
                    borderRadius: "6px",
                    background: item.checked ? "#f8fafc" : "transparent",
                  }}
                  onClick={() => toggleInDb(evt.id, item.id)}
                >
                  <div
                    style={{
                      width: "16px",
                      height: "16px",
                      borderRadius: "4px",
                      border: "2px solid",
                      borderColor: item.checked ? "#10b981" : "#cbd5e1",
                      background: item.checked ? "#10b981" : "transparent",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                      transition: "all 0.15s",
                    }}
                  >
                    {item.checked && <FiCheck size={10} color="white" />}
                  </div>
                  <span
                    style={{
                      textDecoration: item.checked ? "line-through" : "none",
                      color: item.checked ? "#94a3b8" : "#334155",
                      fontWeight: 500,
                    }}
                  >
                    {item.text}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <div
        style={{
          padding: "10px 16px",
          borderTop: "1px solid #e2e8f0",
          display: "flex",
          gap: "8px",
          flexShrink: 0,
          background: "#ffffff",
        }}
      >
        <button
          onClick={() => openModal(evt)}
          className="btn btn-ghost"
          style={{ flex: 1, height: "34px", fontSize: "0.78rem" }}
        >
          <FiEdit2 size={13} /> Edit
        </button>
        <button
          onClick={() => handleDelete(evt.id)}
          style={{
            flex: 1,
            height: "34px",
            border: "none",
            borderRadius: "8px",
            background: "#fee2e2",
            color: "#dc2626",
            fontWeight: 700,
            cursor: "pointer",
            fontSize: "0.78rem",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "5px",
          }}
        >
          <FiTrash2 size={13} /> Delete
        </button>
      </div>
    </>
  );

  return (
    <div
      style={{
        display: "flex",
        gap: "16px",
        height: "100%",
        minHeight: 0,
        position: "relative",
      }}
    >
      <style>{`
        .ict-stats-row {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 0.65rem;
          margin-bottom: 0.55rem;
        }
        .ict-stat-tile {
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 0.75rem;
          padding: 0.65rem 0.85rem;
          box-shadow: 0 1px 2px rgba(15, 23, 42, 0.03);
          cursor: pointer;
          transition: all 0.15s ease;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
        }
        .ict-stat-tile:hover {
          border-color: #93c5fd;
        }
        .ict-stat-tile.active {
          border-color: #2563eb;
          box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.12);
        }
        .ict-stat-label {
          font-size: 0.65rem;
          font-weight: 700;
          color: #64748b;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          line-height: 1.2;
          margin-bottom: 0.2rem;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .ict-stat-value {
          font-size: 1.45rem;
          font-weight: 800;
          line-height: 1.1;
          font-variant-numeric: tabular-nums;
        }
        .ict-desktop-detail {
          width: 330px;
          flex-shrink: 0;
          display: flex;
          flex-direction: column;
          overflow: hidden;
          align-self: flex-start;
          position: sticky;
          top: 0;
          max-height: 100%;
        }
        .ict-mobile-detail-sheet {
          display: none;
        }
        .ict-modal-overlay {
          position: fixed;
          inset: 0;
          background: rgba(15, 23, 42, 0.55);
          backdrop-filter: blur(4px);
          z-index: 200;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 16px;
        }
        .ict-modal-dialog {
          background: white;
          border-radius: 16px;
          width: 100%;
          max-width: 540px;
          max-height: 90dvh;
          display: flex;
          flex-direction: column;
          box-shadow: 0 25px 50px rgba(0,0,0,0.2);
          overflow: hidden;
        }
        @media (max-width: 820px) {
          .ict-desktop-detail {
            display: none !important;
          }
          .ict-mobile-detail-sheet {
            display: flex;
            flex-direction: column;
            position: fixed;
            inset: 0;
            z-index: 180;
            background: white;
            animation: slideUp 0.24s cubic-bezier(0.16, 1, 0.3, 1);
          }
          /* Full-screen / ultra-compact 4-column stat strip on mobile */
          .ict-stats-row {
            grid-template-columns: repeat(4, 1fr) !important;
            gap: 0.35rem !important;
            margin-bottom: 0.45rem !important;
          }
          .ict-stat-tile {
            padding: 0.42rem 0.5rem !important;
            border-radius: 0.65rem !important;
            text-align: center;
            align-items: center;
          }
          .ict-stat-label {
            font-size: 0.55rem !important;
            letter-spacing: 0.02em !important;
            margin-bottom: 0.1rem !important;
          }
          .ict-stat-value {
            font-size: 1.1rem !important;
          }
          /* Full-screen modal on mobile */
          .ict-modal-overlay {
            padding: 0 !important;
          }
          .ict-modal-dialog {
            max-width: 100% !important;
            height: 100dvh !important;
            max-height: 100dvh !important;
            border-radius: 0 !important;
          }
        }
      `}</style>

      {/* LEFT / MAIN PANEL */}
      <div
        style={{
          flex: 1,
          minWidth: 0,
          display: "flex",
          flexDirection: "column",
          height: "100%",
          minHeight: 0,
        }}
      >
        {/* Scroll-Collapsible 4-Column Compact Stats Strip */}
        <div ref={topCollapsibleRef} className="pt-collapsible-top">
          <div className="ict-stats-row">
            {[
              {
                key: "all",
                label: "Total",
                fullLabel: "Total Events",
                value: events.length,
                color: "#2563eb",
              },
              {
                key: "upcoming",
                label: "Upcoming",
                fullLabel: "Upcoming",
                value: upcoming.length,
                color: "#7c3aed",
              },
              {
                key: "today",
                label: "Today",
                fullLabel: "Today",
                value: today.length,
                color: "#d97706",
              },
              {
                key: "past",
                label: "Done",
                fullLabel: "Completed",
                value: completed.length,
                color: "#059669",
              },
            ].map((s) => (
              <div
                key={s.key}
                className={`ict-stat-tile ${tab === s.key ? "active" : ""}`}
                onClick={() => setTab(s.key)}
              >
                <div className="ict-stat-label">{s.label}</div>
                <div className="ict-stat-value" style={{ color: s.color }}>
                  {s.value}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Compressed Sticky Bar when Scrolled */}
        <div ref={compressedBarRef} className="pt-compressed-bar">
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "0.5rem",
              paddingBottom: "0.3rem",
              borderBottom: "1px solid var(--border)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
              <span style={{ fontSize: "0.76rem", fontWeight: 800, color: "#0f172a" }}>
                ICT Events
              </span>
              <span
                style={{
                  fontSize: "0.66rem",
                  fontWeight: 800,
                  padding: "0.06rem 0.45rem",
                  borderRadius: "9999px",
                  background: "#eff6ff",
                  color: "#2563eb",
                  border: "1px solid #bfdbfe",
                }}
              >
                {filtered.length}
              </span>
            </div>
            <button
              type="button"
              onClick={scrollToTop}
              style={{
                height: "25px",
                padding: "0 0.5rem",
                borderRadius: "0.45rem",
                border: "1px solid var(--border)",
                background: "white",
                color: "#475569",
                fontSize: "0.68rem",
                fontWeight: 700,
                display: "inline-flex",
                alignItems: "center",
                gap: "0.2rem",
                cursor: "pointer",
              }}
            >
              <FiChevronUp size={12} /> Top
            </button>
          </div>
        </div>

        {/* Compact Toolbar Row 1: Search + Add + Refresh */}
        <div
          style={{
            display: "flex",
            gap: "6px",
            alignItems: "center",
            marginBottom: "0.4rem",
            flexShrink: 0,
          }}
        >
          <div style={{ position: "relative", flex: 1, minWidth: 0 }}>
            <FiSearch
              size={13}
              style={{
                position: "absolute",
                left: "10px",
                top: "50%",
                transform: "translateY(-50%)",
                color: "#94a3b8",
              }}
            />
            <input
              placeholder="Search events, officers, location..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{
                ...INPUT_STYLE,
                height: "34px",
                paddingLeft: "30px",
                paddingRight: search ? "26px" : "10px",
                fontSize: "0.8rem",
                borderRadius: "0.6rem",
              }}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                style={{
                  position: "absolute",
                  right: "6px",
                  top: "50%",
                  transform: "translateY(-50%)",
                  background: "none",
                  border: "none",
                  color: "#94a3b8",
                  cursor: "pointer",
                  display: "flex",
                  padding: "2px",
                }}
              >
                <FiX size={13} />
              </button>
            )}
          </div>

          <button
            className="btn btn-primary"
            onClick={() => openModal()}
            style={{
              height: "34px",
              padding: "0 0.75rem",
              fontSize: "0.78rem",
              borderRadius: "0.6rem",
              display: "flex",
              alignItems: "center",
              gap: "4px",
              flexShrink: 0,
            }}
          >
            <FiPlus size={14} /> Add Event
          </button>

          <button
            onClick={fetchEvents}
            title="Refresh events"
            style={{
              height: "34px",
              width: "34px",
              border: "1px solid #e2e8f0",
              borderRadius: "0.6rem",
              background: "white",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <FiRefreshCw size={13} color="#64748b" />
          </button>
        </div>

        {/* Compact Toolbar Row 2: Segmented Status Tabs */}
        <div style={{ marginBottom: "0.45rem", flexShrink: 0, display: "flex" }}>
          <div className="pt-segmented-bar" style={{ width: "100%" }}>
            {[
              { key: "all", label: "Active", count: activeCount },
              { key: "upcoming", label: "Upcoming", count: upcoming.length },
              { key: "today", label: "Today", count: today.length },
              { key: "past", label: "Completed", count: completed.length },
            ].map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={`pt-segmented-tab ${tab === t.key ? "active" : ""}`}
                style={{ flex: 1, justifyContent: "center" }}
              >
                <span>{t.label}</span>
                <span className="pt-segmented-count">{t.count}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Scrollable Event List */}
        <div
          ref={listScrollRef}
          onScroll={handleListScroll}
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: "auto",
            display: "flex",
            flexDirection: "column",
            gap: "7px",
            paddingBottom: "0.5rem",
          }}
        >
          {loading ? (
            [1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="skeleton-shimmer"
                style={{
                  background: "white",
                  borderRadius: "10px",
                  border: "1px solid var(--border)",
                  height: "72px",
                  padding: "12px",
                  flexShrink: 0,
                }}
              />
            ))
          ) : filtered.length === 0 ? (
            <div
              style={{
                ...CARD,
                padding: "36px 20px",
                textAlign: "center",
                color: "#94a3b8",
              }}
            >
              <FiCalendar size={32} style={{ marginBottom: "8px" }} />
              <div style={{ fontWeight: 700, fontSize: "0.9rem" }}>
                No events found
              </div>
              <div style={{ fontSize: "0.78rem", marginTop: "2px" }}>
                Try a different filter or add a new event.
              </div>
            </div>
          ) : (
            filtered.map((evt) => {
              const isSelected = selected?.id === evt.id;
              const total = evt.checklist?.length || 0;
              const done = evt.checklist?.filter((i) => i.checked).length || 0;
              const { bg, borderColor } = getEventCardStyle(evt, isSelected);

              return (
                <div
                  key={evt.id}
                  onClick={() => setSelected(isSelected ? null : evt)}
                  style={{
                    ...CARD,
                    padding: "10px 12px",
                    cursor: "pointer",
                    transition: "all 0.15s",
                    background: bg,
                    borderColor: borderColor,
                    flexShrink: 0,
                    boxShadow: isSelected
                      ? "0 0 0 2px rgba(37,99,235,0.18), 0 1px 2px rgba(0,0,0,0.04)"
                      : CARD.boxShadow,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      gap: "8px",
                    }}
                  >
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "6px",
                          marginBottom: "4px",
                          flexWrap: "wrap",
                        }}
                      >
                        <span
                          style={{
                            fontWeight: 800,
                            fontSize: "0.88rem",
                            color: "#0f172a",
                            lineHeight: 1.25,
                          }}
                        >
                          {evt.title}
                        </span>
                        {evt.event_type && (
                          <span
                            style={{
                              padding: "1px 6px",
                              background: "rgba(255,255,255,0.75)",
                              color: "#475569",
                              borderRadius: "999px",
                              fontSize: "0.66rem",
                              fontWeight: 700,
                            }}
                          >
                            {evt.event_type}
                          </span>
                        )}
                        <CountdownBadge evt={evt} />
                      </div>
                      <div
                        style={{
                          display: "flex",
                          gap: "10px",
                          fontSize: "0.74rem",
                          color: "#475569",
                          flexWrap: "wrap",
                          fontWeight: 500,
                        }}
                      >
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "3px",
                          }}
                        >
                          <FiCalendar size={11} />
                          {format(new Date(evt.event_date), "MMM d, yyyy")}
                          {evt.event_end_date &&
                            ` – ${format(
                              new Date(evt.event_end_date),
                              new Date(evt.event_date).toDateString() ===
                                new Date(evt.event_end_date).toDateString()
                                ? "h:mm a"
                                : "MMM d, yyyy",
                            )}`}
                        </span>
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "3px",
                          }}
                        >
                          <FiUser size={11} />
                          {displayOfficers(evt.person_in_charge)}
                        </span>
                        {evt.location && (
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "3px",
                            }}
                          >
                            <FiMapPin size={11} />
                            {evt.location}
                          </span>
                        )}
                        {total > 0 && (
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "3px",
                            }}
                          >
                            <FiCheckSquare size={11} />
                            {done}/{total}
                          </span>
                        )}
                      </div>
                    </div>
                    <div
                      style={{
                        display: "flex",
                        gap: "2px",
                        flexShrink: 0,
                      }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        onClick={() => openModal(evt)}
                        title="Edit"
                        style={{
                          background: "none",
                          border: "none",
                          cursor: "pointer",
                          color: "#64748b",
                          padding: "4px",
                        }}
                      >
                        <FiEdit2 size={14} />
                      </button>
                      <button
                        onClick={() => handleDelete(evt.id)}
                        title="Delete"
                        style={{
                          background: "none",
                          border: "none",
                          cursor: "pointer",
                          color: "#ef4444",
                          padding: "4px",
                        }}
                      >
                        <FiTrash2 size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* DESKTOP RIGHT PANEL — Detail / Live Preview */}
      {selected && (
        <div className="ict-desktop-detail" style={{ ...CARD, padding: 0 }}>
          {renderDetailContent(selected)}
        </div>
      )}

      {/* MOBILE FULL-SCREEN DETAIL VIEW */}
      {selected && (
        <div className="ict-mobile-detail-sheet">
          {renderDetailContent(selected)}
        </div>
      )}

      {/* ADD / EDIT EVENT MODAL (Full-screen on mobile) */}
      {showModal && (
        <div className="ict-modal-overlay" onClick={closeModal}>
          <div
            className="ict-modal-dialog"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                padding: "14px 18px",
                borderBottom: "1px solid #e2e8f0",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexShrink: 0,
              }}
            >
              <h3 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 800 }}>
                {editingId ? "Edit Event" : "New Event"}
              </h3>
              <button
                onClick={closeModal}
                style={{
                  background: "#f1f5f9",
                  border: "none",
                  borderRadius: "50%",
                  width: "30px",
                  height: "30px",
                  cursor: "pointer",
                  color: "#64748b",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <FiX size={18} />
              </button>
            </div>
            <div style={{ padding: "16px 18px", overflowY: "auto", flex: 1 }}>
              {error && (
                <div
                  style={{
                    padding: "8px 12px",
                    background: "#fee2e2",
                    color: "#dc2626",
                    borderRadius: "8px",
                    marginBottom: "12px",
                    fontSize: "0.8rem",
                  }}
                >
                  {error}
                </div>
              )}
              <form
                id="evt-form"
                onSubmit={handleSubmit}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "12px",
                }}
              >
                <div>
                  <label
                    style={{
                      display: "block",
                      marginBottom: "4px",
                      fontWeight: 700,
                      fontSize: "0.78rem",
                    }}
                  >
                    Event Title *
                  </label>
                  <input
                    value={formData.title}
                    onChange={(e) =>
                      setFormData((p) => ({ ...p, title: e.target.value }))
                    }
                    placeholder="e.g., Mayor's Press Conference"
                    required
                    style={INPUT_STYLE}
                  />
                </div>
                <div
                  style={{
                    background: "#f8fafc",
                    padding: "10px 12px",
                    borderRadius: "8px",
                    border: "1px solid #e2e8f0",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      marginBottom: "8px",
                    }}
                  >
                    <label
                      style={{
                        fontWeight: 700,
                        fontSize: "0.78rem",
                        margin: 0,
                      }}
                    >
                      Event Schedule *
                    </label>
                    <label
                      style={{
                        fontSize: "0.75rem",
                        display: "flex",
                        alignItems: "center",
                        gap: "5px",
                        cursor: "pointer",
                        color: "#475569",
                        fontWeight: 600,
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={formData.isMultiDay}
                        onChange={(e) =>
                          setFormData((p) => ({
                            ...p,
                            isMultiDay: e.target.checked,
                            endDate: e.target.checked ? p.startDate : p.endDate,
                          }))
                        }
                        style={{ cursor: "pointer" }}
                      />
                      Multi-day event
                    </label>
                  </div>

                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: formData.isMultiDay
                        ? "1fr 1fr"
                        : "1fr",
                      gap: "8px",
                      marginBottom: "8px",
                    }}
                  >
                    <div>
                      <div
                        style={{
                          fontSize: "0.7rem",
                          color: "#64748b",
                          marginBottom: "3px",
                          fontWeight: 600,
                        }}
                      >
                        {formData.isMultiDay ? "Start Date *" : "Date *"}
                      </div>
                      <input
                        type="date"
                        value={formData.startDate}
                        onChange={(e) =>
                          setFormData((p) => ({
                            ...p,
                            startDate: e.target.value,
                            endDate: !p.isMultiDay ? e.target.value : p.endDate,
                          }))
                        }
                        required
                        style={INPUT_STYLE}
                      />
                    </div>
                    {formData.isMultiDay && (
                      <div>
                        <div
                          style={{
                            fontSize: "0.7rem",
                            color: "#64748b",
                            marginBottom: "3px",
                            fontWeight: 600,
                          }}
                        >
                          End Date *
                        </div>
                        <input
                          type="date"
                          value={formData.endDate}
                          onChange={(e) =>
                            setFormData((p) => ({
                              ...p,
                              endDate: e.target.value,
                            }))
                          }
                          required={formData.isMultiDay}
                          style={INPUT_STYLE}
                        />
                      </div>
                    )}
                  </div>

                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr",
                      gap: "8px",
                    }}
                  >
                    <div>
                      <div
                        style={{
                          fontSize: "0.7rem",
                          color: "#64748b",
                          marginBottom: "3px",
                          fontWeight: 600,
                        }}
                      >
                        Start Time
                      </div>
                      <input
                        type="time"
                        value={formData.startTime}
                        onChange={(e) =>
                          setFormData((p) => ({
                            ...p,
                            startTime: e.target.value,
                          }))
                        }
                        style={INPUT_STYLE}
                      />
                    </div>
                    <div>
                      <div
                        style={{
                          fontSize: "0.7rem",
                          color: "#64748b",
                          marginBottom: "3px",
                          fontWeight: 600,
                        }}
                      >
                        End Time (Optional)
                      </div>
                      <input
                        type="time"
                        value={formData.endTime}
                        onChange={(e) =>
                          setFormData((p) => ({
                            ...p,
                            endTime: e.target.value,
                          }))
                        }
                        style={INPUT_STYLE}
                      />
                    </div>
                  </div>
                </div>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    gap: "10px",
                  }}
                >
                  <div>
                    <label
                      style={{
                        display: "block",
                        marginBottom: "4px",
                        fontWeight: 700,
                        fontSize: "0.78rem",
                      }}
                    >
                      Event Type
                    </label>
                    <select
                      value={formData.event_type}
                      onChange={(e) =>
                        setFormData((p) => ({
                          ...p,
                          event_type: e.target.value,
                        }))
                      }
                      style={{ ...INPUT_STYLE, cursor: "pointer" }}
                    >
                      <option value="">Select type...</option>
                      {EVENT_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      style={{
                        display: "block",
                        marginBottom: "4px",
                        fontWeight: 700,
                        fontSize: "0.78rem",
                      }}
                    >
                      Location
                    </label>
                    <input
                      value={formData.location}
                      onChange={(e) =>
                        setFormData((p) => ({ ...p, location: e.target.value }))
                      }
                      placeholder="e.g., City Hall"
                      style={INPUT_STYLE}
                    />
                  </div>
                </div>
                <div>
                  <label
                    style={{
                      display: "block",
                      marginBottom: "4px",
                      fontWeight: 700,
                      fontSize: "0.78rem",
                    }}
                  >
                    Officers In Charge *
                  </label>
                  {Array.isArray(formData.person_in_charge) &&
                    formData.person_in_charge.length > 0 && (
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          gap: "5px",
                          marginBottom: "6px",
                        }}
                      >
                        {formData.person_in_charge.map((name, i) => (
                          <span
                            key={i}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "4px",
                              padding: "3px 8px",
                              background: "#eff6ff",
                              color: "#2563eb",
                              borderRadius: "999px",
                              fontSize: "0.75rem",
                              fontWeight: 700,
                            }}
                          >
                            {name}
                            <button
                              type="button"
                              onClick={() =>
                                setFormData((p) => ({
                                  ...p,
                                  person_in_charge: p.person_in_charge.filter(
                                    (_, j) => j !== i,
                                  ),
                                }))
                              }
                              style={{
                                background: "none",
                                border: "none",
                                cursor: "pointer",
                                color: "#93c5fd",
                                padding: 0,
                                display: "flex",
                                lineHeight: 1,
                              }}
                            >
                              <FiX size={11} />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  <div style={{ position: "relative" }}>
                    <input
                      value={officerSearch}
                      onChange={(e) => {
                        setOfficerSearch(e.target.value);
                        setShowOfficerDD(true);
                      }}
                      onFocus={() => setShowOfficerDD(true)}
                      placeholder="Search and select officer..."
                      style={INPUT_STYLE}
                    />
                    {showOfficerDD && (
                      <>
                        <div
                          style={{
                            position: "fixed",
                            inset: 0,
                            zIndex: 9998,
                          }}
                          onClick={() => {
                            setShowOfficerDD(false);
                            setOfficerSearch("");
                          }}
                        />
                        <div
                          style={{
                            position: "absolute",
                            top: "100%",
                            left: 0,
                            right: 0,
                            background: "white",
                            border: "1px solid #e2e8f0",
                            borderRadius: "8px",
                            boxShadow: "0 10px 25px rgba(0,0,0,0.12)",
                            zIndex: 9999,
                            maxHeight: "160px",
                            overflowY: "auto",
                            marginTop: "4px",
                          }}
                        >
                          {officers
                            .filter(
                              (o) =>
                                !formData.person_in_charge.includes(o.name) &&
                                o.name
                                  .toLowerCase()
                                  .includes(officerSearch.toLowerCase()),
                            )
                            .map((o) => (
                              <div
                                key={o.id}
                                onClick={() => {
                                  setFormData((p) => ({
                                    ...p,
                                    person_in_charge: [
                                      ...p.person_in_charge,
                                      o.name,
                                    ],
                                  }));
                                  setOfficerSearch("");
                                  setShowOfficerDD(false);
                                }}
                                style={{
                                  padding: "8px 12px",
                                  cursor: "pointer",
                                  fontSize: "0.82rem",
                                  color: "#0f172a",
                                  borderBottom: "1px solid #f1f5f9",
                                }}
                              >
                                {o.name}
                              </div>
                            ))}
                          {officers.filter(
                            (o) =>
                              !formData.person_in_charge.includes(o.name) &&
                              o.name
                                .toLowerCase()
                                .includes(officerSearch.toLowerCase()),
                          ).length === 0 && (
                            <div
                              style={{
                                padding: "10px 12px",
                                color: "#94a3b8",
                                fontSize: "0.8rem",
                              }}
                            >
                              No officers found
                            </div>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                </div>

                <div>
                  <label
                    style={{
                      display: "block",
                      marginBottom: "5px",
                      fontWeight: 700,
                      fontSize: "0.78rem",
                    }}
                  >
                    Checklist Items
                  </label>
                  <div
                    style={{
                      display: "flex",
                      gap: "6px",
                      marginBottom: "8px",
                    }}
                  >
                    <input
                      value={newItemText}
                      onChange={(e) => setNewItemText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addItem();
                        }
                      }}
                      placeholder="Add item & press Enter..."
                      style={{ ...INPUT_STYLE, flex: 1 }}
                    />
                    <button
                      type="button"
                      onClick={addItem}
                      style={{
                        padding: "0 12px",
                        border: "1px solid #e2e8f0",
                        borderRadius: "8px",
                        background: "#f8fafc",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        gap: "4px",
                        fontSize: "0.78rem",
                        fontWeight: 700,
                        whiteSpace: "nowrap",
                      }}
                    >
                      <FiPlusCircle size={13} /> Add
                    </button>
                  </div>
                  {formData.checklist.length > 0 && (
                    <ul
                      style={{
                        listStyle: "none",
                        padding: 0,
                        margin: 0,
                        display: "flex",
                        flexDirection: "column",
                        gap: "5px",
                      }}
                    >
                      {formData.checklist.map((item) => (
                        <li
                          key={item.id}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "8px",
                            padding: "6px 10px",
                            background: "#f8fafc",
                            border: "1px solid #e2e8f0",
                            borderRadius: "8px",
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={item.checked}
                            onChange={() => toggleItem(item.id)}
                            style={{ cursor: "pointer" }}
                          />
                          <span
                            style={{
                              flex: 1,
                              fontSize: "0.82rem",
                              textDecoration: item.checked
                                ? "line-through"
                                : "none",
                              color: item.checked ? "#94a3b8" : "#334155",
                            }}
                          >
                            {item.text}
                          </span>
                          <button
                            type="button"
                            onClick={() => removeItem(item.id)}
                            style={{
                              background: "none",
                              border: "none",
                              cursor: "pointer",
                              color: "#ef4444",
                              padding: "2px",
                            }}
                          >
                            <FiTrash2 size={13} />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div>
                  <label
                    style={{
                      display: "block",
                      marginBottom: "4px",
                      fontWeight: 700,
                      fontSize: "0.78rem",
                    }}
                  >
                    Notes / Additional Details
                  </label>
                  <textarea
                    value={formData.notes}
                    onChange={(e) =>
                      setFormData((p) => ({ ...p, notes: e.target.value }))
                    }
                    placeholder="Any additional instructions or notes..."
                    rows={2}
                    style={{
                      ...INPUT_STYLE,
                      height: "auto",
                      resize: "vertical",
                      padding: "8px 11px",
                    }}
                  />
                </div>
              </form>
            </div>
            <div
              style={{
                padding: "12px 18px",
                borderTop: "1px solid #e2e8f0",
                display: "flex",
                justifyContent: "flex-end",
                gap: "8px",
                flexShrink: 0,
                background: "#ffffff",
              }}
            >
              <button
                type="button"
                onClick={closeModal}
                style={{
                  padding: "7px 16px",
                  border: "1px solid #e2e8f0",
                  borderRadius: "8px",
                  background: "white",
                  cursor: "pointer",
                  fontWeight: 600,
                  fontSize: "0.82rem",
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                form="evt-form"
                disabled={submitting}
                style={{
                  padding: "7px 18px",
                  border: "none",
                  borderRadius: "8px",
                  background: "#2563eb",
                  color: "white",
                  cursor: submitting ? "not-allowed" : "pointer",
                  fontWeight: 700,
                  fontSize: "0.82rem",
                  opacity: submitting ? 0.7 : 1,
                }}
              >
                {submitting ? "Saving…" : "Save Event"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
