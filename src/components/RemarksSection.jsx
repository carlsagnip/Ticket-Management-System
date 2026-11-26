import { useState, useEffect } from "react";
import { supabase } from "../supabaseClient";
import { useToast } from "./ui/use-toast";
import { FiMessageSquare, FiSend, FiUser, FiClock } from "react-icons/fi";

const RemarksSection = ({
  ticketId,
  readOnly = false,
  authorName,
  compact = false,
}) => {
  const { toast } = useToast();
  const [Remarks, setRemarks] = useState([]);
  const [newRemark, setNewRemark] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetchRemarks();
    // Fetch current user
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user) {
        // console.log("Current user:", user);
      }
    });

    // Realtime subscription for remarks
    const channel = supabase
      .channel(`comments_channel_${ticketId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "ticket_comments",
          filter: `ticket_id=eq.${ticketId}`,
        },
        () => {
          fetchRemarks();
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [ticketId]);

  const fetchRemarks = async () => {
    try {
      const { data, error } = await supabase
        .from("ticket_comments")
        .select("*")
        .eq("ticket_id", ticketId)
        .order("created_at", { ascending: true });

      if (error) throw error;
      setRemarks(data || []);
    } catch (error) {
      console.error("Error fetching Remarks:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!newRemark.trim()) return;

    setSubmitting(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      const commentData = {
        ticket_id: ticketId,
        content: newRemark.trim(),
        author_name:
          authorName ||
          user?.user_metadata?.full_name ||
          user?.email ||
          "Admin",
        // user_id: user?.id // Uncomment if RLS requires it and column exists
      };

      const { error } = await supabase
        .from("ticket_comments")
        .insert([commentData]);

      if (error) throw error;
      setNewRemark("");
      toast({
        title: "Remark Added",
        description: "Your remark has been successfully added to this ticket.",
        variant: "success"
      });
      fetchRemarks(); // Refresh list
    } catch (error) {
      console.error("Error adding Remark:", error);
      toast({
        title: "Error",
        description: `Failed to add Remark: ${error.message}`,
        variant: "destructive"
      });
    } finally {
      setSubmitting(false);
    }
  };

  const formatDate = (dateString) => {
    return new Date(dateString).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  return (
    <div
      style={{
        marginBottom: compact ? 0 : "1.5rem",
        display: "flex",
        flexDirection: "column",
        height: compact ? "100%" : "auto",
      }}
    >
      <label
        style={{
          fontSize: compact ? "0.68rem" : "0.75rem",
          textTransform: "uppercase",
          color: compact ? "#475569" : "var(--text-muted)",
          fontWeight: "700",
          letterSpacing: "0.04em",
          display: "flex",
          alignItems: "center",
          gap: "0.35rem",
          marginBottom: compact ? "0.25rem" : "0.75rem",
        }}
      >
        <FiMessageSquare size={compact ? 12 : 14} />
        Remarks ({Remarks.length})
      </label>

      {/* Remarks List */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: compact ? "0.55rem" : "1rem",
          marginBottom: compact ? "0.5rem" : "1rem",
          maxHeight: compact ? "135px" : "300px",
          minHeight: compact ? "110px" : "auto",
          flex: compact ? 1 : "unset",
          overflowY: "auto",
          background: compact ? "#f8fafc" : "transparent",
          border: compact ? "1px solid #e2e8f0" : "none",
          borderRadius: compact ? "0.65rem" : 0,
          padding: compact ? "0.55rem" : 0,
        }}
      >
        {loading ? (
          <div
            style={{
              padding: "0.75rem",
              textAlign: "center",
              color: "var(--text-muted)",
              fontSize: "0.8rem",
            }}
          >
            Loading Remarks...
          </div>
        ) : Remarks.length === 0 ? (
          <div
            style={{
              padding: compact ? "1rem" : "1.5rem",
              textAlign: "center",
              background: "#f8fafc",
              borderRadius: "8px",
              border: compact ? "none" : "1px dashed #e2e8f0",
              color: "var(--text-muted)",
              fontSize: "0.8rem",
              margin: "auto 0",
            }}
          >
            No Remarks yet. Start the conversation!
          </div>
        ) : (
          Remarks.map((Remark) => (
            <div
              key={Remark.id}
              style={{
                display: "flex",
                gap: "0.6rem",
                animation: "fadeIn 0.3s ease",
              }}
            >
              <div
                style={{
                  width: compact ? "26px" : "32px",
                  height: compact ? "26px" : "32px",
                  borderRadius: "50%",
                  background: "#e0e7ff",
                  color: "#4f46e5",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                  fontSize: "0.7rem",
                  fontWeight: "700",
                }}
              >
                {Remark.author_name?.charAt(0) || "A"}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  style={{
                    background: compact ? "#ffffff" : "#f1f5f9",
                    border: compact ? "1px solid #e2e8f0" : "none",
                    padding: compact ? "0.45rem 0.7rem" : "0.75rem 1rem",
                    borderRadius: "0 10px 10px 10px",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      marginBottom: "0.15rem",
                      fontSize: "0.7rem",
                    }}
                  >
                    <span style={{ fontWeight: "700", color: "#334155" }}>
                      {Remark.author_name}
                    </span>
                    <span
                      style={{
                        color: "#94a3b8",
                        display: "flex",
                        alignItems: "center",
                        gap: "0.25rem",
                      }}
                    >
                      {formatDate(Remark.created_at)}
                    </span>
                  </div>
                  <p
                    style={{
                      margin: 0,
                      fontSize: compact ? "0.82rem" : "0.9375rem",
                      color: "#1e293b",
                      whiteSpace: "pre-wrap",
                      lineHeight: "1.4",
                    }}
                  >
                    {Remark.content}
                  </p>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Add Remark Field - Only show if not readOnly */}
      {!readOnly && (
        <form onSubmit={handleSubmit} style={{ position: "relative" }}>
          <textarea
            placeholder="Type a Remark..."
            value={newRemark}
            onChange={(e) => setNewRemark(e.target.value)}
            rows={compact ? 1 : 2}
            style={{
              width: "100%",
              borderRadius: "0.65rem",
              border: "1px solid #e2e8f0",
              padding: compact
                ? "0.45rem 2.5rem 0.45rem 0.75rem"
                : "0.75rem 3rem 0.75rem 0.75rem",
              minHeight: compact ? "36px" : "44px",
              height: compact ? "36px" : "auto",
              fontSize: compact ? "0.82rem" : "0.9375rem",
              resize: compact ? "none" : "vertical",
              fontFamily: "inherit",
            }}
            disabled={submitting}
          />
          <button
            type="submit"
            className="btn-icon"
            disabled={!newRemark.trim() || submitting}
            style={{
              position: "absolute",
              right: "5px",
              bottom: compact ? "5px" : "10px",
              background: newRemark.trim() ? "var(--primary)" : "#e2e8f0",
              color: newRemark.trim() ? "white" : "#94a3b8",
              width: compact ? "26px" : "32px",
              height: compact ? "26px" : "32px",
              borderRadius: "6px",
              border: "none",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: newRemark.trim() ? "pointer" : "default",
              transition: "all 0.2s",
            }}
          >
            {submitting ? (
              <div
                className="spinner"
                style={{
                  width: "12px",
                  height: "12px",
                  borderTopColor: "white",
                  borderRightColor: "white",
                }}
              ></div>
            ) : (
              <FiSend size={compact ? 12 : 14} />
            )}
          </button>
        </form>
      )}
    </div>
  );
};

export default RemarksSection;
