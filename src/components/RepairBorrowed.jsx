import { useState, useEffect, useRef } from "react";
import { supabase } from "../supabaseClient";
import { useConfirm } from "./ConfirmProvider";
import { useToast } from "./ui/use-toast";
import SignatureCanvas from "react-signature-canvas";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import SearchableSelect from "./SearchableSelect";
import wacomstu540 from "../utils/WebHIDWacom";
import {
  FiPlus,
  FiX,
  FiTool,
  FiMapPin,
  FiUser,
  FiTrash2,
  FiInbox,
  FiAlertCircle,
  FiCheckCircle,
  FiMonitor,
  FiPrinter,
  FiCpu,
  FiHardDrive,
  FiCamera,
  FiTag,
  FiCalendar,
  FiEdit2,
  FiBox,
  FiSearch,
  FiFilter,
  FiChevronDown,
  FiDownload,
} from "react-icons/fi";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { format } from "date-fns";

const UNIT_TYPES = [
  { id: "computer", label: "Computer", icon: <FiCpu size={18} /> },
  { id: "laptop", label: "Laptop", icon: <FiHardDrive size={18} /> },
  { id: "printer", label: "Printer", icon: <FiPrinter size={18} /> },
  { id: "monitor", label: "Monitor", icon: <FiMonitor size={18} /> },
  { id: "scanner", label: "Scanner", icon: <FiCamera size={18} /> },
  { id: "projector", label: "Projector", icon: <FiTool size={18} /> },
  { id: "ups", label: "UPS", icon: <FiTool size={18} /> },
  { id: "keyboard", label: "Keyboard", icon: <FiTool size={18} /> },
  { id: "mouse", label: "Mouse", icon: <FiTool size={18} /> },
  { id: "avr", label: "AVR", icon: <FiTool size={18} /> },
  { id: "whitescreen", label: "White Screen", icon: <FiMonitor size={18} /> },
  { id: "others", label: "Others", icon: <FiTool size={18} /> },
];

const BARANGAYS = [
  "Atate",
  "Aulo",
  "Bagong Buhay",
  "Bo. Militar (Fort Magsaysay)",
  "Caballero (Poblacion)",
  "Caimito (Poblacion)",
  "Doña Josefa",
  "Ganaderia (Poblacion)",
  "Imelda Valley I",
  "Imelda Valley II",
  "Langka",
  "Malate (Poblacion)",
  "Maligaya",
  "Manacnac",
  "Mapaet/Mapait",
  "Marcos Village",
  "Popolon (Pagas)",
  "Santolan (Poblacion)",
  "Sapang Buho",
  "Singalat",
];

const EMPTY_FORM = {
  entityType: "office",
  officeId: "",
  barangay: "",
  category: "",
  name: "",
  receivedBy: "",
  officerInCharge: "",
  date: "",
  model: "",
  description: "",
  scanned_barcodes: [],
  signature: "",
};

