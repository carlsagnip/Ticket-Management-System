import { useState } from "react";
import { supabase } from "../supabaseClient";
import { useConfirm } from "./ConfirmProvider";
import { useToast } from "./ui/use-toast";

import {
  FiAlertCircle,
  FiCalendar,
  FiCheckCircle,
  FiClock,
  FiDownload,
  FiEdit2,
  FiFileText,
  FiMail,
  FiMapPin,
  FiPaperclip,
  FiSave,
  FiShield,
  FiTag,
  FiTrash2,
  FiUser,
  FiX,
  FiXCircle,
} from "react-icons/fi";
import RemarksSection from "./RemarksSection";
import imageCompression from "browser-image-compression";

function TicketDetails({
  ticket,
  onClose,
  readOnly = false,
  authorName,
  allowStatusUpdate = true,
  allowAttachmentEdit = true,
  allowRemarks = true,
}) {
  const { confirm } = useConfirm();
  const { toast } = useToast();
  const [status, setStatus] = useState(ticket.status);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [attachmentUrl, setAttachmentUrl] = useState(ticket.attachment_url);
  const [imagePreviewOpen, setImagePreviewOpen] = useState(false);
  const [editableDescription, setEditableDescription] = useState(
    ticket.description,
  );
  const [isEditingDescription, setIsEditingDescription] = useState(false);
  const [savingDescription, setSavingDescription] = useState(false);

  const deleteAttachmentFromStorage = async (url) => {
    if (!url) return;
    try {
      const path = url.split("ticket-attachments/")[1];
      if (path) {
        const decodedPath = decodeURIComponent(path);
        const { error } = await supabase.storage
          .from("ticket-attachments")
          .remove([decodedPath]);
        if (error) console.error("Error deleting file:", error);
      }
    } catch (err) {
      console.error("Error in deleteAttachmentFromStorage:", err);
    }
  };

  const handleImageUpload = async (event) => {
    const imageFile = event.target.files[0];
    if (!imageFile) return;

    setUploading(true);
    setError("");

    try {
      if (attachmentUrl) {
        await deleteAttachmentFromStorage(attachmentUrl);
      }

      const options = {
        maxSizeMB: 0.15,
        maxWidthOrHeight: 1920,
        useWebWorker: true,
      };

      const compressedFile = await imageCompression(imageFile, options);

      const fileName = `${ticket.id}/${Date.now()}-${imageFile.name}`;
      const { error: uploadError } = await supabase.storage
        .from("ticket-attachments")
        .upload(fileName, compressedFile);

      if (uploadError) throw uploadError;

      const { data: publicUrlData } = supabase.storage
        .from("ticket-attachments")
        .getPublicUrl(fileName);

      const publicUrl = publicUrlData.publicUrl;

      const { error: updateError } = await supabase
        .from("tickets")
        .update({ attachment_url: publicUrl })
        .eq("id", ticket.id);

      if (updateError) throw updateError;

      setAttachmentUrl(publicUrl);
      setSuccess(true);
      toast({
        title: "Attachment Uploaded",
        description: "The file was successfully attached to the ticket.",
        variant: "success",
      });
      setTimeout(() => setSuccess(false), 2000);
    } catch (error) {
      console.error("Error uploading image:", error);
      setError("Failed to upload image.");
      toast({
        title: "Upload Failed",
        description: error.message || "Failed to upload image.",
        variant: "destructive",
      });
    } finally {
      setUploading(false);
    }
  };

  const handleStatusChange = async (newStatus) => {
    if (newStatus === status) return;
    setStatus(newStatus);
    setSaving(true);
    setError("");
    setSuccess(false);

    try {
      const { error } = await supabase
        .from("tickets")
        .update({ status: newStatus })
        .eq("id", ticket.id);

      if (error) throw error;
      setSuccess(true);
      toast({
        title: "Status Updated",
        description: `Ticket status changed to "${newStatus}" successfully.`,
        variant: "success",
      });
      setTimeout(() => setSuccess(false), 2000);
    } catch (error) {
      console.error("Error updating status:", error);
      setError("Failed to update status");
      toast({
        title: "Update Failed",
        description: "Failed to update ticket status.",
        variant: "destructive",
      });
      setStatus(ticket.status);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDescription = async () => {
    setSavingDescription(true);
    setError("");
    setSuccess(false);

    try {
      const { error } = await supabase
        .from("tickets")
        .update({ description: editableDescription })
        .eq("id", ticket.id);

      if (error) throw error;
      setSuccess(true);
      toast({
        title: "Description Saved",
        description: "Ticket description has been updated successfully.",
        variant: "success",
      });
      setIsEditingDescription(false);
      setTimeout(() => setSuccess(false), 2000);
    } catch (error) {
      console.error("Error updating description:", error);
      setError("Failed to update description");
      toast({
        title: "Update Failed",
        description: "Failed to update ticket description.",
        variant: "destructive",
      });
      setEditableDescription(ticket.description);
    } finally {
      setSavingDescription(false);
    }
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

  const getPriorityPillClass = (priority) => {
    switch (priority) {
      case "Low":
        return "tdm-pill-low";
      case "Medium":
        return "tdm-pill-medium";
      case "High":
        return "tdm-pill-high";
      default:
        return "";
    }
  };

  return (
    <div className="tdm-overlay" onClick={onClose}>
      <style>{`
        .tdm-overlay {
          position: fixed;
          inset: 0;
          z-index: 1000;
          display: flex;
          align-items: center;
          justify-content: center;
          background-color: rgba(15, 23, 42, 0.55);
          backdrop-filter: blur(4px);
          padding: 0.75rem 1.25rem;
          animation: fadeIn 0.22s ease-out;
        }
        .tdm-dialog {
          max-width: 1040px;
          width: 100%;
          background: #ffffff;
          border-radius: 1.35rem;
          border: 1px solid #e2e8f0;
          box-shadow: 0 25px 50px -12px rgba(15, 23, 42, 0.25);
          display: flex;
          flex-direction: column;
          max-height: 96vh;
          overflow: hidden;
          animation: slideUp 0.28s cubic-bezier(0.16, 1, 0.3, 1);
        }
        .tdm-header {
          padding: 0.9rem 1.5rem;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 1rem;
          border-bottom: 1px solid #f1f5f9;
          background: #ffffff;
          flex-shrink: 0;
        }
        .tdm-brand-icon {
          width: 40px;
          height: 40px;
          border-radius: 50%;
          background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%);
          color: #ffffff;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
          box-shadow: 0 6px 14px -3px rgba(37, 99, 235, 0.35);
        }
        .tdm-id-badge {
          display: inline-flex;
          align-items: center;
          padding: 0.15rem 0.65rem;
          border-radius: 9999px;
          background: #eff6ff;
          color: #2563eb;
          font-family: monospace;
          font-size: 0.76rem;
          font-weight: 700;
          letter-spacing: 0.02em;
          border: 1px solid #bfdbfe;
        }
        .tdm-close-btn {
          width: 32px;
          height: 32px;
          border-radius: 50%;
          border: none;
          background: transparent;
          color: #64748b;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .tdm-close-btn:hover {
          background: #f1f5f9;
          color: #0f172a;
        }
        .tdm-body {
          padding: 0.75rem 1.5rem;
          overflow-y: auto;
          flex: 1;
          display: flex;
          flex-direction: column;
          gap: 0.65rem;
          background: #ffffff;
        }
        .tdm-section-card {
          border: 1px solid #e2e8f0;
          border-radius: 1rem;
          padding: 0.75rem 1.15rem;
          background: #ffffff;
          display: flex;
          flex-direction: column;
          gap: 0.55rem;
          box-shadow: 0 1px 2px rgba(15, 23, 42, 0.02);
        }
        .tdm-section-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 0.75rem;
          flex-wrap: wrap;
        }
        .tdm-section-title-wrap {
          display: flex;
          align-items: center;
          gap: 0.55rem;
        }
        .tdm-section-icon {
          width: 26px;
          height: 26px;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }
        .tdm-section-title {
          font-size: 0.76rem;
          font-weight: 800;
          letter-spacing: 0.05em;
          text-transform: uppercase;
          color: #0f172a;
          margin: 0;
        }
        .tdm-badge-muted {
          display: inline-flex;
          align-items: center;
          gap: 0.3rem;
          padding: 0.18rem 0.65rem;
          border-radius: 9999px;
          background: #f1f5f9;
          color: #475569;
          font-size: 0.7rem;
          font-weight: 600;
        }
        .tdm-field-label {
          display: flex;
          align-items: center;
          justify-content: space-between;
          font-size: 0.68rem;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: #475569;
          margin-bottom: 0.25rem;
        }
        .tdm-read-box {
          width: 100%;
          min-height: 36px;
          padding: 0.45rem 0.8rem;
          border-radius: 0.65rem;
          border: 1px solid #e2e8f0;
          background: #f8fafc;
          color: #0f172a;
          font-size: 0.84rem;
          font-weight: 600;
          display: flex;
          align-items: center;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .tdm-pill-box {
          height: 36px;
          border-radius: 0.65rem;
          border: 1px solid #e2e8f0;
          background: #f8fafc;
          color: #475569;
          font-size: 0.81rem;
          font-weight: 700;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 0.35rem;
          padding: 0 0.75rem;
        }
        .tdm-pill-low {
          background: #ecfdf5;
          border-color: #6ee7b7;
          color: #047857;
        }
        .tdm-pill-medium {
          background: #eff6ff;
          border-color: #93c5fd;
          color: #1d4ed8;
        }
        .tdm-pill-high {
          background: #fdf2f8;
          border-color: #f9a8d4;
          color: #be185d;
        }
        .tdm-pill-error {
          background: #eef2ff;
          border-color: #a5b4fc;
          color: #4338ca;
        }
        .tdm-status-btn {
          height: 36px;
          border-radius: 0.65rem;
          border: 1px solid #e2e8f0;
          background: #f8fafc;
          color: #475569;
          font-size: 0.78rem;
          font-weight: 600;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 0.35rem;
          transition: all 0.15s ease;
          padding: 0 0.6rem;
        }
        .tdm-status-btn:hover:not(:disabled) {
          background: #f1f5f9;
          border-color: #cbd5e1;
        }
        .tdm-status-btn.active-open {
          background: #dbeafe;
          border-color: #93c5fd;
          color: #1e40af;
          font-weight: 700;
        }
        .tdm-status-btn.active-in-progress {
          background: #fef3c7;
          border-color: #fcd34d;
          color: #92400e;
          font-weight: 700;
        }
        .tdm-status-btn.active-resolved {
          background: #d1fae5;
          border-color: #6ee7b7;
          color: #065f46;
          font-weight: 700;
        }
        .tdm-status-btn.active-closed {
          background: #e2e8f0;
          border-color: #94a3b8;
          color: #334155;
          font-weight: 700;
        }
        .tdm-grid-4 {
          display: grid;
          grid-template-columns: 1.1fr 1.1fr 1.2fr 1fr;
          gap: 0.75rem;
        }
        .tdm-grid-classification {
          display: grid;
          grid-template-columns: 150px 170px auto 1fr;
          gap: 0.75rem;
          align-items: stretch;
        }
        .tdm-classification-divider {
          width: 1px;
          background: #e2e8f0;
          margin: 0.1rem 0.25rem;
          align-self: stretch;
        }
        .tdm-grid-issue-remarks {
          display: grid;
          grid-template-columns: 1.2fr 1fr;
          gap: 1rem;
          align-items: stretch;
        }
        .tdm-footer {
          padding: 0.75rem 1.5rem;
          border-top: 1px solid #e2e8f0;
          background: #ffffff;
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-shrink: 0;
        }
        .tdm-cancel-btn {
          display: inline-flex;
          align-items: center;
          gap: 0.4rem;
          background: transparent;
          border: none;
          color: #475569;
          font-size: 0.84rem;
          font-weight: 600;
          cursor: pointer;
          padding: 0.45rem 0.7rem;
          border-radius: 0.5rem;
          transition: all 0.15s ease;
        }
        .tdm-cancel-btn:hover {
          background: #f1f5f9;
          color: #0f172a;
        }
        .tdm-done-btn {
          display: inline-flex;
          align-items: center;
          gap: 0.5rem;
          background: linear-gradient(135deg, #2563eb 0%, #1e40af 100%);
          color: #ffffff;
          border: none;
          border-radius: 9999px;
          padding: 0.55rem 1.35rem;
          font-size: 0.84rem;
          font-weight: 700;
          cursor: pointer;
          box-shadow: 0 4px 12px rgba(37, 99, 235, 0.25);
          transition: all 0.18s ease;
        }
        .tdm-done-btn:hover {
          transform: translateY(-1px);
          box-shadow: 0 6px 16px rgba(37, 99, 235, 0.35);
        }
        @media (max-width: 820px) {
          .tdm-overlay {
            padding: 0;
            align-items: stretch;
          }
          .tdm-dialog {
            max-width: 100%;
            height: 100dvh;
            max-height: 100dvh;
            border-radius: 0;
            border: none;
          }
          .tdm-header {
            padding: 0.65rem 0.9rem;
          }
          .tdm-body {
            padding: 0.6rem 0.85rem;
            gap: 0.5rem;
          }
          .tdm-section-card {
            padding: 0.6rem 0.75rem;
            gap: 0.45rem;
            border-radius: 0.85rem;
          }
          .tdm-grid-4 {
            grid-template-columns: 1fr 1fr;
            gap: 0.5rem;
          }
          .tdm-grid-classification {
            grid-template-columns: 1fr 1fr;
            gap: 0.5rem;
          }
          .tdm-classification-divider {
            display: none;
          }
          .tdm-grid-classification > div:last-child {
            grid-column: 1 / -1;
          }
          .tdm-grid-issue-remarks {
            grid-template-columns: 1fr;
            gap: 0.6rem;
          }
          .tdm-footer {
            padding: 0.55rem 0.9rem;
          }
        }
      `}</style>

      <div className="tdm-dialog" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="tdm-header">
          <div style={{ display: "flex", alignItems: "center", gap: "0.85rem" }}>
            <div className="tdm-brand-icon">
              <FiFileText size={19} />
            </div>
            <div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "0.6rem",
                  flexWrap: "wrap",
                }}
              >
                <h2
                  style={{
                    margin: 0,
                    fontSize: "1.15rem",
                    fontWeight: 800,
                    color: "#0f172a",
                    letterSpacing: "-0.01em",
                  }}
                >
                  Ticket Details
                </h2>
                <span className="tdm-id-badge">{ticket.ticket_id}</span>
              </div>
              <p
                style={{
                  margin: "0.12rem 0 0",
                  fontSize: "0.76rem",
                  color: "#64748b",
                  fontWeight: 500,
                }}
              >
                Palayan City ICT Service Desk &bull; Logged on{" "}
                {formatDate(ticket.created_at)}
              </p>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
            <span
              className={`badge badge-${status.toLowerCase().replace(" ", "-")}`}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.35rem",
                fontSize: "0.78rem",
                padding: "0.35rem 0.75rem",
                borderRadius: "9999px",
              }}
            >
              {status === "Open" && <FiFileText size={13} />}
              {status === "In Progress" && <FiClock size={13} />}
              {status === "Resolved" && <FiCheckCircle size={13} />}
              {status === "Closed" && <FiXCircle size={13} />}
              {status}
            </span>
            <button
              type="button"
              className="tdm-close-btn"
              onClick={onClose}
              aria-label="Close modal"
            >
              <FiX size={20} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="tdm-body hide-scrollbar">
          {error && (
            <div className="alert alert-error" style={{ margin: 0, padding: "0.6rem 1rem" }}>
              <FiXCircle />
              {error}
            </div>
          )}

          {/* SECTION 1: REQUESTER DEMOGRAPHICS & OFFICE */}
          <div className="tdm-section-card">
            <div className="tdm-section-header">
              <div className="tdm-section-title-wrap">
                <div
                  className="tdm-section-icon"
                  style={{ background: "#eff6ff", color: "#2563eb" }}
                >
                  <FiUser size={14} />
                </div>
                <h3 className="tdm-section-title">
                  Requester Demographics &amp; Office
                </h3>
              </div>
              <span className="tdm-badge-muted">
                <FiCalendar size={12} />
                {formatDate(ticket.created_at)}
              </span>
            </div>

            <div className="tdm-grid-4">
              <div>
                <div className="tdm-field-label">Requester Full Name</div>
                <div className="tdm-read-box" title={ticket.full_name}>
                  {ticket.full_name || "N/A"}
                </div>
              </div>

              <div>
                <div className="tdm-field-label">Email Address</div>
                <div
                  className="tdm-read-box"
                  title={ticket.email || "Not provided"}
                  style={{
                    color: ticket.email ? "#0f172a" : "#94a3b8",
                    fontWeight: ticket.email ? 600 : 500,
                  }}
                >
                  {ticket.email || "Not provided"}
                </div>
              </div>

              <div>
                <div className="tdm-field-label">Office / Department</div>
                <div
                  className="tdm-read-box"
                  title={ticket.offices?.name || "N/A"}
                >
                  {ticket.offices?.name || "N/A"}
                </div>
              </div>

              <div>
                <div className="tdm-field-label">Service Category</div>
                <div
                  className="tdm-read-box"
                  title={ticket.categories?.name || "N/A"}
                >
                  {ticket.categories?.name || "N/A"}
                </div>
              </div>
            </div>
          </div>

          {/* SECTION 2: CLASSIFICATION, URGENCY & STATUS */}
          <div className="tdm-section-card">
            <div className="tdm-section-header">
              <div className="tdm-section-title-wrap">
                <div
                  className="tdm-section-icon"
                  style={{ background: "#f3e8ff", color: "#7c3aed" }}
                >
                  <FiTag size={14} />
                </div>
                <h3 className="tdm-section-title">
                  Classification, Urgency &amp; Status
                </h3>
              </div>
            </div>

            <div className="tdm-grid-classification">
              <div>
                <div className="tdm-field-label">Priority Level</div>
                <div
                  className={`tdm-pill-box ${getPriorityPillClass(ticket.priority)}`}
                >
                  <FiAlertCircle size={13} />
                  {ticket.priority || "Medium"}
                </div>
              </div>

              <div>
                <div className="tdm-field-label">Error Type</div>
                <div className="tdm-pill-box tdm-pill-error">
                  <FiAlertCircle size={13} />
                  {ticket.error_type || "N/A"}
                </div>
              </div>

              <div className="tdm-classification-divider" aria-hidden="true" />

              <div>
                <div className="tdm-field-label">
                  <span>
                    {!readOnly && allowStatusUpdate
                      ? "Ticket Status (Click to Update)"
                      : "Ticket Status"}
                  </span>
                </div>
                {!readOnly && allowStatusUpdate ? (
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(4, 1fr)",
                      gap: "0.4rem",
                    }}
                  >
                    {[
                      { label: "Open", key: "open", icon: <FiFileText size={13} /> },
                      {
                        label: "In Progress",
                        key: "in-progress",
                        icon: <FiClock size={13} />,
                      },
                      {
                        label: "Resolved",
                        key: "resolved",
                        icon: <FiCheckCircle size={13} />,
                      },
                      {
                        label: "Closed",
                        key: "closed",
                        icon: <FiXCircle size={13} />,
                      },
                    ].map(({ label, key, icon }) => {
                      const isActive = status === label;
                      return (
                        <button
                          key={label}
                          type="button"
                          className={`tdm-status-btn ${
                            isActive ? `active-${key}` : ""
                          }`}
                          onClick={() => handleStatusChange(label)}
                          disabled={saving}
                        >
                          {isActive && saving ? (
                            <div
                              className="spinner"
                              style={{ width: "12px", height: "12px" }}
                            />
                          ) : (
                            icon
                          )}
                          {label}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div
                    className={`tdm-pill-box`}
                    style={{ justifyContent: "flex-start" }}
                  >
                    {status}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* SECTION 3: ISSUE DETAILS, ATTACHMENT & REMARKS */}
          <div className="tdm-section-card">
            <div className="tdm-section-header">
              <div className="tdm-section-title-wrap">
                <div
                  className="tdm-section-icon"
                  style={{ background: "#ecfdf5", color: "#059669" }}
                >
                  <FiShield size={14} />
                </div>
                <h3 className="tdm-section-title">
                  Issue Verification &amp; Technical Remarks
                </h3>
              </div>
            </div>

            <div className="tdm-grid-issue-remarks">
              {/* Left Column: Subject, Description, Attachment */}
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.55rem",
                  minWidth: 0,
                }}
              >
                {/* Subject */}
                <div>
                  <div className="tdm-field-label">Subject</div>
                  <div
                    className="tdm-read-box"
                    style={{
                      background: "#eff6ff",
                      borderColor: "#bfdbfe",
                      color: "#1e3a8a",
                    }}
                    title={ticket.subject}
                  >
                    {ticket.subject}
                  </div>
                </div>

                {/* Description */}
                <div>
                  <div className="tdm-field-label">
                    <span>Description</span>
                    {!readOnly && !isEditingDescription && (
                      <button
                        type="button"
                        onClick={() => setIsEditingDescription(true)}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "0.25rem",
                          background: "transparent",
                          border: "none",
                          color: "#2563eb",
                          fontSize: "0.68rem",
                          fontWeight: 700,
                          cursor: "pointer",
                          padding: 0,
                          textTransform: "none",
                        }}
                      >
                        <FiEdit2 size={11} /> Edit
                      </button>
                    )}
                  </div>

                  {isEditingDescription ? (
                    <div>
                      <textarea
                        value={editableDescription}
                        onChange={(e) => setEditableDescription(e.target.value)}
                        style={{
                          width: "100%",
                          minHeight: "74px",
                          padding: "0.55rem 0.8rem",
                          border: "1px solid #2563eb",
                          borderRadius: "0.65rem",
                          background: "#ffffff",
                          fontSize: "0.84rem",
                          color: "#0f172a",
                          lineHeight: "1.45",
                          resize: "vertical",
                          fontFamily: "inherit",
                        }}
                        disabled={savingDescription}
                      />
                      <div
                        style={{
                          display: "flex",
                          gap: "0.4rem",
                          marginTop: "0.4rem",
                          justifyContent: "flex-end",
                        }}
                      >
                        <button
                          type="button"
                          className="btn btn-small btn-ghost"
                          onClick={() => {
                            setIsEditingDescription(false);
                            setEditableDescription(ticket.description);
                          }}
                          disabled={savingDescription}
                          style={{ height: "28px", fontSize: "0.75rem" }}
                        >
                          <FiX size={12} /> Cancel
                        </button>
                        <button
                          type="button"
                          className="btn btn-small btn-primary"
                          onClick={handleSaveDescription}
                          disabled={savingDescription}
                          style={{ height: "28px", fontSize: "0.75rem" }}
                        >
                          {savingDescription ? (
                            <div
                              className="spinner"
                              style={{ width: "12px", height: "12px" }}
                            />
                          ) : (
                            <FiSave size={12} />
                          )}
                          Save
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      style={{
                        background: "#f8fafc",
                        border: "1px solid #e2e8f0",
                        borderRadius: "0.65rem",
                        padding: "0.55rem 0.8rem",
                        minHeight: "64px",
                        maxHeight: "96px",
                        overflowY: "auto",
                        fontSize: "0.84rem",
                        color: "#334155",
                        whiteSpace: "pre-wrap",
                        lineHeight: "1.45",
                      }}
                    >
                      {editableDescription}
                    </div>
                  )}
                </div>

                {/* Attachment */}
                <div>
                  <div className="tdm-field-label">Attachment</div>
                  {attachmentUrl ? (
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "0.75rem",
                        padding: "0.4rem 0.75rem",
                        borderRadius: "0.65rem",
                        border: "1px solid #bfdbfe",
                        background: "#eff6ff",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "0.6rem",
                          cursor: "zoom-in",
                          minWidth: 0,
                          flex: 1,
                        }}
                        onClick={() => setImagePreviewOpen(true)}
                        title="Click to preview attachment"
                      >
                        <img
                          src={attachmentUrl}
                          alt="Attachment thumbnail"
                          style={{
                            width: "34px",
                            height: "34px",
                            objectFit: "cover",
                            borderRadius: "0.4rem",
                            border: "1px solid #93c5fd",
                            flexShrink: 0,
                          }}
                        />
                        <span
                          style={{
                            fontSize: "0.8rem",
                            fontWeight: 600,
                            color: "#1e40af",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          Click to enlarge attached image
                        </span>
                      </div>

                      <div style={{ display: "flex", gap: "0.35rem" }}>
                        <button
                          type="button"
                          className="btn btn-small btn-primary"
                          onClick={async (e) => {
                            e.stopPropagation();
                            try {
                              const response = await fetch(attachmentUrl);
                              const blob = await response.blob();
                              const url = window.URL.createObjectURL(blob);
                              const link = document.createElement("a");
                              link.href = url;
                              link.download = `attachment-${ticket.ticket_id}.${
                                blob.type.split("/")[1] || "jpg"
                              }`;
                              document.body.appendChild(link);
                              link.click();
                              document.body.removeChild(link);
                              window.URL.revokeObjectURL(url);
                            } catch {
                              window.open(attachmentUrl, "_blank");
                            }
                          }}
                          style={{
                            width: "30px",
                            height: "30px",
                            padding: 0,
                            borderRadius: "0.45rem",
                          }}
                          title="Download image"
                        >
                          <FiDownload size={14} />
                        </button>

                        {!readOnly && allowAttachmentEdit && (
                          <button
                            type="button"
                            className="btn btn-small btn-danger"
                            onClick={async (e) => {
                              e.stopPropagation();
                              const isConfirmed = await confirm({
                                title: "Remove Attachment",
                                message:
                                  "Are you sure you want to remove this attachment?",
                                isDestructive: true,
                                confirmText: "Remove",
                              });
                              if (!isConfirmed) return;
                              try {
                                await deleteAttachmentFromStorage(attachmentUrl);
                                const { error: updateError } = await supabase
                                  .from("tickets")
                                  .update({ attachment_url: null })
                                  .eq("id", ticket.id);
                                if (updateError) throw updateError;
                                setAttachmentUrl(null);
                                toast({
                                  title: "Attachment Removed",
                                  description:
                                    "The attachment was successfully removed from the ticket.",
                                  variant: "success",
                                });
                              } catch (err) {
                                console.error(err);
                                setError("Failed to remove attachment");
                              }
                            }}
                            style={{
                              width: "30px",
                              height: "30px",
                              padding: 0,
                              borderRadius: "0.45rem",
                            }}
                            title="Remove attachment"
                          >
                            <FiTrash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  ) : !readOnly && allowAttachmentEdit ? (
                    <div>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleImageUpload}
                        style={{ display: "none" }}
                        id="file-upload"
                        disabled={uploading}
                      />
                      <label
                        htmlFor="file-upload"
                        style={{
                          height: "36px",
                          borderRadius: "0.65rem",
                          border: "1.5px dashed #cbd5e1",
                          background: "#f8fafc",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: "0.45rem",
                          color: "#64748b",
                          fontSize: "0.8rem",
                          fontWeight: 600,
                          cursor: uploading ? "not-allowed" : "pointer",
                        }}
                      >
                        {uploading ? (
                          <>
                            <div
                              className="spinner"
                              style={{ width: "14px", height: "14px" }}
                            />
                            Compressing &amp; Uploading...
                          </>
                        ) : (
                          <>
                            <FiPaperclip size={14} />
                            Attach Image (Max 150KB Compressed)
                          </>
                        )}
                      </label>
                    </div>
                  ) : (
                    <div
                      className="tdm-read-box"
                      style={{
                        color: "#94a3b8",
                        fontStyle: "italic",
                        fontWeight: 500,
                      }}
                    >
                      No attachment provided
                    </div>
                  )}
                </div>
              </div>

              {/* Right Column: Remarks Section */}
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  minWidth: 0,
                }}
              >
                <RemarksSection
                  ticketId={ticket.id}
                  readOnly={readOnly && !allowRemarks}
                  authorName={authorName}
                  compact
                />
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="tdm-footer">
          <button
            type="button"
            className="tdm-cancel-btn"
            onClick={onClose}
          >
            <FiX size={16} /> Close
          </button>

          <button
            type="button"
            className="tdm-done-btn"
            onClick={onClose}
          >
            <FiCheckCircle size={15} /> Done
          </button>
        </div>
      </div>

      {/* Image Lightbox */}
      {imagePreviewOpen && attachmentUrl && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(0, 0, 0, 0.9)",
            zIndex: 1100,
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            padding: "2rem",
          }}
          onClick={() => setImagePreviewOpen(false)}
        >
          <button
            onClick={() => setImagePreviewOpen(false)}
            style={{
              position: "absolute",
              top: "20px",
              right: "20px",
              background: "transparent",
              border: "none",
              color: "white",
              cursor: "pointer",
            }}
          >
            <FiX size={32} />
          </button>

          <img
            src={attachmentUrl}
            alt="Full size attachment"
            style={{
              maxWidth: "100%",
              maxHeight: "100%",
              objectFit: "contain",
              borderRadius: "4px",
            }}
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}

export default TicketDetails;
