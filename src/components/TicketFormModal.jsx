import { useState, useEffect, useRef } from "react";
import { supabase } from "../supabaseClient";
import { useToast } from "./ui/use-toast";
import {
  FiUser,
  FiMail,
  FiMapPin,
  FiTag,
  FiAlertCircle,
  FiFileText,
  FiCheckCircle,
  FiX,
  FiPaperclip,
  FiTrash2,
  FiArrowRight,
  FiZap,
  FiShield,
  FiLayers,
} from "react-icons/fi";
import SearchableSelect from "./SearchableSelect";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/select";

const QUICK_NOTES = [
  "No internet / network connection",
  "Printer or scanner not working",
  "Computer is slow or unresponsive",
  "Software installation / update request",
  "Account access / password assistance",
  "Hardware inspection & repair needed",
];

function TicketFormModal({ onClose }) {
  const { toast } = useToast();
  const [formData, setFormData] = useState({
    fullName: "",
    email: "",
    officeId: "",
    categoryId: "",
    priority: "Medium",
    errorType: "",
    subject: "",
    description: "",
  });

  const [offices, setOffices] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState({});
  const [showSuccess, setShowSuccess] = useState(false);
  const [ticketId, setTicketId] = useState("");
  const [attachment, setAttachment] = useState(null);

  const section1Ref = useRef(null);
  const section2Ref = useRef(null);

  useEffect(() => {
    fetchOffices();
    fetchCategories();
  }, []);

  const fetchOffices = async () => {
    const { data, error } = await supabase
      .from("offices")
      .select("*")
      .eq("is_active", true)
      .order("name");
    if (!error) setOffices(data || []);
  };

  const fetchCategories = async () => {
    const { data, error } = await supabase
      .from("categories")
      .select("*")
      .eq("is_active", true)
      .order("name");
    if (!error) setCategories(data || []);
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: "" }));
    }
  };

  const handleSelectChange = (name, value) => {
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: "" }));
    }
  };

  const handleAutoFillClassification = () => {
    setFormData((prev) => ({
      ...prev,
      priority: "Medium",
      errorType: prev.errorType || "User Error",
    }));
    if (errors.errorType) {
      setErrors((prev) => ({ ...prev, errorType: "" }));
    }
  };

  const handleAddQuickNote = (note) => {
    setFormData((prev) => {
      const currentDesc = prev.description.trim();
      const updatedDesc = currentDesc
        ? currentDesc.includes(note)
          ? currentDesc
          : `${currentDesc}\n• ${note}`
        : `• ${note}`;
      const updatedSubject = prev.subject.trim() ? prev.subject : note;
      return {
        ...prev,
        subject: updatedSubject,
        description: updatedDesc,
      };
    });
    if (errors.description || errors.subject) {
      setErrors((prev) => ({ ...prev, description: "", subject: "" }));
    }
  };

  const validateAll = () => {
    const newErrors = {};
    if (!formData.fullName.trim()) newErrors.fullName = "Full name is required";
    if (!formData.officeId) newErrors.officeId = "Please select an office";
    if (!formData.categoryId) newErrors.categoryId = "Please select a category";
    if (!formData.errorType) newErrors.errorType = "Please select an error type";
    if (!formData.subject.trim()) newErrors.subject = "Subject is required";
    if (!formData.description.trim())
      newErrors.description = "Description is required";
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateAll()) {
      return;
    }

    setLoading(true);
    const MAX_RETRIES = 3;
    let attempts = 0;
    let submitted = false;
    let lastError = null;

    while (attempts < MAX_RETRIES && !submitted) {
      try {
        attempts++;
        const { count, error: countError } = await supabase
          .from("tickets")
          .select("*", { count: "exact", head: true });
        if (countError) throw countError;

        const ticketCount = count || 0;
        const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, "");
        const newTicketId = `TCKT-${dateStr}${ticketCount + 1}`;

        let attachmentUrl = null;
        if (attachment) {
          const fileExt = attachment.name.split(".").pop();
          const fileName = `${Math.random()}.${fileExt}`;
          const filePath = `${fileName}`;

          const { error: uploadError } = await supabase.storage
            .from("ticket-attachments")
            .upload(filePath, attachment);

          if (uploadError) {
            console.error("Upload error:", uploadError);
          } else {
            const { data: publicUrlData } = supabase.storage
              .from("ticket-attachments")
              .getPublicUrl(filePath);
            attachmentUrl = publicUrlData.publicUrl;
          }
        }

        const { data, error } = await supabase
          .from("tickets")
          .insert([
            {
              full_name: formData.fullName,
              email: formData.email || null,
              office_id: formData.officeId,
              category_id: formData.categoryId,
              priority: formData.priority,
              error_type: formData.errorType,
              subject: formData.subject,
              description: formData.description,
              attachment_url: attachmentUrl,
              status: "Open",
              ticket_id: newTicketId,
            },
          ])
          .select()
          .single();

        if (error) {
          if (error.code === "23505" && attempts < MAX_RETRIES) {
            await new Promise((r) => setTimeout(r, 300 + Math.random() * 200));
            continue;
          }
          throw error;
        }

        submitted = true;
        setTicketId(data.ticket_id);
        setShowSuccess(true);
        toast({
          title: "Ticket Created Successfully",
          description: `Ticket ID #${data.ticket_id} has been created.`,
          variant: "success",
        });
        setFormData({
          fullName: "",
          email: "",
          officeId: "",
          categoryId: "",
          priority: "Medium",
          errorType: "",
          subject: "",
          description: "",
        });
        setAttachment(null);
      } catch (error) {
        lastError = error;
        if (error.code !== "23505" || attempts >= MAX_RETRIES) break;
      }
    }

    if (!submitted) {
      let errorMessage = "Failed to submit ticket. Please try again.";
      if (lastError?.code === "23505")
        errorMessage = "System is busy. Please try again.";
      setErrors({ submit: errorMessage });
      toast({
        title: "Creation Failed",
        description: errorMessage,
        variant: "destructive",
      });
    }
    setLoading(false);
  };

  const ErrorText = ({ error }) =>
    error ? (
      <p
        style={{
          color: "var(--danger)",
          fontSize: "0.75rem",
          marginTop: "0.3rem",
          marginBottom: 0,
          fontWeight: 500,
        }}
      >
        {error}
      </p>
    ) : null;

  const isRequesterComplete =
    Boolean(formData.fullName.trim()) &&
    Boolean(formData.officeId) &&
    Boolean(formData.categoryId) &&
    Boolean(formData.errorType);

  const isDetailsComplete =
    Boolean(formData.subject.trim()) && Boolean(formData.description.trim());

  const selectedCategoryName =
    categories.find((c) => c.id === formData.categoryId)?.name ||
    "Standard Support Ticket";

  if (showSuccess) {
    return (
      <div
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 1000,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "rgba(15, 23, 42, 0.55)",
          backdropFilter: "blur(4px)",
          padding: "1rem",
          animation: "fadeIn 0.25s ease-out",
        }}
        onClick={() => {
          setShowSuccess(false);
          onClose();
        }}
      >
        <div
          className="card"
          style={{
            maxWidth: "460px",
            width: "100%",
            padding: "2.25rem",
            backgroundColor: "#ffffff",
            borderRadius: "1.5rem",
            border: "1px solid #e2e8f0",
            boxShadow: "0 25px 50px -12px rgba(15, 23, 42, 0.25)",
            textAlign: "center",
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div
            style={{
              width: "72px",
              height: "72px",
              margin: "0 auto 1.25rem",
              background: "#ecfdf5",
              border: "2px solid #a7f3d0",
              borderRadius: "50%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <FiCheckCircle
              style={{ width: "36px", height: "36px", color: "#059669" }}
            />
          </div>
          <h2
            style={{
              margin: "0 0 0.35rem",
              fontSize: "1.4rem",
              fontWeight: 700,
              color: "#0f172a",
            }}
          >
            Ticket Submitted!
          </h2>
          <p
            style={{
              color: "#64748b",
              fontSize: "0.9rem",
              marginBottom: "1.5rem",
            }}
          >
            Your support request has been logged into the system.
          </p>
          <div
            style={{
              background: "#f8fafc",
              border: "1.5px solid #cbd5e1",
              borderRadius: "1rem",
              padding: "1.15rem",
              marginBottom: "1rem",
            }}
          >
            <p
              style={{
                fontSize: "0.72rem",
                color: "#64748b",
                marginBottom: "0.35rem",
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: "0.06em",
              }}
            >
              Official Ticket Number
            </p>
            <p
              style={{
                fontSize: "1.6rem",
                fontWeight: 800,
                color: "var(--primary)",
                fontFamily: "monospace",
                margin: 0,
              }}
            >
              {ticketId}
            </p>
          </div>
          <p
            style={{
              fontSize: "0.8rem",
              color: "#94a3b8",
              marginBottom: "1.5rem",
            }}
          >
            Please keep this reference ID for tracking your request.
          </p>
          <button
            className="btn btn-primary w-full"
            style={{
              borderRadius: "9999px",
              height: "44px",
              fontWeight: 600,
            }}
            onClick={() => {
              setShowSuccess(false);
              onClose();
            }}
          >
            <FiCheckCircle size={18} /> Done
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="tfm-overlay"
      onClick={onClose}
    >
      <style>{`
        .tfm-overlay {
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
        .tfm-dialog {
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
        .tfm-header {
          padding: 0.9rem 1.5rem;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 1rem;
          border-bottom: 1px solid #f1f5f9;
          background: #ffffff;
          flex-shrink: 0;
        }
        .tfm-brand-icon {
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
        .tfm-title-badge {
          display: inline-flex;
          align-items: center;
          padding: 0.15rem 0.6rem;
          border-radius: 9999px;
          background: #eff6ff;
          color: #2563eb;
          font-size: 0.72rem;
          font-weight: 700;
          letter-spacing: 0.02em;
          border: 1px solid #bfdbfe;
        }
        .tfm-step-Track {
          display: inline-flex;
          align-items: center;
          background: #f1f5f9;
          padding: 0.22rem;
          border-radius: 9999px;
          gap: 0.22rem;
        }
        .tfm-step-pill {
          display: inline-flex;
          align-items: center;
          gap: 0.38rem;
          padding: 0.32rem 0.8rem;
          border-radius: 9999px;
          font-size: 0.74rem;
          font-weight: 600;
          color: #64748b;
          background: transparent;
          border: none;
          outline: none;
          cursor: pointer;
          transition: all 0.15s ease;
          white-space: nowrap;
        }
        .tfm-step-pill:focus {
          outline: none;
        }
        .tfm-step-pill.active {
          background: #ffffff;
          color: #0f172a;
          box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
        }
        .tfm-step-pill:hover {
          color: #0f172a;
        }
        .tfm-close-btn {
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
        .tfm-close-btn:hover {
          background: #f1f5f9;
          color: #0f172a;
        }
        .tfm-body {
          padding: 0.75rem 1.5rem;
          overflow-y: auto;
          flex: 1;
          display: flex;
          flex-direction: column;
          gap: 0.65rem;
          background: #ffffff;
        }
        .tfm-section-card {
          border: 1px solid #e2e8f0;
          border-radius: 1rem;
          padding: 0.75rem 1.15rem;
          background: #ffffff;
          display: flex;
          flex-direction: column;
          gap: 0.55rem;
          box-shadow: 0 1px 2px rgba(15, 23, 42, 0.02);
        }
        .tfm-section-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 0.75rem;
          flex-wrap: wrap;
        }
        .tfm-section-title-wrap {
          display: flex;
          align-items: center;
          gap: 0.55rem;
        }
        .tfm-section-icon {
          width: 26px;
          height: 26px;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }
        .tfm-section-title {
          font-size: 0.76rem;
          font-weight: 800;
          letter-spacing: 0.05em;
          text-transform: uppercase;
          color: #0f172a;
          margin: 0;
        }
        .tfm-badge-muted {
          display: inline-flex;
          align-items: center;
          padding: 0.18rem 0.65rem;
          border-radius: 9999px;
          background: #f1f5f9;
          color: #475569;
          font-size: 0.7rem;
          font-weight: 600;
        }
        .tfm-badge-emerald {
          display: inline-flex;
          align-items: center;
          gap: 0.35rem;
          padding: 0.2rem 0.7rem;
          border-radius: 9999px;
          background: #ecfdf5;
          color: #047857;
          border: 1px solid #a7f3d0;
          font-size: 0.7rem;
          font-weight: 600;
        }
        .tfm-quick-action {
          display: inline-flex;
          align-items: center;
          gap: 0.35rem;
          background: transparent;
          border: none;
          color: #047857;
          font-size: 0.74rem;
          font-weight: 700;
          cursor: pointer;
          padding: 0.15rem 0.45rem;
          border-radius: 0.5rem;
          transition: background 0.15s ease;
        }
        .tfm-quick-action:hover {
          background: #ecfdf5;
        }
        .tfm-field-label {
          display: block;
          font-size: 0.68rem;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: #475569;
          margin-bottom: 0.28rem;
        }
        .tfm-input {
          width: 100%;
          height: 38px;
          padding: 0 0.85rem;
          border-radius: 0.65rem;
          border: 1px solid #e2e8f0;
          background: #ffffff;
          color: #0f172a;
          font-size: 0.85rem;
          font-weight: 600;
          transition: all 0.15s ease;
        }
        .tfm-input::placeholder {
          color: #94a3b8;
          font-weight: 400;
        }
        .tfm-input:focus {
          outline: none;
          border-color: #2563eb;
          box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.1);
        }
        /* Override SearchableSelect & Shadcn Select inside modal */
        .tfm-dialog .form-group {
          margin-bottom: 0;
        }
        .tfm-dialog .form-label {
          font-size: 0.68rem !important;
          font-weight: 700 !important;
          text-transform: uppercase !important;
          letter-spacing: 0.04em !important;
          color: #475569 !important;
          margin-bottom: 0.28rem !important;
        }
        .tfm-dialog .form-label svg {
          display: none;
        }
        .tfm-dialog .form-select,
        .tfm-dialog .shadcn-select-trigger {
          height: 38px !important;
          min-height: 38px !important;
          border-radius: 0.65rem !important;
          border: 1px solid #e2e8f0 !important;
          background: #ffffff !important;
          font-size: 0.85rem !important;
          font-weight: 600 !important;
          color: #0f172a !important;
          box-shadow: none !important;
        }
        .tfm-dialog .form-select:focus,
        .tfm-dialog .shadcn-select-trigger:focus {
          border-color: #2563eb !important;
          box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.1) !important;
        }
        .tfm-pill-group {
          display: grid;
          gap: 0.45rem;
        }
        .tfm-choice-pill {
          height: 38px;
          border-radius: 0.65rem;
          border: 1px solid #e2e8f0;
          background: #f8fafc;
          color: #475569;
          font-size: 0.82rem;
          font-weight: 600;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 0.4rem;
          transition: all 0.15s ease;
          padding: 0 0.75rem;
        }
        .tfm-choice-pill:hover {
          background: #f1f5f9;
          border-color: #cbd5e1;
        }
        .tfm-choice-pill.active-low {
          background: #ecfdf5;
          border-color: #6ee7b7;
          color: #047857;
          font-weight: 700;
        }
        .tfm-choice-pill.active-medium {
          background: #eff6ff;
          border-color: #93c5fd;
          color: #1d4ed8;
          font-weight: 700;
        }
        .tfm-choice-pill.active-high {
          background: #fdf2f8;
          border-color: #f9a8d4;
          color: #be185d;
          font-weight: 700;
        }
        .tfm-choice-pill.active-error-type {
          background: #eef2ff;
          border-color: #a5b4fc;
          color: #4338ca;
          font-weight: 700;
        }
        .tfm-quick-notes-bar {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 0.35rem;
        }
        .tfm-quick-chip {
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
        .tfm-quick-chip:hover {
          background: #e2e8f0;
          color: #0f172a;
        }
        .tfm-textarea {
          width: 100%;
          border-radius: 0.7rem;
          border: 1px solid #e2e8f0;
          background: #ffffff;
          color: #0f172a;
          font-size: 0.85rem;
          padding: 0.6rem 0.85rem;
          min-height: 64px;
          resize: none;
          font-family: inherit;
          transition: all 0.15s ease;
        }
        .tfm-textarea::placeholder {
          color: #94a3b8;
        }
        .tfm-textarea:focus {
          outline: none;
          border-color: #2563eb;
          box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.1);
        }
        .tfm-footer {
          padding: 0.75rem 1.5rem;
          border-top: 1px solid #e2e8f0;
          background: #ffffff;
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-shrink: 0;
        }
        .tfm-cancel-btn {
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
        .tfm-cancel-btn:hover {
          background: #f1f5f9;
          color: #0f172a;
        }
        .tfm-submit-btn {
          display: inline-flex;
          align-items: center;
          gap: 0.55rem;
          background: linear-gradient(135deg, #2563eb 0%, #1e40af 100%);
          color: #ffffff;
          border: none;
          border-radius: 9999px;
          padding: 0.58rem 1.35rem;
          font-size: 0.84rem;
          font-weight: 700;
          cursor: pointer;
          box-shadow: 0 4px 12px rgba(37, 99, 235, 0.25);
          transition: all 0.18s ease;
        }
        .tfm-submit-btn:hover:not(:disabled) {
          transform: translateY(-1px);
          box-shadow: 0 6px 16px rgba(37, 99, 235, 0.35);
        }
        .tfm-submit-btn:disabled {
          opacity: 0.6;
          cursor: not-allowed;
        }
        .tfm-grid-2 {
          display: grid;
          grid-template-columns: 1.2fr 1fr;
          gap: 0.85rem;
        }
        .tfm-grid-equal {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 0.85rem;
        }
        .tfm-grid-subject-attach {
          display: grid;
          grid-template-columns: 1.4fr 1fr;
          gap: 0.85rem;
          align-items: start;
        }
        @media (max-width: 720px) {
          .tfm-overlay {
            padding: 0;
            align-items: stretch;
          }
          .tfm-dialog {
            max-width: 100%;
            height: 100dvh;
            max-height: 100dvh;
            border-radius: 0;
            border: none;
          }
          .tfm-grid-2,
          .tfm-grid-equal {
            grid-template-columns: 1fr 1fr;
            gap: 0.55rem;
          }
          .tfm-header {
            padding: 0.65rem 0.9rem;
          }
          .tfm-body {
            padding: 0.6rem 0.85rem;
            gap: 0.5rem;
          }
          .tfm-section-card {
            padding: 0.6rem 0.75rem;
            gap: 0.45rem;
            border-radius: 0.85rem;
          }
          .tfm-input,
          .tfm-dialog .form-select,
          .tfm-dialog .shadcn-select-trigger,
          .tfm-choice-pill {
            height: 34px !important;
            min-height: 34px !important;
            font-size: 0.78rem !important;
            padding: 0 0.6rem;
          }
          .tfm-textarea {
            min-height: 52px;
            font-size: 0.78rem;
            padding: 0.45rem 0.65rem;
          }
          .tfm-footer {
            padding: 0.55rem 0.9rem;
          }
        }
        @media (max-width: 480px) {
          .tfm-grid-2 {
            grid-template-columns: 1fr;
          }
        }
      `}</style>

      <div className="tfm-dialog" onClick={(e) => e.stopPropagation()}>
        {/* Modal Header */}
        <div className="tfm-header">
          <div style={{ display: "flex", alignItems: "center", gap: "0.9rem" }}>
            <div className="tfm-brand-icon">
              <FiFileText size={20} />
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
                    fontSize: "1.2rem",
                    fontWeight: 800,
                    color: "#0f172a",
                    letterSpacing: "-0.01em",
                  }}
                >
                  Submit a Ticket
                </h2>
                <span className="tfm-title-badge">NEW REQUEST</span>
              </div>
              <p
                style={{
                  margin: "0.15rem 0 0",
                  fontSize: "0.78rem",
                  color: "#64748b",
                  fontWeight: 500,
                }}
              >
                Palayan City ICT Service Desk &bull; Technical Support &amp; Incident Record
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="tfm-close-btn"
            aria-label="Close modal"
          >
            <FiX size={20} />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <div className="tfm-body hide-scrollbar">
          <form
            onSubmit={handleSubmit}
            id="ticket-form"
            style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}
          >
            {errors.submit && (
              <div className="alert alert-error" style={{ margin: 0 }}>
                <FiAlertCircle /> {errors.submit}
              </div>
            )}

            {/* SECTION 1: REQUESTER & DEPARTMENT */}
            <div className="tfm-section-card" ref={section1Ref}>
              <div className="tfm-section-header">
                <div className="tfm-section-title-wrap">
                  <div
                    className="tfm-section-icon"
                    style={{ background: "#eff6ff", color: "#2563eb" }}
                  >
                    <FiUser size={14} />
                  </div>
                  <h3 className="tfm-section-title">
                    Requester Demographics &amp; Office
                  </h3>
                </div>
                <span className="tfm-badge-muted">Required Fields</span>
              </div>

              <div className="tfm-grid-2">
                <div>
                  <label className="tfm-field-label" htmlFor="modal-fullName">
                    Requester Full Name{" "}
                    <span style={{ color: "var(--danger)" }}>*</span>
                  </label>
                  <input
                    id="modal-fullName"
                    name="fullName"
                    type="text"
                    className="tfm-input"
                    placeholder="Ex. Juan Dela Cruz"
                    value={formData.fullName}
                    onChange={handleChange}
                  />
                  <ErrorText error={errors.fullName} />
                </div>

                <div>
                  <label className="tfm-field-label" htmlFor="modal-email">
                    Email Address{" "}
                    <span
                      style={{
                        color: "#94a3b8",
                        fontWeight: 500,
                        textTransform: "none",
                      }}
                    >
                      (Optional)
                    </span>
                  </label>
                  <input
                    id="modal-email"
                    name="email"
                    type="email"
                    className="tfm-input"
                    placeholder="juandelacruz@example.com"
                    value={formData.email}
                    onChange={handleChange}
                  />
                </div>
              </div>

              <div className="tfm-grid-equal">
                <SearchableSelect
                  label="Office / Department"
                  icon={FiMapPin}
                  options={offices}
                  value={formData.officeId}
                  onChange={handleChange}
                  placeholder="Select an office"
                  error={errors.officeId}
                  required
                  modal
                />

                <div>
                  <label
                    className="tfm-field-label"
                    htmlFor="modal-categoryId"
                  >
                    Service Category{" "}
                    <span style={{ color: "var(--danger)" }}>*</span>
                  </label>
                  <Select
                    value={formData.categoryId}
                    onValueChange={(value) =>
                      handleSelectChange("categoryId", value)
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select a category" />
                    </SelectTrigger>
                    <SelectContent>
                      {categories.map((cat) => (
                        <SelectItem key={cat.id} value={cat.id}>
                          {cat.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <ErrorText error={errors.categoryId} />
                </div>
              </div>
            </div>

            {/* SECTION 2: TICKET CLASSIFICATION & PRIORITY */}
            <div className="tfm-section-card">
              <div className="tfm-section-header">
                <div className="tfm-section-title-wrap">
                  <div
                    className="tfm-section-icon"
                    style={{ background: "#f3e8ff", color: "#7c3aed" }}
                  >
                    <FiTag size={14} />
                  </div>
                  <h3 className="tfm-section-title">
                    Classification &amp; Urgency Level
                  </h3>
                </div>
              </div>

              <div className="tfm-grid-equal">
                {/* Priority Segmented Pills */}
                <div>
                  <label className="tfm-field-label">
                    Priority Level{" "}
                    <span style={{ color: "var(--danger)" }}>*</span>
                  </label>
                  <div
                    className="tfm-pill-group"
                    style={{ gridTemplateColumns: "repeat(3, 1fr)" }}
                  >
                    {["Low", "Medium", "High"].map((level) => {
                      const isActive = formData.priority === level;
                      const activeClass = isActive
                        ? `active-${level.toLowerCase()}`
                        : "";
                      return (
                        <button
                          key={level}
                          type="button"
                          className={`tfm-choice-pill ${activeClass}`}
                          onClick={() => handleSelectChange("priority", level)}
                        >
                          {level}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Error Type Segmented Pills */}
                <div>
                  <label className="tfm-field-label">
                    Error Type <span style={{ color: "var(--danger)" }}>*</span>
                  </label>
                  <div
                    className="tfm-pill-group"
                    style={{ gridTemplateColumns: "repeat(2, 1fr)" }}
                  >
                    {["User Error", "System Error"].map((type) => {
                      const isActive = formData.errorType === type;
                      return (
                        <button
                          key={type}
                          type="button"
                          className={`tfm-choice-pill ${
                            isActive ? "active-error-type" : ""
                          }`}
                          onClick={() => handleSelectChange("errorType", type)}
                        >
                          {type}
                        </button>
                      );
                    })}
                  </div>
                  <ErrorText error={errors.errorType} />
                </div>
              </div>
            </div>

            {/* SECTION 3: ISSUE DETAILS & REMARKS */}
            <div className="tfm-section-card" ref={section2Ref}>
              <div className="tfm-section-header">
                <div className="tfm-section-title-wrap">
                  <div
                    className="tfm-section-icon"
                    style={{ background: "#ecfdf5", color: "#059669" }}
                  >
                    <FiShield size={14} />
                  </div>
                  <h3 className="tfm-section-title">
                    Issue Verification &amp; Technical Remarks
                  </h3>
                </div>
              </div>

              {/* Subject */}
              <div>
                <label className="tfm-field-label" htmlFor="modal-subject">
                  Subject <span style={{ color: "var(--danger)" }}>*</span>
                </label>
                <input
                  id="modal-subject"
                  name="subject"
                  type="text"
                  className="tfm-input"
                  placeholder="Brief summary of your request..."
                  value={formData.subject}
                  onChange={handleChange}
                />
                <ErrorText error={errors.subject} />
              </div>

              {/* Description */}
              <div>
                <label className="tfm-field-label" htmlFor="modal-description">
                  Description <span style={{ color: "var(--danger)" }}>*</span>
                </label>
                <textarea
                  id="modal-description"
                  name="description"
                  className="tfm-textarea"
                  placeholder="Provide details about your request..."
                  value={formData.description}
                  onChange={handleChange}
                  rows={2}
                />
                <ErrorText error={errors.description} />
              </div>

              {/* Attachment */}
              <div>
                <label className="tfm-field-label">
                  Attachment{" "}
                  <span
                    style={{
                      color: "#94a3b8",
                      fontWeight: 500,
                      textTransform: "none",
                    }}
                  >
                    (Optional)
                  </span>
                </label>
                {!attachment ? (
                  <div style={{ position: "relative" }}>
                    <input
                      type="file"
                      id="modal-attachment"
                      onChange={(e) => {
                        if (e.target.files && e.target.files[0]) {
                          setAttachment(e.target.files[0]);
                        }
                      }}
                      style={{
                        position: "absolute",
                        width: "100%",
                        height: "100%",
                        opacity: 0,
                        cursor: "pointer",
                        zIndex: 2,
                      }}
                    />
                    <div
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
                        cursor: "pointer",
                        padding: "0 0.75rem",
                      }}
                    >
                      <FiPaperclip size={14} style={{ flexShrink: 0 }} />
                      <span>Click or drag to attach a file</span>
                    </div>
                  </div>
                ) : (
                  <div
                    style={{
                      height: "36px",
                      padding: "0 0.85rem",
                      borderRadius: "0.65rem",
                      border: "1px solid #bfdbfe",
                      background: "#eff6ff",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <span
                      style={{
                        fontSize: "0.8rem",
                        fontWeight: 600,
                        color: "#1e40af",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                        display: "flex",
                        alignItems: "center",
                        gap: "0.4rem",
                        flex: 1,
                        paddingRight: "0.5rem",
                      }}
                    >
                      <FiPaperclip size={13} style={{ flexShrink: 0 }} />
                      {attachment.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => setAttachment(null)}
                      style={{
                        background: "transparent",
                        border: "none",
                        color: "var(--danger)",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        padding: "0.2rem",
                      }}
                      title="Remove attachment"
                    >
                      <FiTrash2 size={15} />
                    </button>
                  </div>
                )}
              </div>
            </div>
          </form>
        </div>

        {/* Modal Footer */}
        <div className="tfm-footer">
          <button
            type="button"
            className="tfm-cancel-btn"
            onClick={onClose}
          >
            <FiX size={16} /> Cancel
          </button>

          <button
            type="submit"
            form="ticket-form"
            className="tfm-submit-btn"
            disabled={loading}
          >
            {loading ? (
              <>
                <div
                  className="spinner"
                  style={{
                    width: "16px",
                    height: "16px",
                    borderColor: "rgba(255,255,255,0.3)",
                    borderTopColor: "#ffffff",
                  }}
                />
                Submitting...
              </>
            ) : (
              <>
                Submit Ticket <FiArrowRight size={16} />
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

export default TicketFormModal;