function RepairBorrowed() {
  const { confirm, alert } = useConfirm();
  const { toast } = useToast();
  const [records, setRecords] = useState([]);
  const [offices, setOffices] = useState([]);
  const [officers, setOfficers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [formErrors, setFormErrors] = useState({});
  const [selectedUnits, setSelectedUnits] = useState({});
  const sigPad = useRef(null);

  // Wacom STU-540 Integration State
  const [wacomDevice, setWacomDevice] = useState(null);
  const [isWacomConnected, setIsWacomConnected] = useState(false);
  const [wacomConnecting, setWacomConnecting] = useState(false);
  const wacomCtx = useRef(null);
  const wacomCanvasRef = useRef(null);
  const lastPoint = useRef(null);

  // '”€'”€ View / edit state '”€'”€
  const [viewRecord, setViewRecord] = useState(null);
  const [editData, setEditData] = useState({});
  const [editUnits, setEditUnits] = useState({});
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState("");
  const [editDirty, setEditDirty] = useState(false);
  const [lastSaved, setLastSaved] = useState(null);
  const [statusConfirmModal, setStatusConfirmModal] = useState(null);

  // ── Return state ──
  const [returnRecord, setReturnRecord] = useState(null);
  const [returnForm, setReturnForm] = useState({
    officerInCharge: "",
    preInspection: "",
    actionsTaken: "",
    resultOutcome: "",
    handedOverTo: "",
  });
  const [returnSubmitting, setReturnSubmitting] = useState(false);
  const [returnError, setReturnError] = useState("");

  // ── Filter bar state ──
  const [rbSearch, setRbSearch] = useState("");
  const [rbOffice, setRbOffice] = useState("");
  const [rbCategory, setRbCategory] = useState("");
  const [rbUnit, setRbUnit] = useState("");
  const [rbStatus, setRbStatus] = useState("");
  const [showRbOfficeDD, setShowRbOfficeDD] = useState(false);
  const [showRbCategoryDD, setShowRbCategoryDD] = useState(false);
  const [showRbUnitDD, setShowRbUnitDD] = useState(false);
  const [showRbStatusDD, setShowRbStatusDD] = useState(false);
  const [showRbFilters, setShowRbFilters] = useState(false);

  // Barcode specific inputs
  const [addBarcode, setAddBarcode] = useState("");
  const [editBarcode, setEditBarcode] = useState("");
  // Already-borrowed barcode warnings
  const [borrowedWarnAdd, setBorrowedWarnAdd] = useState("");
  const [borrowedWarnEdit, setBorrowedWarnEdit] = useState("");
  // Map: barcode → { model, unitId } so removal stays in sync
  const [barcodeModelMap, setBarcodeModelMap] = useState({});

  useEffect(() => {
    fetchOffices();
    fetchOfficers();
    fetchRecords();
  }, []);

  // '”€'”€ Data fetching '”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€
  const fetchOffices = async () => {
    try {
      const { data, error } = await supabase
        .from("offices")
        .select("*")
        .eq("is_active", true)
        .order("name");
      if (error) throw error;
      setOffices(data || []);
    } catch (err) {
      console.error("Error fetching offices:", err);
    }
  };

  const fetchOfficers = async () => {
    try {
      const { data, error } = await supabase
        .from("officers")
        .select("*")
        .eq("is_active", true)
        .order("name");
      if (error) throw error;
      setOfficers(data || []);
    } catch (err) {
      console.error("Error fetching officers:", err);
    }
  };

  const fetchRecords = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from("repair_borrowed")
        .select("*, offices(name)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      setRecords(data || []);
    } catch (err) {
      console.error("Error fetching repair/borrowed records:", err);
    } finally {
      setLoading(false);
    }
  };

  // '”€'”€ Unit type button handler '”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€
  const handleUnitClick = (unitId) => {
    setSelectedUnits((prev) => ({
      ...prev,
      [unitId]: (prev[unitId] || 0) + 1,
    }));
  };

  const handleUnitRemove = (unitId) => {
    setSelectedUnits((prev) => {
      const next = { ...prev };
      if (next[unitId] > 1) {
        next[unitId] -= 1;
      } else {
        delete next[unitId];
      }
      return next;
    });
  };

  // '”€'”€ Form helpers '”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€
  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (formErrors[name]) {
      setFormErrors((prev) => ({ ...prev, [name]: "" }));
    }
  };

  const validate = () => {
    const errs = {};
    if (formData.entityType === "office" && !formData.officeId)
      errs.officeId = "Please select an office";
    if (formData.entityType === "barangay" && !formData.barangay)
      errs.barangay = "Please select a barangay";
    if (!formData.category) errs.category = "Please select a category";
    if (Object.keys(selectedUnits).length === 0)
      errs.units = "Please select at least one unit type";
    if (formData.category === "Borrowed") {
      if (isWacomConnected) {
        // Simple check for Wacom: if they started drawing, they're good (we clear when we open)
        // A real check might involve inspecting if the canvas is completely blank
      } else if (sigPad.current && sigPad.current.isEmpty()) {
        errs.signature = "Signature is required for borrowed items";
      }
    }
    setFormErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;

    setSubmitting(true);
    setError("");

    try {
      // Build units array: [{ type, quantity }]
      const units = Object.entries(selectedUnits).map(([type, quantity]) => ({
        type,
        quantity,
      }));

      let signatureData = null;
      if (formData.category === "Borrowed") {
        if (isWacomConnected && wacomCanvasRef.current) {
          // Check if canvas is actually drawn on (simple approach: it might be blank, but assuming user writes if connected)
          signatureData = wacomCanvasRef.current.toDataURL("image/png");
        } else if (sigPad.current && !sigPad.current.isEmpty()) {
          signatureData = sigPad.current
            .getTrimmedCanvas()
            .toDataURL("image/png");
        }
      }

      const { error: insertError } = await supabase
        .from("repair_borrowed")
        .insert([
          {
            entity_type: formData.entityType,
            office_id:
              formData.entityType === "office"
                ? formData.officeId || null
                : null,
            barangay:
              formData.entityType === "barangay"
                ? formData.barangay || null
                : null,
            category: formData.category || null,
            name: formData.name.trim() || null,
            received_by: formData.receivedBy?.trim() || null,
            officer_in_charge: formData.officerInCharge?.trim() || null,
            units,
            date: formData.date || new Date().toISOString(),
            model: formData.model.trim() || null,
            description: formData.description.trim() || null,
            status: formData.category === "Borrowed" ? "Borrowed" : "Repairing",
            scanned_barcodes: formData.scanned_barcodes || [],
            signature: signatureData,
          },
        ]);

      if (insertError) throw insertError;

      // Sync with inventory tracking
      if (formData.scanned_barcodes && formData.scanned_barcodes.length > 0) {
        await supabase
          .from("inventory_items")
          .update({
            status: formData.category === "Borrowed" ? "Borrowed" : "Repairing",
          })
          .in("barcode", formData.scanned_barcodes);
      }

      toast({
        title: "Record Saved",
        description: `Repair/Borrow record for "${formData.name}" has been saved successfully.`,
        variant: "success"
      });
      closeModal();
      fetchRecords();
    } catch (err) {
      console.error("Error saving record:", err);
      setError("Failed to save record. Please try again.");
      toast({
        title: "Error Saving Record",
        description: err.message || "Failed to save record. Please try again.",
        variant: "destructive"
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id) => {
    const isConfirmed = await confirm({
      title: "Delete Record",
      message: "Delete this record? This cannot be undone.\n\nIf this is a Borrowed record, all borrowed items will be marked Available again.",
      isDestructive: true
    });
    if (!isConfirmed) return;
    try {
      // Find the record in local state so we have its barcodes & category
      const record = records.find((r) => r.id === id);

      // If it's a Borrowed record with scanned barcodes, reset them to Available
      if (
        record?.category === "Borrowed" &&
        Array.isArray(record.scanned_barcodes) &&
        record.scanned_barcodes.length > 0
      ) {
        const { error: updateErr } = await supabase
          .from("inventory_items")
          .update({ status: "Available" })
          .in("barcode", record.scanned_barcodes);

        if (updateErr) {
          console.error("Error resetting inventory status:", updateErr);
          // Non-fatal — still proceed with delete
        }
      }

      const { error: delErr } = await supabase
        .from("repair_borrowed")
        .delete()
        .eq("id", id);
      if (delErr) throw delErr;
      toast({
        title: "Record Deleted",
        description: "Repair/Borrow record has been deleted successfully.",
        variant: "success"
      });
      fetchRecords();
    } catch (err) {
      console.error("Error deleting record:", err);
      toast({
        title: "Error Deleting Record",
        description: err.message || "Failed to delete record.",
        variant: "destructive"
      });
    }
  };

  const handleWacomConnect = async () => {
    try {
      setWacomConnecting(true);
      let device = new wacomstu540();
      if (!device) {
        await alert({
          title: "Browser Not Supported",
          message: "WebHID is not supported in this browser. Please use Chrome or Edge."
        });
        setWacomConnecting(false);
        return;
      }

      const res = await device.connect();
      if (res) {
        setWacomDevice(device);
        setIsWacomConnected(true);

        await device.setInking(true);
        await device.clearScreen();

        device.onPenData((data) => {
          // Lazy init canvas ctx since JSX relies on isWacomConnected state to render it
          if (!wacomCtx.current && wacomCanvasRef.current) {
            const ctx = wacomCanvasRef.current.getContext("2d");
            ctx.lineCap = "round";
            ctx.lineJoin = "round";
            wacomCtx.current = ctx;
          }

          if (!wacomCtx.current || !wacomCanvasRef.current) return;
          const ctx = wacomCtx.current;

          if (data.sw || data.press > 0) {
            // Pen is touching
            if (!lastPoint.current) {
              lastPoint.current = { x: data.cx, y: data.cy };
            } else {
              ctx.beginPath();
              ctx.moveTo(lastPoint.current.x, lastPoint.current.y);
              ctx.lineTo(data.cx, data.cy);
              // Canvas is 800x480 but scaled down in the UI, base thickness needs to be higher
              ctx.lineWidth = 4 + data.press * 6;
              ctx.strokeStyle = "black";
              ctx.stroke();
              lastPoint.current = { x: data.cx, y: data.cy };
            }
          } else {
            // Pen lifted
            lastPoint.current = null;
          }
        });
      } else {
        await alert({
          title: "Connection Failed",
          message: "Failed to connect to Wacom STU device."
        });
      }
    } catch (e) {
      console.error(e);
      await alert({ title: "Error", message: "Error connecting to Wacom device: " + e.message });
    } finally {
      setWacomConnecting(false);
    }
  };

  const clearWacom = async () => {
    if (wacomDevice && isWacomConnected) {
      await wacomDevice.clearScreen();
    }
    if (wacomCanvasRef.current && wacomCtx.current) {
      wacomCtx.current.clearRect(
        0,
        0,
        wacomCanvasRef.current.width,
        wacomCanvasRef.current.height,
      );
    }
  };

  const openModal = () => {
    setFormData(EMPTY_FORM);
    setSelectedUnits({});
    setFormErrors({});
    setError("");
    setBarcodeModelMap({});
    setShowModal(true);

    // Clear device screen if connected
    if (isWacomConnected && wacomDevice) {
      wacomDevice.clearScreen().catch((e) => console.error(e));
      if (wacomCanvasRef.current && wacomCtx.current) {
        wacomCtx.current.clearRect(
          0,
          0,
          wacomCanvasRef.current.width,
          wacomCanvasRef.current.height,
        );
      }
    }
  };

  const closeModal = () => {
    setShowModal(false);
    setFormData(EMPTY_FORM);
    setSelectedUnits({});
    setFormErrors({});
    setError("");
    setBarcodeModelMap({});
  };

  // '”€'”€ View / Edit handlers '”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€
  const openViewModal = (rec) => {
    setViewRecord(rec);
    setEditData({
      entityType: rec.entity_type || "office",
      officeId: rec.office_id || "",
      barangay: rec.barangay || "",
      category: rec.category || "",
      name: rec.name || "",
      receivedBy: rec.received_by || "",
      officerInCharge: rec.officer_in_charge || "",
      date: rec.date || "",
      model: rec.model || "",
      description: rec.description || "",
      status: rec.status || "",
      scanned_barcodes: rec.scanned_barcodes || [],
      signature: rec.signature || "",
    });
    // Convert units array to {id: qty} map
    const unitMap = {};
    (rec.units || []).forEach((u) => {
      unitMap[u.type] = u.quantity;
    });
    setEditUnits(unitMap);
    setEditError("");
  };

  const closeViewModal = () => {
    setViewRecord(null);
    setEditData({});
    setEditUnits({});
    setEditError("");
    setEditDirty(false);
    setLastSaved(null);
    setStatusConfirmModal(null);
  };

  const handleEditChange = (e) => {
    const { name, value } = e.target;
    setEditData((prev) => ({ ...prev, [name]: value }));
    setEditDirty(true);
    setLastSaved(null);
  };

  const handleEditUnitClick = (unitId) => {
    setEditUnits((prev) => ({ ...prev, [unitId]: (prev[unitId] || 0) + 1 }));
    setEditDirty(true);
    setLastSaved(null);
  };

  const handleEditUnitRemove = (unitId) => {
    setEditUnits((prev) => {
      const next = { ...prev };
      if (next[unitId] > 1) next[unitId] -= 1;
      else delete next[unitId];
      return next;
    });
    setEditDirty(true);
    setLastSaved(null);
  };

  // '”€'”€ Return handlers '”€'”€
  const openReturnModal = (rec) => {
    setReturnRecord(rec);
    setReturnForm({
      officerInCharge: "",
      preInspection: "",
      actionsTaken: "",
      resultOutcome: "",
      handedOverTo: "",
    });
    setReturnError("");
  };

  const closeReturnModal = () => {
    setReturnRecord(null);
    setReturnForm({
      officerInCharge: "",
      preInspection: "",
      actionsTaken: "",
      resultOutcome: "",
      handedOverTo: "",
    });
    setReturnError("");
  };

  const handleReturnChange = (e) => {
    const { name, value } = e.target;
    setReturnForm((prev) => ({ ...prev, [name]: value }));
  };

  const handleReturnSubmit = async (e) => {
    e.preventDefault();
    setReturnSubmitting(true);
    setReturnError("");

    try {
      const { error: updErr } = await supabase
        .from("repair_borrowed")
        .update({
          status: "Returned",
          returned_date: new Date().toISOString(),
          return_officer_in_charge: returnForm.officerInCharge.trim() || null,
          pre_inspection: returnForm.preInspection.trim() || null,
          actions_taken: returnForm.actionsTaken.trim() || null,
          result_outcome: returnForm.resultOutcome.trim() || null,
          handed_over_to: returnForm.handedOverTo.trim() || null,
        })
        .eq("id", returnRecord.id);

      if (updErr) throw updErr;

      // Update inventory items status to Available
      if (
        returnRecord.scanned_barcodes &&
        returnRecord.scanned_barcodes.length > 0
      ) {
        await supabase
          .from("inventory_items")
          .update({ status: "Available" })
          .in("barcode", returnRecord.scanned_barcodes);
      }

      toast({
        title: "Equipment Returned",
        description: "Equipment return has been processed successfully.",
        variant: "success"
      });
      closeReturnModal();
      fetchRecords();
    } catch (err) {
      console.error("Return error:", err);
      setReturnError("Failed to process return. Please check your connection.");
      toast({
        title: "Return Error",
        description: err.message || "Failed to process return.",
        variant: "destructive"
      });
    } finally {
      setReturnSubmitting(false);
    }
  };

  // '”€'”€ Barcode handlers '”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€
  const handleAddBarcodeKeyDown = async (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      const code = addBarcode.trim();
      setBorrowedWarnAdd("");
      if (code && !formData.scanned_barcodes.includes(code)) {
        if (formData.category === "Borrowed") {
          try {
            const { data, error } = await supabase
              .from("inventory_items")
              .select("model, category, status")
              .eq("barcode", code)
              .maybeSingle();

            if (error) console.error("Supabase fetch error (Add):", error);

            // '”€'”€ Block if already borrowed '”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€
            if (data && data.status === "Borrowed") {
              const modelName = data.model
                ? `"${data.model}"`
                : `barcode ${code}`;
              setBorrowedWarnAdd(
                `${modelName} is already borrowed and has not been returned yet.`,
              );
              setAddBarcode("");
              return;
            }

            if (data && (data.model || data.category)) {
              let matchedUnitId = null;
              // Append model
              if (data.model) {
                setFormData((p) => ({
                  ...p,
                  model: p.model ? `${p.model}, ${data.model}` : data.model,
                }));
              }
              // Increment unit count
              const categoryName = data.category || "";
              const matchedUnit =
                UNIT_TYPES.find(
                  (u) => u.label.toLowerCase() === categoryName.toLowerCase(),
                ) || UNIT_TYPES.find((u) => u.id === "others");

              if (matchedUnit) {
                matchedUnitId = matchedUnit.id;
                setSelectedUnits((prev) => ({
                  ...prev,
                  [matchedUnitId]: Number(prev[matchedUnitId] || 0) + 1,
                }));
                if (formErrors.units)
                  setFormErrors((p) => ({ ...p, units: "" }));
              }
              // Record mapping so removal can undo both model text + unit
              setBarcodeModelMap((prev) => ({
                ...prev,
                [code]: { model: data.model || null, unitId: matchedUnitId },
              }));
            }
          } catch (err) {
            console.error("Error auto-fetching item:", err);
          }
        }
        setFormData((p) => ({
          ...p,
          scanned_barcodes: [...(p.scanned_barcodes || []), code],
        }));
      }
      setAddBarcode("");
    }
  };

  const handleRemoveAddBarcode = (code) => {
    const entry = barcodeModelMap[code];
    setFormData((p) => {
      let newModel = p.model;
      if (entry?.model) {
        // Remove the exact model fragment (handles both middle and end positions)
        newModel = p.model
          .split(", ")
          .filter((m) => m !== entry.model)
          .join(", ");
      }
      return {
        ...p,
        scanned_barcodes: p.scanned_barcodes.filter((b) => b !== code),
        model: newModel,
      };
    });
    // Decrement the unit count that was auto-added for this barcode
    if (entry?.unitId) {
      setSelectedUnits((prev) => {
        const next = { ...prev };
        if ((next[entry.unitId] || 0) > 1) {
          next[entry.unitId] -= 1;
        } else {
          delete next[entry.unitId];
        }
        return next;
      });
    }
    // Clean up the map entry
    setBarcodeModelMap((prev) => {
      const next = { ...prev };
      delete next[code];
      return next;
    });
  };

  const handleEditBarcodeKeyDown = async (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      const code = editBarcode.trim();
      setBorrowedWarnEdit("");
      if (code && !(editData.scanned_barcodes || []).includes(code)) {
        if (editData.category === "Borrowed") {
          try {
            const { data, error } = await supabase
              .from("inventory_items")
              .select("model, category, status")
              .eq("barcode", code)
              .maybeSingle();

            if (error) console.error("Supabase fetch error (Edit):", error);

            // '”€'”€ Block if already borrowed '”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€
            if (data && data.status === "Borrowed") {
              const modelName = data.model
                ? `"${data.model}"`
                : `barcode ${code}`;
              setBorrowedWarnEdit(
                `${modelName} is already borrowed and has not been returned yet.`,
              );
              setEditBarcode("");
              return;
            }

            if (data && (data.model || data.category)) {
              if (data.model) {
                setEditData((p) => ({
                  ...p,
                  model: p.model ? `${p.model}, ${data.model}` : data.model,
                }));
              }
              const categoryName = data.category || "";
              const matchedUnit =
                UNIT_TYPES.find(
                  (u) => u.label.toLowerCase() === categoryName.toLowerCase(),
                ) || UNIT_TYPES.find((u) => u.id === "others");

              if (matchedUnit) {
                const unitId = matchedUnit.id;
                setEditUnits((prev) => ({
                  ...prev,
                  [unitId]: Number(prev[unitId] || 0) + 1,
                }));
              }
            }
          } catch (err) {
            console.error("Error auto-fetching item:", err);
          }
        }
        setEditData((p) => ({
          ...p,
          scanned_barcodes: [...(p.scanned_barcodes || []), code],
        }));
        setEditDirty(true);
        setLastSaved(null);
      }
      setEditBarcode("");
    }
  };

  const handleRemoveEditBarcode = (code) => {
    setEditData((p) => ({
      ...p,
      scanned_barcodes: (p.scanned_barcodes || []).filter((b) => b !== code),
    }));
    setEditDirty(true);
    setLastSaved(null);
  };

  // Auto-Save effect
  useEffect(() => {
    if (!viewRecord || !editDirty) return;

    const saveChanges = async () => {
      setEditSaving(true);
      setEditError("");
      try {
        const units = Object.entries(editUnits).map(([type, quantity]) => ({
          type,
          quantity,
        }));
        const { error: updErr } = await supabase
          .from("repair_borrowed")
          .update({
            entity_type: editData.entityType || "office",
            office_id:
              editData.entityType === "office"
                ? editData.officeId || null
                : null,
            barangay:
              editData.entityType === "barangay"
                ? editData.barangay || null
                : null,
            category: editData.category || null,
            name: editData.name.trim() || null,
            received_by: editData.receivedBy?.trim() || null,
            officer_in_charge: editData.officerInCharge?.trim() || null,
            date: editData.date || null,
            model: editData.model.trim() || null,
            description: editData.description.trim() || null,
            status: editData.status || null,
            returned_date:
              editData.status === "Returned"
                ? viewRecord.returned_date || new Date().toISOString()
                : null,
            units,
            scanned_barcodes: editData.scanned_barcodes || [],
          })
          .eq("id", viewRecord.id);

        if (updErr) throw updErr;

        // Sync with inventory tracking
        const removedBarcodes = (viewRecord.scanned_barcodes || []).filter(
          (b) => !(editData.scanned_barcodes || []).includes(b),
        );

        // 1. Set removed items back to Available
        if (removedBarcodes.length > 0) {
          await supabase
            .from("inventory_items")
            .update({ status: "Available" })
            .in("barcode", removedBarcodes);
        }

        // 2. Set current items to the appropriate status
        if (editData.scanned_barcodes && editData.scanned_barcodes.length > 0) {
          const newStatus =
            editData.status === "Returned"
              ? "Available"
              : editData.category === "Borrowed"
                ? "Borrowed"
                : "Repairing";
          await supabase
            .from("inventory_items")
            .update({ status: newStatus })
            .in("barcode", editData.scanned_barcodes);
        }

        // Background refresh table
        fetchRecords();
        setEditDirty(false);
        setLastSaved(new Date());
        toast({
          title: "Changes Saved",
          description: "Changes have been auto-saved successfully.",
          variant: "success"
        });
      } catch (err) {
        console.error("Auto-Update error:", err);
        setEditError("Failed to auto-save. Please check your connection.");
        toast({
          title: "Auto-Save Failed",
          description: "Failed to auto-save changes. Please check connection.",
          variant: "destructive"
        });
      } finally {
        setEditSaving(false);
      }
    };

    const timer = setTimeout(() => {
      saveChanges();
    }, 600); // 600ms debounce

    return () => clearTimeout(timer);
  }, [editData, editUnits, editDirty, viewRecord]);

  // '”€'”€ PDF Generation '”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€
  const generateContract = () => {
    if (!viewRecord) return;

    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    let yPos = 20;

    // Header
    doc.setFontSize(16);
    doc.setFont("helvetica", "bold");
    doc.text("PALAYAN ICT DIVISION", pageWidth / 2, yPos, { align: "center" });
    yPos += 8;

    doc.setFontSize(14);
    doc.text("EQUIPMENT BORROWING CONTRACT", pageWidth / 2, yPos, {
      align: "center",
    });
    yPos += 15;

    // Borrower Information
    doc.setFontSize(11);
    doc.setFont("helvetica", "normal");

    const borrowerName = editData.name || "N/A";
    let entityName = "N/A";
    if (editData.entityType === "barangay") {
      entityName = editData.barangay || "N/A";
    } else {
      entityName =
        offices.find((o) => o.id === editData.officeId)?.name || "N/A";
    }
    const borrowDate = editData.date
      ? format(new Date(editData.date), "MMMM d, yyyy h:mm a")
      : "N/A";

    doc.text(`Borrower Name: ${borrowerName}`, 20, yPos);
    yPos += 8;
    doc.text(`Office/Barangay: ${entityName}`, 20, yPos);
    yPos += 8;
    doc.text(`Date Borrowed: ${borrowDate}`, 20, yPos);
    yPos += 15;

    // Equipment Details Table
    doc.setFont("helvetica", "bold");
    doc.text("Equipment Details:", 20, yPos);
    yPos += 5;

    const tableData = [];
    const modelStr = editData.model || "N/A";

    if (editData.units && editData.units.length > 0) {
      editData.units.forEach((u) => {
        tableData.push([modelStr, unitLabel(u.type), u.quantity]);
      });
    } else if (Object.keys(editUnits).length > 0) {
      Object.entries(editUnits).forEach(([id, qty]) => {
        tableData.push([modelStr, unitLabel(id), qty]);
      });
    } else {
      tableData.push([modelStr, "N/A", "-"]);
    }

    autoTable(doc, {
      startY: yPos,
      head: [["Model Name", "Unit Type", "Quantity"]],
      body: tableData,
      theme: "grid",
      headStyles: { fillColor: [41, 128, 185] },
      styles: { fontSize: 10 },
      margin: { left: 20, right: 20 },
    });

    yPos = doc.lastAutoTable.finalY + 15;

    // Terms and Conditions
    doc.setFont("helvetica", "bold");
    doc.text("Terms and Conditions:", 20, yPos);
    yPos += 8;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    const terms = [
      "1. The borrower acknowledges receipt of the above-listed equipment in good condition.",
      "2. The borrower shall be held liable for any damage, loss, or theft of the equipment while in their possession.",
      "3. In case of damage or loss, the borrower or their respective office shall be responsible for the repair or replacement costs.",
      "4. The equipment must be returned on or before the agreed return date, or reasonable time if no date is specified.",
      "5. The equipment shall only be used for official government/office purposes.",
    ];

    terms.forEach((term) => {
      const splitTerm = doc.splitTextToSize(term, pageWidth - 40);
      doc.text(splitTerm, 20, yPos);
      yPos += splitTerm.length * 5 + 3;
    });

    yPos += 10;

    // Signatures
    doc.setFontSize(11);
    doc.text("Conforme:", 20, yPos);

    if (editData.signature) {
      // Add signature image
      try {
        doc.addImage(editData.signature, "PNG", 20, yPos + 5, 50, 25);
      } catch (e) {
        console.error("Could not add signature image to PDF", e);
      }
    }

    yPos += 35;
    doc.line(20, yPos, 80, yPos);
    yPos += 5;
    doc.setFont("helvetica", "bold");
    doc.text(
      borrowerName !== "N/A" ? borrowerName : "Signature over Printed Name",
      20,
      yPos,
    );
    doc.setFont("helvetica", "normal");
    yPos += 5;
    doc.text("Borrower", 20, yPos);

    // Save PDF
    const safeName = borrowerName.replace(/[^a-z0-9]/gi, "_").toLowerCase();
    doc.save(`Equipment_Contract_${safeName || "borrower"}.pdf`);
  };

  // '”€'”€ Helpers '”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€
  const formatDate = (str) =>
    new Date(str).toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });

  const unitLabel = (unitId) =>
    UNIT_TYPES.find((u) => u.id === unitId)?.label ?? unitId;

  // '”€'”€ Computed statistics '”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€
  const borrowedRecords = records.filter((r) => r.category === "Borrowed");
  const repairRecords = records.filter((r) => r.category === "Repair");

  const borrowStats = {
    total: borrowedRecords.length,
    active: borrowedRecords.filter((r) => r.status !== "Returned").length,
    returned: borrowedRecords.filter((r) => r.status === "Returned").length,
  };

  const repairStats = {
    total: repairRecords.length,
    repairing: repairRecords.filter((r) => r.status !== "Returned").length,
    returned: repairRecords.filter((r) => r.status === "Returned").length,
  };
  // -- Filtered records --
  const filteredRecords = records.filter((rec) => {
    if (rbSearch) {
      const q = rbSearch.toLowerCase();
      const matchOffice = rec.offices?.name?.toLowerCase().includes(q);
      const matchModel = rec.model?.toLowerCase().includes(q);
      const matchName = rec.name?.toLowerCase().includes(q);
      if (!matchOffice && !matchModel && !matchName) return false;
    }
    if (rbOffice && rec.office_id !== rbOffice) return false;
    if (rbCategory && rec.category !== rbCategory) return false;
    if (rbUnit && !(rec.units || []).some((u) => u.type === rbUnit))
      return false;
    if (rbStatus && rec.status !== rbStatus) return false;
    return true;
  });
  const rbHasFilters = rbSearch || rbOffice || rbCategory || rbUnit || rbStatus;
  const clearRbFilters = () => {
    setRbSearch("");
    setRbOffice("");
    setRbCategory("");
    setRbUnit("");
    setRbStatus("");
  };

  // '”€'”€ Render '”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€'”€
  if (loading) {
    const SkeletonStatCard = () => (
      <div className="skeleton-shimmer" style={{ background: "white", borderRadius: "var(--radius-lg)", padding: "1rem", border: "1px solid var(--border)", height: "130px", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <div style={{ width: "24px", height: "24px", background: "var(--bg-elevated)", borderRadius: "var(--radius-md)" }}></div>
          <div style={{ width: "40%", height: "14px", background: "var(--bg-elevated)", borderRadius: "4px" }}></div>
        </div>
        <div style={{ display: "flex", gap: "1rem" }}>
          <div style={{ width: "30%", height: "40px", background: "var(--bg-elevated)", borderRadius: "4px" }}></div>
          <div style={{ width: "30%", height: "40px", background: "var(--bg-elevated)", borderRadius: "4px" }}></div>
        </div>
      </div>
    );

    const SkeletonRow = () => (
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1.5fr 1fr 1.5fr 1fr 0.5fr", gap: "1rem", padding: "1rem", borderBottom: "1px solid var(--border)", alignItems: "center" }}>
        {[...Array(7)].map((_, i) => (
          <div key={i} className="skeleton-shimmer" style={{ height: "16px", background: "var(--bg-elevated)", borderRadius: "4px" }}></div>
        ))}
      </div>
    );

    return (
      <div style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem", marginBottom: "1.5rem", flexShrink: 0 }}>
          <SkeletonStatCard /><SkeletonStatCard />
        </div>
        
        {/* Filters */}
        <div style={{ display: "flex", gap: "0.75rem", marginBottom: "1rem" }}>
          <div className="skeleton-shimmer" style={{ flex: 1, height: "38px", background: "var(--bg-elevated)", borderRadius: "var(--radius-md)" }}></div>
          <div className="skeleton-shimmer" style={{ width: "100px", height: "38px", background: "var(--bg-elevated)", borderRadius: "var(--radius-md)" }}></div>
          <div className="skeleton-shimmer" style={{ width: "100px", height: "38px", background: "var(--bg-elevated)", borderRadius: "var(--radius-md)" }}></div>
          <div className="skeleton-shimmer" style={{ width: "100px", height: "38px", background: "var(--bg-elevated)", borderRadius: "var(--radius-md)" }}></div>
          <div className="skeleton-shimmer" style={{ width: "100px", height: "38px", background: "var(--bg-elevated)", borderRadius: "var(--radius-md)" }}></div>
        </div>

        {/* Table */}
        <div style={{ flex: 1, background: "white", borderRadius: "var(--radius-lg)", border: "1px solid var(--border)", display: "flex", flexDirection: "column", overflow: "hidden" }}>
          <div style={{ background: "var(--bg-elevated)", display: "grid", gridTemplateColumns: "1fr 1fr 1.5fr 1fr 1.5fr 1fr 0.5fr", gap: "1rem", padding: "1rem", borderBottom: "1px solid var(--border)" }}>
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


      {/* '”€'”€ Statistics '”€'”€ */}
      {!loading && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
            gap: "1rem",
            marginBottom: "1.5rem",
            flexShrink: 0,
          }}
        >
          {/* Borrowed stats */}
          {(() => {
            const isBorrowActive = rbCategory === "Borrowed";
            return (
              <div
                onClick={() => {
                  if (isBorrowActive) {
                    setRbCategory("");
                    setRbStatus("");
                  } else {
                    setRbCategory("Borrowed");
                    setRbStatus("");
                  }
                }}
                style={{
                  background: "var(--bg-card)",
                  border: isBorrowActive ? "2px solid #2563eb" : "1px solid #bfdbfe",
                  borderRadius: "var(--radius-lg)",
                  padding: "1rem",
                  boxShadow: isBorrowActive
                    ? "0 0 0 4px #2563eb22, var(--shadow-sm)"
                    : "var(--shadow-sm)",
                  cursor: "pointer",
                  transition: "border 0.18s, box-shadow 0.18s",
                  userSelect: "none",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "0.5rem",
                    marginBottom: "0.875rem",
                  }}
                >
                  <div
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: "50%",
                      background: "#2563eb",
                      flexShrink: 0,
                    }}
                  />
                  <span
                    style={{
                      fontWeight: "700",
                      fontSize: "0.875rem",
                      color: "#2563eb",
                      textTransform: "uppercase",
                      letterSpacing: "0.05em",
                    }}
                  >
                    Borrowed
                  </span>
                  {isBorrowActive && (
                    <span style={{
                      marginLeft: "auto",
                      fontSize: "0.7rem",
                      fontWeight: "600",
                      color: "#2563eb",
                      background: "#dbeafe",
                      borderRadius: "999px",
                      padding: "0.15rem 0.55rem",
                    }}>Filtered ✕</span>
                  )}
                </div>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(3, 1fr)",
                    gap: "0.75rem",
                  }}
                >
                  {[
                    { label: "Total Borrowed", value: borrowStats.total,   bg: "#eff6ff", color: "#1e40af" },
                    { label: "Borrowed",       value: borrowStats.active,  bg: "#dbeafe", color: "#2563eb" },
                    { label: "Returned",       value: borrowStats.returned, bg: "#d1fae5", color: "#065f46" },
                  ].map((s) => (
                    <div
                      key={s.label}
                      style={{
                        background: s.bg,
                        borderRadius: "var(--radius-md)",
                        padding: "0.75rem",
                        textAlign: "center",
                      }}
                    >
                      <div style={{ fontSize: "1.5rem", fontWeight: "800", color: s.color, lineHeight: 1 }}>
                        {s.value}
                      </div>
                      <div style={{ fontSize: "0.7rem", fontWeight: "600", color: s.color, marginTop: "0.25rem", opacity: 0.8 }}>
                        {s.label}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}

          {/* Repair stats */}
          {(() => {
            const isRepairActive = rbCategory === "Repair";
            return (
              <div
                onClick={() => {
                  if (isRepairActive) {
                    setRbCategory("");
                    setRbStatus("");
                  } else {
                    setRbCategory("Repair");
                    setRbStatus("");
                  }
                }}
                style={{
                  background: "var(--bg-card)",
                  border: isRepairActive ? "2px solid #7c3aed" : "1px solid #ddd6fe",
                  borderRadius: "var(--radius-lg)",
                  padding: "1rem",
                  boxShadow: isRepairActive
                    ? "0 0 0 4px #7c3aed22, var(--shadow-sm)"
                    : "var(--shadow-sm)",
                  cursor: "pointer",
                  transition: "border 0.18s, box-shadow 0.18s",
                  userSelect: "none",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "0.5rem",
                    marginBottom: "0.875rem",
                  }}
                >
                  <div
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: "50%",
                      background: "#7c3aed",
                      flexShrink: 0,
                    }}
                  />
                  <span
                    style={{
                      fontWeight: "700",
                      fontSize: "0.875rem",
                      color: "#7c3aed",
                      textTransform: "uppercase",
                      letterSpacing: "0.05em",
                    }}
                  >
                    Repair
                  </span>
                  {isRepairActive && (
                    <span style={{
                      marginLeft: "auto",
                      fontSize: "0.7rem",
                      fontWeight: "600",
                      color: "#7c3aed",
                      background: "#ede9fe",
                      borderRadius: "999px",
                      padding: "0.15rem 0.55rem",
                    }}>Filtered ✕</span>
                  )}
                </div>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(3, 1fr)",
                    gap: "0.75rem",
                  }}
                >
                  {[
                    { label: "Total Repair", value: repairStats.total,      bg: "#f5f3ff", color: "#6d28d9" },
                    { label: "Repairing",    value: repairStats.repairing,  bg: "#ede9fe", color: "#7c3aed" },
                    { label: "Returned",     value: repairStats.returned,   bg: "#d1fae5", color: "#065f46" },
                  ].map((s) => (
                    <div
                      key={s.label}
                      style={{
                        background: s.bg,
                        borderRadius: "var(--radius-md)",
                        padding: "0.75rem",
                        textAlign: "center",
                      }}
                    >
                      <div style={{ fontSize: "1.5rem", fontWeight: "800", color: s.color, lineHeight: 1 }}>
                        {s.value}
                      </div>
                      <div style={{ fontSize: "0.7rem", fontWeight: "600", color: s.color, marginTop: "0.25rem", opacity: 0.8 }}>
                        {s.label}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* action-bar */}
      <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem", flexShrink: 0, marginBottom: "0.75rem" }}>
        {/* Row 1: Search — full width */}
        <div style={{ position: "relative", width: "100%" }}>
          <FiSearch style={{ position: "absolute", left: "1rem", top: "50%", transform: "translateY(-50%)", color: "var(--text-muted)", width: "16px", height: "16px", pointerEvents: "none" }} />
          <input type="text" className="form-input" placeholder="Search by office, model or name..." value={rbSearch} onChange={(e) => setRbSearch(e.target.value)} style={{ paddingLeft: "2.5rem", margin: 0, height: "38px", width: "100%" }} />
        </div>

        {/* Row 2: Filters + Buttons */}
        <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", position: "relative", flexWrap: "nowrap" }}>
          {/* Desktop filters — hidden on mobile */}
          <div className="rb-filters-desktop" style={{ display: "flex", gap: "0.5rem", alignItems: "center", flex: 1 }}>
            <Select value={rbOffice || "all"} onValueChange={(val) => setRbOffice(val === "all" ? "" : val)}>
              <SelectTrigger className="form-input" style={{ width: 'auto', minWidth: '130px', padding: '0.4rem 0.75rem', fontWeight: 500, fontSize: '0.85rem', backgroundColor: 'var(--bg-card)', height: '38px', borderRadius: 'var(--radius-full)' }}>
                <SelectValue placeholder="All Offices" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Offices</SelectItem>
                {offices.map((o) => (<SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>))}
              </SelectContent>
            </Select>

            <Select value={rbUnit || "all"} onValueChange={(val) => setRbUnit(val === "all" ? "" : val)}>
              <SelectTrigger className="form-input" style={{ width: 'auto', minWidth: '120px', padding: '0.4rem 0.75rem', fontWeight: 500, fontSize: '0.85rem', backgroundColor: 'var(--bg-card)', height: '38px', borderRadius: 'var(--radius-full)' }}>
                <SelectValue placeholder="All Units" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Units</SelectItem>
                {UNIT_TYPES.map((u) => (<SelectItem key={u.id} value={u.id}>{u.label}</SelectItem>))}
              </SelectContent>
            </Select>

            <Select value={rbStatus || "all"} onValueChange={(val) => setRbStatus(val === "all" ? "" : val)}>
              <SelectTrigger className="form-input" style={{ width: 'auto', minWidth: '130px', padding: '0.4rem 0.75rem', fontWeight: 500, fontSize: '0.85rem', backgroundColor: 'var(--bg-card)', height: '38px', borderRadius: 'var(--radius-full)' }}>
                <SelectValue placeholder="All Statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                {["Borrowed", "Repairing", "Returned"].map((s) => (<SelectItem key={s} value={s}>{s}</SelectItem>))}
              </SelectContent>
            </Select>

            {rbHasFilters && (
              <button className="filter-pill" onClick={clearRbFilters} style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                <FiX size={14} /> Clear
              </button>
            )}
          </div>

          {/* Mobile Filters button — visible only on mobile */}
          <button
            className="rb-mobile-filter-btn filter-pill"
            onClick={() => setShowRbFilters(!showRbFilters)}
            style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexShrink: 0 }}
          >
            <FiFilter size={15} />
            Filters
          </button>

          {/* Add Record button — always visible */}
          <button className="btn btn-primary" onClick={openModal} style={{ height: "38px", display: "flex", alignItems: "center", gap: "0.4rem", flexShrink: 0 }}>
            <FiPlus size={16} />
            Add Record
          </button>

          {/* Mobile filter popup */}
          {showRbFilters && (
            <>
              <div style={{ position: "absolute", top: "calc(100% + 0.5rem)", right: 0, width: "min(280px, 90vw)", background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: "var(--radius-lg)", padding: "1rem", boxShadow: "var(--shadow-xl)", zIndex: 200, display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                <p style={{ margin: 0, fontWeight: 600, fontSize: "0.875rem", color: "var(--text-secondary)" }}>Filter Records</p>
                <Select value={rbOffice || "all"} onValueChange={(val) => setRbOffice(val === "all" ? "" : val)}>
                  <SelectTrigger className="form-input" style={{ width: '100%', fontWeight: 500, fontSize: '0.85rem', backgroundColor: 'var(--bg-card)', height: '38px' }}>
                    <SelectValue placeholder="All Offices" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Offices</SelectItem>
                    {offices.map((o) => (<SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>))}
                  </SelectContent>
                </Select>
                <Select value={rbUnit || "all"} onValueChange={(val) => setRbUnit(val === "all" ? "" : val)}>
                  <SelectTrigger className="form-input" style={{ width: '100%', fontWeight: 500, fontSize: '0.85rem', backgroundColor: 'var(--bg-card)', height: '38px' }}>
                    <SelectValue placeholder="All Units" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Units</SelectItem>
                    {UNIT_TYPES.map((u) => (<SelectItem key={u.id} value={u.id}>{u.label}</SelectItem>))}
                  </SelectContent>
                </Select>
                <Select value={rbStatus || "all"} onValueChange={(val) => setRbStatus(val === "all" ? "" : val)}>
                  <SelectTrigger className="form-input" style={{ width: '100%', fontWeight: 500, fontSize: '0.85rem', backgroundColor: 'var(--bg-card)', height: '38px' }}>
                    <SelectValue placeholder="All Statuses" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Statuses</SelectItem>
                    {["Borrowed", "Repairing", "Returned"].map((s) => (<SelectItem key={s} value={s}>{s}</SelectItem>))}
                  </SelectContent>
                </Select>
                {rbHasFilters && (
                  <button className="filter-pill" onClick={() => { clearRbFilters(); setShowRbFilters(false); }} style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "0.4rem", width: "100%" }}>
                    <FiX size={14} /> Clear Filters
                  </button>
                )}
              </div>
              <div style={{ position: "fixed", inset: 0, zIndex: 199 }} onClick={() => setShowRbFilters(false)} />
            </>
          )}
        </div>
      </div>
      {/* '”€'”€ Records list '”€'”€ */}
      {loading ? (
        <div className="loading-container">
          <div className="spinner" />
        </div>
      ) : filteredRecords.length === 0 ? (
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            color: "var(--text-muted)",
            gap: "1rem",
          }}
        >
          <FiInbox size={56} style={{ opacity: 0.4 }} />
          <p style={{ fontSize: "1.125rem", fontWeight: "600", margin: 0 }}>
            {rbHasFilters
              ? "No records match your filters."
              : "No records yet."}
          </p>
          <p style={{ margin: 0, fontSize: "0.875rem" }}>
            Click <strong>Add Record</strong> to log your first entry.
          </p>
        </div>
      ) : (
        <div style={{ flex: 1, overflow: "auto", minHeight: 0 }}>
          <div className="table-container">
            <table className="table preview-table-desktop">
              <thead style={{ position: "sticky", top: 0, zIndex: 10 }}>
                <tr>
                  <th>#</th>
                  <th>Office</th>
                  <th>Model</th>
                  <th>Category</th>
                  <th>Name</th>
                  <th>Units</th>
                  <th>Status</th>
                  <th>Date</th>
                  <th>Returned</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredRecords.map((rec, idx) => (
                  <tr
                    key={rec.id}
                    onClick={() => openViewModal(rec)}
                    style={{ cursor: "pointer" }}
                    onMouseEnter={(e) =>
                      (e.currentTarget.style.background = "var(--bg-elevated)")
                    }
                    onMouseLeave={(e) =>
                      (e.currentTarget.style.background = "")
                    }
                  >
                    <td
                      style={{ color: "var(--text-muted)", fontWeight: "600" }}
                    >
                      {idx + 1}
                    </td>
                    <td>
                      <span
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "0.375rem",
                        }}
                      >
                        <FiMapPin
                          size={14}
                          style={{ color: "var(--primary)", flexShrink: 0 }}
                        />
                        {rec.entity_type === "barangay"
                          ? rec.barangay || (
                              <em style={{ color: "var(--text-muted)" }}>—</em>
                            )
                          : (rec.offices?.name ?? (
                              <em style={{ color: "var(--text-muted)" }}>—</em>
                            ))}
                      </span>
                    </td>
                    <td>
                      {rec.model || (
                        <em style={{ color: "var(--text-muted)" }}>—</em>
                      )}
                    </td>
                    <td>
                      {rec.category ? (
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            padding: "0.2rem 0.65rem",
                            borderRadius: "var(--radius-md)",
                            fontSize: "0.75rem",
                            fontWeight: "700",
                            background:
                              rec.category === "Borrowed"
                                ? "#eff6ff"
                                : "#f5f3ff",
                            color:
                              rec.category === "Borrowed"
                                ? "#2563eb"
                                : "#7c3aed",
                            border: `1px solid ${rec.category === "Borrowed" ? "#bfdbfe" : "#ddd6fe"}`,
                          }}
                        >
                          {rec.category}
                        </span>
                      ) : (
                        <em style={{ color: "var(--text-muted)" }}>—</em>
                      )}
                    </td>
                    <td>
                      {rec.name ? (
                        <span
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "0.375rem",
                          }}
                        >
                          <FiUser
                            size={14}
                            style={{
                              color: "var(--text-muted)",
                              flexShrink: 0,
                            }}
                          />
                          {rec.name}
                        </span>
                      ) : (
                        <em style={{ color: "var(--text-muted)" }}>—</em>
                      )}
                    </td>
                    <td>
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          gap: "0.375rem",
                        }}
                      >
                        {(rec.units || []).map((u) => (
                          <span
                            key={u.type}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "0.25rem",
                              background: "#eff6ff",
                              color: "var(--primary)",
                              border: "1px solid #bfdbfe",
                              borderRadius: "var(--radius-md)",
                              padding: "0.2rem 0.6rem",
                              fontSize: "0.75rem",
                              fontWeight: "600",
                            }}
                          >
                            {unitLabel(u.type)}
                            {u.quantity > 1 && (
                              <span
                                style={{
                                  background: "var(--primary)",
                                  color: "white",
                                  borderRadius: "9999px",
                                  padding: "0 0.35rem",
                                  fontSize: "0.65rem",
                                  fontWeight: "700",
                                  lineHeight: "1.4",
                                }}
                              >
                                ×{u.quantity}
                              </span>
                            )}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td>
                      {rec.status ? (
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            padding: "0.2rem 0.65rem",
                            borderRadius: "var(--radius-md)",
                            fontSize: "0.75rem",
                            fontWeight: "700",
                            background:
                              rec.status === "Returned" ? "#d1fae5" : "#fef3c7",
                            color:
                              rec.status === "Returned" ? "#065f46" : "#92400e",
                            border: `1px solid ${rec.status === "Returned" ? "#6ee7b7" : "#fcd34d"}`,
                          }}
                        >
                          {rec.status}
                        </span>
                      ) : (
                        <em style={{ color: "var(--text-muted)" }}>—</em>
                      )}
                    </td>
                    <td
                      style={{
                        whiteSpace: "nowrap",
                        color: "var(--text-secondary)",
                        fontSize: "0.8rem",
                      }}
                    >
                      {rec.date ? (
                        new Date(rec.date).toLocaleString("en-US", {
                          year: "numeric",
                          month: "short",
                          day: "numeric",
                          hour: "numeric",
                          minute: "2-digit",
                        })
                      ) : (
                        <em style={{ color: "var(--text-muted)" }}>—</em>
                      )}
                    </td>
                    <td
                      style={{
                        whiteSpace: "nowrap",
                        color: "var(--text-secondary)",
                        fontSize: "0.8rem",
                      }}
                    >
                      {rec.status === "Returned" && rec.returned_date ? (
                        new Date(rec.returned_date).toLocaleString("en-US", {
                          year: "numeric",
                          month: "short",
                          day: "numeric",
                          hour: "numeric",
                          minute: "2-digit",
                        })
                      ) : (
                        <em style={{ color: "var(--text-muted)" }}>—</em>
                      )}
                    </td>
                    <td style={{ textAlign: "right" }}>
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "flex-end",
                          gap: "0.5rem",
                        }}
                      >
                        {rec.status !== "Returned" && (
                          <button
                            className="btn btn-small"
                            style={{
                              background: "#10b981",
                              color: "white",
                              border: "none",
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              openReturnModal(rec);
                            }}
                          >
                            <FiCheckCircle size={14} />
                            Return
                          </button>
                        )}
                        <button
                          className="btn btn-small btn-danger"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDelete(rec.id);
                          }}
                        >
                          <FiTrash2 size={14} />
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            
            <div className="preview-mobile-cards">
              {filteredRecords.map((rec, idx) => (
                <div key={rec.id} className="preview-mobile-card" onClick={() => openViewModal(rec)}>
                  <div className="preview-mobile-card-header">
                    <span className="preview-mobile-card-title">
                      <FiMapPin size={14} /> {rec.entity_type === "barangay" ? (rec.barangay || "—") : (rec.offices?.name || "—")}
                    </span>
                    <span className="preview-mobile-card-status" style={{
                      background: rec.status === "Returned" ? "#d1fae5" : "#fef3c7",
                      color: rec.status === "Returned" ? "#065f46" : "#92400e",
                      border: `1px solid ${rec.status === "Returned" ? "#6ee7b7" : "#fcd34d"}`,
                    }}>
                      {rec.status || "—"}
                    </span>
                  </div>
                  
                  <div className="preview-mobile-card-body">
                    <p style={{ margin: "0 0 0.5rem 0", fontWeight: 600 }}>{rec.model || "—"}</p>
                    <p style={{ margin: "0 0 0.5rem 0", color: "var(--text-secondary)", fontSize: "0.85rem", display: "flex", alignItems: "center", gap: "0.4rem" }}>
                      <FiUser size={14} /> {rec.name || "—"}
                    </p>
                    <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginBottom: "0.5rem" }}>
                      <span style={{
                        padding: "0.2rem 0.6rem", borderRadius: "var(--radius-md)", fontSize: "0.75rem", fontWeight: "600",
                        background: rec.category === "Borrowed" ? "#eff6ff" : "#f5f3ff",
                        color: rec.category === "Borrowed" ? "#2563eb" : "#7c3aed",
                        border: `1px solid ${rec.category === "Borrowed" ? "#bfdbfe" : "#ddd6fe"}`
                      }}>
                        {rec.category || "—"}
                      </span>
                      {(rec.units || []).map((u) => (
                        <span key={u.type} style={{
                          padding: "0.2rem 0.6rem", borderRadius: "var(--radius-md)", fontSize: "0.75rem", fontWeight: "600",
                          background: "#eff6ff", color: "var(--primary)", border: "1px solid #bfdbfe", display: "flex", alignItems: "center", gap: "0.25rem"
                        }}>
                          {unitLabel(u.type)}
                          {u.quantity > 1 && <span style={{ background: "var(--primary)", color: "white", borderRadius: "999px", padding: "0 0.35rem", fontSize: "0.65rem" }}>×{u.quantity}</span>}
                        </span>
                      ))}
                    </div>
                    <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", display: "flex", flexDirection: "column", gap: "0.2rem" }}>
                      {rec.date && <span><strong>Logged:</strong> {new Date(rec.date).toLocaleString()}</span>}
                      {rec.status === "Returned" && rec.returned_date && <span><strong>Returned:</strong> {new Date(rec.returned_date).toLocaleString()}</span>}
                    </div>
                  </div>
                  
                  <div className="preview-mobile-card-footer">
                    <div style={{ display: "flex", gap: "0.5rem", width: "100%" }}>
                      {rec.status !== "Returned" && (
                        <button className="btn btn-small" style={{ flex: 1, background: "#10b981", color: "white", border: "none" }} onClick={(e) => { e.stopPropagation(); openReturnModal(rec); }}>
                          <FiCheckCircle size={14} /> Return
                        </button>
                      )}
                      <button className="btn btn-small btn-danger" style={{ flex: rec.status !== "Returned" ? "0 0 auto" : 1 }} onClick={(e) => { e.stopPropagation(); handleDelete(rec.id); }}>
                        <FiTrash2 size={14} /> Delete
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ── Shared Modal Styles for Repair/Borrowed ── */}
      {(showModal || viewRecord) && (
        <style>{`
          .rbm-overlay {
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
          .rbm-dialog {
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
          .rbm-header {
            padding: 0.85rem 1.5rem;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 1rem;
            border-bottom: 1px solid #f1f5f9;
            background: #ffffff;
            flex-shrink: 0;
          }
          .rbm-brand-icon {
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
          .rbm-title-badge {
            display: inline-flex;
            align-items: center;
            padding: 0.15rem 0.65rem;
            border-radius: 9999px;
            font-size: 0.72rem;
            font-weight: 700;
            letter-spacing: 0.02em;
          }
          .rbm-close-btn {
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
          .rbm-close-btn:hover {
            background: #f1f5f9;
            color: #0f172a;
          }
          .rbm-body {
            padding: 0.75rem 1.5rem;
            overflow-y: auto;
            flex: 1;
            display: flex;
            flex-direction: column;
            gap: 0.65rem;
            background: #ffffff;
          }
          .rbm-section-card {
            border: 1px solid #e2e8f0;
            border-radius: 1rem;
            padding: 0.75rem 1.15rem;
            background: #ffffff;
            display: flex;
            flex-direction: column;
            gap: 0.55rem;
            box-shadow: 0 1px 2px rgba(15, 23, 42, 0.02);
          }
          .rbm-section-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 0.75rem;
            flex-wrap: wrap;
          }
          .rbm-section-title-wrap {
            display: flex;
            align-items: center;
            gap: 0.55rem;
          }
          .rbm-section-icon {
            width: 26px;
            height: 26px;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
          }
          .rbm-section-title {
            font-size: 0.75rem;
            font-weight: 800;
            letter-spacing: 0.05em;
            text-transform: uppercase;
            color: #0f172a;
            margin: 0;
          }
          .rbm-badge-muted {
            display: inline-flex;
            align-items: center;
            padding: 0.16rem 0.65rem;
            border-radius: 9999px;
            background: #f1f5f9;
            color: #475569;
            font-size: 0.68rem;
            font-weight: 600;
          }
          .rbm-field-label {
            display: block;
            font-size: 0.68rem;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.04em;
            color: #475569;
            margin-bottom: 0.25rem;
          }
          .rbm-input {
            width: 100%;
            height: 36px;
            padding: 0 0.8rem;
            border-radius: 0.65rem;
            border: 1px solid #e2e8f0;
            background: #ffffff;
            color: #0f172a;
            font-size: 0.84rem;
            font-weight: 600;
            transition: all 0.15s ease;
          }
          .rbm-input::placeholder {
            color: #94a3b8;
            font-weight: 400;
          }
          .rbm-input:focus {
            outline: none;
            border-color: #2563eb;
            box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.1);
          }
          .rbm-input:disabled {
            background: #f8fafc;
            color: #64748b;
            cursor: not-allowed;
          }
          .rbm-dialog .form-group {
            margin-bottom: 0;
          }
          .rbm-dialog .form-label {
            font-size: 0.68rem !important;
            font-weight: 700 !important;
            text-transform: uppercase !important;
            letter-spacing: 0.04em !important;
            color: #475569 !important;
            margin-bottom: 0.25rem !important;
          }
          .rbm-dialog .form-label svg {
            display: none;
          }
          .rbm-dialog .form-select {
            height: 36px !important;
            min-height: 36px !important;
            border-radius: 0.65rem !important;
            border: 1px solid #e2e8f0 !important;
            background: #ffffff !important;
            font-size: 0.84rem !important;
            font-weight: 600 !important;
            color: #0f172a !important;
          }
          .rbm-choice-pill {
            height: 36px;
            border-radius: 0.65rem;
            border: 1px solid #e2e8f0;
            background: #f8fafc;
            color: #475569;
            font-size: 0.81rem;
            font-weight: 600;
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 0.35rem;
            transition: all 0.15s ease;
            padding: 0 0.65rem;
            text-transform: capitalize;
          }
          .rbm-choice-pill:hover {
            background: #f1f5f9;
            border-color: #cbd5e1;
          }
          .rbm-choice-pill.active-blue {
            background: #eff6ff;
            border-color: #93c5fd;
            color: #1d4ed8;
            font-weight: 700;
          }
          .rbm-choice-pill.active-purple {
            background: #f5f3ff;
            border-color: #c4b5fd;
            color: #6d28d9;
            font-weight: 700;
          }
          .rbm-unit-chip {
            display: inline-flex;
            align-items: center;
            gap: 0.35rem;
            height: 32px;
            padding: 0 0.65rem;
            border-radius: 9999px;
            border: 1px solid #e2e8f0;
            background: #f8fafc;
            color: #475569;
            font-size: 0.76rem;
            font-weight: 600;
            cursor: pointer;
            transition: all 0.15s ease;
          }
          .rbm-unit-chip svg {
            width: 14px;
            height: 14px;
          }
          .rbm-unit-chip:hover:not(:disabled) {
            background: #f1f5f9;
            border-color: #cbd5e1;
            color: #0f172a;
          }
          .rbm-unit-chip.active {
            background: #eff6ff;
            border-color: #60a5fa;
            color: #1d4ed8;
            font-weight: 700;
          }
          .rbm-unit-chip:disabled {
            opacity: 0.5;
            cursor: not-allowed;
          }
          .rbm-footer {
            padding: 0.7rem 1.5rem;
            border-top: 1px solid #e2e8f0;
            background: #ffffff;
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex-shrink: 0;
          }
          .rbm-cancel-btn {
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
          .rbm-cancel-btn:hover {
            background: #f1f5f9;
            color: #0f172a;
          }
          .rbm-primary-btn {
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
          .rbm-primary-btn:hover:not(:disabled) {
            transform: translateY(-1px);
            box-shadow: 0 6px 16px rgba(37, 99, 235, 0.35);
          }
          .rbm-primary-btn:disabled {
            opacity: 0.6;
            cursor: not-allowed;
          }
          .rbm-grid-3 {
            display: grid;
            grid-template-columns: 1fr 1fr 1fr;
            gap: 0.8rem;
          }
          .rbm-grid-location {
            display: grid;
            grid-template-columns: 0.9fr 0.9fr 1.4fr 1fr;
            gap: 0.75rem;
          }
          .rbm-grid-edit-location {
            display: grid;
            grid-template-columns: 1fr 1.5fr 1fr;
            gap: 0.8rem;
          }
          .rbm-grid-2 {
            display: grid;
            grid-template-columns: 1fr 1.4fr;
            gap: 0.8rem;
          }
          @media (max-width: 820px) {
            .rbm-overlay {
              padding: 0;
              align-items: stretch;
            }
            .rbm-dialog {
              max-width: 100%;
              height: 100dvh;
              max-height: 100dvh;
              border-radius: 0;
              border: none;
            }
            .rbm-header {
              padding: 0.65rem 0.9rem;
            }
            .rbm-body {
              padding: 0.6rem 0.85rem;
              gap: 0.5rem;
            }
            .rbm-section-card {
              padding: 0.6rem 0.75rem;
              gap: 0.45rem;
              border-radius: 0.85rem;
            }
            .rbm-footer {
              padding: 0.55rem 0.9rem;
            }
            .rbm-grid-location {
              grid-template-columns: 1fr 1fr;
              gap: 0.5rem;
            }
            .rbm-grid-edit-location,
            .rbm-grid-3,
            .rbm-grid-2 {
              grid-template-columns: 1fr 1fr;
              gap: 0.5rem;
            }
          }
          @media (max-width: 520px) {
            .rbm-grid-3,
            .rbm-grid-2 {
              grid-template-columns: 1fr;
            }
          }
        `}</style>
      )}

      {/* ── Add Record Modal ── */}
      {showModal && (
        <div className="rbm-overlay" onClick={closeModal}>
          <div className="rbm-dialog" onClick={(e) => e.stopPropagation()}>
            {/* Header */}
            <div className="rbm-header">
              <div style={{ display: "flex", alignItems: "center", gap: "0.85rem" }}>
                <div className="rbm-brand-icon">
                  <FiTool size={19} />
                </div>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", flexWrap: "wrap" }}>
                    <h2 style={{ margin: 0, fontSize: "1.15rem", fontWeight: 800, color: "#0f172a", letterSpacing: "-0.01em" }}>
                      New Repair / Borrowed Record
                    </h2>
                    <span
                      className="rbm-title-badge"
                      style={{
                        background: formData.category === "Repair" ? "#f5f3ff" : "#eff6ff",
                        color: formData.category === "Repair" ? "#7c3aed" : "#2563eb",
                        border: `1px solid ${formData.category === "Repair" ? "#ddd6fe" : "#bfdbfe"}`,
                      }}
                    >
                      {formData.category ? formData.category.toUpperCase() : "NEW LOG"}
                    </span>
                  </div>
                  <p style={{ margin: "0.12rem 0 0", fontSize: "0.75rem", color: "#64748b", fontWeight: 500 }}>
                    Palayan City ICT Service Desk &bull; Equipment Repair &amp; Borrowing Registry
                  </p>
                </div>
              </div>

              <button type="button" className="rbm-close-btn" onClick={closeModal} aria-label="Close modal">
                <FiX size={20} />
              </button>
            </div>

            {/* Body */}
            <div className="rbm-body hide-scrollbar">
              {error && (
                <div className="alert alert-error" style={{ margin: 0, padding: "0.5rem 0.85rem" }}>
                  <FiAlertCircle />
                  {error}
                </div>
              )}

              <form id="rb-form" onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "0.65rem" }}>
                {/* SECTION 1: RECORD CATEGORY, ENTITY & SCHEDULE */}
                <div className="rbm-section-card">
                  <div className="rbm-section-header">
                    <div className="rbm-section-title-wrap">
                      <div className="rbm-section-icon" style={{ background: "#eff6ff", color: "#2563eb" }}>
                        <FiMapPin size={14} />
                      </div>
                      <h3 className="rbm-section-title">Entity Location, Category &amp; Schedule</h3>
                    </div>
                    <span className="rbm-badge-muted">Required Fields</span>
                  </div>

                  <div className="rbm-grid-location">
                    {/* Category */}
                    <div>
                      <label className="rbm-field-label">
                        Category <span style={{ color: "var(--danger)" }}>*</span>
                      </label>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.4rem" }}>
                        {["Borrowed", "Repair"].map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            className={`rbm-choice-pill ${
                              formData.category === cat
                                ? cat === "Borrowed"
                                  ? "active-blue"
                                  : "active-purple"
                                : ""
                            }`}
                            onClick={() => {
                              setFormData((p) => ({ ...p, category: cat }));
                              if (formErrors.category) setFormErrors((p) => ({ ...p, category: "" }));
                            }}
                          >
                            {cat}
                          </button>
                        ))}
                      </div>
                      {formErrors.category && (
                        <p style={{ color: "var(--danger)", fontSize: "0.72rem", margin: "0.2rem 0 0" }}>
                          {formErrors.category}
                        </p>
                      )}
                    </div>

                    {/* Entity Type */}
                    <div>
                      <label className="rbm-field-label">
                        Entity Type <span style={{ color: "var(--danger)" }}>*</span>
                      </label>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.4rem" }}>
                        {["office", "barangay"].map((type) => (
                          <button
                            key={type}
                            type="button"
                            className={`rbm-choice-pill ${formData.entityType === type ? "active-blue" : ""}`}
                            onClick={() => setFormData((p) => ({ ...p, entityType: type }))}
                          >
                            {type}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Office / Barangay Selection */}
                    <div>
                      {formData.entityType === "office" ? (
                        <SearchableSelect
                          label="Office"
                          name="officeId"
                          icon={FiMapPin}
                          options={offices}
                          value={formData.officeId}
                          onChange={handleChange}
                          placeholder="Select an office"
                          error={formErrors.officeId}
                          required
                          modal
                        />
                      ) : (
                        <SearchableSelect
                          label="Barangay"
                          name="barangay"
                          icon={FiMapPin}
                          options={BARANGAYS.map((b) => ({ id: b, name: b }))}
                          value={formData.barangay}
                          onChange={handleChange}
                          placeholder="Select a barangay"
                          error={formErrors.barangay}
                          required
                          modal
                        />
                      )}
                    </div>

                    {/* Date & Time */}
                    <div>
                      <label className="rbm-field-label" htmlFor="date">
                        Date &amp; Time <span style={{ color: "#94a3b8", fontWeight: 500, textTransform: "none" }}>(optional)</span>
                      </label>
                      <input
                        id="date"
                        name="date"
                        type="datetime-local"
                        className="rbm-input"
                        value={formData.date}
                        onChange={handleChange}
                        style={{ cursor: "pointer" }}
                      />
                    </div>
                  </div>
                </div>

                {/* SECTION 2: PERSONNEL & SIGNATORIES */}
                <div className="rbm-section-card">
                  <div className="rbm-section-header">
                    <div className="rbm-section-title-wrap">
                      <div className="rbm-section-icon" style={{ background: "#f3e8ff", color: "#7c3aed" }}>
                        <FiUser size={14} />
                      </div>
                      <h3 className="rbm-section-title">Client &amp; ICT Personnel</h3>
                    </div>
                  </div>

                  <div className="rbm-grid-3">
                    <div>
                      <label className="rbm-field-label" htmlFor="rb-name">
                        Client / Borrower Name <span style={{ color: "#94a3b8", fontWeight: 500, textTransform: "none" }}>(optional)</span>
                      </label>
                      <input
                        id="rb-name"
                        name="name"
                        type="text"
                        className="rbm-input"
                        placeholder="e.g. Juan Dela Cruz"
                        value={formData.name}
                        onChange={handleChange}
                      />
                    </div>

                    <div>
                      <label className="rbm-field-label" htmlFor="rb-received-by">
                        Received By <span style={{ color: "#94a3b8", fontWeight: 500, textTransform: "none" }}>(optional)</span>
                      </label>
                      <input
                        id="rb-received-by"
                        name="receivedBy"
                        type="text"
                        className="rbm-input"
                        placeholder="e.g. Maria Clara"
                        value={formData.receivedBy}
                        onChange={handleChange}
                      />
                    </div>

                    <div>
                      <label className="rbm-field-label" htmlFor="rb-officer">
                        Officer In Charge <span style={{ color: "#94a3b8", fontWeight: 500, textTransform: "none" }}>(optional)</span>
                      </label>
                      <select
                        id="rb-officer"
                        name="officerInCharge"
                        className="rbm-input"
                        value={formData.officerInCharge}
                        onChange={handleChange}
                      >
                        <option value="">Select officer...</option>
                        {officers.map((o) => (
                          <option key={o.id} value={o.name}>
                            {o.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* SECTION 3: EQUIPMENT UNITS, MODEL & REMARKS */}
                <div className="rbm-section-card">
                  <div className="rbm-section-header">
                    <div className="rbm-section-title-wrap">
                      <div className="rbm-section-icon" style={{ background: "#ecfdf5", color: "#059669" }}>
                        <FiTool size={14} />
                      </div>
                      <h3 className="rbm-section-title">Equipment Units, Model &amp; Technical Remarks</h3>
                    </div>
                    <span className="rbm-badge-muted">
                      Click unit to add &bull; click × on badge to decrease
                    </span>
                  </div>

                  {/* Unit Types Chips */}
                  <div>
                    <label className="rbm-field-label">
                      Unit Types <span style={{ color: "var(--danger)" }}>*</span>
                    </label>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem" }}>
                      {UNIT_TYPES.map((unit) => {
                        const qty = selectedUnits[unit.id] || 0;
                        const active = qty > 0;
                        return (
                          <button
                            key={unit.id}
                            type="button"
                            disabled={formData.category === "Borrowed"}
                            onClick={() => handleUnitClick(unit.id)}
                            className={`rbm-unit-chip ${active ? "active" : ""}`}
                          >
                            {unit.icon}
                            <span>{unit.label}</span>
                            {active && (
                              <span
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "3px",
                                  background: "#2563eb",
                                  color: "white",
                                  borderRadius: "9999px",
                                  height: "18px",
                                  fontSize: "0.68rem",
                                  fontWeight: 700,
                                  padding: "0 6px",
                                }}
                              >
                                {qty}
                                <span
                                  role="button"
                                  tabIndex={0}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleUnitRemove(unit.id);
                                  }}
                                  title="Decrease / remove"
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    cursor: "pointer",
                                    marginLeft: "2px",
                                  }}
                                >
                                  <FiX size={11} />
                                </span>
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                    {formErrors.units && (
                      <p style={{ color: "var(--danger)", fontSize: "0.72rem", margin: "0.25rem 0 0" }}>
                        {formErrors.units}
                      </p>
                    )}
                  </div>

                  {/* Borrowed Barcode + Model + Description + Signature OR Repair Model + Description */}
                  {formData.category === "Borrowed" ? (
                    <div className="rbm-grid-3" style={{ alignItems: "start" }}>
                      {/* Col 1: Scanned Barcodes & Model */}
                      <div style={{ display: "flex", flexDirection: "column", gap: "0.45rem" }}>
                        <div>
                          <label className="rbm-field-label">Scanned Items (Scan Barcode)</label>
                          <input
                            type="text"
                            className="rbm-input"
                            placeholder="Focus here and scan barcode..."
                            value={addBarcode}
                            onChange={(e) => setAddBarcode(e.target.value)}
                            onKeyDown={handleAddBarcodeKeyDown}
                          />
                          {borrowedWarnAdd && (
                            <div style={{ marginTop: "0.3rem", fontSize: "0.72rem", color: "#b91c1c", fontWeight: 600 }}>
                              {borrowedWarnAdd}
                            </div>
                          )}
                          {formData.scanned_barcodes && formData.scanned_barcodes.length > 0 && (
                            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.3rem", marginTop: "0.35rem" }}>
                              {formData.scanned_barcodes.map((code) => (
                                <span
                                  key={code}
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: "0.25rem",
                                    background: "#f1f5f9",
                                    border: "1px solid #cbd5e1",
                                    padding: "2px 8px",
                                    borderRadius: "9999px",
                                    fontSize: "0.72rem",
                                    fontFamily: "monospace",
                                  }}
                                >
                                  {code}
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveAddBarcode(code)}
                                    style={{ border: "none", background: "none", color: "var(--danger)", cursor: "pointer", padding: 0, display: "flex" }}
                                  >
                                    <FiX size={12} />
                                  </button>
                                </span>
                              ))}
                            </div>
                          )}
                        </div>

                        <div>
                          <label className="rbm-field-label" htmlFor="rb-model">
                            Model <span style={{ color: "#94a3b8", fontWeight: 500, textTransform: "none" }}>(auto-filled)</span>
                          </label>
                          <input
                            id="rb-model"
                            name="model"
                            type="text"
                            className="rbm-input"
                            placeholder="Auto-filled on scan"
                            value={formData.model}
                            onChange={handleChange}
                            disabled
                          />
                        </div>
                      </div>

                      {/* Col 2: Description */}
                      <div>
                        <label className="rbm-field-label" htmlFor="rb-description">
                          Description / Purpose <span style={{ color: "#94a3b8", fontWeight: 500, textTransform: "none" }}>(optional)</span>
                        </label>
                        <textarea
                          id="rb-description"
                          name="description"
                          className="rbm-input"
                          style={{ height: "86px", padding: "0.5rem 0.75rem", resize: "none", fontFamily: "inherit" }}
                          placeholder="Purpose for borrowing..."
                          value={formData.description}
                          onChange={handleChange}
                        />
                      </div>

                      {/* Col 3: Signature Pad */}
                      <div>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.25rem" }}>
                          <label className="rbm-field-label" style={{ margin: 0 }}>
                            Borrower Signature <span style={{ color: "var(--danger)" }}>*</span>
                          </label>
                          <div style={{ display: "flex", gap: "0.4rem" }}>
                            {!isWacomConnected && (
                              <button
                                type="button"
                                onClick={handleWacomConnect}
                                disabled={wacomConnecting}
                                style={{
                                  background: "#eff6ff",
                                  color: "#2563eb",
                                  padding: "1px 6px",
                                  borderRadius: "4px",
                                  border: "1px solid #bfdbfe",
                                  fontSize: "0.68rem",
                                  fontWeight: 700,
                                  cursor: "pointer",
                                }}
                              >
                                {wacomConnecting ? "Connecting..." : "Wacom"}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                sigPad.current?.clear();
                                clearWacom();
                              }}
                              style={{
                                background: "none",
                                border: "none",
                                color: "#64748b",
                                fontSize: "0.68rem",
                                fontWeight: 600,
                                cursor: "pointer",
                              }}
                            >
                              Clear
                            </button>
                          </div>
                        </div>
                        <div
                          style={{
                            border: "1px solid #e2e8f0",
                            borderRadius: "0.65rem",
                            background: "#f8fafc",
                            overflow: "hidden",
                            height: "86px",
                          }}
                        >
                          {isWacomConnected ? (
                            <canvas
                              ref={wacomCanvasRef}
                              width={800}
                              height={480}
                              style={{ width: "100%", height: "86px", objectFit: "contain" }}
                            />
                          ) : (
                            <SignatureCanvas
                              ref={sigPad}
                              canvasProps={{ style: { width: "100%", height: "86px" } }}
                              onEnd={() => {
                                if (formErrors.signature) setFormErrors((p) => ({ ...p, signature: "" }));
                              }}
                            />
                          )}
                        </div>
                        {formErrors.signature && (
                          <p style={{ color: "var(--danger)", fontSize: "0.72rem", margin: "0.2rem 0 0" }}>
                            {formErrors.signature}
                          </p>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="rbm-grid-2">
                      <div>
                        <label className="rbm-field-label" htmlFor="rb-model">
                          Equipment Model <span style={{ color: "#94a3b8", fontWeight: 500, textTransform: "none" }}>(optional)</span>
                        </label>
                        <input
                          id="rb-model"
                          name="model"
                          type="text"
                          className="rbm-input"
                          placeholder="e.g. HP LaserJet Pro M404n"
                          value={formData.model}
                          onChange={handleChange}
                        />
                      </div>

                      <div>
                        <label className="rbm-field-label" htmlFor="rb-description">
                          Issue Description / Remarks <span style={{ color: "#94a3b8", fontWeight: 500, textTransform: "none" }}>(optional)</span>
                        </label>
                        <input
                          id="rb-description"
                          name="description"
                          type="text"
                          className="rbm-input"
                          placeholder="Describe the issue, repair notes, or remarks..."
                          value={formData.description}
                          onChange={handleChange}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </form>
            </div>

            {/* Footer */}
            <div className="rbm-footer">
              <button type="button" className="rbm-cancel-btn" onClick={closeModal} disabled={submitting}>
                <FiX size={16} /> Cancel
              </button>
              <button type="submit" form="rb-form" className="rbm-primary-btn" disabled={submitting}>
                {submitting ? (
                  <>
                    <div className="spinner" style={{ width: "15px", height: "15px", borderColor: "rgba(255,255,255,0.3)", borderTopColor: "#fff" }} />
                    Saving...
                  </>
                ) : (
                  <>
                    <FiCheckCircle size={15} /> Save Record
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── View / Edit Modal ── */}
      {viewRecord && (
        <div className="rbm-overlay" onClick={closeViewModal}>
          <div className="rbm-dialog" onClick={(e) => e.stopPropagation()}>
            {/* Header */}
            <div className="rbm-header">
              <div style={{ display: "flex", alignItems: "center", gap: "0.85rem" }}>
                <div className="rbm-brand-icon">
                  <FiEdit2 size={18} />
                </div>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", flexWrap: "wrap" }}>
                    <h2 style={{ margin: 0, fontSize: "1.15rem", fontWeight: 800, color: "#0f172a", letterSpacing: "-0.01em" }}>
                      View / Edit Record
                    </h2>
                    {editData.category && (
                      <span
                        className="rbm-title-badge"
                        style={{
                          background: editData.category === "Borrowed" ? "#eff6ff" : "#fef3c7",
                          color: editData.category === "Borrowed" ? "#2563eb" : "#92400e",
                          border: `1px solid ${editData.category === "Borrowed" ? "#bfdbfe" : "#f59e0b"}`,
                        }}
                      >
                        {editData.category}
                      </span>
                    )}
                  </div>
                  <p style={{ margin: "0.12rem 0 0", fontSize: "0.75rem", color: "#64748b", fontWeight: 500 }}>
                    Palayan City ICT Service Desk &bull; Auto-saving enabled
                  </p>
                </div>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: "0.65rem" }}>
                {editData.status && (
                  <span
                    className="rbm-title-badge"
                    style={{
                      background: editData.status === "Returned" ? "#ecfdf5" : "#fef3c7",
                      color: editData.status === "Returned" ? "#047857" : "#92400e",
                      border: `1px solid ${editData.status === "Returned" ? "#6ee7b7" : "#fcd34d"}`,
                      padding: "0.25rem 0.75rem",
                    }}
                  >
                    {editData.status}
                  </span>
                )}
                <button type="button" className="rbm-close-btn" onClick={closeViewModal} aria-label="Close modal">
                  <FiX size={20} />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="rbm-body hide-scrollbar">
              {editError && (
                <div className="alert alert-error" style={{ margin: 0, padding: "0.5rem 0.85rem" }}>
                  <FiAlertCircle />
                  {editError}
                </div>
              )}

              <form id="edit-rb-form" onSubmit={(e) => e.preventDefault()} style={{ display: "flex", flexDirection: "column", gap: "0.65rem" }}>
                {/* SECTION 1: ENTITY LOCATION & SCHEDULE */}
                <div className="rbm-section-card">
                  <div className="rbm-section-header">
                    <div className="rbm-section-title-wrap">
                      <div className="rbm-section-icon" style={{ background: "#eff6ff", color: "#2563eb" }}>
                        <FiMapPin size={14} />
                      </div>
                      <h3 className="rbm-section-title">Entity Demographics &amp; Schedule</h3>
                    </div>
                    <span className="rbm-badge-muted">Required Fields</span>
                  </div>

                  <div className="rbm-grid-edit-location">
                    <div>
                      <label className="rbm-field-label">Entity Type</label>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.4rem" }}>
                        {["office", "barangay"].map((type) => (
                          <button
                            key={type}
                            type="button"
                            className={`rbm-choice-pill ${editData.entityType === type ? "active-blue" : ""}`}
                            onClick={() => {
                              setEditData((p) => ({ ...p, entityType: type }));
                              setEditDirty(true);
                              setLastSaved(null);
                            }}
                          >
                            {type}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      {editData.entityType === "office" ? (
                        <SearchableSelect
                          label="Office"
                          name="officeId"
                          icon={FiMapPin}
                          options={offices}
                          value={editData.officeId}
                          onChange={handleEditChange}
                          placeholder="Select an office"
                          modal
                        />
                      ) : (
                        <SearchableSelect
                          label="Barangay"
                          name="barangay"
                          icon={FiMapPin}
                          options={BARANGAYS.map((b) => ({ id: b, name: b }))}
                          value={editData.barangay}
                          onChange={handleEditChange}
                          placeholder="Select a barangay"
                          modal
                        />
                      )}
                    </div>

                    <div>
                      <label className="rbm-field-label" htmlFor="edit-date">
                        Date &amp; Time <span style={{ color: "#94a3b8", fontWeight: 500, textTransform: "none" }}>(optional)</span>
                      </label>
                      <input
                        id="edit-date"
                        name="date"
                        type="datetime-local"
                        className="rbm-input"
                        value={
                          editData.date
                            ? new Date(editData.date).toISOString().slice(0, 16)
                            : ""
                        }
                        onChange={handleEditChange}
                        style={{ cursor: "pointer" }}
                      />
                    </div>
                  </div>
                </div>

                {/* SECTION 2: CLIENT & ICT PERSONNEL */}
                <div className="rbm-section-card">
                  <div className="rbm-section-header">
                    <div className="rbm-section-title-wrap">
                      <div className="rbm-section-icon" style={{ background: "#f3e8ff", color: "#7c3aed" }}>
                        <FiUser size={14} />
                      </div>
                      <h3 className="rbm-section-title">Client &amp; ICT Personnel</h3>
                    </div>
                  </div>

                  <div className="rbm-grid-3">
                    <div>
                      <label className="rbm-field-label" htmlFor="edit-name">
                        Name <span style={{ color: "#94a3b8", fontWeight: 500, textTransform: "none" }}>(optional)</span>
                      </label>
                      <input
                        id="edit-name"
                        name="name"
                        type="text"
                        className="rbm-input"
                        placeholder="e.g. Juan Dela Cruz"
                        value={editData.name || ""}
                        onChange={handleEditChange}
                      />
                    </div>

                    <div>
                      <label className="rbm-field-label" htmlFor="edit-received-by">
                        Received By <span style={{ color: "#94a3b8", fontWeight: 500, textTransform: "none" }}>(optional)</span>
                      </label>
                      <input
                        id="edit-received-by"
                        name="receivedBy"
                        type="text"
                        className="rbm-input"
                        placeholder="e.g. Maria Clara"
                        value={editData.receivedBy || ""}
                        onChange={handleEditChange}
                      />
                    </div>

                    <div>
                      <label className="rbm-field-label" htmlFor="edit-officer">
                        Officer In Charge <span style={{ color: "#94a3b8", fontWeight: 500, textTransform: "none" }}>(optional)</span>
                      </label>
                      <select
                        id="edit-officer"
                        name="officerInCharge"
                        className="rbm-input"
                        value={editData.officerInCharge || ""}
                        onChange={handleEditChange}
                      >
                        <option value="">e.g. Kap. Juan</option>
                        {officers.map((o) => (
                          <option key={o.id} value={o.name}>
                            {o.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* SECTION 3: EQUIPMENT UNITS, MODEL & REMARKS */}
                <div className="rbm-section-card">
                  <div className="rbm-section-header">
                    <div className="rbm-section-title-wrap">
                      <div className="rbm-section-icon" style={{ background: "#ecfdf5", color: "#059669" }}>
                        <FiTool size={14} />
                      </div>
                      <h3 className="rbm-section-title">Equipment Units, Model &amp; Technical Remarks</h3>
                    </div>
                    <span className="rbm-badge-muted">
                      Click unit to add &bull; click × on badge to decrease
                    </span>
                  </div>

                  {/* Unit Types */}
                  <div>
                    <label className="rbm-field-label">Unit Types</label>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem" }}>
                      {UNIT_TYPES.map((unit) => {
                        const qty = editUnits[unit.id] || 0;
                        const active = qty > 0;
                        return (
                          <button
                            key={unit.id}
                            type="button"
                            onClick={() => handleEditUnitClick(unit.id)}
                            className={`rbm-unit-chip ${active ? "active" : ""}`}
                          >
                            {unit.icon}
                            <span>{unit.label}</span>
                            {active && (
                              <span
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "3px",
                                  background: "#2563eb",
                                  color: "white",
                                  borderRadius: "9999px",
                                  height: "18px",
                                  fontSize: "0.68rem",
                                  fontWeight: 700,
                                  padding: "0 6px",
                                }}
                              >
                                {qty}
                                <span
                                  role="button"
                                  tabIndex={0}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleEditUnitRemove(unit.id);
                                  }}
                                  title="Decrease / remove"
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    cursor: "pointer",
                                    marginLeft: "2px",
                                  }}
                                >
                                  <FiX size={11} />
                                </span>
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Scanned Barcodes + Model + Description (+ Signature if Borrowed) */}
                  {editData.category === "Borrowed" ? (
                    <div className="rbm-grid-3" style={{ alignItems: "start" }}>
                      <div style={{ display: "flex", flexDirection: "column", gap: "0.45rem" }}>
                        <div>
                          <label className="rbm-field-label">Scanned Items</label>
                          <input
                            type="text"
                            className="rbm-input"
                            placeholder="Click here and scan barcode..."
                            value={editBarcode}
                            onChange={(e) => setEditBarcode(e.target.value)}
                            onKeyDown={handleEditBarcodeKeyDown}
                          />
                          {borrowedWarnEdit && (
                            <div style={{ marginTop: "0.25rem", fontSize: "0.72rem", color: "#b91c1c", fontWeight: 600 }}>
                              {borrowedWarnEdit}
                            </div>
                          )}
                          {editData.scanned_barcodes && editData.scanned_barcodes.length > 0 && (
                            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.3rem", marginTop: "0.35rem" }}>
                              {editData.scanned_barcodes.map((code) => (
                                <span
                                  key={code}
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: "0.25rem",
                                    background: "#f1f5f9",
                                    border: "1px solid #cbd5e1",
                                    padding: "2px 8px",
                                    borderRadius: "9999px",
                                    fontSize: "0.72rem",
                                    fontFamily: "monospace",
                                  }}
                                >
                                  {code}
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveEditBarcode(code)}
                                    style={{ border: "none", background: "none", color: "var(--danger)", cursor: "pointer", padding: 0, display: "flex" }}
                                  >
                                    <FiX size={12} />
                                  </button>
                                </span>
                              ))}
                            </div>
                          )}
                        </div>

                        <div>
                          <label className="rbm-field-label" htmlFor="edit-model">
                            Model <span style={{ color: "#94a3b8", fontWeight: 500, textTransform: "none" }}>(optional)</span>
                          </label>
                          <input
                            id="edit-model"
                            name="model"
                            type="text"
                            className="rbm-input"
                            placeholder="e.g. HP LaserJet Pro M404n"
                            value={editData.model || ""}
                            onChange={handleEditChange}
                            disabled
                          />
                        </div>
                      </div>

                      <div>
                        <label className="rbm-field-label" htmlFor="edit-description">
                          Description <span style={{ color: "#94a3b8", fontWeight: 500, textTransform: "none" }}>(optional)</span>
                        </label>
                        <textarea
                          id="edit-description"
                          name="description"
                          className="rbm-input"
                          style={{ height: "82px", padding: "0.5rem 0.75rem", resize: "none", fontFamily: "inherit" }}
                          placeholder="Describe the issue or purpose..."
                          value={editData.description || ""}
                          onChange={handleEditChange}
                        />
                      </div>

                      <div>
                        <label className="rbm-field-label">Borrower Signature</label>
                        <div
                          style={{
                            border: "1px solid #e2e8f0",
                            borderRadius: "0.65rem",
                            background: "#f8fafc",
                            height: "82px",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            padding: "0.35rem",
                          }}
                        >
                          {editData.signature ? (
                            <img
                              src={editData.signature}
                              alt="Signature"
                              style={{ maxHeight: "70px", maxWidth: "100%", objectFit: "contain" }}
                            />
                          ) : (
                            <span style={{ fontSize: "0.75rem", color: "#94a3b8", fontStyle: "italic" }}>
                              No signature on file
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="rbm-grid-2">
                      <div>
                        <label className="rbm-field-label" htmlFor="edit-model">
                          Model <span style={{ color: "#94a3b8", fontWeight: 500, textTransform: "none" }}>(optional)</span>
                        </label>
                        <input
                          id="edit-model"
                          name="model"
                          type="text"
                          className="rbm-input"
                          placeholder="e.g. HP LaserJet Pro M404n"
                          value={editData.model || ""}
                          onChange={handleEditChange}
                        />
                      </div>

                      <div>
                        <label className="rbm-field-label" htmlFor="edit-description">
                          Description / Remarks <span style={{ color: "#94a3b8", fontWeight: 500, textTransform: "none" }}>(optional)</span>
                        </label>
                        <input
                          id="edit-description"
                          name="description"
                          type="text"
                          className="rbm-input"
                          placeholder="Describe the issue or purpose..."
                          value={editData.description || ""}
                          onChange={handleEditChange}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </form>
            </div>

            {/* Footer */}
            <div className="rbm-footer">
              <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
                <button type="button" className="rbm-cancel-btn" onClick={closeViewModal}>
                  <FiX size={16} /> Close
                </button>
                <div style={{ fontSize: "0.78rem", color: "#64748b", display: "flex", alignItems: "center", gap: "0.4rem" }}>
                  {editSaving && (
                    <>
                      <div className="spinner" style={{ width: "13px", height: "13px" }} />
                      <span style={{ color: "var(--primary)", fontWeight: 600 }}>Saving...</span>
                    </>
                  )}
                  {!editSaving && lastSaved && (
                    <>
                      <FiCheckCircle style={{ color: "var(--success)" }} size={14} />
                      <span style={{ color: "var(--success)", fontWeight: 600 }}>All changes saved</span>
                    </>
                  )}
                  {!editSaving && !lastSaved && !editDirty && (
                    <span>No changes</span>
                  )}
                </div>
              </div>

              <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
                {editData.category === "Borrowed" && (
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={generateContract}
                    style={{
                      borderColor: "#bfdbfe",
                      background: "#eff6ff",
                      color: "#2563eb",
                      borderRadius: "9999px",
                      height: "36px",
                      padding: "0 1rem",
                      fontSize: "0.8rem",
                      fontWeight: 700,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "0.4rem",
                    }}
                  >
                    <FiDownload size={14} /> Contract PDF
                  </button>
                )}
                <button type="button" className="rbm-primary-btn" onClick={closeViewModal}>
                  <FiCheckCircle size={15} /> Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Status Change Confirmation Modal ── */}
      {statusConfirmModal && (
        <div
          className="modal-overlay"
          style={{ zIndex: 1000 }}
          onClick={() => setStatusConfirmModal(null)}
        >
          <div
            className="modal"
            style={{ maxWidth: "400px", padding: "1.5rem" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                textAlign: "center",
                gap: "1rem",
              }}
            >
              <div
                style={{
                  width: 64,
                  height: 64,
                  borderRadius: "50%",
                  background: "#fef3c7",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  marginBottom: "0.5rem",
                }}
              >
                <FiAlertCircle size={32} style={{ color: "#d97706" }} />
              </div>
              <h3
                style={{
                  margin: 0,
                  fontSize: "1.25rem",
                  color: "var(--text-primary)",
                }}
              >
                Confirm Status Change
              </h3>
              <p
                style={{
                  margin: 0,
                  color: "var(--text-secondary)",
                  fontSize: "0.95rem",
                  lineHeight: 1.5,
                }}
              >
                Are you sure you want to change the status to{" "}
                <strong style={{ color: "var(--primary)" }}>
                  {statusConfirmModal}
                </strong>
                ? This will be saved automatically.
              </p>
              <div
                style={{
                  display: "flex",
                  gap: "0.75rem",
                  width: "100%",
                  marginTop: "1rem",
                }}
              >
                <button
                  className="btn btn-outline"
                  style={{ flex: 1 }}
                  onClick={() => setStatusConfirmModal(null)}
                >
                  Cancel
                </button>
                <button
                  className="btn btn-primary"
                  style={{ flex: 1 }}
                  onClick={() => {
                    setEditData((p) => ({ ...p, status: statusConfirmModal }));
                    setEditDirty(true);
                    setLastSaved(null);
                    setStatusConfirmModal(null);
                  }}
                >
                  Yes, Change Status
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Return Form Modal ── */}
      {returnRecord && (
        <div
          className="modal-overlay"
          onClick={closeReturnModal}
          style={{ zIndex: 1100 }}
        >
          <div
            className="modal"
            style={{ maxWidth: "600px" }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="modal-header">
              <h3
                className="modal-title"
                style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}
              >
                <FiCheckCircle style={{ color: "var(--success)" }} />
                {returnRecord.category === "Borrowed"
                  ? "Confirm Return"
                  : "Return Equipment Form"}
              </h3>
              <button
                className="btn btn-icon btn-ghost"
                onClick={closeReturnModal}
                style={{ width: "36px", height: "36px" }}
              >
                <FiX size={20} />
              </button>
            </div>

            {/* Body */}
            <div className="modal-body">
              {returnError && (
                <div
                  className="alert alert-error"
                  style={{ marginBottom: "1rem" }}
                >
                  <FiAlertCircle />
                  {returnError}
                </div>
              )}

              <form id="return-form" onSubmit={handleReturnSubmit}>
                {returnRecord.category === "Borrowed" ? (
                  <div style={{ textAlign: "center", padding: "1rem" }}>
                    <p
                      style={{
                        margin: 0,
                        fontSize: "1.1rem",
                        color: "var(--text-primary)",
                      }}
                    >
                      Are you sure you want to confirm the return of this
                      Borrowed item?
                    </p>
                  </div>
                ) : (
                  <>
                    {/* Officer In Charge */}
                    <div className="form-group">
                      <label
                        className="form-label"
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "0.5rem",
                        }}
                      >
                        <FiUser size={15} /> Officer in charge
                      </label>
                      <select
                        name="officerInCharge"
                        className="form-input"
                        value={returnForm.officerInCharge}
                        onChange={handleReturnChange}
                        required
                      >
                        <option value="" disabled>
                          e.g. Kap. Juan
                        </option>
                        {officers.map((o) => (
                          <option key={o.id} value={o.name}>
                            {o.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Pre-inspection */}
                    <div className="form-group">
                      <label
                        className="form-label"
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "0.5rem",
                        }}
                      >
                        <FiAlertCircle size={15} /> Pre-inspection
                      </label>
                      <textarea
                        name="preInspection"
                        className="form-textarea"
                        rows={2}
                        value={returnForm.preInspection}
                        onChange={handleReturnChange}
                      />
                    </div>

                    {/* Actions Taken */}
                    <div className="form-group">
                      <label
                        className="form-label"
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "0.5rem",
                        }}
                      >
                        <FiTool size={15} /> Actions Taken
                      </label>
                      <textarea
                        name="actionsTaken"
                        className="form-textarea"
                        rows={2}
                        value={returnForm.actionsTaken}
                        onChange={handleReturnChange}
                      />
                    </div>

                    {/* Result/Outcome */}
                    <div className="form-group">
                      <label
                        className="form-label"
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "0.5rem",
                        }}
                      >
                        <FiCheckCircle size={15} /> Result/Outcome
                      </label>
                      <input
                        name="resultOutcome"
                        type="text"
                        className="form-input"
                        value={returnForm.resultOutcome}
                        onChange={handleReturnChange}
                      />
                    </div>

                    {/* Handed over to */}
                    <div className="form-group">
                      <label
                        className="form-label"
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "0.5rem",
                        }}
                      >
                        <FiUser size={15} /> Handed over to
                      </label>
                      <input
                        name="handedOverTo"
                        type="text"
                        className="form-input"
                        value={returnForm.handedOverTo}
                        onChange={handleReturnChange}
                        required
                      />
                    </div>
                  </>
                )}
              </form>
            </div>

            {/* Footer */}
            <div
              className="modal-footer"
              style={{
                display: "flex",
                justifyContent: "flex-end",
                gap: "0.5rem",
              }}
            >
              <button
                className="btn btn-ghost"
                onClick={closeReturnModal}
                disabled={returnSubmitting}
              >
                Cancel
              </button>
              <button
                type="submit"
                form="return-form"
                className="btn btn-primary"
                style={{
                  background: "#10b981",
                  borderColor: "#10b981",
                  color: "white",
                }}
                disabled={returnSubmitting}
              >
                {returnSubmitting ? "Returning..." : "Return"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default RepairBorrowed;
