import React, { useState, useEffect, useMemo, useRef } from "react";
import * as LucideIcons from "lucide-react";
import { initializeApp } from "firebase/app";
import { getAuth, signInAnonymously, signInWithCustomToken, onAuthStateChanged } from "firebase/auth";
import { getFirestore, doc, setDoc, onSnapshot } from "firebase/firestore";

// بيانات المصنع الرسمية والإدارة
const FACTORY_INFO = {
  name: "شركة القمة لمنتجات الألبان",
  salesPhone: "01050585001",
  supplyPhone: "01050585003",
  address: "شوغي _ سيدي سالم _ كفرالشيخ _ مصر",
  commercialReg: "30930",
  taxCard: "142/5/00942/131/20/02",
  generalManager: "حمدي الفرجاني",
  financialManager: "محمود فوزي سالم",
  copyright: "",
};

const SESSION_STORAGE_KEY = "qimma_erp_current_user";

// إعداد Firebase السحابي
let db = null;
let auth = null;
let appId = "qimma-dairy-erp";

const DEFAULT_FIREBASE_CONFIG = {
  apiKey: "AIzaSyC46Gv7KkewJVEXUtL5M5dS4mSnuynUkrc",
  authDomain: "qema-1.firebaseapp.com",
  projectId: "qema-1",
  storageBucket: "qema-1.firebasestorage.app",
  messagingSenderId: "480719194893",
  appId: "1:480719194893:web:2b8a2ad47abb1cfc623e44",
  measurementId: "G-J32B0JCXNJ",
};

try {
  const rawConfig = typeof __firebase_config !== "undefined" && __firebase_config ? __firebase_config : null;
  const firebaseConfig = rawConfig
    ? typeof rawConfig === "string"
      ? JSON.parse(rawConfig)
      : rawConfig
    : DEFAULT_FIREBASE_CONFIG;

  const app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);

  if (typeof __app_id !== "undefined" && __app_id) {
    appId = __app_id;
  } else if (firebaseConfig?.projectId) {
    appId = `qimma-dairy-erp-${firebaseConfig.projectId}`;
  }
} catch (err) {
  console.error("خطأ في تهيئة الاتصال السحابي:", err);
}

const Icon = ({ name, className = "w-4 h-4", ...props }) => {
  const LucideIcon = LucideIcons?.[name];
  if (typeof LucideIcon === "function" || (typeof LucideIcon === "object" && LucideIcon !== null)) {
    return <LucideIcon className={className} {...props} />;
  }
  return <span className={`inline-block rounded bg-slate-200 ${className}`} {...props} />;
};

const toSafeText = (val, fallback = "") => {
  if (val === null || val === undefined) return fallback;
  if (typeof val === "object" && "$$typeof" in val) return fallback;
  if (typeof val === "string" || typeof val === "number" || typeof val === "boolean") {
    return String(val);
  }
  return fallback;
};

const exportToExcelCSV = (filename, headers = [], rows = []) => {
  const escapeCell = (v) => {
    const str = v === null || v === undefined ? "" : String(v);
    return `"${str.replace(/"/g, '""')}"`;
  };
  const csvContent =
    "\uFEFF" +
    [headers.map(escapeCell).join(","), ...rows.map((r) => r.map(escapeCell).join(","))].join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", filename.endsWith(".csv") ? filename : `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

const getStatementOperationRowStyle = (r) => {
  if (r.rowType === "invoice_item") {
    return { bg: "#F8FAFC", border: "#CBD5E1", label: "تفاصيل صنف" };
  }
  if (r.rowType === "opening") {
    return { bg: "#E0E7FF", border: "#818CF8", label: "رصيد أول المدة" };
  }
  const desc = String(r.description || "");
  if (r.rowType === "netting" || desc.includes("مقاصة")) {
    return { bg: "#ECFEFF", border: "#06B6D4", label: "قيد مقاصة" };
  }
  if (desc.includes("مرتجع مبيعات")) {
    return { bg: "#FFE4E6", border: "#F43F5E", label: "مرتجع مبيعات" };
  }
  if (desc.includes("مرتجع مشتريات") || desc.includes("مرتجع توريد")) {
    return { bg: "#FFEDD5", border: "#F97316", label: "مرتجع مشتريات" };
  }
  if (desc.includes("فاتورة مبيعات")) {
    return { bg: "#EFF6FF", border: "#3B82F6", label: "فاتورة مبيعات" };
  }
  if (desc.includes("فاتورة مشتريات") || desc.includes("فاتورة توريد")) {
    return { bg: "#FEF3C7", border: "#F59E0B", label: "فاتورة مشتريات" };
  }
  if (
    desc.includes("تحصيل") ||
    desc.includes("قبض") ||
    desc.includes("إيداع") ||
    desc.includes("أرباح")
  ) {
    return { bg: "#ECFDF5", border: "#10B981", label: "تحصيل / قبض" };
  }
  if (desc.includes("سداد") || desc.includes("صرف") || desc.includes("سحب") || desc.includes("مسحوبات")) {
    return { bg: "#F3E8FF", border: "#A855F7", label: "سداد / صرف" };
  }
  return { bg: "#FFFFFF", border: "#CBD5E1", label: "حركة" };
};

const formatNetBalanceLabel = (val, partyTypeLabel = "", includeCurrency = true) => {
  const n = Number(val || 0);
  const fmt = Math.abs(n).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const suffix = includeCurrency ? " ج.م" : "";
  if (Math.abs(n) < 0.005) return `خالص (0.00${suffix})`;
  const isCreditNatural =
    partyTypeLabel.includes("مورد") && !partyTypeLabel.includes("مشترك")
      ? true
      : partyTypeLabel.includes("شريك");
  if (isCreditNatural) {
    return n > 0 ? `له ${fmt}${suffix}` : `عليه ${fmt}${suffix}`;
  }
  return n > 0 ? `عليه ${fmt}${suffix}` : `له ${fmt}${suffix}`;
};

const exportStatementToStyledExcel = ({
  filename,
  title,
  partyName = "",
  partyTypeLabel = "",
  accentColor = "#065F46",
  accentLight = "#ECFDF5",
  headers = ["التاريخ", "البيان / العملية", "وسيلة السداد", "مدين", "دائن", "الرصيد التراكمي"],
  rows = [],
  finalBalance = null,
}) => {
  const esc = (v) =>
    String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const fmtNum = (v) => {
    if (v === null || v === undefined || v === "") return "";
    const n = Number(v);
    if (Number.isNaN(n)) return esc(v);
    return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const totalDebit = rows.reduce(
    (s, r) => s + (r.rowType === "invoice_item" ? 0 : Number(r.debit || 0)),
    0
  );
  const totalCredit = rows.reduce(
    (s, r) => s + (r.rowType === "invoice_item" ? 0 : Number(r.credit || 0)),
    0
  );

  const isCreditNatural =
    (partyTypeLabel.includes("مورد") && !partyTypeLabel.includes("مشترك")) ||
    partyTypeLabel.includes("شريك");

  const netDiff = isCreditNatural
    ? Number((totalCredit - totalDebit).toFixed(2))
    : Number((totalDebit - totalCredit).toFixed(2));

  const computedFinalBal =
    finalBalance !== null && finalBalance !== undefined ? Number(finalBalance) : netDiff;

  const finalStatusWord =
    Math.abs(computedFinalBal) < 0.005
      ? "خالص"
      : isCreditNatural
      ? computedFinalBal > 0
        ? "له"
        : "عليه"
      : computedFinalBal > 0
      ? "عليه"
      : "له";

  const finalBalIsOwedToParty = finalStatusWord === "له";
  const finalBalBg =
    finalStatusWord === "خالص"
      ? "#F1F5F9"
      : finalBalIsOwedToParty
      ? "#D1FAE5"
      : "#FEE2E2";
  const finalBalColor =
    finalStatusWord === "خالص"
      ? "#334155"
      : finalBalIsOwedToParty
      ? "#065F46"
      : "#991B1B";

  const printDate = new Date().toISOString().slice(0, 10);
  // 7 wide crisp columns: التاريخ | البيان / العملية | وسيلة السداد | مدين | دائن | الرصيد التراكمي | الحالة
  const colWidths = [165, 470, 270, 145, 145, 170, 105];
  const fullHeaders = [
    headers[0] || "التاريخ",
    headers[1] || "البيان / العملية",
    headers[2] || "وسيلة السداد",
    `${(headers[3] || "مدين").replace(" (ج.م)", "")} (ج.م)`,
    `${(headers[4] || "دائن").replace(" (ج.م)", "")} (ج.م)`,
    "الرصيد التراكمي (ج.م)",
    "الحالة",
  ];

  const rowsHtml = rows
    .map((r) => {
      const isSub = r.rowType === "invoice_item";
      const opStyle = getStatementOperationRowStyle(r);
      const fontSize = isSub ? "9.5pt" : r.rowType === "opening" ? "11pt" : "10.5pt";
      const fontColor = isSub ? "#475569" : "#0F172A";
      const descWeight = isSub ? "normal" : "bold";

      // Keep full original operation description verbatim (e.g. سند تحصيل من عميل رقم VCH-... - فودافون كاش)
      const displayDesc = String(r.description || "");

      const nBal = Number(r.balance ?? 0);
      const statusWord =
        isSub || r.balance === null || r.balance === undefined
          ? ""
          : Math.abs(nBal) < 0.005
          ? "خالص"
          : isCreditNatural
          ? nBal > 0
            ? "له"
            : "عليه"
          : nBal > 0
          ? "عليه"
          : "له";

      const balColor =
        statusWord === "خالص"
          ? "#334155"
          : statusWord === "له"
          ? "#047857"
          : "#B91C1C";

      const balDisplay =
        isSub || r.balance === null || r.balance === undefined
          ? ""
          : fmtNum(Math.abs(nBal));

      return `<tr style="background:${opStyle.bg};">
        <td style="border:1px solid #CBD5E1; border-right:${isSub ? "1px solid #CBD5E1" : `4px solid ${opStyle.border}`}; padding:6px 10px; text-align:center; vertical-align:middle; font-size:${fontSize}; color:${fontColor}; white-space:nowrap; mso-number-format:'\@';">${esc(r.date || "")}</td>
        <td style="border:1px solid #CBD5E1; padding:6px 10px; padding-right:${isSub ? "24px" : "10px"}; text-align:right; vertical-align:middle; font-size:${fontSize}; font-weight:${descWeight}; color:${fontColor}; white-space:normal;">${esc(displayDesc)}</td>
        <td style="border:1px solid #CBD5E1; padding:6px 10px; text-align:center; vertical-align:middle; font-size:${fontSize}; color:#334155; white-space:normal;">${esc(r.paymentChannel || "")}</td>
        <td style="border:1px solid #CBD5E1; padding:6px 8px; text-align:center; vertical-align:middle; font-size:${fontSize}; font-weight:bold; color:${Number(r.debit || 0) > 0 ? "#1D4ED8" : "#94A3B8"}; white-space:nowrap; mso-number-format:'#,##0.00';">${isSub ? "" : fmtNum(r.debit)}</td>
        <td style="border:1px solid #CBD5E1; padding:6px 8px; text-align:center; vertical-align:middle; font-size:${fontSize}; font-weight:bold; color:${Number(r.credit || 0) > 0 ? "#047857" : "#94A3B8"}; white-space:nowrap; mso-number-format:'#,##0.00';">${isSub ? "" : fmtNum(r.credit)}</td>
        <td style="border:1px solid #CBD5E1; padding:6px 8px; text-align:center; vertical-align:middle; font-size:${fontSize}; font-weight:bold; color:${balColor}; background:${isSub ? opStyle.bg : "#FFFFFF"}; white-space:nowrap; mso-number-format:'#,##0.00';">${balDisplay}</td>
        <td style="border:1px solid #CBD5E1; padding:6px 6px; text-align:center; vertical-align:middle; font-size:${fontSize}; font-weight:bold; color:${balColor}; background:${isSub ? opStyle.bg : statusWord === "له" ? "#ECFDF5" : statusWord === "عليه" ? "#FEF2F2" : "#F8FAFC"}; white-space:nowrap;">${statusWord}</td>
      </tr>`;
    })
    .join("");

  const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office"
    xmlns:x="urn:schemas-microsoft-com:office:excel"
    xmlns="http://www.w3.org/TR/REC-html40">
  <head>
    <meta charset="utf-8" />
    <!--[if gte mso 9]><xml>
      <x:ExcelWorkbook>
        <x:ExcelWorksheets>
          <x:ExcelWorksheet>
            <x:Name>كشف الحساب</x:Name>
            <x:WorksheetOptions>
              <x:DisplayRightToLeft/>
              <x:Print><x:ValidPrinterInfo/><x:PaperSizeIndex>9</x:PaperSizeIndex><x:Scale>80</x:Scale></x:Print>
            </x:WorksheetOptions>
          </x:ExcelWorksheet>
        </x:ExcelWorksheets>
      </x:ExcelWorkbook>
    </xml><![endif]-->
    <style>
      body, table, td, th { font-family: Calibri, "Segoe UI", Tahoma, Arial, sans-serif; }
      table { border-collapse: collapse; direction: rtl; }
    </style>
  </head>
  <body dir="rtl">
    <table>
      <colgroup>${colWidths.map((w) => `<col width="${w}" style="width:${w}px;" />`).join("")}</colgroup>
      <tr style="height:46px; background:${accentColor}; color:#FFFFFF;">
        <td colspan="7" style="font-size:16pt; font-weight:bold; text-align:center; vertical-align:middle; border:1px solid ${accentColor};">
          ${esc(FACTORY_INFO.name)} — ${esc(title)}
        </td>
      </tr>
      <tr style="height:30px; background:${accentLight}; color:#1E293B;">
        <td colspan="5" style="font-size:11.5pt; font-weight:bold; text-align:right; vertical-align:middle; padding:6px 12px; border:1px solid #CBD5E1;">
          الاسم: ${esc(partyName)} ${partyTypeLabel ? `(${esc(partyTypeLabel)})` : ""}
        </td>
        <td colspan="2" style="font-size:10.5pt; font-weight:bold; text-align:center; vertical-align:middle; padding:6px 8px; border:1px solid #CBD5E1; white-space:nowrap;">
          التاريخ: ${printDate}
        </td>
      </tr>
      <tr style="height:40px;">
        <td colspan="2" style="background:#EFF6FF; color:#1E3A8A; font-size:11.5pt; font-weight:bold; text-align:center; vertical-align:middle; border:1px solid #93C5FD; padding:6px; white-space:nowrap;">
          إجمالي المدين: ${fmtNum(totalDebit)}
        </td>
        <td colspan="2" style="background:#ECFDF5; color:#065F46; font-size:11.5pt; font-weight:bold; text-align:center; vertical-align:middle; border:1px solid #6EE7B7; padding:6px; white-space:nowrap;">
          إجمالي الدائن: ${fmtNum(totalCredit)}
        </td>
        <td colspan="3" style="background:${finalBalBg}; color:${finalBalColor}; font-size:12pt; font-weight:bold; text-align:center; vertical-align:middle; border:2px solid ${finalBalColor}; padding:6px; white-space:nowrap;">
          الرصيد الصافي (الفرق): ${fmtNum(Math.abs(computedFinalBal))} — ${finalStatusWord}
        </td>
      </tr>
      <tr style="height:36px; background:#0F172A; color:#FFFFFF;">
        ${fullHeaders
          .map(
            (h, idx) =>
              `<th width="${colWidths[idx]}" style="width:${colWidths[idx]}px; border:1px solid #0F172A; padding:8px 10px; font-size:11pt; font-weight:bold; text-align:center; vertical-align:middle; color:#FFFFFF; white-space:nowrap;">${esc(h)}</th>`
          )
          .join("")}
      </tr>
      ${rowsHtml || `<tr style="height:30px;"><td colspan="7" style="border:1px solid #CBD5E1; text-align:center; color:#64748B; font-size:10.5pt;">لا توجد حركات مسجلة</td></tr>`}
      <tr style="height:38px; background:#E2E8F0; color:#0F172A;">
        <td colspan="3" style="border:2px solid #475569; padding:8px 12px; font-size:11.5pt; font-weight:bold; text-align:right; vertical-align:middle; white-space:nowrap;">
          الإجماليات والفرق (باقي الحساب)
        </td>
        <td style="border:2px solid #475569; padding:8px; font-size:11pt; font-weight:bold; text-align:center; vertical-align:middle; color:#1D4ED8; white-space:nowrap; mso-number-format:'#,##0.00';">
          ${fmtNum(totalDebit)}
        </td>
        <td style="border:2px solid #475569; padding:8px; font-size:11pt; font-weight:bold; text-align:center; vertical-align:middle; color:#047857; white-space:nowrap; mso-number-format:'#,##0.00';">
          ${fmtNum(totalCredit)}
        </td>
        <td style="border:2px solid #475569; padding:8px; font-size:11.5pt; font-weight:bold; text-align:center; vertical-align:middle; background:${finalBalBg}; color:${finalBalColor}; white-space:nowrap; mso-number-format:'#,##0.00';">
          ${fmtNum(Math.abs(computedFinalBal))}
        </td>
        <td style="border:2px solid #475569; padding:8px; font-size:11.5pt; font-weight:bold; text-align:center; vertical-align:middle; background:${finalBalBg}; color:${finalBalColor}; white-space:nowrap;">
          ${finalStatusWord}
        </td>
      </tr>
      <tr style="height:24px;"><td colspan="7" style="font-size:9pt; color:#64748B; text-align:center; padding-top:8px;">${esc(FACTORY_INFO.address)} • مبيعات: ${esc(FACTORY_INFO.salesPhone)} • توريد: ${esc(FACTORY_INFO.supplyPhone)}</td></tr>
    </table>
  </body>
  </html>`;

  const blob = new Blob(["\uFEFF" + html], {
    type: "application/vnd.ms-excel;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", filename.endsWith(".xls") ? filename : `${filename}.xls`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

const normalizeEgyptPhoneForWhatsApp = (rawPhone) => {
  const digits = String(rawPhone || "").replace(/[^\d]/g, "");
  if (!digits) return "";
  if (digits.startsWith("00")) return digits.slice(2);
  if (digits.startsWith("20") && digits.length >= 11) return digits;
  if (digits.startsWith("01") && digits.length === 11) return `2${digits}`;
  if (digits.startsWith("1") && digits.length === 10) return `20${digits}`;
  return digits;
};

const sendStatementViaWhatsApp = ({
  partyName = "",
  phone = "",
  partyTypeLabel = "عميل",
  rows = [],
  finalBalance = null,
  onError = null,
}) => {
  const waPhone = normalizeEgyptPhoneForWhatsApp(phone);
  if (!waPhone) {
    if (typeof onError === "function") {
      onError("لا يوجد رقم هاتف مسجل لهذا الحساب. يمكنك إضافته من زر (تعديل) أولاً.");
    }
    return;
  }

  const mainRows = rows.filter((r) => r.rowType !== "invoice_item");
  const totalDebit = mainRows.reduce((s, r) => s + Number(r.debit || 0), 0);
  const totalCredit = mainRows.reduce((s, r) => s + Number(r.credit || 0), 0);
  const lastBalRow = [...mainRows]
    .reverse()
    .find((r) => r.balance !== null && r.balance !== undefined);
  const netBal =
    finalBalance !== null && finalBalance !== undefined
      ? Number(finalBalance)
      : lastBalRow
      ? Number(lastBalRow.balance || 0)
      : 0;

  const balText = formatNetBalanceLabel(netBal, partyTypeLabel, true);
  const fmt = (n) => Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const recentRows = mainRows.slice(-10);

  const lines = [
    `*${FACTORY_INFO.name}*`,
    `كشف حساب (${partyTypeLabel}): *${partyName}*`,
    `التاريخ: ${new Date().toISOString().slice(0, 10)}`,
    `------------------------`,
    `إجمالي المدين: ${fmt(totalDebit)} ج.م`,
    `إجمالي الدائن: ${fmt(totalCredit)} ج.م`,
    `*صافي الرصيد: ${balText}*`,
  ];

  if (recentRows.length > 0) {
    lines.push(`------------------------`);
    lines.push(`*أحدث الحركات:*`);
    recentRows.forEach((r) => {
      const amtPart =
        Number(r.debit || 0) > 0
          ? `مدين ${fmt(r.debit)}`
          : Number(r.credit || 0) > 0
          ? `دائن ${fmt(r.credit)}`
          : "";
      lines.push(`• ${r.date || "—"} | ${r.description}${amtPart ? ` (${amtPart})` : ""}`);
    });
  }

  lines.push(`------------------------`);
  lines.push(`مبيعات: ${FACTORY_INFO.salesPhone} | توريد: ${FACTORY_INFO.supplyPhone}`);

  const url = `https://wa.me/${waPhone}?text=${encodeURIComponent(lines.join("\n"))}`;
  window.open(url, "_blank", "noopener,noreferrer");
};

class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    console.error("AppErrorBoundary caught:", error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div dir="rtl" className="min-h-screen flex items-center justify-center bg-slate-100 p-6">
          <div className="max-w-md w-full bg-white rounded-2xl shadow-lg p-6 border border-red-200 text-center">
            <h2 className="text-lg font-bold text-red-700 mb-2">حدث خطأ غير متوقع في عرض الواجهة</h2>
            <p className="text-sm text-slate-600 mb-4">يرجى إعادة المحاولة.</p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, error: null })}
              className="px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
            >
              إعادة المحاولة
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const INITIAL_USERS = [
  {
    id: "u-gm",
    name: "حمدي الفرجاني",
    username: "hamdy",
    password: "123",
    role: "المدير العام",
    active: true,
    permissions: [
      "dashboard",
      "sales",
      "purchases",
      "inventory",
      "production",
      "treasury",
      "accounts",
      "balance_sheet",
      "audit",
      "users",
    ],
  },
  {
    id: "u-fm",
    name: "محمود فوزي سالم",
    username: "mahmoud",
    password: "123",
    role: "المدير المالي",
    active: true,
    permissions: [
      "dashboard",
      "sales",
      "purchases",
      "inventory",
      "production",
      "treasury",
      "accounts",
      "balance_sheet",
      "audit",
      "users",
    ],
  },
  {
    id: "u-rep1",
    name: "مندوب مبيعات - كفر الشيخ",
    username: "sales1",
    password: "123",
    role: "مندوب مبيعات",
    active: true,
    permissions: ["dashboard", "sales", "accounts"],
  },
  {
    id: "u-wh",
    name: "أمين مخازن وإنتاج",
    username: "store1",
    password: "123",
    role: "أمين مخزن",
    active: true,
    permissions: ["dashboard", "inventory", "production", "purchases"],
  },
];

// خزائن ابتدائية بأرصدة صفرية تماماً مع تصنيف نوع الخزينة
const INITIAL_TREASURIES_LIST = [
  { id: "cash", name: "الخزينة النقدية الرئيسية", kind: "cash", openingBalance: 0, balance: 0 },
  { id: "bank", name: "حساب البنك", kind: "bank", openingBalance: 0, balance: 0 },
  { id: "wallet", name: "محفظة إلكترونية", kind: "wallet", openingBalance: 0, balance: 0 },
];

const TREASURY_KIND_LABELS = {
  cash: "خزينة نقدية",
  bank: "حساب بنك",
  wallet: "محفظة إلكترونية",
};

const ITEM_TYPE_LABELS = {
  raw: "خامة",
  semi_finished: "نصف مصنع",
  finished: "منتج نهائي",
  commercial: "تجاري",
};

const WAREHOUSE_LABELS = {
  raw_store: "مخزن الخامات",
  semi_store: "مخزن الإنتاج / النصف مصنع",
  finished_store: "مخزن التام",
  commercial_store: "مخزن التجاري",
};

const INITIAL_WAREHOUSES = [
  { id: "raw_store", name: "مخزن الخامات", code: "WH-01", notes: "مخزن المواد الخام والألبان" },
  { id: "semi_store", name: "مخزن الإنتاج / النصف مصنع", code: "WH-02", notes: "مخزن التشغيل ونصف المصنع" },
  { id: "finished_store", name: "مخزن التام", code: "WH-03", notes: "مخزن المنتجات النهائية" },
  { id: "commercial_store", name: "مخزن التجاري", code: "WH-04", notes: "مخزن الأصناف التجارية" },
];

const AUDIT_RETENTION_DAYS = 20;
const getDaysAgoDateStr = (daysAgo) => {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};
const getAuditCutoffDateStr = () => getDaysAgoDateStr(AUDIT_RETENTION_DAYS - 1);
const getVoucherListCutoffDateStr = () => getDaysAgoDateStr(29);
const pruneAuditLogsToLast20Days = (logs = []) => {
  if (!Array.isArray(logs)) return [];
  const cutoff = getAuditCutoffDateStr();
  return logs.filter((entry) => entry && entry.date && entry.date >= cutoff);
};

const DEFAULT_MEASUREMENT_UNITS = [
  "كجم",
  "لتر",
  "قطعة",
  "كرتونة",
  "علبة",
  "باكت",
  "جركن",
  "صفيحة",
  "شيكارة",
  "متر",
];

const getDefaultWarehouseForType = (itemType) => {
  if (itemType === "raw") return "raw_store";
  if (itemType === "semi_finished") return "semi_store";
  if (itemType === "commercial") return "commercial_store";
  return "finished_store";
};

// شجرة حسابات المصاريف والتكاليف الصناعية المستندة إلى دليل مصنع الألبان والجبن ومصاريف توريد الألبان
const INITIAL_ACCOUNTS_TREE = [
  { id: "5210", name: "أجور عمال الإنتاج المباشرة", type: "أجور مباشرة", active: true },
  { id: "5220", name: "حوافز وتأمينات عمال الإنتاج", type: "أجور مباشرة", active: true },
  { id: "5310", name: "كهرباء ومياه وغاز المصنع", type: "صناعية غير مباشرة", active: true },
  { id: "5320", name: "صيانة وقطع غيار خطوط الإنتاج", type: "صناعية غير مباشرة", active: true },
  { id: "5330", name: "مواد تنظيف وتعقيم", type: "صناعية غير مباشرة", active: true },
  { id: "5340", name: "إهلاك خطوط الإنتاج والتبريد", type: "صناعية غير مباشرة", active: true },
  { id: "5350", name: "أجور مشرفين وفنيين ومعمل", type: "صناعية غير مباشرة", active: true },
  { id: "5380", name: "تكلفة تبريد وتخزين إنتاج", type: "صناعية غير مباشرة", active: true },
  { id: "5410", name: "مصروفات توريد الألبان (نقل وتبريد وتجميع وجراكن)", type: "مصاريف توريد ألبان", active: true },
  { id: "5420", name: "حوافز ومكافآت توريد اللبن الخام", type: "مصاريف توريد ألبان", active: true },
  { id: "6110", name: "نقل وتوزيع ووقود سيارات", type: "بيعية", active: true },
  { id: "6120", name: "تغليف ودعاية ومصاريف بيع", type: "بيعية", active: true },
  { id: "7100", name: "رواتب الإدارة والمحاسبة", type: "إدارية", active: true },
  { id: "7110", name: "إيجارات واتصالات ومرافق إدارية", type: "إدارية", active: true },
  { id: "7120", name: "ضرائب ورسوم ومصروفات نثرية", type: "إدارية", active: true },
];

const INITIAL_BALANCE_SHEET_CONFIG = {
  asOfDate: new Date().toISOString().split("T")[0],
  openingCashBank: 0,
  checksAndReceivablesOther: 0,
  employeeSupplierAdvancesOther: 0,
  fixedAssetsCost: 0,
  accumulatedDepreciation: 0,
  loansAndAccruedLiabilities: 0,
  paidInCapital: 0,
  retainedEarnings: 0,
  ownerDrawings: 0,
};

const todayStr = () => new Date().toISOString().split("T")[0];
const nowTimeStr = () =>
  new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

const getPeriodRange = (periodKey, refDateStr = todayStr()) => {
  const base = new Date(`${refDateStr || todayStr()}T00:00:00`);
  const safeBase = Number.isNaN(base.getTime()) ? new Date() : base;
  const fmt = (d) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  };

  if (periodKey === "week") {
    const dayOfWeek = safeBase.getDay();
    const diffFromSat = (dayOfWeek + 1) % 7;
    const start = new Date(safeBase);
    start.setDate(safeBase.getDate() - diffFromSat);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    return {
      key: "week",
      label: "الأسبوع الحالي (السبت إلى الجمعة)",
      startDate: fmt(start),
      endDate: fmt(end),
    };
  }

  if (periodKey === "year") {
    const y = safeBase.getFullYear();
    return {
      key: "year",
      label: `السنة المالية ${y} (1 يناير - 31 ديسمبر)`,
      startDate: `${y}-01-01`,
      endDate: `${y}-12-31`,
    };
  }

  const y = safeBase.getFullYear();
  const m = safeBase.getMonth();
  const start = new Date(y, m, 1);
  const end = new Date(y, m + 1, 0);
  return {
    key: "month",
    label: `الشهر الحالي (${fmt(start)} إلى ${fmt(end)})`,
    startDate: fmt(start),
    endDate: fmt(end),
  };
};

const isDateInRange = (dateStr, startDate, endDate) => {
  if (!dateStr) return false;
  return dateStr >= startDate && dateStr <= endDate;
};

const NAV_ITEMS = [
  { id: "dashboard", label: "لوحة القيادة والنسخ", icon: "LayoutDashboard" },
  { id: "sales", label: "المبيعات والمرتجعات", icon: "ShoppingCart" },
  { id: "purchases", label: "المشتريات والمرتجعات", icon: "Truck" },
  { id: "inventory", label: "المخازن والأصناف", icon: "Boxes" },
  { id: "production", label: "الإنتاج والتكلفة", icon: "Factory" },
  { id: "treasury", label: "الخزائن والمصروفات", icon: "Wallet" },
  { id: "accounts", label: "العملاء والموردون والحساب المشترك", icon: "FileSpreadsheet" },
  { id: "balance_sheet", label: "قائمة المركز المالي", icon: "Scale" },
  { id: "audit", label: "الرقابة والمحذوفات", icon: "ShieldAlert" },
  { id: "users", label: "الموظفون والصلاحيات", icon: "Users" },
];

const App = () => {
  const [cloudUser, setCloudUser] = useState(null);
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const saved = localStorage.getItem(SESSION_STORAGE_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [loginForm, setLoginForm] = useState({ username: "", password: "" });
  const [loginError, setLoginError] = useState("");
  const [activeTab, setActiveTab] = useState(() => {
    try {
      const saved = localStorage.getItem(SESSION_STORAGE_KEY);
      const parsed = saved ? JSON.parse(saved) : null;
      return parsed?.permissions?.[0] || "dashboard";
    } catch {
      return "dashboard";
    }
  });
  const [toast, setToast] = useState(null);

  const [users, setUsers] = useState(INITIAL_USERS);
  const [finishedGoods, setFinishedGoods] = useState([]);
  const [rawMaterials, setRawMaterials] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [accountsTree, setAccountsTree] = useState(INITIAL_ACCOUNTS_TREE);
  const [treasuriesList, setTreasuriesList] = useState(INITIAL_TREASURIES_LIST);
  const [invoices, setInvoices] = useState([]);
  const [vouchers, setVouchers] = useState([]);
  const [treasuryTransfers, setTreasuryTransfers] = useState([]);
  const [productionLogs, setProductionLogs] = useState([]);
  const [stockAdjustments, setStockAdjustments] = useState([]);
  const [nettingEntries, setNettingEntries] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [deletedRecords, setDeletedRecords] = useState([]);
  const [partyProductPrices, setPartyProductPrices] = useState({});
  const [measurementUnits, setMeasurementUnits] = useState(DEFAULT_MEASUREMENT_UNITS);
  const [newUnitInput, setNewUnitInput] = useState("");
  const [balanceSheetConfig, setBalanceSheetConfig] = useState(INITIAL_BALANCE_SHEET_CONFIG);

  const [dashboardPeriod, setDashboardPeriod] = useState("month");
  const [dashboardRefDate, setDashboardRefDate] = useState(todayStr());
  const [dashboardDrilldown, setDashboardDrilldown] = useState(null);

  const [accountsViewMode, setAccountsViewMode] = useState("customers");
  const [statementCustomerId, setStatementCustomerId] = useState("");
  const [statementSupplierId, setStatementSupplierId] = useState("");
  const [nettingForm, setNettingForm] = useState({
    partyId: "",
    amount: "",
    direction: "customer_reduces_supplier",
    date: todayStr(),
    notes: "",
  });

  const [newExpenseAccountForm, setNewExpenseAccountForm] = useState({
    code: "",
    name: "",
    type: "مصاريف توريد ألبان",
  });
  const [editingExpenseAccountId, setEditingExpenseAccountId] = useState(null);

  const [itemEditModal, setItemEditModal] = useState({
    open: false,
    store: "finished",
    id: "",
    name: "",
    unit: "كجم",
    itemType: "finished",
    warehouse: "finished_store",
    actualStock: 0,
    unitCost: 0,
    price: 0,
    minStock: 0,
    reason: "",
    adjustmentType: "adjustment",
  });
  const [showArchivedItems, setShowArchivedItems] = useState(false);
  const [warehouses, setWarehouses] = useState(INITIAL_WAREHOUSES);
  const [newWarehouseForm, setNewWarehouseForm] = useState({ name: "", code: "", notes: "" });
  const [editingWarehouseId, setEditingWarehouseId] = useState(null);
  const [expandedWarehouseId, setExpandedWarehouseId] = useState("ALL");
  const [inventorySubTab, setInventorySubTab] = useState("items");
  const [stockCardItemId, setStockCardItemId] = useState("");
  const [stockCardSearch, setStockCardSearch] = useState("");
  const [stockCardDateFrom, setStockCardDateFrom] = useState("");
  const [stockCardDateTo, setStockCardDateTo] = useState("");
  const [showExpenseTreePanel, setShowExpenseTreePanel] = useState(false);
  const [voucherListFilterMode, setVoucherListFilterMode] = useState("day");
  const [voucherListFilterDate, setVoucherListFilterDate] = useState(todayStr());
  const [invoiceProductSearch, setInvoiceProductSearch] = useState("");
  const [editingInvoiceItemIdx, setEditingInvoiceItemIdx] = useState(null);
  const [statementJointKey, setStatementJointKey] = useState("");
  const [statementJointSearch, setStatementJointSearch] = useState("");

  const [partners, setPartners] = useState([]);
  const [partnerTransactions, setPartnerTransactions] = useState([]);
  const [cheques, setCheques] = useState([]);
  const [chequeFilterStatus, setChequeFilterStatus] = useState("ALL");
  const [endorseModal, setEndorseModal] = useState({
    open: false,
    cheque: null,
    supplierId: "",
    supplierSearch: "",
    date: todayStr(),
    notes: "",
  });
  const [assetSales, setAssetSales] = useState([]);
  const [assetSaleForm, setAssetSaleForm] = useState({
    assetName: "",
    bookValue: "",
    salePrice: "",
    treasuryId: "bank",
    buyerName: "",
    date: todayStr(),
    notes: "",
  });

  const latestStateRef = useRef({});
  latestStateRef.current = {
    users,
    finishedGoods,
    rawMaterials,
    warehouses,
    customers,
    suppliers,
    accountsTree,
    treasuriesList,
    invoices,
    vouchers,
    treasuryTransfers,
    productionLogs,
    stockAdjustments,
    nettingEntries,
    auditLogs,
    deletedRecords,
    partyProductPrices,
    measurementUnits,
    balanceSheetConfig,
    partners,
    partnerTransactions,
    cheques,
    assetSales,
  };

  const [printModal, setPrintModal] = useState({
    open: false,
    type: "invoice",
    paperSize: "a4",
    data: null,
  });

  // بحث سجل الفواتير بالاسم أو بالتاريخ
  const [invoiceHistorySearchName, setInvoiceHistorySearchName] = useState("");
  const [invoiceHistorySearchDate, setInvoiceHistorySearchDate] = useState("");

  // نماذج الفواتير: الوضع الافتراضي لطريقة السداد دائماً «آجل» ("credit")
  const [invoiceCustomerCategory, setInvoiceCustomerCategory] = useState("ALL");
  const [invoicePartySearch, setInvoicePartySearch] = useState("");
  const [invoiceSalesStoreSource, setInvoiceSalesStoreSource] = useState("ALL");
  const [invoiceForm, setInvoiceForm] = useState({
    editingId: null,
    kind: "sale",
    partyId: "",
    date: todayStr(),
    driverName: "",
    paymentMethod: "credit",
    selectedProductId: "",
    qty: 1,
    customPrice: "",
    items: [],
    paidAmount: 0,
  });

  const [deleteConfirm, setDeleteConfirm] = useState(null);

  const [newTreasuryForm, setNewTreasuryForm] = useState({
    name: "",
    kind: "cash",
    openingBalance: 0,
  });
  const [editingTreasuryId, setEditingTreasuryId] = useState(null);
  const [editingTreasuryForm, setEditingTreasuryForm] = useState({
    name: "",
    kind: "cash",
    openingBalance: 0,
  });
  const [voucherPartySearch, setVoucherPartySearch] = useState("");
  const [statementCustomerSearch, setStatementCustomerSearch] = useState("");
  const [statementSupplierSearch, setStatementSupplierSearch] = useState("");
  const [statementViewKind, setStatementViewKind] = useState("customer");
  const [showTreasuryStatement, setShowTreasuryStatement] = useState(false);
  const [treasuryFilterMode, setTreasuryFilterMode] = useState("all");
  const [treasuryDateFrom, setTreasuryDateFrom] = useState(todayStr());
  const [treasuryDateTo, setTreasuryDateTo] = useState(todayStr());
  const [editingPartnerId, setEditingPartnerId] = useState(null);
  const [partnerForm, setPartnerForm] = useState({
    name: "",
    sharePercent: "",
    phone: "",
    openingBalance: 0,
    notes: "",
  });
  const [partnerTxForm, setPartnerTxForm] = useState({
    partnerId: "",
    type: "withdrawal",
    treasuryId: "",
    amount: "",
    date: todayStr(),
    notes: "",
  });
  const [statementPartnerId, setStatementPartnerId] = useState("");
  const [statementPartnerSearch, setStatementPartnerSearch] = useState("");
  const [transferForm, setTransferForm] = useState({
    fromId: "cash",
    toId: "bank",
    amount: "",
    date: todayStr(),
    notes: "",
  });
  const [selectedTreasuryId, setSelectedTreasuryId] = useState("cash");
  const [editingVoucherId, setEditingVoucherId] = useState(null);
  const [voucherForm, setVoucherForm] = useState({
    type: "receipt",
    partyId: "",
    treasury: "cash",
    amount: "",
    date: todayStr(),
    notes: "",
    chequeNumber: "",
    bankName: "",
    chequeDueDate: todayStr(),
  });

  const [newProductForm, setNewProductForm] = useState({
    store: "finished",
    itemType: "finished",
    warehouse: "finished_store",
    name: "",
    unit: "كجم",
    openingStock: 0,
    minStock: 0,
    price: 0,
    costPrice: 0,
  });

  const [editingProductionId, setEditingProductionId] = useState(null);
  const [productionForm, setProductionForm] = useState({
    finishedId: "",
    producedQty: 0,
    directLaborCost: 0,
    indirectOverheadCost: 0,
    date: todayStr(),
    consumptions: [],
  });
  const [dailyReportDate, setDailyReportDate] = useState(todayStr());

  const [editingPartyId, setEditingPartyId] = useState(null);
  const [newPartyForm, setNewPartyForm] = useState({
    kind: "customer",
    isCustomer: true,
    isSupplier: false,
    name: "",
    category: "",
    phone: "",
    openingCustomerBalance: 0,
    openingSupplierBalance: 0,
  });
  const [customerCategoryFilter, setCustomerCategoryFilter] = useState("ALL");
  const [supplierCategoryFilter, setSupplierCategoryFilter] = useState("ALL");
  const [showArchivedParties, setShowArchivedParties] = useState(false);

  const [editingUserId, setEditingUserId] = useState(null);
  const [userForm, setUserForm] = useState({
    name: "",
    username: "",
    password: "",
    role: "مندوب مبيعات",
    active: true,
    permissions: ["dashboard", "sales", "accounts"],
  });

  const [auditSubTab, setAuditSubTab] = useState("logs");
  const [auditFilterDate, setAuditFilterDate] = useState(todayStr());
  const [auditFilterUser, setAuditFilterUser] = useState("ALL");

  const showToast = (message, tone = "success") => {
    setToast({ message: toSafeText(message), tone });
    setTimeout(() => {
      setToast((prev) => (prev?.message === toSafeText(message) ? null : prev));
    }, 3500);
  };

  const isExecutiveManager = useMemo(() => {
    if (!currentUser) return false;
    return (
      currentUser.id === "u-gm" ||
      currentUser.id === "u-fm" ||
      currentUser.role === "المدير العام" ||
      currentUser.role === "المدير المالي"
    );
  }, [currentUser]);

  useEffect(() => {
    if (!db || !auth) return;
    let isMounted = true;

    const initAuth = async () => {
      try {
        if (typeof __initial_auth_token !== "undefined" && __initial_auth_token) {
          await signInWithCustomToken(auth, __initial_auth_token);
        } else {
          await signInAnonymously(auth);
        }
      } catch (err) {
        console.error("فشل المصادقة السحابية:", err);
      }
    };

    initAuth();

    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      if (!isMounted) return;
      setCloudUser(user || null);
    });

    return () => {
      isMounted = false;
      unsubscribeAuth();
    };
  }, []);

  useEffect(() => {
    if (!db || !cloudUser) return;
    const stateDocRef = doc(db, "artifacts", appId, "public", "data", "qimma_erp_store", "state");

    const unsubscribeSnapshot = onSnapshot(
      stateDocRef,
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data();
        if (Array.isArray(data.users) && data.users.length) setUsers(data.users);
        if (Array.isArray(data.finishedGoods)) setFinishedGoods(data.finishedGoods);
        if (Array.isArray(data.rawMaterials)) setRawMaterials(data.rawMaterials);
        if (Array.isArray(data.warehouses) && data.warehouses.length) setWarehouses(data.warehouses);
        if (Array.isArray(data.customers)) setCustomers(data.customers);
        if (Array.isArray(data.suppliers)) setSuppliers(data.suppliers);
        if (Array.isArray(data.accountsTree) && data.accountsTree.length) setAccountsTree(data.accountsTree);
        if (Array.isArray(data.treasuriesList) && data.treasuriesList.length) {
          setTreasuriesList(data.treasuriesList);
        }
        if (Array.isArray(data.invoices)) setInvoices(data.invoices);
        if (Array.isArray(data.vouchers)) setVouchers(data.vouchers);
        if (Array.isArray(data.treasuryTransfers)) setTreasuryTransfers(data.treasuryTransfers);
        if (Array.isArray(data.productionLogs)) setProductionLogs(data.productionLogs);
        if (Array.isArray(data.stockAdjustments)) setStockAdjustments(data.stockAdjustments);
        if (Array.isArray(data.nettingEntries)) setNettingEntries(data.nettingEntries);
        if (Array.isArray(data.auditLogs)) setAuditLogs(pruneAuditLogsToLast20Days(data.auditLogs));
        if (Array.isArray(data.deletedRecords)) setDeletedRecords(data.deletedRecords);
        if (Array.isArray(data.measurementUnits) && data.measurementUnits.length) {
          setMeasurementUnits(data.measurementUnits);
        }
        if (data.partyProductPrices && typeof data.partyProductPrices === "object") {
          setPartyProductPrices(data.partyProductPrices);
        }
        if (data.balanceSheetConfig && typeof data.balanceSheetConfig === "object") {
          setBalanceSheetConfig((prev) => ({ ...prev, ...data.balanceSheetConfig }));
        }
        if (Array.isArray(data.partners)) setPartners(data.partners);
        if (Array.isArray(data.partnerTransactions)) setPartnerTransactions(data.partnerTransactions);
        if (Array.isArray(data.cheques)) setCheques(data.cheques);
        if (Array.isArray(data.assetSales)) setAssetSales(data.assetSales);
      },
      (error) => {
        console.error("خطأ في الاستماع للتحديثات السحابية:", error);
      }
    );

    return () => unsubscribeSnapshot();
  }, [cloudUser]);

  const persistCloudState = async (patch = {}, replaceAll = false) => {
    if (!db || !cloudUser) return;
    try {
      const stateDocRef = doc(db, "artifacts", appId, "public", "data", "qimma_erp_store", "state");
      const payload = replaceAll
        ? { ...patch, updatedAt: new Date().toISOString() }
        : { ...latestStateRef.current, ...patch, updatedAt: new Date().toISOString() };
      await setDoc(stateDocRef, payload, { merge: !replaceAll });
    } catch (err) {
      console.error("تعذر حفظ الحالة في السحابة:", err);
      showToast("تعذر مزامنة البيانات مع السحابة.", "error");
    }
  };

  const appendAuditLog = (actionType, details, amount = 0, flagged = false, baseLogs = auditLogs) => {
    const entry = {
      id: `AUD-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      date: todayStr(),
      time: nowTimeStr(),
      userName: currentUser?.name || "النظام",
      actionType,
      details,
      amount: Number(amount) || 0,
      flagged,
    };
    return pruneAuditLogsToLast20Days([entry, ...baseLogs]);
  };

  const handleExportBackup = () => {
    if (!isExecutiveManager) {
      showToast("النسخ الاحتياطي متاح للمدير العام والمدير المالي فقط.", "error");
      return;
    }
    const backupPayload = {
      exportedAt: new Date().toISOString(),
      factory: FACTORY_INFO.name,
      data: latestStateRef.current,
    };
    const jsonStr = JSON.stringify(backupPayload, null, 2);
    const blob = new Blob([jsonStr], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `qimma-backup-${todayStr()}.json`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast("تم تنزيل ملف النسخة الاحتياطية بنجاح.");
  };

  const handleImportBackupFile = async (e) => {
    if (!isExecutiveManager) {
      showToast("استعادة النسخة الاحتياطية متاحة للمدير العام والمدير المالي فقط.", "error");
      return;
    }
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const d = parsed?.data || parsed;
      if (!d || typeof d !== "object") {
        showToast("ملف النسخة الاحتياطية غير صالح.", "error");
        return;
      }

      const nextState = {
        users: Array.isArray(d.users) && d.users.length ? d.users : INITIAL_USERS,
        finishedGoods: Array.isArray(d.finishedGoods) ? d.finishedGoods : [],
        rawMaterials: Array.isArray(d.rawMaterials) ? d.rawMaterials : [],
        warehouses: Array.isArray(d.warehouses) && d.warehouses.length ? d.warehouses : INITIAL_WAREHOUSES,
        customers: Array.isArray(d.customers) ? d.customers : [],
        suppliers: Array.isArray(d.suppliers) ? d.suppliers : [],
        accountsTree: Array.isArray(d.accountsTree) && d.accountsTree.length ? d.accountsTree : INITIAL_ACCOUNTS_TREE,
        treasuriesList:
          Array.isArray(d.treasuriesList) && d.treasuriesList.length
            ? d.treasuriesList
            : INITIAL_TREASURIES_LIST,
        invoices: Array.isArray(d.invoices) ? d.invoices : [],
        vouchers: Array.isArray(d.vouchers) ? d.vouchers : [],
        treasuryTransfers: Array.isArray(d.treasuryTransfers) ? d.treasuryTransfers : [],
        productionLogs: Array.isArray(d.productionLogs) ? d.productionLogs : [],
        stockAdjustments: Array.isArray(d.stockAdjustments) ? d.stockAdjustments : [],
        nettingEntries: Array.isArray(d.nettingEntries) ? d.nettingEntries : [],
        auditLogs: pruneAuditLogsToLast20Days(Array.isArray(d.auditLogs) ? d.auditLogs : []),
        deletedRecords: Array.isArray(d.deletedRecords) ? d.deletedRecords : [],
        measurementUnits:
          Array.isArray(d.measurementUnits) && d.measurementUnits.length
            ? d.measurementUnits
            : DEFAULT_MEASUREMENT_UNITS,
        partyProductPrices:
          d.partyProductPrices && typeof d.partyProductPrices === "object" ? d.partyProductPrices : {},
        balanceSheetConfig:
          d.balanceSheetConfig && typeof d.balanceSheetConfig === "object"
            ? { ...INITIAL_BALANCE_SHEET_CONFIG, ...d.balanceSheetConfig }
            : INITIAL_BALANCE_SHEET_CONFIG,
      };

      setUsers(nextState.users);
      setFinishedGoods(nextState.finishedGoods);
      setRawMaterials(nextState.rawMaterials);
      setWarehouses(nextState.warehouses);
      setCustomers(nextState.customers);
      setSuppliers(nextState.suppliers);
      setAccountsTree(nextState.accountsTree);
      setTreasuriesList(nextState.treasuriesList);
      setInvoices(nextState.invoices);
      setVouchers(nextState.vouchers);
      setTreasuryTransfers(nextState.treasuryTransfers);
      setProductionLogs(nextState.productionLogs);
      setStockAdjustments(nextState.stockAdjustments);
      setNettingEntries(nextState.nettingEntries);
      setAuditLogs(nextState.auditLogs);
      setDeletedRecords(nextState.deletedRecords);
      setMeasurementUnits(nextState.measurementUnits);
      setPartyProductPrices(nextState.partyProductPrices);
      setBalanceSheetConfig(nextState.balanceSheetConfig);

      await persistCloudState(nextState, true);
      showToast("تم استيراد النسخة الاحتياطية واستعادة البيانات بالكامل.");
    } catch (err) {
      console.error("خطأ في استيراد النسخة الاحتياطية:", err);
      showToast("تعذر قراءة ملف النسخة الاحتياطية.", "error");
    } finally {
      e.target.value = "";
    }
  };

  const handleLogin = (e) => {
    e.preventDefault();
    const matched = users.find(
      (u) =>
        u.username.trim().toLowerCase() === loginForm.username.trim().toLowerCase() &&
        u.password === loginForm.password
    );
    if (!matched) {
      setLoginError("اسم المستخدم أو كلمة المرور غير صحيحة.");
      return;
    }
    if (!matched.active) {
      setLoginError("هذا الحساب موقوف حالياً، يرجى مراجعة الإدارة.");
      return;
    }
    setCurrentUser(matched);
    try {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(matched));
    } catch (err) {
      console.error("تعذر حفظ الجلسة:", err);
    }
    setLoginError("");
    const firstAllowed = matched.permissions?.[0] || "dashboard";
    setActiveTab(firstAllowed);
    showToast(`مرحباً بك ${matched.name}`);
  };

  const handleLogout = () => {
    setCurrentUser(null);
    setLoginForm({ username: "", password: "" });
    try {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    } catch (err) {
      console.error("تعذر حذف الجلسة:", err);
    }
  };

  const allowedNavItems = useMemo(() => {
    if (!currentUser) return [];
    return NAV_ITEMS.filter((item) => currentUser.permissions?.includes(item.id));
  }, [currentUser]);

  const treasuryMap = useMemo(() => {
    const map = {};
    treasuriesList.forEach((t) => {
      map[t.id] = t;
    });
    return map;
  }, [treasuriesList]);

  const formatTreasuryLabel = (trId) => {
    if (trId === "credit") return "آجل (على الحساب)";
    if (trId === "cheque_endorsement") return "تظهير شيك عميل لمورد";
    const tr = treasuryMap[trId];
    if (!tr) return trId;
    const kindLabel = TREASURY_KIND_LABELS[tr.kind] || "خزينة";
    return `${kindLabel} - ${tr.name}`;
  };

  const activeCustomers = useMemo(
    () => customers.filter((c) => !c.archived && c.isCustomer !== false),
    [customers]
  );

  const activeSuppliers = useMemo(
    () => suppliers.filter((s) => !s.archived && s.isSupplier !== false),
    [suppliers]
  );

  const jointAccounts = useMemo(() => {
    const byNameMap = new Map();
    customers.forEach((c) => {
      const key = (c.name || "").trim().toLowerCase();
      if (!key) return;
      byNameMap.set(key, {
        key,
        name: c.name,
        phone: c.phone || "",
        category: c.category || "",
        customerObj: c,
        supplierObj: null,
        isCustomer: c.isCustomer !== false,
        isSupplier: Boolean(c.isSupplier),
      });
    });
    suppliers.forEach((s) => {
      const key = (s.name || "").trim().toLowerCase();
      if (!key) return;
      const existing = byNameMap.get(key);
      if (existing) {
        existing.supplierObj = s;
        existing.isSupplier = s.isSupplier !== false;
        if (!existing.phone && s.phone) existing.phone = s.phone;
      } else {
        byNameMap.set(key, {
          key,
          name: s.name,
          phone: s.phone || "",
          category: s.category || "",
          customerObj: null,
          supplierObj: s,
          isCustomer: Boolean(s.isCustomer),
          isSupplier: s.isSupplier !== false,
        });
      }
    });
    return Array.from(byNameMap.values()).filter((item) => item.isCustomer && item.isSupplier);
  }, [customers, suppliers]);

  const allInventoryItems = useMemo(() => {
    const raws = rawMaterials.map((r) => ({
      ...r,
      _store: "raw",
      itemType: r.itemType || "raw",
      warehouse: r.warehouse || getDefaultWarehouseForType(r.itemType || "raw"),
    }));
    const fins = finishedGoods.map((f) => ({
      ...f,
      _store: "finished",
      itemType: f.itemType || "finished",
      warehouse: f.warehouse || getDefaultWarehouseForType(f.itemType || "finished"),
    }));
    return [...raws, ...fins];
  }, [rawMaterials, finishedGoods]);

  const productionComponentOptions = useMemo(
    () => allInventoryItems.filter((item) => !item.archived && item.itemType !== "finished"),
    [allInventoryItems]
  );

  const producibleTargets = useMemo(
    () =>
      finishedGoods.filter(
        (f) => !f.archived && (f.itemType === "finished" || f.itemType === "semi_finished")
      ),
    [finishedGoods]
  );

  const periodRange = useMemo(
    () => getPeriodRange(dashboardPeriod, dashboardRefDate),
    [dashboardPeriod, dashboardRefDate]
  );

  const periodInvoices = useMemo(
    () =>
      invoices.filter(
        (inv) =>
          inv.status !== "deleted" &&
          isDateInRange(inv.date, periodRange.startDate, periodRange.endDate)
      ),
    [invoices, periodRange]
  );

  const periodVouchers = useMemo(
    () =>
      vouchers.filter(
        (v) => isDateInRange(v.date, periodRange.startDate, periodRange.endDate)
      ),
    [vouchers, periodRange]
  );

  const periodSalesInvoices = useMemo(
    () => periodInvoices.filter((inv) => inv.kind === "sale" || inv.kind === "sale_return"),
    [periodInvoices]
  );

  const periodPurchaseInvoices = useMemo(
    () => periodInvoices.filter((inv) => inv.kind === "purchase" || inv.kind === "purchase_return"),
    [periodInvoices]
  );

  const periodExpensesVouchers = useMemo(
    () => periodVouchers.filter((v) => v.type === "expense"),
    [periodVouchers]
  );

  const periodMilkSupplyExpenses = useMemo(
    () =>
      periodExpensesVouchers.filter(
        (v) =>
          (v.expenseType || "").includes("توريد ألبان") ||
          (v.expenseCategory || "").includes("توريد") ||
          (v.notes || "").includes("لبن") ||
          (v.notes || "").includes("توريد")
      ),
    [periodExpensesVouchers]
  );

  const periodNetSales = useMemo(
    () =>
      periodInvoices.reduce((sum, inv) => {
        if (inv.kind === "sale") return sum + Number(inv.total || 0);
        if (inv.kind === "sale_return") return sum - Number(inv.total || 0);
        return sum;
      }, 0),
    [periodInvoices]
  );

  const periodNetPurchases = useMemo(
    () =>
      periodInvoices.reduce((sum, inv) => {
        if (inv.kind === "purchase") return sum + Number(inv.total || 0);
        if (inv.kind === "purchase_return") return sum - Number(inv.total || 0);
        return sum;
      }, 0),
    [periodInvoices]
  );

  const periodTotalExpenses = useMemo(
    () => periodExpensesVouchers.reduce((sum, v) => sum + Number(v.amount || 0), 0),
    [periodExpensesVouchers]
  );

  const periodMilkSupplyTotal = useMemo(
    () => periodMilkSupplyExpenses.reduce((sum, v) => sum + Number(v.amount || 0), 0),
    [periodMilkSupplyExpenses]
  );

  const totalCustomersBalance = useMemo(
    () => activeCustomers.reduce((sum, c) => sum + Number(c.balance || 0), 0),
    [activeCustomers]
  );

  const totalSuppliersBalance = useMemo(
    () => activeSuppliers.reduce((sum, s) => sum + Number(s.balance || 0), 0),
    [activeSuppliers]
  );

  const lowStockItems = useMemo(
    () =>
      allInventoryItems.filter(
        (p) => !p.archived && Number(p.stock || 0) <= Number(p.minStock || 0)
      ),
    [allInventoryItems]
  );

  const customerCategories = useMemo(() => {
    const set = new Set();
    customers.forEach((c) => {
      if (c.category && c.category.trim()) set.add(c.category.trim());
    });
    return Array.from(set);
  }, [customers]);

  const supplierCategories = useMemo(() => {
    const set = new Set();
    suppliers.forEach((s) => {
      if (s.category && s.category.trim()) set.add(s.category.trim());
    });
    return Array.from(set);
  }, [suppliers]);

  const getWarehouseName = (whId) => {
    const found = warehouses.find((w) => w.id === whId);
    if (found) return found.name;
    return WAREHOUSE_LABELS[whId] || whId || "—";
  };

  const getCatalogForKind = (kind) => {
    // إظهار منتجات جميع المخازن بلا استثناء في جميع الفواتير (مبيعات ومشتريات ومرتجعات)
    const activeAll = allInventoryItems.filter((it) => !it.archived);
    if (kind === "sale" || kind === "sale_return") {
      if (invoiceSalesStoreSource && invoiceSalesStoreSource !== "ALL" && invoiceSalesStoreSource !== "finished_all") {
        return activeAll.filter(
          (it) => (it.warehouse || getDefaultWarehouseForType(it.itemType || "finished")) === invoiceSalesStoreSource
        );
      }
      return activeAll;
    }
    return activeAll;
  };

  const getPartyListForKind = (kind) => {
    const q = invoicePartySearch.trim().toLowerCase();
    if (kind === "sale" || kind === "sale_return") {
      return activeCustomers.filter((c) => {
        const isCustFlag = c.isCustomer !== false;
        const matchCat =
          invoiceCustomerCategory === "ALL" || (c.category || "") === invoiceCustomerCategory;
        const matchSearch =
          !q ||
          c.name.toLowerCase().includes(q) ||
          (c.phone && c.phone.toLowerCase().includes(q));
        return isCustFlag && matchCat && matchSearch;
      });
    }
    return activeSuppliers.filter((s) => {
      const isSuppFlag = s.isSupplier !== false;
      const matchSearch =
        !q ||
        s.name.toLowerCase().includes(q) ||
        (s.phone && s.phone.toLowerCase().includes(q));
      return isSuppFlag && matchSearch;
    });
  };

  const getSuggestedPrice = (partyId, productId, fallbackPrice = 0, isSale = true) => {
    if (partyId && productId) {
      const key = `${partyId}__${productId}`;
      if (partyProductPrices[key] !== undefined && partyProductPrices[key] !== null && Number(partyProductPrices[key]) > 0) {
        return Number(partyProductPrices[key]);
      }
      // Search past invoices for the most recent price used for this party & product
      const matchedInv = invoices.find((inv) => {
        if (!inv || inv.status === "deleted") return false;
        if (inv.partyId !== partyId) return false;
        const invIsSale = inv.kind === "sale" || inv.kind === "sale_return";
        if (invIsSale !== isSale) return false;
        return Array.isArray(inv.items) && inv.items.some((it) => it.productId === productId && Number(it.price || 0) > 0);
      });
      if (matchedInv) {
        const matchedItem = matchedInv.items.find((it) => it.productId === productId && Number(it.price || 0) > 0);
        if (matchedItem) return Number(matchedItem.price);
      }
    }
    return Number(fallbackPrice || 0);
  };

  const handleAddItemToInvoice = () => {
    const allCatalog = getCatalogForKind(invoiceForm.kind);
    const pq = invoiceProductSearch.trim().toLowerCase();
    const filteredCatalog = pq
      ? allCatalog.filter(
          (p) =>
            (p.name || "").toLowerCase().includes(pq) ||
            getWarehouseName(p.warehouse).toLowerCase().includes(pq)
        )
      : allCatalog;
    const prod =
      allCatalog.find((p) => p.id === invoiceForm.selectedProductId) ||
      filteredCatalog[0] ||
      allCatalog[0];
    if (!prod) {
      showToast("لا توجد أصناف مطابقة متاحة في المخازن.", "error");
      return;
    }

    const partyList = getPartyListForKind(invoiceForm.kind);
    const activePartyId = invoiceForm.partyId || partyList[0]?.id || "";
    const isSaleKind = invoiceForm.kind === "sale" || invoiceForm.kind === "sale_return";
    const suggested = getSuggestedPrice(activePartyId, prod.id, isSaleKind ? Number(prod.price || 0) : Number(prod.unitCost ?? prod.price ?? 0), isSaleKind);
    const qty = Math.max(0.01, Number(invoiceForm.qty || 1));
    const price =
      invoiceForm.customPrice !== "" && !Number.isNaN(Number(invoiceForm.customPrice))
        ? Math.max(0, Number(invoiceForm.customPrice))
        : suggested;
    const total = Number((qty * price).toFixed(2));
    const unitCost = Number(prod.unitCost ?? prod.price ?? 0);
    const sourceStore = prod._store === "raw" ? "raw" : "finished";
    const warehouseId = prod.warehouse || getDefaultWarehouseForType(prod.itemType || "finished");

    setInvoiceForm((prev) => {
      let nextItems;
      if (editingInvoiceItemIdx !== null && editingInvoiceItemIdx >= 0 && editingInvoiceItemIdx < prev.items.length) {
        nextItems = prev.items.map((it, idx) =>
          idx === editingInvoiceItemIdx
            ? {
                productId: prod.id,
                name: prod.name,
                unit: prod.unit,
                qty,
                price,
                unitCost,
                sourceStore,
                warehouse: warehouseId,
                total,
              }
            : it
        );
      } else {
        const existingIdx = prev.items.findIndex(
          (it) => it.productId === prod.id && (it.sourceStore || sourceStore) === sourceStore
        );
        if (existingIdx >= 0) {
          nextItems = prev.items.map((it, idx) => {
            if (idx !== existingIdx) return it;
            const mergedQty = Number((Number(it.qty) + qty).toFixed(2));
            return {
              ...it,
              qty: mergedQty,
              price,
              unitCost,
              warehouse: it.warehouse || warehouseId,
              total: Number((mergedQty * price).toFixed(2)),
            };
          });
        } else {
          nextItems = [
            ...prev.items,
            {
              productId: prod.id,
              name: prod.name,
              unit: prod.unit,
              qty,
              price,
              unitCost,
              sourceStore,
              warehouse: warehouseId,
              total,
            },
          ];
        }
      }
      const grandTotal = nextItems.reduce((s, x) => s + Number(x.total || 0), 0);
      return {
        ...prev,
        partyId: activePartyId,
        items: nextItems,
        paidAmount: prev.paymentMethod === "credit" ? 0 : grandTotal,
        customPrice: "",
        qty: 1,
      };
    });
    if (editingInvoiceItemIdx !== null) {
      setEditingInvoiceItemIdx(null);
      showToast("تم تعديل الصنف في الفاتورة بنجاح.");
    }
    setInvoiceProductSearch("");
  };

  const handleStartEditInvoiceItem = (idx, item) => {
    setEditingInvoiceItemIdx(idx);
    setInvoiceProductSearch(item.name || "");
    setInvoiceForm((prev) => ({
      ...prev,
      selectedProductId: item.productId,
      qty: item.qty,
      customPrice: String(item.price ?? ""),
    }));
  };

  const handleCancelEditInvoiceItem = () => {
    setEditingInvoiceItemIdx(null);
    setInvoiceProductSearch("");
    setInvoiceForm((prev) => ({ ...prev, qty: 1, customPrice: "" }));
  };

  const handleRemoveItemFromInvoice = (productId, sourceStore = "") => {
    setEditingInvoiceItemIdx(null);
    setInvoiceForm((prev) => {
      const nextItems = prev.items.filter(
        (it) => !(it.productId === productId && (!sourceStore || (it.sourceStore || "") === sourceStore))
      );
      const grandTotal = nextItems.reduce((s, x) => s + Number(x.total || 0), 0);
      return {
        ...prev,
        items: nextItems,
        paidAmount: prev.paymentMethod === "credit" ? 0 : grandTotal,
      };
    });
  };

  const revertInvoiceImpact = (
    inv,
    { nextFinished, nextRaw, nextCustomers, nextSuppliers, nextTreasuriesList }
  ) => {
    if (!inv || inv.status === "deleted") {
      return { nextFinished, nextRaw, nextCustomers, nextSuppliers, nextTreasuriesList };
    }

    const updatedFinished = nextFinished.map((p) => ({ ...p }));
    const updatedRaw = nextRaw.map((p) => ({ ...p }));
    const updatedCustomers = nextCustomers.map((c) => ({ ...c }));
    const updatedSuppliers = nextSuppliers.map((s) => ({ ...s }));
    const updatedTreasuries = nextTreasuriesList.map((t) => ({ ...t }));

    (inv.items || []).forEach((item) => {
      const target =
        item.sourceStore === "raw"
          ? updatedRaw.find((p) => p.id === item.productId) || updatedFinished.find((p) => p.id === item.productId)
          : updatedFinished.find((p) => p.id === item.productId) || updatedRaw.find((p) => p.id === item.productId);
      if (target) {
        if (inv.kind === "sale" || inv.kind === "purchase_return") {
          target.stock = Number((Number(target.stock) + Number(item.qty)).toFixed(2));
        } else {
          target.stock = Number((Number(target.stock) - Number(item.qty)).toFixed(2));
        }
      }
    });

    const paid = Number(inv.paidAmount || 0);
    if (paid > 0 && inv.paymentMethod !== "credit") {
      const tr = updatedTreasuries.find((t) => t.id === inv.paymentMethod);
      if (tr) {
        if (inv.kind === "sale" || inv.kind === "purchase_return") {
          tr.balance = Number((Number(tr.balance) - paid).toFixed(2));
        } else if (inv.kind === "purchase" || inv.kind === "sale_return") {
          tr.balance = Number((Number(tr.balance) + paid).toFixed(2));
        }
      }
    }

    const netDelta = Number(inv.total || 0) - paid;
    if (inv.partyType === "customer") {
      const cust = updatedCustomers.find((c) => c.id === inv.partyId);
      if (cust) {
        cust.balance =
          inv.kind === "sale"
            ? Number((Number(cust.balance || 0) - netDelta).toFixed(2))
            : Number((Number(cust.balance || 0) + netDelta).toFixed(2));
      }
    } else if (inv.partyType === "supplier") {
      const supp = updatedSuppliers.find((s) => s.id === inv.partyId);
      if (supp) {
        supp.balance =
          inv.kind === "purchase"
            ? Number((Number(supp.balance || 0) - netDelta).toFixed(2))
            : Number((Number(supp.balance || 0) + netDelta).toFixed(2));
      }
    }

    return {
      nextFinished: updatedFinished,
      nextRaw: updatedRaw,
      nextCustomers: updatedCustomers,
      nextSuppliers: updatedSuppliers,
      nextTreasuriesList: updatedTreasuries,
    };
  };

  const applyInvoiceImpact = (
    inv,
    { nextFinished, nextRaw, nextCustomers, nextSuppliers, nextTreasuriesList }
  ) => {
    const updatedFinished = nextFinished.map((p) => ({ ...p }));
    const updatedRaw = nextRaw.map((p) => ({ ...p }));
    const updatedCustomers = nextCustomers.map((c) => ({ ...c }));
    const updatedSuppliers = nextSuppliers.map((s) => ({ ...s }));
    const updatedTreasuries = nextTreasuriesList.map((t) => ({ ...t }));

    (inv.items || []).forEach((item) => {
      const target =
        item.sourceStore === "raw"
          ? updatedRaw.find((p) => p.id === item.productId) || updatedFinished.find((p) => p.id === item.productId)
          : updatedFinished.find((p) => p.id === item.productId) || updatedRaw.find((p) => p.id === item.productId);
      if (target) {
        if (inv.kind === "sale" || inv.kind === "purchase_return") {
          target.stock = Number((Number(target.stock) - Number(item.qty)).toFixed(2));
        } else {
          target.stock = Number((Number(target.stock) + Number(item.qty)).toFixed(2));
        }
      }
    });

    const total = Number(inv.total || 0);
    const paid = inv.paymentMethod === "credit" ? 0 : Math.max(0, Number(inv.paidAmount || 0));

    if (paid > 0) {
      const tr = updatedTreasuries.find((t) => t.id === inv.paymentMethod);
      if (tr) {
        if (inv.kind === "sale" || inv.kind === "purchase_return") {
          tr.balance = Number((Number(tr.balance) + paid).toFixed(2));
        } else if (inv.kind === "purchase" || inv.kind === "sale_return") {
          tr.balance = Number((Number(tr.balance) - paid).toFixed(2));
        }
      }
    }

    let previousBalance = 0;
    let newBalance = 0;
    const netDelta = total - paid;

    if (inv.partyType === "customer") {
      const cust = updatedCustomers.find((c) => c.id === inv.partyId);
      if (cust) {
        const custPrev = Number(cust.balance || 0);
        const custNew =
          inv.kind === "sale"
            ? Number((custPrev + netDelta).toFixed(2))
            : Number((custPrev - netDelta).toFixed(2));
        cust.balance = custNew;
        const linkedSupp = updatedSuppliers.find(
          (s) =>
            (s.name || "").trim().toLowerCase() === (cust.name || "").trim().toLowerCase() &&
            (cust.isSupplier || s.isCustomer)
        );
        if (linkedSupp) {
          const suppBal = Number(linkedSupp.balance || 0);
          previousBalance = Number((custPrev - suppBal).toFixed(2));
          newBalance = Number((custNew - suppBal).toFixed(2));
        } else {
          previousBalance = custPrev;
          newBalance = custNew;
        }
      }
    } else if (inv.partyType === "supplier") {
      const supp = updatedSuppliers.find((s) => s.id === inv.partyId);
      if (supp) {
        const suppPrev = Number(supp.balance || 0);
        const suppNew =
          inv.kind === "purchase"
            ? Number((suppPrev + netDelta).toFixed(2))
            : Number((suppPrev - netDelta).toFixed(2));
        supp.balance = suppNew;
        const linkedCust = updatedCustomers.find(
          (c) =>
            (c.name || "").trim().toLowerCase() === (supp.name || "").trim().toLowerCase() &&
            (supp.isCustomer || c.isSupplier)
        );
        if (linkedCust) {
          const custBal = Number(linkedCust.balance || 0);
          previousBalance = Number((suppPrev - custBal).toFixed(2));
          newBalance = Number((suppNew - custBal).toFixed(2));
        } else {
          previousBalance = suppPrev;
          newBalance = suppNew;
        }
      }
    }

    return {
      finalInvoice: { ...inv, paidAmount: paid, previousBalance, newBalance },
      nextFinished: updatedFinished,
      nextRaw: updatedRaw,
      nextCustomers: updatedCustomers,
      nextSuppliers: updatedSuppliers,
      nextTreasuriesList: updatedTreasuries,
    };
  };

  const handleSaveInvoice = async (e) => {
    e.preventDefault();
    if (!invoiceForm.items.length) {
      showToast("يرجى إضافة صنف واحد على الأقل إلى الفاتورة.", "error");
      return;
    }

    const partyList = getPartyListForKind(invoiceForm.kind);
    const party = partyList.find((p) => p.id === invoiceForm.partyId) || partyList[0];
    if (!party) {
      showToast(
        invoiceForm.kind === "sale" || invoiceForm.kind === "sale_return"
          ? "يرجى اختيار عميل صالح مفعّل عليه صفة عميل."
          : "يرجى اختيار مورد صالح مفعّل عليه صفة مورد.",
        "error"
      );
      return;
    }

    const grandTotal = Number(
      invoiceForm.items.reduce((sum, it) => sum + Number(it.total || 0), 0).toFixed(2)
    );
    const paidAmount =
      invoiceForm.paymentMethod === "credit"
        ? 0
        : Math.max(0, Number(invoiceForm.paidAmount || 0));

    let workingState = {
      nextFinished: finishedGoods,
      nextRaw: rawMaterials,
      nextCustomers: customers,
      nextSuppliers: suppliers,
      nextTreasuriesList: treasuriesList,
    };

    const isEditing = Boolean(invoiceForm.editingId);
    const existingInvoice = isEditing
      ? invoices.find((inv) => inv.id === invoiceForm.editingId)
      : null;

    if (existingInvoice) {
      workingState = revertInvoiceImpact(existingInvoice, workingState);
    }

    const draftInvoice = {
      id: existingInvoice ? existingInvoice.id : `INV-${Date.now().toString().slice(-6)}`,
      kind: invoiceForm.kind,
      partyType:
        invoiceForm.kind === "sale" || invoiceForm.kind === "sale_return" ? "customer" : "supplier",
      partyId: party.id,
      partyName: party.name,
      date: invoiceForm.date || todayStr(),
      time: existingInvoice?.time || nowTimeStr(),
      driverName: invoiceForm.driverName.trim(),
      paymentMethod: invoiceForm.paymentMethod,
      paymentMethodLabel: formatTreasuryLabel(invoiceForm.paymentMethod),
      previousBalance: 0,
      items: invoiceForm.items,
      total: grandTotal,
      paidAmount,
      newBalance: 0,
      createdBy: existingInvoice?.createdBy || currentUser?.name || "مستخدم",
      status: isEditing ? "edited" : "active",
    };

    const applied = applyInvoiceImpact(draftInvoice, workingState);

    const nextPrices = { ...partyProductPrices };
    invoiceForm.items.forEach((it) => {
      nextPrices[`${party.id}__${it.productId}`] = Number(it.price || 0);
    });

    const nextInvoices = isEditing
      ? invoices.map((inv) => (inv.id === applied.finalInvoice.id ? applied.finalInvoice : inv))
      : [applied.finalInvoice, ...invoices];

    const nextAudit = appendAuditLog(
      isEditing ? "تعديل فاتورة" : "إنشاء فاتورة",
      `${isEditing ? "تعديل" : "إصدار"} فاتورة ${applied.finalInvoice.id} لـ ${party.name} (الإجمالي: ${grandTotal} / المدفوع: ${paidAmount})`,
      grandTotal,
      isEditing
    );

    setFinishedGoods(applied.nextFinished);
    setRawMaterials(applied.nextRaw);
    setCustomers(applied.nextCustomers);
    setSuppliers(applied.nextSuppliers);
    setTreasuriesList(applied.nextTreasuriesList);
    setPartyProductPrices(nextPrices);
    setInvoices(nextInvoices);
    setAuditLogs(nextAudit);

    await persistCloudState({
      finishedGoods: applied.nextFinished,
      rawMaterials: applied.nextRaw,
      customers: applied.nextCustomers,
      suppliers: applied.nextSuppliers,
      treasuriesList: applied.nextTreasuriesList,
      partyProductPrices: nextPrices,
      invoices: nextInvoices,
      auditLogs: nextAudit,
    });

    setInvoiceForm((prev) => ({
      ...prev,
      editingId: null,
      driverName: "",
      paymentMethod: "credit",
      items: [],
      paidAmount: 0,
      customPrice: "",
    }));

    showToast(isEditing ? "تم تحديث الفاتورة وعكس الفروق بنجاح." : "تم حفظ الفاتورة وتحديث الأرصدة.");
    setPrintModal({
      open: true,
      type: "invoice",
      paperSize: "a4",
      data: applied.finalInvoice,
    });
  };

  const handleStartEditInvoice = (inv) => {
    const isSaleKind = inv.kind === "sale" || inv.kind === "sale_return";
    setActiveTab(isSaleKind ? "sales" : "purchases");
    setInvoiceCustomerCategory("ALL");
    setInvoicePartySearch("");
    setInvoiceForm({
      editingId: inv.id,
      kind: inv.kind,
      partyId: inv.partyId,
      date: inv.date || todayStr(),
      driverName: inv.driverName || "",
      paymentMethod: inv.paymentMethod || "credit",
      selectedProductId: isSaleKind ? finishedGoods[0]?.id || "" : rawMaterials[0]?.id || "",
      qty: 1,
      customPrice: "",
      items: inv.items || [],
      paidAmount: inv.paidAmount || 0,
    });
    showToast(`جاري تعديل الفاتورة رقم ${inv.id}`);
  };

  const getVoucherTypeLabel = (type) => {
    if (type === "cheque_receipt") return "تحصيل من عميل بشيك";
    if (type === "receipt") return "سند تحصيل من عميل";
    if (type === "customer_payout") return "سند صرف / سحب للعميل (سلفة)";
    if (type === "payment") return "سند سداد لمورد";
    if (type === "supplier_receipt") return "سند قبض / استلام من مورد";
    return "سند صرف مصروف";
  };

  const revertVoucherImpact = (vch, { nextTreasuriesList, nextCustomers, nextSuppliers }) => {
    const updatedTreasuries = nextTreasuriesList.map((t) => ({ ...t }));
    const updatedCustomers = nextCustomers.map((c) => ({ ...c }));
    const updatedSuppliers = nextSuppliers.map((s) => ({ ...s }));
    const amt = Number(vch.amount || 0);

    const tr = updatedTreasuries.find((t) => t.id === vch.treasury);
    if (vch.type === "receipt") {
      if (tr) tr.balance = Number((Number(tr.balance) - amt).toFixed(2));
      const cust = updatedCustomers.find((c) => c.id === vch.partyId);
      if (cust) cust.balance = Number((Number(cust.balance) + amt).toFixed(2));
    } else if (vch.type === "customer_payout") {
      if (tr) tr.balance = Number((Number(tr.balance) + amt).toFixed(2));
      const cust = updatedCustomers.find((c) => c.id === vch.partyId);
      if (cust) cust.balance = Number((Number(cust.balance) - amt).toFixed(2));
    } else if (vch.type === "payment") {
      if (tr) tr.balance = Number((Number(tr.balance) + amt).toFixed(2));
      const supp = updatedSuppliers.find((s) => s.id === vch.partyId);
      if (supp) supp.balance = Number((Number(supp.balance) + amt).toFixed(2));
    } else if (vch.type === "supplier_receipt") {
      if (tr) tr.balance = Number((Number(tr.balance) - amt).toFixed(2));
      const supp = updatedSuppliers.find((s) => s.id === vch.partyId);
      if (supp) supp.balance = Number((Number(supp.balance) - amt).toFixed(2));
    } else if (vch.type === "expense") {
      if (tr) tr.balance = Number((Number(tr.balance) + amt).toFixed(2));
    }

    return {
      nextTreasuriesList: updatedTreasuries,
      nextCustomers: updatedCustomers,
      nextSuppliers: updatedSuppliers,
    };
  };

  const applyVoucherImpact = (vch, { nextTreasuriesList, nextCustomers, nextSuppliers }) => {
    const updatedTreasuries = nextTreasuriesList.map((t) => ({ ...t }));
    const updatedCustomers = nextCustomers.map((c) => ({ ...c }));
    const updatedSuppliers = nextSuppliers.map((s) => ({ ...s }));
    const amt = Number(vch.amount || 0);

    let partyName = "";
    let expenseCategory = "";
    let expenseType = "";

    let previousBalance = null;
    let newBalance = null;

    const tr = updatedTreasuries.find((t) => t.id === vch.treasury);
    if (vch.type === "receipt") {
      const cust = updatedCustomers.find((c) => c.id === vch.partyId);
      partyName = cust?.name || vch.partyName || "";
      if (tr) tr.balance = Number((Number(tr.balance) + amt).toFixed(2));
      if (cust) {
        previousBalance = Number(cust.balance || 0);
        newBalance = Number((previousBalance - amt).toFixed(2));
        cust.balance = newBalance;
      }
    } else if (vch.type === "customer_payout") {
      const cust = updatedCustomers.find((c) => c.id === vch.partyId);
      partyName = cust?.name || vch.partyName || "";
      if (tr) tr.balance = Number((Number(tr.balance) - amt).toFixed(2));
      if (cust) {
        previousBalance = Number(cust.balance || 0);
        newBalance = Number((previousBalance + amt).toFixed(2));
        cust.balance = newBalance;
      }
    } else if (vch.type === "payment") {
      const supp = updatedSuppliers.find((s) => s.id === vch.partyId);
      partyName = supp?.name || vch.partyName || "";
      if (tr) tr.balance = Number((Number(tr.balance) - amt).toFixed(2));
      if (supp) {
        previousBalance = Number(supp.balance || 0);
        newBalance = Number((previousBalance - amt).toFixed(2));
        supp.balance = newBalance;
      }
    } else if (vch.type === "supplier_receipt") {
      const supp = updatedSuppliers.find((s) => s.id === vch.partyId);
      partyName = supp?.name || vch.partyName || "";
      if (tr) tr.balance = Number((Number(tr.balance) + amt).toFixed(2));
      if (supp) {
        previousBalance = Number(supp.balance || 0);
        newBalance = Number((previousBalance + amt).toFixed(2));
        supp.balance = newBalance;
      }
    } else {
      const acc = accountsTree.find((a) => a.id === vch.partyId);
      partyName = acc?.name || vch.partyName || "";
      expenseCategory = partyName;
      expenseType = acc?.type || vch.expenseType || "";
      if (tr) tr.balance = Number((Number(tr.balance) - amt).toFixed(2));
    }

    return {
      finalVoucher: {
        ...vch,
        partyName,
        expenseCategory,
        expenseType,
        amount: amt,
        previousBalance,
        newBalance,
      },
      nextTreasuriesList: updatedTreasuries,
      nextCustomers: updatedCustomers,
      nextSuppliers: updatedSuppliers,
    };
  };

  const getChequeDaysRemaining = (dueDateStr) => {
    if (!dueDateStr) return null;
    const today = new Date(`${todayStr()}T00:00:00`);
    const due = new Date(`${dueDateStr}T00:00:00`);
    if (Number.isNaN(due.getTime())) return null;
    return Math.round((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  };

  const upcomingCheques = useMemo(() => {
    return cheques
      .filter((ch) => ch.status === "pending")
      .map((ch) => ({ ...ch, daysLeft: getChequeDaysRemaining(ch.dueDate) }))
      .filter((ch) => ch.daysLeft !== null && ch.daysLeft <= 3)
      .sort((a, b) => a.daysLeft - b.daysLeft);
  }, [cheques]);

  const handleCollectCheque = async (ch) => {
    if (!ch || ch.status !== "pending") return;
    const cust = customers.find((c) => c.id === ch.customerId);
    const vchDraft = {
      id: `VCH-${Date.now().toString().slice(-6)}`,
      type: "receipt",
      partyType: "customer",
      partyId: ch.customerId,
      partyName: cust?.name || ch.customerName || "",
      expenseCategory: "",
      expenseType: "",
      treasury: ch.treasuryId || "bank",
      amount: Number(ch.amount || 0),
      date: todayStr(),
      time: nowTimeStr(),
      notes: `تحصيل شيك رقم ${ch.chequeNumber} — بنك ${ch.bankName}${ch.notes ? ` (${ch.notes})` : ""}`,
      createdBy: currentUser?.name || "مستخدم",
      status: "active",
    };

    const applied = applyVoucherImpact(vchDraft, {
      nextTreasuriesList: treasuriesList,
      nextCustomers: customers,
      nextSuppliers: suppliers,
    });
    const nextVouchers = [applied.finalVoucher, ...vouchers];
    const nextCheques = cheques.map((item) =>
      item.id === ch.id
        ? {
            ...item,
            status: "collected",
            collectedDate: todayStr(),
            voucherId: applied.finalVoucher.id,
          }
        : item
    );
    const nextAudit = appendAuditLog(
      "تحصيل شيك",
      `تم تحصيل شيك رقم ${ch.chequeNumber} (${ch.customerName}) بمبلغ ${Number(ch.amount || 0).toLocaleString()} ج.م وإيداعه في ${formatTreasuryLabel(ch.treasuryId || "bank")}`,
      Number(ch.amount || 0),
      false
    );

    setTreasuriesList(applied.nextTreasuriesList);
    setCustomers(applied.nextCustomers);
    setSuppliers(applied.nextSuppliers);
    setVouchers(nextVouchers);
    setCheques(nextCheques);
    setAuditLogs(nextAudit);

    await persistCloudState({
      treasuriesList: applied.nextTreasuriesList,
      customers: applied.nextCustomers,
      suppliers: applied.nextSuppliers,
      vouchers: nextVouchers,
      cheques: nextCheques,
      auditLogs: nextAudit,
    });
    showToast(`تم تحصيل الشيك رقم ${ch.chequeNumber} وإضافته إلى ${formatTreasuryLabel(ch.treasuryId || "bank")}.`);
  };

  const handleBounceCheque = async (ch) => {
    if (!ch || ch.status !== "pending") return;
    const nextCheques = cheques.map((item) =>
      item.id === ch.id ? { ...item, status: "bounced", bouncedDate: todayStr() } : item
    );
    const nextAudit = appendAuditLog(
      "ارتجاع شيك",
      `تم تسجيل ارتجاع شيك رقم ${ch.chequeNumber} (${ch.customerName}) بمبلغ ${Number(ch.amount || 0).toLocaleString()} ج.م`,
      Number(ch.amount || 0),
      true
    );
    setCheques(nextCheques);
    setAuditLogs(nextAudit);
    await persistCloudState({ cheques: nextCheques, auditLogs: nextAudit });
    showToast(`تم تسجيل الشيك رقم ${ch.chequeNumber} كمرتجع.`, "warning");
  };

  const handleDeleteCheque = async (ch) => {
    if (!ch) return;
    const nextCheques = cheques.filter((item) => item.id !== ch.id);
    setCheques(nextCheques);
    await persistCloudState({ cheques: nextCheques });
    showToast(`تم حذف سجل الشيك رقم ${ch.chequeNumber}.`);
  };

  const handleOpenEndorseModal = (ch) => {
    if (!ch || ch.status !== "pending") return;
    setEndorseModal({
      open: true,
      cheque: ch,
      supplierId: activeSuppliers[0]?.id || "",
      supplierSearch: "",
      date: todayStr(),
      notes: "",
    });
  };

  const handleConfirmEndorseCheque = async (e) => {
    e.preventDefault();
    const ch = endorseModal.cheque;
    if (!ch || ch.status !== "pending") return;
    const supp = suppliers.find((s) => s.id === endorseModal.supplierId);
    if (!supp) {
      showToast("يرجى اختيار مورد صالح لتظهير الشيك له.", "error");
      return;
    }
    const amt = Number(ch.amount || 0);
    const endorseDate = endorseModal.date || todayStr();
    const cust = customers.find((c) => c.id === ch.customerId);
    const extraNote = endorseModal.notes.trim() ? ` (${endorseModal.notes.trim()})` : "";

    const nextCustomers = customers.map((c) =>
      c.id === ch.customerId
        ? { ...c, balance: Number((Number(c.balance || 0) - amt).toFixed(2)) }
        : c
    );
    const nextSuppliers = suppliers.map((s) =>
      s.id === supp.id
        ? { ...s, balance: Number((Number(s.balance || 0) - amt).toFixed(2)) }
        : s
    );

    const ts = Date.now().toString().slice(-6);
    const custVoucher = {
      id: `VCH-EC${ts}`,
      type: "receipt",
      partyType: "customer",
      partyId: ch.customerId,
      partyName: cust?.name || ch.customerName || "",
      expenseCategory: "",
      expenseType: "",
      treasury: "cheque_endorsement",
      amount: amt,
      date: endorseDate,
      time: nowTimeStr(),
      notes: `تظهير شيك رقم ${ch.chequeNumber} (بنك ${ch.bankName}) لسداد المورد: ${supp.name}${extraNote}`,
      createdBy: currentUser?.name || "مستخدم",
      status: "active",
      isEndorsement: true,
    };
    const suppVoucher = {
      id: `VCH-ES${ts}`,
      type: "payment",
      partyType: "supplier",
      partyId: supp.id,
      partyName: supp.name,
      expenseCategory: "",
      expenseType: "",
      treasury: "cheque_endorsement",
      amount: amt,
      date: endorseDate,
      time: nowTimeStr(),
      notes: `استلام شيك مظهّر رقم ${ch.chequeNumber} (بنك ${ch.bankName}) من العميل: ${ch.customerName}${extraNote}`,
      createdBy: currentUser?.name || "مستخدم",
      status: "active",
      isEndorsement: true,
    };

    const nextVouchers = [suppVoucher, custVoucher, ...vouchers];
    const nextCheques = cheques.map((item) =>
      item.id === ch.id
        ? {
            ...item,
            status: "endorsed",
            endorsedDate: endorseDate,
            endorsedToSupplierId: supp.id,
            endorsedToSupplierName: supp.name,
            endorseNotes: endorseModal.notes.trim(),
          }
        : item
    );
    const nextAudit = appendAuditLog(
      "تظهير شيك لمورد",
      `تم تظهير شيك رقم ${ch.chequeNumber} من العميل (${ch.customerName}) إلى المورد (${supp.name}) بمبلغ ${amt.toLocaleString()} ج.م بدون المساس بالنقدية`,
      amt,
      false
    );

    setCustomers(nextCustomers);
    setSuppliers(nextSuppliers);
    setVouchers(nextVouchers);
    setCheques(nextCheques);
    setAuditLogs(nextAudit);
    setEndorseModal({ open: false, cheque: null, supplierId: "", supplierSearch: "", date: todayStr(), notes: "" });

    await persistCloudState({
      customers: nextCustomers,
      suppliers: nextSuppliers,
      vouchers: nextVouchers,
      cheques: nextCheques,
      auditLogs: nextAudit,
    });
    showToast(`تم تظهير الشيك رقم ${ch.chequeNumber} للمورد (${supp.name}) وتحديث حسابي العميل والمورد.`);
  };

  const handleSaveAssetSale = async (e) => {
    e.preventDefault();
    const assetName = (assetSaleForm.assetName || "").trim();
    const bookValue = Math.max(0, Number(assetSaleForm.bookValue || 0));
    const salePrice = Number(assetSaleForm.salePrice || 0);
    if (!assetName || salePrice <= 0) {
      showToast("يرجى إدخال اسم الآلة / الأصل وسعر بيع أكبر من صفر.", "error");
      return;
    }
    const gainOrLoss = Number((salePrice - bookValue).toFixed(2));
    const saleRecord = {
      id: `AST-${Date.now().toString().slice(-6)}`,
      assetName,
      bookValue,
      salePrice,
      gainOrLoss,
      treasuryId: assetSaleForm.treasuryId || "bank",
      buyerName: (assetSaleForm.buyerName || "").trim(),
      date: assetSaleForm.date || todayStr(),
      notes: (assetSaleForm.notes || "").trim(),
      createdBy: currentUser?.name || "مستخدم",
    };

    const nextTreasuries = treasuriesList.map((tr) =>
      tr.id === saleRecord.treasuryId
        ? { ...tr, balance: Number((Number(tr.balance || 0) + salePrice).toFixed(2)) }
        : tr
    );
    const nextCfg = {
      ...balanceSheetConfig,
      fixedAssetsCost: Math.max(0, Number((Number(balanceSheetConfig.fixedAssetsCost || 0) - bookValue).toFixed(2))),
    };
    const nextAssetSales = [saleRecord, ...assetSales];
    const nextAudit = appendAuditLog(
      "بيع أصل / آلة تصنيع",
      `بيع (${assetName}) بمبلغ ${salePrice.toLocaleString()} ج.م (القيمة الدفترية: ${bookValue.toLocaleString()} — ${gainOrLoss >= 0 ? `ربح رأسمالي: ${gainOrLoss.toLocaleString()}` : `خسارة رأسمالية: ${Math.abs(gainOrLoss).toLocaleString()}`})`,
      salePrice,
      true
    );

    setTreasuriesList(nextTreasuries);
    setBalanceSheetConfig(nextCfg);
    setAssetSales(nextAssetSales);
    setAuditLogs(nextAudit);
    setAssetSaleForm({
      assetName: "",
      bookValue: "",
      salePrice: "",
      treasuryId: "bank",
      buyerName: "",
      date: todayStr(),
      notes: "",
    });

    await persistCloudState({
      treasuriesList: nextTreasuries,
      balanceSheetConfig: nextCfg,
      assetSales: nextAssetSales,
      auditLogs: nextAudit,
    });
    showToast(`تم إثبات بيع (${assetName}) وإضافة ${salePrice.toLocaleString()} ج.م للخزينة وتحديث الأصول الثابتة.`);
  };

  const handleDeleteAssetSale = async (rec) => {
    if (!rec) return;
    const nextTreasuries = treasuriesList.map((tr) =>
      tr.id === rec.treasuryId
        ? { ...tr, balance: Number((Number(tr.balance || 0) - Number(rec.salePrice || 0)).toFixed(2)) }
        : tr
    );
    const nextCfg = {
      ...balanceSheetConfig,
      fixedAssetsCost: Number((Number(balanceSheetConfig.fixedAssetsCost || 0) + Number(rec.bookValue || 0)).toFixed(2)),
    };
    const nextAssetSales = assetSales.filter((a) => a.id !== rec.id);
    const nextAudit = appendAuditLog(
      "حذف بيع أصل",
      `إلغاء إثبات بيع (${rec.assetName}) وعكس أثره على الخزينة والأصول الثابتة`,
      Number(rec.salePrice || 0),
      true
    );
    setTreasuriesList(nextTreasuries);
    setBalanceSheetConfig(nextCfg);
    setAssetSales(nextAssetSales);
    setAuditLogs(nextAudit);
    await persistCloudState({
      treasuriesList: nextTreasuries,
      balanceSheetConfig: nextCfg,
      assetSales: nextAssetSales,
      auditLogs: nextAudit,
    });
    showToast(`تم إلغاء عملية بيع (${rec.assetName}) وعكس أثرها.`);
  };

  const handleSaveVoucher = async (e) => {
    e.preventDefault();
    const amount = Number(voucherForm.amount || 0);
    if (amount <= 0) {
      showToast("يرجى إدخال مبلغ صحيح أكبر من صفر.", "error");
      return;
    }

    if (voucherForm.type === "cheque_receipt" && !editingVoucherId) {
      const chequeNumber = (voucherForm.chequeNumber || "").trim();
      const bankName = (voucherForm.bankName || "").trim();
      const dueDate = voucherForm.chequeDueDate || "";
      if (!chequeNumber || !bankName || !dueDate) {
        showToast("يرجى إدخال رقم الشيك واسم البنك وتاريخ الاستحقاق.", "error");
        return;
      }
      const cust = customers.find((c) => c.id === voucherForm.partyId) || activeCustomers[0];
      if (!cust) {
        showToast("يرجى اختيار عميل صالح.", "error");
        return;
      }
      const newCheque = {
        id: `CHQ-${Date.now().toString().slice(-6)}`,
        voucherId: null,
        customerId: cust.id,
        customerName: cust.name,
        amount,
        chequeNumber,
        bankName,
        issueDate: voucherForm.date || todayStr(),
        dueDate,
        treasuryId: voucherForm.treasury || "bank",
        status: "pending",
        notes: (voucherForm.notes || "").trim(),
        createdAt: `${todayStr()} ${nowTimeStr()}`,
        createdBy: currentUser?.name || "مستخدم",
      };
      const nextCheques = [newCheque, ...cheques];
      const nextAudit = appendAuditLog(
        "استلام شيك من عميل",
        `تسجيل شيك رقم ${chequeNumber} (${cust.name}) — بنك ${bankName} — استحقاق ${dueDate} بمبلغ ${amount.toLocaleString()} ج.م`,
        amount,
        false
      );
      setCheques(nextCheques);
      setAuditLogs(nextAudit);
      await persistCloudState({ cheques: nextCheques, auditLogs: nextAudit });
      setVoucherForm((prev) => ({
        ...prev,
        amount: "",
        notes: "",
        chequeNumber: "",
        bankName: "",
        chequeDueDate: todayStr(),
      }));
      showToast(`تم تسجيل الشيك رقم ${chequeNumber} في قائمة الشيكات (تحت التحصيل).`);
      return;
    }

    let stateAcc = {
      nextTreasuriesList: treasuriesList,
      nextCustomers: customers,
      nextSuppliers: suppliers,
    };

    const isEditing = Boolean(editingVoucherId);
    const oldVoucher = isEditing ? vouchers.find((v) => v.id === editingVoucherId) : null;
    if (oldVoucher) {
      stateAcc = revertVoucherImpact(oldVoucher, stateAcc);
    }

    const draftVoucher = {
      id: oldVoucher ? oldVoucher.id : `VCH-${Date.now().toString().slice(-6)}`,
      type: voucherForm.type,
      partyType:
        voucherForm.type === "receipt" || voucherForm.type === "customer_payout"
          ? "customer"
          : voucherForm.type === "payment" || voucherForm.type === "supplier_receipt"
          ? "supplier"
          : "expense",
      partyId: voucherForm.partyId,
      partyName: "",
      expenseCategory: "",
      expenseType: "",
      treasury: voucherForm.treasury,
      amount,
      date: voucherForm.date || todayStr(),
      time: oldVoucher?.time || nowTimeStr(),
      notes: voucherForm.notes.trim(),
      createdBy: oldVoucher?.createdBy || currentUser?.name || "مستخدم",
      status: isEditing ? "edited" : "active",
    };

    const applied = applyVoucherImpact(draftVoucher, stateAcc);
    const nextVouchers = isEditing
      ? vouchers.map((v) => (v.id === applied.finalVoucher.id ? applied.finalVoucher : v))
      : [applied.finalVoucher, ...vouchers];

    const trLabel = formatTreasuryLabel(voucherForm.treasury);
    const nextAudit = appendAuditLog(
      isEditing ? "تعديل سند خزينة" : "سند خزينة",
      `${isEditing ? "تعديل" : "تسجيل"} سند ${applied.finalVoucher.id} (${applied.finalVoucher.partyName}) عبر ${trLabel}`,
      amount,
      isEditing
    );

    setTreasuriesList(applied.nextTreasuriesList);
    setCustomers(applied.nextCustomers);
    setSuppliers(applied.nextSuppliers);
    setVouchers(nextVouchers);
    setAuditLogs(nextAudit);

    await persistCloudState({
      treasuriesList: applied.nextTreasuriesList,
      customers: applied.nextCustomers,
      suppliers: applied.nextSuppliers,
      vouchers: nextVouchers,
      auditLogs: nextAudit,
    });

    setEditingVoucherId(null);
    setVoucherForm((prev) => ({ ...prev, amount: "", notes: "" }));
    showToast(isEditing ? "تم تعديل السند وعكس الفروق بنجاح." : "تم حفظ السند وتحديث الخزينة.");
  };

  const handleStartEditVoucher = (vch) => {
    setEditingVoucherId(vch.id);
    setVoucherPartySearch("");
    setVoucherForm({
      type: vch.type,
      partyId: vch.partyId,
      treasury: vch.treasury,
      amount: vch.amount,
      date: vch.date || todayStr(),
      notes: vch.notes || "",
    });
    showToast(`جاري تعديل السند رقم ${vch.id}`);
  };

  const handleSaveExpenseAccount = async (e) => {
    e.preventDefault();
    if (!newExpenseAccountForm.name.trim()) return;
    if (editingExpenseAccountId) {
      const nextTree = accountsTree.map((acc) =>
        acc.id === editingExpenseAccountId
          ? {
              ...acc,
              name: newExpenseAccountForm.name.trim(),
              type: newExpenseAccountForm.type,
            }
          : acc
      );
      setAccountsTree(nextTree);
      await persistCloudState({ accountsTree: nextTree });
      setEditingExpenseAccountId(null);
      setNewExpenseAccountForm({ code: "", name: "", type: "مصاريف توريد ألبان" });
      showToast("تم تحديث بند المصروف.");
      return;
    }

    const code =
      newExpenseAccountForm.code.trim() ||
      `EXP-${Date.now().toString().slice(-4)}`;
    const item = {
      id: code,
      name: newExpenseAccountForm.name.trim(),
      type: newExpenseAccountForm.type,
      active: true,
    };
    const nextTree = [...accountsTree, item];
    setAccountsTree(nextTree);
    setVoucherForm((prev) => ({
      ...prev,
      type: prev.type === "expense" ? "expense" : prev.type,
      partyId: prev.type === "expense" ? item.id : prev.partyId,
    }));
    await persistCloudState({ accountsTree: nextTree });
    setNewExpenseAccountForm({ code: "", name: "", type: "مصاريف توريد ألبان" });
    showToast("تمت إضافة بند المصروف إلى دليل الحسابات.");
  };

  const handleToggleExpenseAccountActive = async (accId) => {
    const nextTree = accountsTree.map((acc) =>
      acc.id === accId ? { ...acc, active: acc.active === false ? true : false } : acc
    );
    setAccountsTree(nextTree);
    await persistCloudState({ accountsTree: nextTree });
    showToast("تم تحديث حالة تفعيل / إيقاف البند.");
  };

  const handleAddTreasury = async (e) => {
    e.preventDefault();
    if (!newTreasuryForm.name.trim()) return;
    const opening = Number(newTreasuryForm.openingBalance || 0);
    const tr = {
      id: `tr-${Date.now()}`,
      name: newTreasuryForm.name.trim(),
      kind: newTreasuryForm.kind || "cash",
      openingBalance: opening,
      balance: opening,
    };
    const nextList = [...treasuriesList, tr];
    setTreasuriesList(nextList);
    setSelectedTreasuryId(tr.id);
    setVoucherForm((prev) => ({ ...prev, treasury: tr.id }));
    await persistCloudState({ treasuriesList: nextList });
    setNewTreasuryForm({ name: "", kind: "cash", openingBalance: 0 });
    showToast(`تمت إضافة ${TREASURY_KIND_LABELS[tr.kind]} (${tr.name}) بنجاح.`);
  };

  const handleStartEditTreasury = (tr) => {
    setEditingTreasuryId(tr.id);
    setEditingTreasuryForm({
      name: tr.name || "",
      kind: tr.kind || "cash",
      openingBalance: Number(tr.openingBalance || 0),
    });
  };

  const handleUpdateTreasury = async (e) => {
    e.preventDefault();
    if (!editingTreasuryId) return;
    const target = treasuriesList.find((t) => t.id === editingTreasuryId);
    if (!target) return;
    const nextName = editingTreasuryForm.name.trim();
    if (!nextName) {
      showToast("يرجى إدخال اسم صحيح للخزينة.", "error");
      return;
    }
    const oldOpening = Number(target.openingBalance || 0);
    const newOpening = Number(editingTreasuryForm.openingBalance || 0);
    const openingDiff = Number((newOpening - oldOpening).toFixed(2));
    const nextBalance = Number((Number(target.balance || 0) + openingDiff).toFixed(2));

    const nextList = treasuriesList.map((t) =>
      t.id === editingTreasuryId
        ? {
            ...t,
            name: nextName,
            kind: editingTreasuryForm.kind || t.kind || "cash",
            openingBalance: newOpening,
            balance: nextBalance,
          }
        : t
    );

    const nextAudit = appendAuditLog(
      "تعديل خزينة",
      `تعديل (${target.name}) إلى (${nextName}) — رصيد أول المدة من ${oldOpening.toLocaleString()} إلى ${newOpening.toLocaleString()} ج.م`,
      newOpening,
      true
    );

    setTreasuriesList(nextList);
    setAuditLogs(nextAudit);
    await persistCloudState({ treasuriesList: nextList, auditLogs: nextAudit });
    setEditingTreasuryId(null);
    showToast("تم تعديل بيانات الخزينة وتحديث الرصيد بنجاح.");
  };

  const handleRequestDeleteTreasury = (tr) => {
    if (!tr) return;
    if (treasuriesList.length <= 1) {
      showToast("لا يمكن حذف الخزينة الوحيدة في النظام.", "error");
      return;
    }
    const linkedVouchers = vouchers.filter((v) => v.treasury === tr.id).length;
    const linkedInvoices = invoices.filter((inv) => inv.paymentMethod === tr.id).length;
    const linkedTransfers = treasuryTransfers.filter(
      (tf) => tf.fromId === tr.id || tf.toId === tr.id
    ).length;
    if (linkedVouchers > 0 || linkedInvoices > 0 || linkedTransfers > 0) {
      showToast(
        `لا يمكن حذف (${tr.name}) لوجود حركات مرتبطة بها (${linkedVouchers} سند، ${linkedInvoices} فاتورة، ${linkedTransfers} تحويل).`,
        "error"
      );
      return;
    }
    setDeleteConfirm({
      kind: "treasury",
      id: tr.id,
      label: `${TREASURY_KIND_LABELS[tr.kind] || "الخزينة"} (${tr.name})`,
    });
  };

  const handleTreasuryTransfer = async (e) => {
    e.preventDefault();
    const amt = Number(transferForm.amount || 0);
    if (amt <= 0) {
      showToast("يرجى إدخال مبلغ تحويل صحيح أكبر من صفر.", "error");
      return;
    }
    if (!transferForm.fromId || !transferForm.toId || transferForm.fromId === transferForm.toId) {
      showToast("يرجى اختيار خزينتين مختلفتين للتحويل بينهما.", "error");
      return;
    }

    const fromTr = treasuriesList.find((t) => t.id === transferForm.fromId);
    const toTr = treasuriesList.find((t) => t.id === transferForm.toId);
    if (!fromTr || !toTr) return;

    const nextTreasuries = treasuriesList.map((t) => {
      if (t.id === fromTr.id) return { ...t, balance: Number((Number(t.balance || 0) - amt).toFixed(2)) };
      if (t.id === toTr.id) return { ...t, balance: Number((Number(t.balance || 0) + amt).toFixed(2)) };
      return t;
    });

    const transferRecord = {
      id: `TRF-${Date.now().toString().slice(-6)}`,
      fromId: fromTr.id,
      fromName: formatTreasuryLabel(fromTr.id),
      toId: toTr.id,
      toName: formatTreasuryLabel(toTr.id),
      amount: amt,
      date: transferForm.date || todayStr(),
      time: nowTimeStr(),
      notes: transferForm.notes.trim(),
      createdBy: currentUser?.name || "مستخدم",
    };

    const nextTransfers = [transferRecord, ...treasuryTransfers];
    const nextAudit = appendAuditLog(
      "تحويل بين الخزائن",
      `تحويل ${amt.toLocaleString()} ج.م من (${transferRecord.fromName}) إلى (${transferRecord.toName})`,
      amt,
      false
    );

    setTreasuriesList(nextTreasuries);
    setTreasuryTransfers(nextTransfers);
    setAuditLogs(nextAudit);

    await persistCloudState({
      treasuriesList: nextTreasuries,
      treasuryTransfers: nextTransfers,
      auditLogs: nextAudit,
    });

    setTransferForm((prev) => ({ ...prev, amount: "", notes: "" }));
    showToast("تم تنفيذ التحويل بين الخزائن وتحديث الأرصدة.");
  };

  const handleAddMeasurementUnit = async () => {
    const clean = newUnitInput.trim();
    if (!clean) return;
    if (measurementUnits.includes(clean)) {
      setNewProductForm((prev) => ({ ...prev, unit: clean }));
      setItemEditModal((prev) => (prev.open ? { ...prev, unit: clean } : prev));
      setNewUnitInput("");
      showToast("هذه الوحدة موجودة بالفعل وتم اختيارها.");
      return;
    }
    const nextUnits = [...measurementUnits, clean];
    setMeasurementUnits(nextUnits);
    setNewProductForm((prev) => ({ ...prev, unit: clean }));
    setItemEditModal((prev) => (prev.open ? { ...prev, unit: clean } : prev));
    setNewUnitInput("");
    await persistCloudState({ measurementUnits: nextUnits });
    showToast(`تمت إضافة وحدة القياس (${clean}) بنجاح.`);
  };

  const handleSaveWarehouse = async (e) => {
    e.preventDefault();
    const cleanName = (newWarehouseForm.name || "").trim();
    if (!cleanName) {
      showToast("يرجى إدخال اسم المخزن.", "error");
      return;
    }
    let nextWarehouses;
    if (editingWarehouseId) {
      nextWarehouses = warehouses.map((w) =>
        w.id === editingWarehouseId
          ? {
              ...w,
              name: cleanName,
              code: (newWarehouseForm.code || "").trim() || w.code,
              notes: (newWarehouseForm.notes || "").trim(),
            }
          : w
      );
      setEditingWarehouseId(null);
      showToast("تم تحديث بيانات المخزن بنجاح.");
    } else {
      const id = `wh-${Date.now()}`;
      const code = (newWarehouseForm.code || "").trim() || `WH-${String(warehouses.length + 1).padStart(2, "0")}`;
      nextWarehouses = [...warehouses, { id, name: cleanName, code, notes: (newWarehouseForm.notes || "").trim() }];
      showToast(`تمت إضافة المخزن (${cleanName}) بنجاح.`);
    }
    setWarehouses(nextWarehouses);
    setNewWarehouseForm({ name: "", code: "", notes: "" });
    await persistCloudState({ warehouses: nextWarehouses });
  };

  const handleAddInventoryProduct = async (e) => {
    e.preventDefault();
    if (!newProductForm.name.trim()) return;
    const openingStock = Number(newProductForm.openingStock || 0);
    const itemType = newProductForm.itemType || (newProductForm.store === "raw" ? "raw" : "finished");
    const warehouse = newProductForm.warehouse || getDefaultWarehouseForType(itemType);
    const storeBucket = itemType === "raw" ? "raw" : "finished";
    const unitCostVal = Number(newProductForm.costPrice || 0);
    const salePriceVal =
      newProductForm.price !== "" && newProductForm.price !== null && newProductForm.price !== undefined && Number(newProductForm.price) > 0
        ? Number(newProductForm.price)
        : unitCostVal;

    const entry = {
      id: `${storeBucket === "finished" ? "fg" : "rm"}-${Date.now()}`,
      name: newProductForm.name.trim(),
      unit: newProductForm.unit.trim() || "وحدة",
      itemType,
      warehouse,
      openingStock,
      stock: openingStock,
      minStock: Number(newProductForm.minStock || 0),
      price: salePriceVal,
      unitCost: unitCostVal,
      archived: false,
    };

    if (storeBucket === "finished") {
      const nextFinished = [...finishedGoods, entry];
      setFinishedGoods(nextFinished);
      setInvoiceForm((prev) => ({
        ...prev,
        selectedProductId: prev.selectedProductId || entry.id,
      }));
      setProductionForm((prev) => ({
        ...prev,
        finishedId: prev.finishedId || entry.id,
      }));
      await persistCloudState({ finishedGoods: nextFinished });
    } else {
      const nextRaw = [...rawMaterials, entry];
      setRawMaterials(nextRaw);
      await persistCloudState({ rawMaterials: nextRaw });
    }

    setNewProductForm({
      store: "finished",
      itemType: "finished",
      warehouse: "finished_store",
      name: "",
      unit: "كجم",
      openingStock: 0,
      minStock: 0,
      price: 0,
      costPrice: 0,
    });
    showToast(`تمت إضافة الصنف (${ITEM_TYPE_LABELS[itemType]}) في ${getWarehouseName(warehouse)}.`);
  };

  const handleOpenEditItemModal = (item, store) => {
    setItemEditModal({
      open: true,
      store,
      id: item.id,
      name: item.name || "",
      unit: item.unit || "وحدة",
      itemType: item.itemType || (store === "raw" ? "raw" : "finished"),
      warehouse:
        item.warehouse ||
        getDefaultWarehouseForType(item.itemType || (store === "raw" ? "raw" : "finished")),
      actualStock: Number(item.stock || 0),
      unitCost: Number(item.unitCost ?? item.price ?? 0),
      price: Number(item.price ?? item.unitCost ?? 0),
      minStock: Number(item.minStock || 0),
      reason: "",
      adjustmentType: "adjustment",
    });
  };

  const handleSaveItemEditAndAdjustment = async (e) => {
    e.preventDefault();
    const {
      store,
      id,
      name,
      unit,
      itemType,
      warehouse,
      actualStock,
      unitCost,
      price,
      minStock,
      reason,
      adjustmentType,
    } = itemEditModal;
    if (!name.trim()) return;

    const list = store === "finished" ? finishedGoods : rawMaterials;
    const currentItem = list.find((it) => it.id === id);
    if (!currentItem) return;

    const oldStock = Number(currentItem.stock || 0);
    const nextStock = Number(actualStock || 0);
    const stockDiff = Number((nextStock - oldStock).toFixed(2));
    const oldCost = Number(currentItem.unitCost ?? currentItem.price ?? 0);
    const nextCost = Number(unitCost || 0);
    const nextPrice = Number(price || nextCost || 0);
    const nextMin = Math.max(0, Number(minStock || 0));

    const updatedItem = {
      ...currentItem,
      name: name.trim(),
      unit: unit.trim() || "وحدة",
      itemType,
      warehouse,
      stock: nextStock,
      unitCost: nextCost,
      price: nextPrice,
      minStock: nextMin,
    };

    const nextFinished =
      store === "finished"
        ? finishedGoods.map((it) => (it.id === id ? updatedItem : it))
        : finishedGoods;
    const nextRaw =
      store === "raw"
        ? rawMaterials.map((it) => (it.id === id ? updatedItem : it))
        : rawMaterials;

    const hasStockOrCostChange = stockDiff !== 0 || nextCost !== oldCost;
    const nextAdjustments = hasStockOrCostChange
      ? [
          {
            id: `ADJ-${Date.now().toString().slice(-6)}`,
            date: todayStr(),
            time: nowTimeStr(),
            itemId: id,
            itemName: updatedItem.name,
            warehouse: getWarehouseName(warehouse),
            warehouseId: warehouse,
            adjustmentType: adjustmentType || "adjustment",
            oldStock,
            newStock: nextStock,
            diff: stockDiff,
            oldCost,
            newCost: nextCost,
            valueImpact: Number((stockDiff * nextCost).toFixed(2)),
            reason:
              reason.trim() ||
              (adjustmentType === "waste"
                ? `هالك / تالف (${Math.abs(stockDiff)} ${updatedItem.unit})`
                : stockDiff !== 0
                ? `تسوية جردية (${stockDiff > 0 ? "زيادة" : "عجز"} ${Math.abs(stockDiff)} ${updatedItem.unit})`
                : "تحديث تكلفة الوحدة"),
            createdBy: currentUser?.name || "مستخدم",
          },
          ...stockAdjustments,
        ]
      : stockAdjustments;

    const nextAudit = hasStockOrCostChange
      ? appendAuditLog(
          "تسوية وتعديل صنف",
          `${updatedItem.name}: رصيد من ${oldStock} إلى ${nextStock} (فرق ${stockDiff}) وتكلفة ${nextCost} ج.م — السبب: ${
            reason.trim() || "تسوية مخزنية"
          }`,
          Math.abs(stockDiff * nextCost),
          true
        )
      : appendAuditLog(
          "تعديل بيانات صنف",
          `تحديث بيانات الصنف ${updatedItem.name} (${ITEM_TYPE_LABELS[itemType]} / ${getWarehouseName(warehouse)})`,
          0,
          false
        );

    setFinishedGoods(nextFinished);
    setRawMaterials(nextRaw);
    setStockAdjustments(nextAdjustments);
    setAuditLogs(nextAudit);

    await persistCloudState({
      finishedGoods: nextFinished,
      rawMaterials: nextRaw,
      stockAdjustments: nextAdjustments,
      auditLogs: nextAudit,
    });

    setItemEditModal((prev) => ({ ...prev, open: false }));
    showToast("تم حفظ بيانات الصنف وتسجيل حركة التسوية في السجل.");
  };

  const handleToggleArchiveItem = async (store, id) => {
    if (store === "finished") {
      const nextFinished = finishedGoods.map((p) =>
        p.id === id ? { ...p, archived: !p.archived } : p
      );
      setFinishedGoods(nextFinished);
      await persistCloudState({ finishedGoods: nextFinished });
    } else {
      const nextRaw = rawMaterials.map((p) => (p.id === id ? { ...p, archived: !p.archived } : p));
      setRawMaterials(nextRaw);
      await persistCloudState({ rawMaterials: nextRaw });
    }
    showToast("تم تحديث حالة أرشفة الصنف.");
  };

  const handleDeleteInventoryItem = async (store, item) => {
    const usedInInvoices = invoices.some((inv) =>
      (inv.items || []).some((it) => it.productId === item.id)
    );
    const usedInProduction = productionLogs.some(
      (log) =>
        log.finishedId === item.id ||
        (log.consumedMaterials || []).some((c) => c.materialId === item.id)
    );
    const usedInAdjustments = stockAdjustments.some((adj) => adj.itemId === item.id);

    if (usedInInvoices || usedInProduction || usedInAdjustments) {
      showToast(
        "لا يمكن حذف هذا الصنف لارتباطه بفواتير أو أوامر إنتاج أو تسويات سابقة؛ استخدم زر (أرشفة) للحفاظ على السجل التاريخي.",
        "error"
      );
      return;
    }

    if (store === "finished") {
      const nextFinished = finishedGoods.filter((p) => p.id !== item.id);
      setFinishedGoods(nextFinished);
      await persistCloudState({ finishedGoods: nextFinished });
    } else {
      const nextRaw = rawMaterials.filter((p) => p.id !== item.id);
      setRawMaterials(nextRaw);
      await persistCloudState({ rawMaterials: nextRaw });
    }
    showToast("تم حذف الصنف لعدم وجود حركات مرتبطة به.");
  };

  const handleUpdateMinStock = async (store, id, value) => {
    const numericMin = Math.max(0, Number(value || 0));
    if (store === "finished") {
      const nextFinished = finishedGoods.map((p) =>
        p.id === id ? { ...p, minStock: numericMin } : p
      );
      setFinishedGoods(nextFinished);
      await persistCloudState({ finishedGoods: nextFinished });
    } else {
      const nextRaw = rawMaterials.map((p) => (p.id === id ? { ...p, minStock: numericMin } : p));
      setRawMaterials(nextRaw);
      await persistCloudState({ rawMaterials: nextRaw });
    }
    showToast("تم تحديث الحد الأدنى للصنف.");
  };

  const productionCostPreview = useMemo(() => {
    let materialsCost = 0;
    (productionForm.consumptions || []).forEach((c) => {
      const compItem = allInventoryItems.find((r) => r.id === c.materialId);
      const qty = Number(c.qty || 0);
      const unitCost = Number(compItem?.unitCost ?? compItem?.price ?? 0);
      materialsCost += qty * unitCost;
    });
    const directLabor = Number(productionForm.directLaborCost || 0);
    const indirectOverhead = Number(productionForm.indirectOverheadCost || 0);
    const totalBatchCost = Number((materialsCost + directLabor + indirectOverhead).toFixed(2));
    const producedQty = Number(productionForm.producedQty || 0);
    const unitCost = producedQty > 0 ? Number((totalBatchCost / producedQty).toFixed(2)) : 0;
    return {
      materialsCost: Number(materialsCost.toFixed(2)),
      directLabor,
      indirectOverhead,
      totalBatchCost,
      unitCost,
    };
  }, [productionForm, allInventoryItems]);

  const revertProductionImpact = (prodLog, { nextFinished, nextRaw }) => {
    const updatedFinished = nextFinished.map((p) => ({ ...p }));
    const updatedRaw = nextRaw.map((r) => ({ ...r }));

    const fg = updatedFinished.find((p) => p.id === prodLog.finishedId);
    if (fg) fg.stock = Number((Number(fg.stock) - Number(prodLog.producedQty || 0)).toFixed(2));

    (prodLog.consumedMaterials || []).forEach((c) => {
      const compInRaw = updatedRaw.find((r) => r.id === c.materialId);
      const compInFin = updatedFinished.find((f) => f.id === c.materialId);
      const targetComp = compInRaw || compInFin;
      if (targetComp) {
        targetComp.stock = Number((Number(targetComp.stock) + Number(c.qty || 0)).toFixed(2));
      }
    });

    return { nextFinished: updatedFinished, nextRaw: updatedRaw };
  };

  const applyProductionImpact = (prodLog, { nextFinished, nextRaw }) => {
    const updatedFinished = nextFinished.map((p) => ({ ...p }));
    const updatedRaw = nextRaw.map((r) => ({ ...r }));

    let materialsCost = 0;
    const consumedDetails = [];
    (prodLog.consumedMaterials || []).forEach((c) => {
      const qty = Number(c.qty || 0);
      const compInRaw = updatedRaw.find((r) => r.id === c.materialId);
      const compInFin = updatedFinished.find((f) => f.id === c.materialId);
      const compItem = compInRaw || compInFin;
      if (compItem && qty > 0) {
        const compUnitCost = Number(compItem.unitCost ?? compItem.price ?? 0);
        const lineCost = Number((qty * compUnitCost).toFixed(2));
        materialsCost += lineCost;
        compItem.stock = Number((Number(compItem.stock) - qty).toFixed(2));
        consumedDetails.push({
          materialId: compItem.id,
          name: compItem.name,
          itemType: compItem.itemType || (compInRaw ? "raw" : "semi_finished"),
          qty,
          unitCost: compUnitCost,
          lineCost,
        });
      }
    });

    const directLabor = Number(prodLog.directLaborCost || 0);
    const indirectOverhead = Number(prodLog.indirectOverheadCost || 0);
    const totalBatchCost = Number((materialsCost + directLabor + indirectOverhead).toFixed(2));
    const producedQty = Number(prodLog.producedQty || 0);
    const calculatedUnitCost =
      producedQty > 0 ? Number((totalBatchCost / producedQty).toFixed(2)) : 0;

    const fg = updatedFinished.find((p) => p.id === prodLog.finishedId);
    if (fg) {
      const oldQty = Math.max(0, Number(fg.stock || 0));
      const oldUnitCost = Number(fg.unitCost || 0);
      const newTotalQty = Number((oldQty + producedQty).toFixed(2));
      const weightedUnitCost =
        newTotalQty > 0
          ? Number(((oldQty * oldUnitCost + totalBatchCost) / newTotalQty).toFixed(2))
          : calculatedUnitCost;
      fg.stock = newTotalQty;
      fg.unitCost = weightedUnitCost;
    }

    return {
      finalLog: {
        ...prodLog,
        finishedName: fg?.name || prodLog.finishedName,
        consumedMaterials: consumedDetails,
        materialsCost: Number(materialsCost.toFixed(2)),
        directLaborCost: directLabor,
        indirectOverheadCost: indirectOverhead,
        totalBatchCost,
        unitCost: calculatedUnitCost,
      },
      nextFinished: updatedFinished,
      nextRaw: updatedRaw,
    };
  };

  const handleSaveProduction = async (e) => {
    e.preventDefault();
    const producedQty = Number(productionForm.producedQty || 0);
    const finishedItem = finishedGoods.find((p) => p.id === productionForm.finishedId);
    if (!finishedItem || producedQty <= 0) {
      showToast("يرجى اختيار منتج وإدخال كمية إنتاج صحيحة.", "error");
      return;
    }

    let invState = { nextFinished: finishedGoods, nextRaw: rawMaterials };
    const isEditing = Boolean(editingProductionId);
    const oldLog = isEditing ? productionLogs.find((p) => p.id === editingProductionId) : null;
    if (oldLog) {
      invState = revertProductionImpact(oldLog, invState);
    }

    const draftLog = {
      id: oldLog ? oldLog.id : `PRD-${Date.now().toString().slice(-6)}`,
      date: productionForm.date || todayStr(),
      time: oldLog?.time || nowTimeStr(),
      finishedId: finishedItem.id,
      finishedName: finishedItem.name,
      producedQty,
      directLaborCost: Number(productionForm.directLaborCost || 0),
      indirectOverheadCost: Number(productionForm.indirectOverheadCost || 0),
      consumedMaterials: productionForm.consumptions,
      createdBy: oldLog?.createdBy || currentUser?.name || "أمين مخازن وإنتاج",
    };

    const applied = applyProductionImpact(draftLog, invState);
    const nextProdLogs = isEditing
      ? productionLogs.map((l) => (l.id === applied.finalLog.id ? applied.finalLog : l))
      : [applied.finalLog, ...productionLogs];

    const nextAudit = appendAuditLog(
      isEditing ? "تعديل إنتاج وتكلفة" : "إنتاج وحساب تكلفة",
      `${isEditing ? "تعديل" : "إنتاج"} ${producedQty} ${finishedItem.unit} من ${finishedItem.name} — تكلفة الوحدة: ${applied.finalLog.unitCost} ج.م`,
      applied.finalLog.totalBatchCost,
      isEditing
    );

    setFinishedGoods(applied.nextFinished);
    setRawMaterials(applied.nextRaw);
    setProductionLogs(nextProdLogs);
    setAuditLogs(nextAudit);

    await persistCloudState({
      finishedGoods: applied.nextFinished,
      rawMaterials: applied.nextRaw,
      productionLogs: nextProdLogs,
      auditLogs: nextAudit,
    });

    setEditingProductionId(null);
    setProductionForm((prev) => ({
      ...prev,
      producedQty: 0,
      directLaborCost: 0,
      indirectOverheadCost: 0,
      consumptions: [],
    }));
    showToast(`تم ترحيل الإنتاج وحساب تكلفة الوحدة (${applied.finalLog.unitCost} ج.م).`);
  };

  const handleStartEditProduction = (log) => {
    setEditingProductionId(log.id);
    setProductionForm({
      finishedId: log.finishedId,
      producedQty: log.producedQty,
      directLaborCost: log.directLaborCost || 0,
      indirectOverheadCost: log.indirectOverheadCost || 0,
      date: log.date || todayStr(),
      consumptions: log.consumedMaterials || [],
    });
    showToast(`جاري تعديل تشغيل الإنتاج رقم ${log.id}`);
  };

  const handleConfirmDeleteOperation = async () => {
    if (!deleteConfirm) return;
    const { kind, id } = deleteConfirm;
    setDeleteConfirm(null);

    if (kind === "invoice") {
      const targetInv = invoices.find((inv) => inv.id === id);
      if (!targetInv) return;

      const reverted = revertInvoiceImpact(targetInv, {
        nextFinished: finishedGoods,
        nextRaw: rawMaterials,
        nextCustomers: customers,
        nextSuppliers: suppliers,
        nextTreasuriesList: treasuriesList,
      });

      const deletedEntry = {
        delId: `DEL-${Date.now()}`,
        kind: "invoice",
        kindLabel: "فاتورة",
        originalId: targetInv.id,
        summary: `فاتورة ${targetInv.id} — ${targetInv.partyName} — إجمالي ${Number(targetInv.total || 0).toLocaleString()} ج.م`,
        deletedAt: `${todayStr()} ${nowTimeStr()}`,
        deletedBy: currentUser?.name || "مستخدم",
        payload: targetInv,
      };

      const nextInvoices = invoices.filter((inv) => inv.id !== id);
      const nextDeleted = [deletedEntry, ...deletedRecords];
      const nextAudit = appendAuditLog(
        "حذف فاتورة",
        `تم حذف الفاتورة ${targetInv.id} وحفظها في سجل المحذوفات`,
        targetInv.total,
        true
      );

      setFinishedGoods(reverted.nextFinished);
      setRawMaterials(reverted.nextRaw);
      setCustomers(reverted.nextCustomers);
      setSuppliers(reverted.nextSuppliers);
      setTreasuriesList(reverted.nextTreasuriesList);
      setInvoices(nextInvoices);
      setDeletedRecords(nextDeleted);
      setAuditLogs(nextAudit);

      await persistCloudState({
        finishedGoods: reverted.nextFinished,
        rawMaterials: reverted.nextRaw,
        customers: reverted.nextCustomers,
        suppliers: reverted.nextSuppliers,
        treasuriesList: reverted.nextTreasuriesList,
        invoices: nextInvoices,
        deletedRecords: nextDeleted,
        auditLogs: nextAudit,
      });
      showToast("تم حذف الفاتورة وعكس أثرها وحفظها في سجل المحذوفات.", "warning");
    } else if (kind === "voucher") {
      const targetVch = vouchers.find((v) => v.id === id);
      if (!targetVch) return;

      const reverted = revertVoucherImpact(targetVch, {
        nextTreasuriesList: treasuriesList,
        nextCustomers: customers,
        nextSuppliers: suppliers,
      });

      const deletedEntry = {
        delId: `DEL-${Date.now()}`,
        kind: "voucher",
        kindLabel: "سند خزينة",
        originalId: targetVch.id,
        summary: `سند ${targetVch.id} — ${targetVch.partyName} — مبلغ ${Number(targetVch.amount || 0).toLocaleString()} ج.م`,
        deletedAt: `${todayStr()} ${nowTimeStr()}`,
        deletedBy: currentUser?.name || "مستخدم",
        payload: targetVch,
      };

      const nextVouchers = vouchers.filter((v) => v.id !== id);
      const nextDeleted = [deletedEntry, ...deletedRecords];
      const nextAudit = appendAuditLog(
        "حذف سند خزينة",
        `تم حذف السند ${targetVch.id} (${targetVch.partyName}) وحفظه في المحذوفات`,
        targetVch.amount,
        true
      );

      setTreasuriesList(reverted.nextTreasuriesList);
      setCustomers(reverted.nextCustomers);
      setSuppliers(reverted.nextSuppliers);
      setVouchers(nextVouchers);
      setDeletedRecords(nextDeleted);
      setAuditLogs(nextAudit);

      await persistCloudState({
        treasuriesList: reverted.nextTreasuriesList,
        customers: reverted.nextCustomers,
        suppliers: reverted.nextSuppliers,
        vouchers: nextVouchers,
        deletedRecords: nextDeleted,
        auditLogs: nextAudit,
      });
      showToast("تم حذف السند وعكس أثره وحفظه في سجل المحذوفات.", "warning");
    } else if (kind === "production") {
      const targetProd = productionLogs.find((p) => p.id === id);
      if (!targetProd) return;

      const reverted = revertProductionImpact(targetProd, {
        nextFinished: finishedGoods,
        nextRaw: rawMaterials,
      });

      const deletedEntry = {
        delId: `DEL-${Date.now()}`,
        kind: "production",
        kindLabel: "أمر إنتاج",
        originalId: targetProd.id,
        summary: `تشغيل إنتاج ${targetProd.id} — ${targetProd.finishedName} (${targetProd.producedQty})`,
        deletedAt: `${todayStr()} ${nowTimeStr()}`,
        deletedBy: currentUser?.name || "مستخدم",
        payload: targetProd,
      };

      const nextProdLogs = productionLogs.filter((p) => p.id !== id);
      const nextDeleted = [deletedEntry, ...deletedRecords];
      const nextAudit = appendAuditLog(
        "حذف عملية إنتاج",
        `تم حذف تشغيل الإنتاج ${targetProd.id} وحفظه في المحذوفات`,
        targetProd.totalBatchCost || 0,
        true
      );

      setFinishedGoods(reverted.nextFinished);
      setRawMaterials(reverted.nextRaw);
      setProductionLogs(nextProdLogs);
      setDeletedRecords(nextDeleted);
      setAuditLogs(nextAudit);

      await persistCloudState({
        finishedGoods: reverted.nextFinished,
        rawMaterials: reverted.nextRaw,
        productionLogs: nextProdLogs,
        deletedRecords: nextDeleted,
        auditLogs: nextAudit,
      });
      showToast("تم حذف عملية الإنتاج وعكس أثرها وحفظها في سجل المحذوفات.", "warning");
    } else if (kind === "treasury") {
      const targetTr = treasuriesList.find((t) => t.id === id);
      if (!targetTr) return;
      if (treasuriesList.length <= 1) {
        showToast("لا يمكن حذف الخزينة الوحيدة في النظام.", "error");
        return;
      }
      const nextList = treasuriesList.filter((t) => t.id !== id);
      const fallbackId = nextList[0]?.id || "";
      const nextAudit = appendAuditLog(
        "حذف خزينة",
        `تم حذف ${TREASURY_KIND_LABELS[targetTr.kind] || "خزينة"} (${targetTr.name}) بدون حركات مرتبطة`,
        Number(targetTr.balance || 0),
        true
      );
      setTreasuriesList(nextList);
      setAuditLogs(nextAudit);
      if (selectedTreasuryId === id) setSelectedTreasuryId(fallbackId);
      if (voucherForm.treasury === id) {
        setVoucherForm((prev) => ({ ...prev, treasury: fallbackId }));
      }
      if (editingTreasuryId === id) setEditingTreasuryId(null);
      await persistCloudState({ treasuriesList: nextList, auditLogs: nextAudit });
      showToast(`تم حذف (${targetTr.name}) بنجاح.`, "warning");
    } else if (kind === "party") {
      const { partyKind, partyName } = deleteConfirm;
      if (partyKind === "customer") {
        const nextCustomers = customers.filter((c) => c.id !== id);
        const nextAudit = appendAuditLog(
          "حذف عميل",
          `تم حذف العميل (${partyName || id}) لعدم وجود قيود مرتبطة به`,
          0,
          true
        );
        setCustomers(nextCustomers);
        setAuditLogs(nextAudit);
        await persistCloudState({ customers: nextCustomers, auditLogs: nextAudit });
      } else {
        const nextSuppliers = suppliers.filter((s) => s.id !== id);
        const nextAudit = appendAuditLog(
          "حذف مورد",
          `تم حذف المورد (${partyName || id}) لعدم وجود قيود مرتبطة به`,
          0,
          true
        );
        setSuppliers(nextSuppliers);
        setAuditLogs(nextAudit);
        await persistCloudState({ suppliers: nextSuppliers, auditLogs: nextAudit });
      }
      showToast("تم حذف الحساب لعدم وجود قيود مرتبطة به.");
    }
  };

  const handleRestoreDeletedRecord = async (delRecord) => {
    if (!delRecord || !delRecord.payload) return;

    if (delRecord.kind === "invoice") {
      const restoredInv = { ...delRecord.payload, status: "restored" };
      const applied = applyInvoiceImpact(restoredInv, {
        nextFinished: finishedGoods,
        nextRaw: rawMaterials,
        nextCustomers: customers,
        nextSuppliers: suppliers,
        nextTreasuriesList: treasuriesList,
      });
      const nextInvoices = [applied.finalInvoice, ...invoices];
      const nextDeleted = deletedRecords.filter((d) => d.delId !== delRecord.delId);
      const nextAudit = appendAuditLog(
        "استرجاع فاتورة محذوفة",
        `استرجاع الفاتورة ${restoredInv.id} وإعادة تطبيق أثرها على المخازن والحسابات`,
        restoredInv.total,
        true
      );

      setFinishedGoods(applied.nextFinished);
      setRawMaterials(applied.nextRaw);
      setCustomers(applied.nextCustomers);
      setSuppliers(applied.nextSuppliers);
      setTreasuriesList(applied.nextTreasuriesList);
      setInvoices(nextInvoices);
      setDeletedRecords(nextDeleted);
      setAuditLogs(nextAudit);

      await persistCloudState({
        finishedGoods: applied.nextFinished,
        rawMaterials: applied.nextRaw,
        customers: applied.nextCustomers,
        suppliers: applied.nextSuppliers,
        treasuriesList: applied.nextTreasuriesList,
        invoices: nextInvoices,
        deletedRecords: nextDeleted,
        auditLogs: nextAudit,
      });
      showToast("تم استرجاع الفاتورة وإعادة قيد أثرها بالكامل.");
    } else if (delRecord.kind === "voucher") {
      const restoredVch = { ...delRecord.payload, status: "restored" };
      const applied = applyVoucherImpact(restoredVch, {
        nextTreasuriesList: treasuriesList,
        nextCustomers: customers,
        nextSuppliers: suppliers,
      });
      const nextVouchers = [applied.finalVoucher, ...vouchers];
      const nextDeleted = deletedRecords.filter((d) => d.delId !== delRecord.delId);
      const nextAudit = appendAuditLog(
        "استرجاع سند محذوف",
        `استرجاع السند ${restoredVch.id} وإعادة أثره على الخزينة والحساب`,
        restoredVch.amount,
        true
      );

      setTreasuriesList(applied.nextTreasuriesList);
      setCustomers(applied.nextCustomers);
      setSuppliers(applied.nextSuppliers);
      setVouchers(nextVouchers);
      setDeletedRecords(nextDeleted);
      setAuditLogs(nextAudit);

      await persistCloudState({
        treasuriesList: applied.nextTreasuriesList,
        customers: applied.nextCustomers,
        suppliers: applied.nextSuppliers,
        vouchers: nextVouchers,
        deletedRecords: nextDeleted,
        auditLogs: nextAudit,
      });
      showToast("تم استرجاع السند وإعادة قيد أثره بالكامل.");
    } else if (delRecord.kind === "production") {
      const restoredProd = { ...delRecord.payload };
      const applied = applyProductionImpact(restoredProd, {
        nextFinished: finishedGoods,
        nextRaw: rawMaterials,
      });
      const nextProdLogs = [applied.finalLog, ...productionLogs];
      const nextDeleted = deletedRecords.filter((d) => d.delId !== delRecord.delId);
      const nextAudit = appendAuditLog(
        "استرجاع إنتاج محذوف",
        `استرجاع تشغيل الإنتاج ${restoredProd.id} وإعادة خصم الخامات وإضافة المنتج التام`,
        restoredProd.totalBatchCost || 0,
        true
      );

      setFinishedGoods(applied.nextFinished);
      setRawMaterials(applied.nextRaw);
      setProductionLogs(nextProdLogs);
      setDeletedRecords(nextDeleted);
      setAuditLogs(nextAudit);

      await persistCloudState({
        finishedGoods: applied.nextFinished,
        rawMaterials: applied.nextRaw,
        productionLogs: nextProdLogs,
        deletedRecords: nextDeleted,
        auditLogs: nextAudit,
      });
      showToast("تم استرجاع عملية الإنتاج وإعادة أثرها المخزني.");
    }
  };

  const handleSaveParty = async (e) => {
    e.preventDefault();
    if (!newPartyForm.name.trim()) return;
    const openingCust = Number(newPartyForm.openingCustomerBalance || 0);
    const openingSupp = Number(newPartyForm.openingSupplierBalance || 0);
    const effectiveKind = editingPartyId
      ? newPartyForm.kind
      : accountsViewMode === "suppliers"
      ? "supplier"
      : accountsViewMode === "joint"
      ? "joint"
      : "customer";
    const isCust =
      effectiveKind === "joint" ? true : effectiveKind === "customer" ? true : false;
    const isSupp =
      effectiveKind === "joint" ? true : effectiveKind === "supplier" ? true : false;

    if (!isCust && !isSupp) {
      showToast("يرجى تفعيل صفة عميل أو مورد أو كليهما.", "error");
      return;
    }

    if (editingPartyId) {
      if (newPartyForm.kind === "customer" || newPartyForm.kind === "joint") {
        const nextCustomers = customers.map((c) => {
          if (c.id !== editingPartyId) return c;
          const oldOpening = Number(c.openingCustomerBalance ?? c.openingBalance ?? 0);
          const diff = openingCust - oldOpening;
          return {
            ...c,
            name: newPartyForm.name.trim(),
            category: newPartyForm.category.trim(),
            phone: newPartyForm.phone.trim(),
            isCustomer: isCust,
            isSupplier: isSupp,
            openingBalance: openingCust,
            openingCustomerBalance: openingCust,
            balance: Number((Number(c.balance || 0) + diff).toFixed(2)),
          };
        });
        setCustomers(nextCustomers);
        await persistCloudState({ customers: nextCustomers });
      } else {
        const nextSuppliers = suppliers.map((s) => {
          if (s.id !== editingPartyId) return s;
          const oldOpening = Number(s.openingSupplierBalance ?? s.openingBalance ?? 0);
          const diff = openingSupp - oldOpening;
          return {
            ...s,
            name: newPartyForm.name.trim(),
            category: newPartyForm.category.trim(),
            phone: newPartyForm.phone.trim(),
            isCustomer: isCust,
            isSupplier: isSupp,
            openingBalance: openingSupp,
            openingSupplierBalance: openingSupp,
            balance: Number((Number(s.balance || 0) + diff).toFixed(2)),
          };
        });
        setSuppliers(nextSuppliers);
        await persistCloudState({ suppliers: nextSuppliers });
      }
      setEditingPartyId(null);
      setNewPartyForm({
        kind: "customer",
        isCustomer: true,
        isSupplier: false,
        name: "",
        category: "",
        phone: "",
        openingCustomerBalance: 0,
        openingSupplierBalance: 0,
      });
      showToast("تم تحديث بيانات الحساب بنجاح.");
      return;
    }

    const baseName = newPartyForm.name.trim();
    const baseCat = newPartyForm.category.trim();
    const basePhone = newPartyForm.phone.trim();
    let nextCustomers = [...customers];
    let nextSuppliers = [...suppliers];
    let firstCustId = statementCustomerId;
    let firstSuppId = statementSupplierId;

    if (isCust) {
      const custItem = {
        id: `c-${Date.now()}`,
        name: baseName,
        category: baseCat,
        phone: basePhone,
        isCustomer: true,
        isSupplier: isSupp,
        openingBalance: openingCust,
        openingCustomerBalance: openingCust,
        balance: openingCust,
        archived: false,
      };
      nextCustomers.push(custItem);
      firstCustId = custItem.id;
    }

    if (isSupp) {
      const suppItem = {
        id: `s-${Date.now() + 1}`,
        name: baseName,
        category: baseCat,
        phone: basePhone,
        isCustomer: isCust,
        isSupplier: true,
        openingBalance: openingSupp,
        openingSupplierBalance: openingSupp,
        balance: openingSupp,
        archived: false,
      };
      nextSuppliers.push(suppItem);
      firstSuppId = suppItem.id;
    }

    setCustomers(nextCustomers);
    setSuppliers(nextSuppliers);
    if (firstCustId) setStatementCustomerId(firstCustId);
    if (firstSuppId) setStatementSupplierId(firstSuppId);

    await persistCloudState({
      customers: nextCustomers,
      suppliers: nextSuppliers,
    });

    const resetKind =
      accountsViewMode === "suppliers"
        ? "supplier"
        : accountsViewMode === "joint"
        ? "joint"
        : "customer";
    setNewPartyForm({
      kind: resetKind,
      isCustomer: resetKind === "customer" || resetKind === "joint",
      isSupplier: resetKind === "supplier" || resetKind === "joint",
      name: "",
      category: "",
      phone: "",
      openingCustomerBalance: 0,
      openingSupplierBalance: 0,
    });
    showToast("تمت إضافة الحساب بنجاح.");
  };

  const handleExecuteNetting = async (e) => {
    e.preventDefault();
    const amt = Number(nettingForm.amount || 0);
    if (amt <= 0) {
      showToast("يرجى إدخال مبلغ مقاصة صحيح أكبر من صفر.", "error");
      return;
    }
    const targetJoint =
      jointAccounts.find((j) => j.key === nettingForm.partyId) || jointAccounts[0];
    if (!targetJoint) {
      showToast("لا يوجد حساب مشترك (عميل ومورد معاً) محدد.", "error");
      return;
    }

    const custId = targetJoint.customerObj?.id;
    const suppId = targetJoint.supplierObj?.id;
    const nextCustomers = customers.map((c) => {
      if (c.id !== custId) return c;
      const delta =
        nettingForm.direction === "customer_reduces_supplier" ? -amt : amt;
      return { ...c, balance: Number((Number(c.balance || 0) + delta).toFixed(2)) };
    });

    const nextSuppliers = suppliers.map((s) => {
      if (s.id !== suppId) return s;
      const delta =
        nettingForm.direction === "customer_reduces_supplier" ? -amt : amt;
      return { ...s, balance: Number((Number(s.balance || 0) + delta).toFixed(2)) };
    });

    const entry = {
      id: `NET-${Date.now().toString().slice(-6)}`,
      date: nettingForm.date || todayStr(),
      time: nowTimeStr(),
      partyKey: targetJoint.key,
      partyName: targetJoint.name,
      direction: nettingForm.direction,
      directionLabel:
        nettingForm.direction === "customer_reduces_supplier"
          ? "خصم من مديونية العميل مقابل مستحقات المورد"
          : "خصم من مستحقات المورد مقابل مديونية العميل",
      amount: amt,
      notes: nettingForm.notes.trim(),
      createdBy: currentUser?.name || "مستخدم",
    };

    const nextNetting = [entry, ...nettingEntries];
    const nextAudit = appendAuditLog(
      "تسوية / مقاصة حساب مشترك",
      `قيد مقاصة ${entry.id} للحساب المشترك (${targetJoint.name}) بمبلغ ${amt.toLocaleString()} ج.م — ${entry.directionLabel}`,
      amt,
      true
    );

    setCustomers(nextCustomers);
    setSuppliers(nextSuppliers);
    setNettingEntries(nextNetting);
    setAuditLogs(nextAudit);

    await persistCloudState({
      customers: nextCustomers,
      suppliers: nextSuppliers,
      nettingEntries: nextNetting,
      auditLogs: nextAudit,
    });

    setNettingForm((prev) => ({ ...prev, amount: "", notes: "" }));
    showToast("تم تسجيل قيد المقاصة وتحديث رصيد الذمم المدينة والدائنة.");
  };

  const handleStartEditParty = (kind, p) => {
    setEditingPartyId(p.id);
    setNewPartyForm({
      kind,
      isCustomer: kind === "customer" || kind === "joint" || Boolean(p.isCustomer),
      isSupplier: kind === "supplier" || kind === "joint" || Boolean(p.isSupplier),
      name: p.name || "",
      category: p.category || "",
      phone: p.phone || "",
      openingCustomerBalance:
        kind === "customer" || kind === "joint"
          ? Number(p.openingCustomerBalance ?? p.openingBalance ?? p.balance ?? 0)
          : 0,
      openingSupplierBalance:
        kind === "supplier"
          ? Number(p.openingSupplierBalance ?? p.openingBalance ?? p.balance ?? 0)
          : 0,
    });
    showToast(`جاري تعديل ${p.name}`);
  };

  const handleToggleArchiveParty = async (kind, partyId) => {
    if (kind === "customer") {
      const nextCustomers = customers.map((c) =>
        c.id === partyId ? { ...c, archived: !c.archived } : c
      );
      setCustomers(nextCustomers);
      await persistCloudState({ customers: nextCustomers });
    } else {
      const nextSuppliers = suppliers.map((s) =>
        s.id === partyId ? { ...s, archived: !s.archived } : s
      );
      setSuppliers(nextSuppliers);
      await persistCloudState({ suppliers: nextSuppliers });
    }
    showToast("تم تحديث حالة الأرشفة / الإيقاف للحساب.");
  };

  const handleConvertToJoint = async (sourceKind, party) => {
    const key = (party.name || "").trim().toLowerCase();
    if (!key) return;
    let nextCustomers = customers.map((c) => ({ ...c }));
    let nextSuppliers = suppliers.map((s) => ({ ...s }));

    if (sourceKind === "customer") {
      nextCustomers = nextCustomers.map((c) =>
        c.id === party.id ? { ...c, isCustomer: true, isSupplier: true } : c
      );
      const existingSuppIdx = nextSuppliers.findIndex(
        (s) => (s.name || "").trim().toLowerCase() === key
      );
      if (existingSuppIdx >= 0) {
        nextSuppliers[existingSuppIdx] = {
          ...nextSuppliers[existingSuppIdx],
          isCustomer: true,
          isSupplier: true,
        };
      } else {
        nextSuppliers.push({
          id: `s-${Date.now()}`,
          name: party.name,
          category: party.category || "",
          phone: party.phone || "",
          isCustomer: true,
          isSupplier: true,
          openingBalance: 0,
          openingSupplierBalance: 0,
          balance: 0,
          archived: Boolean(party.archived),
        });
      }
    } else {
      nextSuppliers = nextSuppliers.map((s) =>
        s.id === party.id ? { ...s, isCustomer: true, isSupplier: true } : s
      );
      const existingCustIdx = nextCustomers.findIndex(
        (c) => (c.name || "").trim().toLowerCase() === key
      );
      if (existingCustIdx >= 0) {
        nextCustomers[existingCustIdx] = {
          ...nextCustomers[existingCustIdx],
          isCustomer: true,
          isSupplier: true,
        };
      } else {
        nextCustomers.push({
          id: `c-${Date.now()}`,
          name: party.name,
          category: party.category || "",
          phone: party.phone || "",
          isCustomer: true,
          isSupplier: true,
          openingBalance: 0,
          openingCustomerBalance: 0,
          balance: 0,
          archived: Boolean(party.archived),
        });
      }
    }

    const nextAudit = appendAuditLog(
      "تحويل لحساب مشترك",
      `تم تحويل (${party.name}) إلى حساب مشترك (عميل + مورد)`,
      0,
      true
    );
    setCustomers(nextCustomers);
    setSuppliers(nextSuppliers);
    setAuditLogs(nextAudit);
    await persistCloudState({
      customers: nextCustomers,
      suppliers: nextSuppliers,
      auditLogs: nextAudit,
    });
    showToast(`تم تحويل (${party.name}) إلى حساب مشترك (عميل + مورد) بنجاح.`);
  };

  const handleDeleteParty = (kind, party) => {
    const hasInvoices = invoices.some((inv) => inv.partyId === party.id);
    const hasVouchers = vouchers.some((v) => v.partyId === party.id);
    if (hasInvoices || hasVouchers || Number(party.balance || 0) !== 0) {
      showToast(
        "لا يمكن حذف هذا الحساب نهائياً لوجود فواتير أو سندات أو رصيد عليه؛ استخدم زر (أرشفة / إيقاف) لسلامة القيود.",
        "error"
      );
      return;
    }
    setDeleteConfirm({
      kind: "party",
      partyKind: kind,
      id: party.id,
      partyName: party.name,
      label: `${kind === "customer" ? "العميل" : "المورد"}: ${party.name}`,
    });
  };

  const handleSaveUser = async (e) => {
    e.preventDefault();
    if (!userForm.name.trim() || !userForm.username.trim() || !userForm.password.trim()) {
      showToast("يرجى استكمال الاسم واسم المستخدم وكلمة المرور.", "error");
      return;
    }

    if (editingUserId) {
      const nextUsers = users.map((u) =>
        u.id === editingUserId
          ? {
              ...u,
              name: userForm.name.trim(),
              username: userForm.username.trim(),
              password: userForm.password,
              role: userForm.role.trim() || u.role,
              active: Boolean(userForm.active),
              permissions: userForm.permissions.length ? userForm.permissions : ["dashboard"],
            }
          : u
      );
      setUsers(nextUsers);
      if (currentUser?.id === editingUserId) {
        const updatedSelf = nextUsers.find((u) => u.id === editingUserId);
        if (updatedSelf) {
          setCurrentUser(updatedSelf);
          try {
            localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(updatedSelf));
          } catch {}
        }
      }
      await persistCloudState({ users: nextUsers });
      setEditingUserId(null);
      setUserForm({
        name: "",
        username: "",
        password: "",
        role: "مندوب مبيعات",
        active: true,
        permissions: ["dashboard", "sales", "accounts"],
      });
      showToast("تم تحديث بيانات وصلاحيات وكلمة مرور الموظف.");
      return;
    }

    const u = {
      id: `u-${Date.now()}`,
      name: userForm.name.trim(),
      username: userForm.username.trim(),
      password: userForm.password,
      role: userForm.role.trim() || "موظف",
      active: Boolean(userForm.active),
      permissions: userForm.permissions.length ? userForm.permissions : ["dashboard"],
    };
    const nextUsers = [...users, u];
    setUsers(nextUsers);
    await persistCloudState({ users: nextUsers });
    setUserForm({
      name: "",
      username: "",
      password: "",
      role: "مندوب مبيعات",
      active: true,
      permissions: ["dashboard", "sales", "accounts"],
    });
    showToast("تم إنشاء حساب الموظف وتحديد صلاحياته.");
  };

  const handleStartEditUser = (u) => {
    setEditingUserId(u.id);
    setUserForm({
      name: u.name,
      username: u.username,
      password: u.password,
      role: u.role,
      active: Boolean(u.active),
      permissions: Array.isArray(u.permissions) ? u.permissions : ["dashboard"],
    });
    showToast(`جاري تعديل حساب ${u.name}`);
  };

  const handleToggleUserActive = async (userId) => {
    if (userId === currentUser?.id) {
      showToast("لا يمكنك إيقاف حسابك الحالي أثناء تسجيل الدخول.", "error");
      return;
    }
    const nextUsers = users.map((u) => (u.id === userId ? { ...u, active: !u.active } : u));
    setUsers(nextUsers);
    await persistCloudState({ users: nextUsers });
    showToast("تم تحديث حالة تفعيل / إيقاف المستخدم.");
  };

  const handleDeleteUser = async (userId) => {
    if (userId === currentUser?.id || userId === "u-gm") {
      showToast("لا يمكن حذف الحساب الرئيسي أو الحساب المسجل به حالياً.", "error");
      return;
    }
    const nextUsers = users.filter((u) => u.id !== userId);
    setUsers(nextUsers);
    await persistCloudState({ users: nextUsers });
    showToast("تم حذف حساب المستخدم.");
  };

  const toggleUserPermission = async (userId, permId) => {
    const nextUsers = users.map((u) => {
      if (u.id !== userId) return u;
      const hasPerm = u.permissions.includes(permId);
      const updatedPerms = hasPerm
        ? u.permissions.filter((p) => p !== permId)
        : [...u.permissions, permId];
      return { ...u, permissions: updatedPerms };
    });
    setUsers(nextUsers);
    if (currentUser?.id === userId) {
      const updatedSelf = nextUsers.find((u) => u.id === userId);
      if (updatedSelf) {
        setCurrentUser(updatedSelf);
        try {
          localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(updatedSelf));
        } catch {}
      }
    }
    await persistCloudState({ users: nextUsers });
  };

  const buildPartyStatement = (partyType, partyId) => {
    const list = partyType === "customer" ? customers : suppliers;
    const party = list.find((p) => p.id === partyId) || list[0];
    if (!party) return { party: null, rows: [] };

    const entries = [];
    const openingBal = Number(party.openingBalance || 0);
    if (openingBal !== 0) {
      const isSupplierSide = partyType === "supplier";
      entries.push({
        id: "OPENING",
        rowType: "opening",
        date: "—",
        time: "00:00:00",
        description: "رصيد أول المدة",
        paymentChannel: "—",
        debit: isSupplierSide
          ? openingBal < 0
            ? Math.abs(openingBal)
            : 0
          : openingBal > 0
          ? openingBal
          : 0,
        credit: isSupplierSide
          ? openingBal > 0
            ? openingBal
            : 0
          : openingBal < 0
          ? Math.abs(openingBal)
          : 0,
        lineItems: [],
      });
    }

    const partyInvoices = invoices
      .filter((inv) => inv.partyType === partyType && inv.partyId === party.id && inv.status !== "deleted")
      .map((inv) => {
        const kindArabic =
          inv.kind === "sale"
            ? "فاتورة مبيعات"
            : inv.kind === "sale_return"
            ? "فاتورة مرتجع مبيعات"
            : inv.kind === "purchase"
            ? "فاتورة توريد خامات"
            : "فاتورة مرتجع توريد";

        const channelLabel =
          Number(inv.paidAmount || 0) > 0
            ? `${formatTreasuryLabel(inv.paymentMethod)} (مدفوع: ${Number(inv.paidAmount).toLocaleString()} ج.م)`
            : "آجل (بدون سداد نقدي)";

        const debit =
          partyType === "customer"
            ? inv.kind === "sale"
              ? Number(inv.total || 0)
              : 0
            : inv.kind === "purchase_return"
            ? Number(inv.total || 0)
            : 0;

        const credit =
          partyType === "customer"
            ? inv.kind === "sale_return"
              ? Number(inv.total || 0)
              : Number(inv.paidAmount || 0)
            : inv.kind === "purchase"
            ? Number(inv.total || 0)
            : Number(inv.paidAmount || 0);

        return {
          id: inv.id,
          rowType: "invoice",
          date: inv.date,
          time: inv.time || "00:00:00",
          description: `${kindArabic} رقم ${inv.id}${inv.driverName ? ` [السائق: ${inv.driverName}]` : ""}`,
          paymentChannel: channelLabel,
          debit,
          credit,
          lineItems: inv.items || [],
        };
      });

    const partyVouchers = vouchers
      .filter((v) => v.partyType === partyType && v.partyId === party.id)
      .map((v) => {
        const channelLabel = formatTreasuryLabel(v.treasury);
        const amt = Number(v.amount || 0);
        const isCustomerPayout = v.type === "customer_payout";
        const isSupplierReceipt = v.type === "supplier_receipt";
        const debit =
          partyType === "customer"
            ? isCustomerPayout
              ? amt
              : 0
            : isSupplierReceipt
            ? 0
            : amt;
        const credit =
          partyType === "customer"
            ? isCustomerPayout
              ? 0
              : amt
            : isSupplierReceipt
            ? amt
            : 0;
        return {
          id: v.id,
          rowType: "voucher",
          date: v.date,
          time: v.time || "00:00:00",
          description: `${getVoucherTypeLabel(v.type)} رقم ${v.id}${
            v.notes ? ` - ${v.notes}` : ""
          }`,
          paymentChannel: channelLabel,
          debit,
          credit,
          lineItems: [],
        };
      });

    const partyNettings = nettingEntries
      .filter((n) => (n.partyName || "").trim().toLowerCase() === (party.name || "").trim().toLowerCase())
      .map((n) => {
        const amt = Number(n.amount || 0);
        const isCustReduceSupp = n.direction === "customer_reduces_supplier";
        return {
          id: n.id,
          rowType: "netting",
          date: n.date,
          time: n.time || "00:00:00",
          description: `قيد مقاصة ${n.id}: ${n.directionLabel}${n.notes ? ` (${n.notes})` : ""}`,
          paymentChannel: "مقاصة حساب مشترك",
          debit:
            partyType === "customer"
              ? isCustReduceSupp
                ? 0
                : amt
              : isCustReduceSupp
              ? 0
              : amt,
          credit:
            partyType === "customer"
              ? isCustReduceSupp
                ? amt
                : 0
              : isCustReduceSupp
              ? amt
              : 0,
          lineItems: [],
        };
      });

    const combined = [...entries, ...partyInvoices, ...partyVouchers, ...partyNettings].sort((a, b) => {
      if (a.rowType === "opening") return -1;
      if (b.rowType === "opening") return 1;
      return `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`);
    });

    let running = 0;
    const flatRows = [];

    combined.forEach((r) => {
      running =
        partyType === "supplier"
          ? Number((running + r.credit - r.debit).toFixed(2))
          : Number((running + r.debit - r.credit).toFixed(2));
      flatRows.push({ ...r, balance: running });

      if (r.rowType === "invoice" && Array.isArray(r.lineItems) && r.lineItems.length > 0) {
        r.lineItems.forEach((it, idx) => {
          flatRows.push({
            id: `${r.id}-item-${idx}`,
            rowType: "invoice_item",
            parentInvoiceId: r.id,
            date: "",
            paymentChannel: "",
            description: `↳ صنف: ${it.name} | الكمية: ${it.qty} ${it.unit || ""} | السعر: ${Number(
              it.price || 0
            ).toLocaleString()} ج.م | الإجمالي: ${Number(it.total || 0).toLocaleString()} ج.م`,
            debit: null,
            credit: null,
            balance: null,
          });
        });
      }
    });

    return { party, rows: flatRows };
  };

  const getPartnerTxTypeLabel = (type) => {
    if (type === "deposit") return "إيداع / تمويل من الشريك";
    if (type === "withdrawal") return "مسحوبات الشريك";
    return "توزيع أرباح للشريك";
  };

  const handleSavePartner = async (e) => {
    e.preventDefault();
    const name = partnerForm.name.trim();
    if (!name) {
      showToast("يرجى إدخال اسم الشريك.", "error");
      return;
    }
    const sharePercent = Number(partnerForm.sharePercent || 0);
    const opening = Number(partnerForm.openingBalance || 0);

    if (editingPartnerId) {
      const target = partners.find((p) => p.id === editingPartnerId);
      if (!target) return;
      const oldOpening = Number(target.openingBalance || 0);
      const diff = Number((opening - oldOpening).toFixed(2));
      const nextBalance = Number((Number(target.balance || 0) + diff).toFixed(2));
      const nextPartners = partners.map((p) =>
        p.id === editingPartnerId
          ? {
              ...p,
              name,
              sharePercent,
              phone: partnerForm.phone.trim(),
              openingBalance: opening,
              balance: nextBalance,
              notes: partnerForm.notes.trim(),
            }
          : p
      );
      const nextAudit = appendAuditLog(
        "تعديل بيانات شريك",
        `تعديل الشريك (${name}) — نسبة المشاركة ${sharePercent}%`,
        opening,
        true
      );
      setPartners(nextPartners);
      setAuditLogs(nextAudit);
      await persistCloudState({ partners: nextPartners, auditLogs: nextAudit });
      setEditingPartnerId(null);
      setPartnerForm({ name: "", sharePercent: "", phone: "", openingBalance: 0, notes: "" });
      showToast("تم تحديث بيانات الشريك بنجاح.");
      return;
    }

    const newPartner = {
      id: `PRT-${Date.now().toString().slice(-6)}`,
      name,
      sharePercent,
      phone: partnerForm.phone.trim(),
      openingBalance: opening,
      balance: opening,
      notes: partnerForm.notes.trim(),
    };
    const nextPartners = [...partners, newPartner];
    const nextAudit = appendAuditLog(
      "إضافة شريك جديد",
      `إضافة الشريك (${name}) بنسبة ${sharePercent}% ورصيد أول مدة ${opening.toLocaleString()} ج.م`,
      opening,
      false
    );
    setPartners(nextPartners);
    setAuditLogs(nextAudit);
    if (!partnerTxForm.partnerId) {
      setPartnerTxForm((prev) => ({ ...prev, partnerId: newPartner.id }));
    }
    if (!statementPartnerId) setStatementPartnerId(newPartner.id);
    await persistCloudState({ partners: nextPartners, auditLogs: nextAudit });
    setPartnerForm({ name: "", sharePercent: "", phone: "", openingBalance: 0, notes: "" });
    showToast(`تمت إضافة الشريك (${name}) بنجاح.`);
  };

  const handleSavePartnerTransaction = async (e) => {
    e.preventDefault();
    const targetPartnerId = partnerTxForm.partnerId || partners[0]?.id || "";
    const partner = partners.find((p) => p.id === targetPartnerId);
    if (!partner) {
      showToast("يرجى إضافة شريك واختياره أولاً.", "error");
      return;
    }
    const amt = Number(partnerTxForm.amount || 0);
    if (amt <= 0) {
      showToast("يرجى إدخال مبلغ صحيح أكبر من صفر.", "error");
      return;
    }
    const isCashMovement = partnerTxForm.type === "deposit" || partnerTxForm.type === "withdrawal";
    const targetTrId = isCashMovement ? partnerTxForm.treasuryId || treasuriesList[0]?.id || "" : "";
    const targetTr = isCashMovement ? treasuriesList.find((t) => t.id === targetTrId) : null;
    if (isCashMovement && !targetTr) {
      showToast("يرجى اختيار الخزينة / البنك.", "error");
      return;
    }

    const previousBalance = Number(partner.balance || 0);
    const nextPartnerBalance =
      partnerTxForm.type === "withdrawal"
        ? Number((previousBalance - amt).toFixed(2))
        : Number((previousBalance + amt).toFixed(2));

    const nextPartners = partners.map((p) =>
      p.id === partner.id ? { ...p, balance: nextPartnerBalance } : p
    );

    const nextTreasuries = isCashMovement
      ? treasuriesList.map((t) => {
          if (t.id !== targetTr.id) return t;
          const delta = partnerTxForm.type === "deposit" ? amt : -amt;
          return { ...t, balance: Number((Number(t.balance || 0) + delta).toFixed(2)) };
        })
      : treasuriesList;

    const txRecord = {
      id: `PTX-${Date.now().toString().slice(-6)}`,
      partnerId: partner.id,
      partnerName: partner.name,
      type: partnerTxForm.type,
      amount: amt,
      previousBalance,
      newBalance: nextPartnerBalance,
      treasuryId: targetTr ? targetTr.id : "",
      treasuryName: targetTr ? formatTreasuryLabel(targetTr.id) : "بدون حركة خزينة",
      date: partnerTxForm.date || todayStr(),
      time: nowTimeStr(),
      notes: partnerTxForm.notes.trim(),
      createdBy: currentUser?.name || "مستخدم",
    };

    const nextPartnerTxs = [txRecord, ...partnerTransactions];
    const nextAudit = appendAuditLog(
      "حركة جاري شريك",
      `${getPartnerTxTypeLabel(txRecord.type)} للشريك (${partner.name}) مبلغ ${amt.toLocaleString()} ج.م${
        targetTr ? ` عبر ${txRecord.treasuryName}` : ""
      }`,
      amt,
      false
    );

    setPartners(nextPartners);
    setTreasuriesList(nextTreasuries);
    setPartnerTransactions(nextPartnerTxs);
    setAuditLogs(nextAudit);

    await persistCloudState({
      partners: nextPartners,
      treasuriesList: nextTreasuries,
      partnerTransactions: nextPartnerTxs,
      auditLogs: nextAudit,
    });

    setPartnerTxForm((prev) => ({ ...prev, amount: "", notes: "" }));
    showToast("تم تسجيل حركة جاري الشريك وتحديث الأرصدة بنجاح.");
  };

  const handleDeletePartnerTransaction = async (tx) => {
    if (!tx) return;
    const amt = Number(tx.amount || 0);
    const nextPartners = partners.map((p) => {
      if (p.id !== tx.partnerId) return p;
      const reverted =
        tx.type === "withdrawal"
          ? Number((Number(p.balance || 0) + amt).toFixed(2))
          : Number((Number(p.balance || 0) - amt).toFixed(2));
      return { ...p, balance: reverted };
    });

    const isCashMovement = (tx.type === "deposit" || tx.type === "withdrawal") && tx.treasuryId;
    const nextTreasuries = isCashMovement
      ? treasuriesList.map((t) => {
          if (t.id !== tx.treasuryId) return t;
          const delta = tx.type === "deposit" ? -amt : amt;
          return { ...t, balance: Number((Number(t.balance || 0) + delta).toFixed(2)) };
        })
      : treasuriesList;

    const nextPartnerTxs = partnerTransactions.filter((item) => item.id !== tx.id);
    const nextAudit = appendAuditLog(
      "حذف حركة جاري شريك",
      `تم حذف الحركة ${tx.id} (${tx.partnerName}) وعكس أثرها`,
      amt,
      true
    );

    setPartners(nextPartners);
    setTreasuriesList(nextTreasuries);
    setPartnerTransactions(nextPartnerTxs);
    setAuditLogs(nextAudit);

    await persistCloudState({
      partners: nextPartners,
      treasuriesList: nextTreasuries,
      partnerTransactions: nextPartnerTxs,
      auditLogs: nextAudit,
    });
    showToast("تم حذف حركة الشريك وعكس أثرها بنجاح.", "warning");
  };

  const buildPartnerStatement = (partnerId) => {
    const partner = partners.find((p) => p.id === partnerId) || partners[0];
    if (!partner) return { partner: null, rows: [] };
    const entries = [];
    const opening = Number(partner.openingBalance || 0);
    if (opening !== 0) {
      entries.push({
        id: "PRT-OPEN",
        date: "—",
        time: "00:00:00",
        description: "رصيد أول المدة للشريك",
        channel: "—",
        debit: opening < 0 ? Math.abs(opening) : 0,
        credit: opening > 0 ? opening : 0,
      });
    }
    partnerTransactions
      .filter((tx) => tx.partnerId === partner.id)
      .forEach((tx) => {
        const amt = Number(tx.amount || 0);
        const isWithdrawal = tx.type === "withdrawal";
        entries.push({
          id: tx.id,
          date: tx.date,
          time: tx.time || "00:00:00",
          description: `${getPartnerTxTypeLabel(tx.type)} (${tx.id})${tx.notes ? ` - ${tx.notes}` : ""}`,
          channel: tx.treasuryName || "بدون خزينة",
          debit: isWithdrawal ? amt : 0,
          credit: !isWithdrawal ? amt : 0,
        });
      });

    entries.sort((a, b) => {
      if (a.id === "PRT-OPEN") return -1;
      if (b.id === "PRT-OPEN") return 1;
      return `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`);
    });

    let running = 0;
    const rows = entries.map((it) => {
      running = Number((running + it.credit - it.debit).toFixed(2));
      return { ...it, balance: running };
    });

    return { partner, rows };
  };

  const buildTreasuryStatement = (trId, filterMode = "all", dateFrom = "", dateTo = "") => {
    const tr = treasuriesList.find((t) => t.id === trId) || treasuriesList[0];
    if (!tr) return { treasury: null, rows: [], periodLabel: "الكل", totalInflow: 0, totalOutflow: 0 };

    const items = [];
    const opening = Number(tr.openingBalance || 0);

    invoices
      .filter((inv) => inv.paymentMethod === tr.id && inv.status !== "deleted")
      .forEach((inv) => {
        const paid = Number(inv.paidAmount || 0);
        if (paid <= 0) return;
        const isIn = inv.kind === "sale" || inv.kind === "purchase_return";
        items.push({
          id: inv.id,
          date: inv.date,
          time: inv.time || "00:00:00",
          description: `فاتورة ${inv.id} (${inv.partyName})`,
          inflow: isIn ? paid : 0,
          outflow: !isIn ? paid : 0,
        });
      });

    vouchers
      .filter((v) => v.treasury === tr.id)
      .forEach((v) => {
        const amt = Number(v.amount || 0);
        const isIn = v.type === "receipt" || v.type === "supplier_receipt";
        items.push({
          id: v.id,
          date: v.date,
          time: v.time || "00:00:00",
          description: `${getVoucherTypeLabel(v.type)} ${v.id} - ${v.partyName} ${v.notes ? `(${v.notes})` : ""}`,
          inflow: isIn ? amt : 0,
          outflow: !isIn ? amt : 0,
        });
      });

    treasuryTransfers.forEach((tf) => {
      if (tf.fromId === tr.id) {
        items.push({
          id: `${tf.id}-OUT`,
          date: tf.date,
          time: tf.time || "00:00:00",
          description: `تحويل صادر إلى (${tf.toName}) ${tf.notes ? `- ${tf.notes}` : ""}`,
          inflow: 0,
          outflow: Number(tf.amount || 0),
        });
      }
      if (tf.toId === tr.id) {
        items.push({
          id: `${tf.id}-IN`,
          date: tf.date,
          time: tf.time || "00:00:00",
          description: `تحويل وارد من (${tf.fromName}) ${tf.notes ? `- ${tf.notes}` : ""}`,
          inflow: Number(tf.amount || 0),
          outflow: 0,
        });
      }
    });

    partnerTransactions
      .filter((tx) => tx.treasuryId === tr.id && (tx.type === "deposit" || tx.type === "withdrawal"))
      .forEach((tx) => {
        const amt = Number(tx.amount || 0);
        const isIn = tx.type === "deposit";
        items.push({
          id: tx.id,
          date: tx.date,
          time: tx.time || "00:00:00",
          description: `${getPartnerTxTypeLabel(tx.type)} — ${tx.partnerName} ${tx.notes ? `(${tx.notes})` : ""}`,
          inflow: isIn ? amt : 0,
          outflow: !isIn ? amt : 0,
        });
      });

    items.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));

    const effFrom =
      filterMode === "day" ? dateFrom : filterMode === "range" ? dateFrom : "";
    const effTo =
      filterMode === "day" ? dateFrom : filterMode === "range" ? dateTo : "";

    let openingForView = opening;
    const filteredItems = [];

    items.forEach((it) => {
      if (effFrom && it.date < effFrom) {
        openingForView = Number((openingForView + it.inflow - it.outflow).toFixed(2));
        return;
      }
      if (effTo && it.date > effTo) {
        return;
      }
      filteredItems.push(it);
    });

    const rows = [
      {
        id: "TR-OPEN",
        date: effFrom || "—",
        time: "00:00:00",
        description: effFrom ? `رصيد ما قبل الفترة (قبل ${effFrom})` : "رصيد أول المدة للخزينة",
        inflow: openingForView > 0 ? openingForView : 0,
        outflow: openingForView < 0 ? Math.abs(openingForView) : 0,
        balance: openingForView,
      },
    ];

    let running = openingForView;
    let totalInflow = 0;
    let totalOutflow = 0;
    filteredItems.forEach((it) => {
      totalInflow = Number((totalInflow + it.inflow).toFixed(2));
      totalOutflow = Number((totalOutflow + it.outflow).toFixed(2));
      running = Number((running + it.inflow - it.outflow).toFixed(2));
      rows.push({ ...it, balance: running });
    });

    const periodLabel =
      filterMode === "day" && effFrom
        ? `يوم ${effFrom}`
        : filterMode === "range" && (effFrom || effTo)
        ? `من ${effFrom || "البداية"} إلى ${effTo || "الآن"}`
        : "كل الحركات";

    return { treasury: tr, rows, periodLabel, totalInflow, totalOutflow, closingBalance: running };
  };

  const balanceSheetSummary = useMemo(() => {
    const semiValuation = allInventoryItems
      .filter((it) => it.itemType === "semi_finished")
      .reduce((sum, it) => sum + Number(it.stock || 0) * Number(it.unitCost ?? it.price ?? 0), 0);

    const rawOnlyVal = rawMaterials
      .filter((r) => (r.itemType || "raw") === "raw")
      .reduce((sum, r) => sum + Number(r.stock || 0) * Number(r.unitCost ?? r.price ?? 0), 0);
    const finishedOnlyVal = finishedGoods
      .filter((f) => (f.itemType || "finished") === "finished")
      .reduce((sum, f) => sum + Number(f.stock || 0) * Number(f.unitCost ?? f.price ?? 0), 0);

    const totalInventoryValuation = Number(
      (rawOnlyVal + semiValuation + finishedOnlyVal).toFixed(2)
    );

    const treasuriesCurrentTotal = Number(
      treasuriesList.reduce((sum, t) => sum + Number(t.balance || 0), 0).toFixed(2)
    );
    const openingCashBank = Number(balanceSheetConfig.openingCashBank || 0);
    const cashAndBankCurrent = Number((treasuriesCurrentTotal + openingCashBank).toFixed(2));

    const customersReceivables = Number(
      activeCustomers
        .filter((c) => Number(c.balance || 0) > 0)
        .reduce((sum, c) => sum + Number(c.balance || 0), 0)
        .toFixed(2)
    );
    const otherReceivables = Number(
      (
        Number(balanceSheetConfig.checksAndReceivablesOther || 0) +
        Number(balanceSheetConfig.employeeSupplierAdvancesOther || 0)
      ).toFixed(2)
    );

    const totalCurrentAssets = Number(
      (cashAndBankCurrent + customersReceivables + otherReceivables + totalInventoryValuation).toFixed(2)
    );

    const fixedAssetsCost = Number(balanceSheetConfig.fixedAssetsCost || 0);
    const accumulatedDepreciation = Number(balanceSheetConfig.accumulatedDepreciation || 0);
    const netFixedAssets = Number((fixedAssetsCost - accumulatedDepreciation).toFixed(2));

    const totalAssets = Number((totalCurrentAssets + netFixedAssets).toFixed(2));

    const suppliersPayables = Number(
      activeSuppliers
        .filter((s) => Number(s.balance || 0) > 0)
        .reduce((sum, s) => sum + Number(s.balance || 0), 0)
        .toFixed(2)
    );
    const loansAndAccrued = Number(balanceSheetConfig.loansAndAccruedLiabilities || 0);
    const totalLiabilities = Number((suppliersPayables + loansAndAccrued).toFixed(2));

    const paidInCapital = Number(balanceSheetConfig.paidInCapital || 0);
    const retainedEarnings = Number(balanceSheetConfig.retainedEarnings || 0);
    const ownerDrawings = Number(balanceSheetConfig.ownerDrawings || 0);

    const netSalesAll = invoices
      .filter((i) => i.status !== "deleted")
      .reduce(
        (sum, i) =>
          i.kind === "sale"
            ? sum + Number(i.total || 0)
            : i.kind === "sale_return"
            ? sum - Number(i.total || 0)
            : sum,
        0
      );
    const netPurchasesAll = invoices
      .filter((i) => i.status !== "deleted")
      .reduce(
        (sum, i) =>
          i.kind === "purchase"
            ? sum + Number(i.total || 0)
            : i.kind === "purchase_return"
            ? sum - Number(i.total || 0)
            : sum,
        0
      );
    const totalExpensesAll = vouchers
      .filter((v) => v.type === "expense")
      .reduce((sum, v) => sum + Number(v.amount || 0), 0);
    const operatingNetIncome = Number(
      (netSalesAll - netPurchasesAll - totalExpensesAll).toFixed(2)
    );

    const baseEquity = Number(
      (paidInCapital + retainedEarnings + operatingNetIncome - ownerDrawings).toFixed(2)
    );
    const balanceDifference = Number((totalAssets - (totalLiabilities + baseEquity)).toFixed(2));
    const totalLiabilitiesAndEquity = Number(
      (totalLiabilities + baseEquity + balanceDifference).toFixed(2)
    );

    return {
      rawOnlyVal: Number(rawOnlyVal.toFixed(2)),
      semiValuation: Number(semiValuation.toFixed(2)),
      finishedOnlyVal: Number(finishedOnlyVal.toFixed(2)),
      totalInventoryValuation,
      treasuriesCurrentTotal,
      openingCashBank,
      cashAndBankCurrent,
      customersReceivables,
      otherReceivables,
      totalCurrentAssets,
      fixedAssetsCost,
      accumulatedDepreciation,
      netFixedAssets,
      totalAssets,
      suppliersPayables,
      loansAndAccrued,
      totalLiabilities,
      paidInCapital,
      retainedEarnings,
      ownerDrawings,
      operatingNetIncome,
      baseEquity,
      balanceDifference,
      totalLiabilitiesAndEquity,
    };
  }, [
    rawMaterials,
    finishedGoods,
    allInventoryItems,
    treasuriesList,
    activeCustomers,
    activeSuppliers,
    invoices,
    vouchers,
    balanceSheetConfig,
  ]);

  if (!currentUser) {
    return (
      <AppErrorBoundary>
        <div
          dir="rtl"
          className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-emerald-950 flex items-center justify-center p-4"
        >
          <div className="max-w-md w-full bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="bg-emerald-700 text-white p-6 text-center">
              <div className="w-14 h-14 mx-auto mb-3 rounded-2xl bg-white/15 flex items-center justify-center">
                <Icon name="Milk" className="w-8 h-8 text-white" />
              </div>
              <h1 className="text-xl font-black">{FACTORY_INFO.name}</h1>
              <p className="text-xs text-emerald-100 mt-1">النظام المحاسبي المتكامل لإدارة المصنع والمخازن والحسابات</p>
            </div>

            <form onSubmit={handleLogin} className="p-6 space-y-4">
              {loginError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
                  {loginError}
                </div>
              )}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">اسم المستخدم</label>
                <input
                  type="text"
                  required
                  value={loginForm.username}
                  onChange={(e) => setLoginForm({ ...loginForm, username: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                  placeholder="أدخل اسم المستخدم"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">كلمة المرور</label>
                <input
                  type="password"
                  required
                  value={loginForm.password}
                  onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                  placeholder="أدخل كلمة المرور"
                />
              </div>
              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow transition"
              >
                دخول إلى النظام
              </button>
            </form>

            <div className="bg-slate-50 px-6 py-3 border-t border-slate-200 text-center text-[11px] text-slate-600 font-semibold">
              {FACTORY_INFO.copyright}
            </div>
          </div>
        </div>
      </AppErrorBoundary>
    );
  }

  const buildStockCard = (itemId) => {
    const item = allInventoryItems.find((it) => it.id === itemId) || allInventoryItems[0];
    if (!item) {
      return {
        item: null,
        openingStock: 0,
        producedQty: 0,
        consumedQty: 0,
        purchasedQty: 0,
        soldQty: 0,
        wasteQty: 0,
        otherAdjQty: 0,
        currentStock: 0,
        rows: [],
      };
    }

    const openingStock = Number(item.openingStock || 0);
    const movements = [];

    if (openingStock !== 0) {
      movements.push({
        id: "OPENING",
        rowType: "opening",
        date: "—",
        time: "00:00:00",
        label: "رصيد أول المدة",
        inQty: openingStock > 0 ? openingStock : 0,
        outQty: openingStock < 0 ? Math.abs(openingStock) : 0,
        notes: `المخزن: ${getWarehouseName(item.warehouse)}`,
      });
    }

    let producedQty = 0;
    let consumedQty = 0;
    let purchasedQty = 0;
    let soldQty = 0;
    let wasteQty = 0;
    let otherAdjQty = 0;

    productionLogs.forEach((log) => {
      if (log.finishedId === item.id) {
        const q = Number(log.producedQty || 0);
        if (q > 0) {
          producedQty += q;
          movements.push({
            id: log.id,
            rowType: "production_in",
            date: log.date || "",
            time: log.time || "00:00:00",
            label: `إنتاج تام (${log.id})`,
            inQty: q,
            outQty: 0,
            notes: `تكلفة الوحدة: ${Number(log.unitCost || 0).toLocaleString()} ج.م`,
          });
        }
      }
      (log.consumedMaterials || []).forEach((c) => {
        if (c.materialId === item.id) {
          const q = Number(c.qty || 0);
          if (q > 0) {
            consumedQty += q;
            movements.push({
              id: `${log.id}-cons-${c.materialId}`,
              rowType: "production_out",
              date: log.date || "",
              time: log.time || "00:00:00",
              label: `منصرف للإنتاج (${log.finishedName || log.id})`,
              inQty: 0,
              outQty: q,
              notes: `أمر إنتاج ${log.id}`,
            });
          }
        }
      });
    });

    invoices
      .filter((inv) => inv.status !== "deleted")
      .forEach((inv) => {
        (inv.items || []).forEach((it, idx) => {
          if (it.productId !== item.id) return;
          const q = Number(it.qty || 0);
          if (q <= 0) return;
          if (inv.kind === "purchase") {
            purchasedQty += q;
            movements.push({
              id: `${inv.id}-${idx}`,
              rowType: "purchase",
              date: inv.date || "",
              time: inv.time || "00:00:00",
              label: `مشتريات (${inv.id}) — ${inv.partyName}`,
              inQty: q,
              outQty: 0,
              notes: `السعر: ${Number(it.price || 0).toLocaleString()} ج.م`,
            });
          } else if (inv.kind === "purchase_return") {
            purchasedQty -= q;
            movements.push({
              id: `${inv.id}-${idx}`,
              rowType: "purchase_return",
              date: inv.date || "",
              time: inv.time || "00:00:00",
              label: `مرتجع مشتريات (${inv.id}) — ${inv.partyName}`,
              inQty: 0,
              outQty: q,
              notes: `السعر: ${Number(it.price || 0).toLocaleString()} ج.م`,
            });
          } else if (inv.kind === "sale") {
            soldQty += q;
            movements.push({
              id: `${inv.id}-${idx}`,
              rowType: "sale",
              date: inv.date || "",
              time: inv.time || "00:00:00",
              label: `مبيعات (${inv.id}) — ${inv.partyName}`,
              inQty: 0,
              outQty: q,
              notes: `السعر: ${Number(it.price || 0).toLocaleString()} ج.م`,
            });
          } else if (inv.kind === "sale_return") {
            soldQty -= q;
            movements.push({
              id: `${inv.id}-${idx}`,
              rowType: "sale_return",
              date: inv.date || "",
              time: inv.time || "00:00:00",
              label: `مرتجع مبيعات (${inv.id}) — ${inv.partyName}`,
              inQty: q,
              outQty: 0,
              notes: `السعر: ${Number(it.price || 0).toLocaleString()} ج.م`,
            });
          }
        });
      });

    stockAdjustments.forEach((adj) => {
      if (adj.itemId !== item.id) return;
      const diff = Number(adj.diff || 0);
      if (diff === 0) return;
      const reasonStr = (adj.reason || "").toLowerCase();
      const isWaste =
        adj.adjustmentType === "waste" ||
        (diff < 0 &&
          (reasonStr.includes("هالك") ||
            reasonStr.includes("تالف") ||
            reasonStr.includes("تلف") ||
            reasonStr.includes("عجز")));
      if (isWaste) {
        wasteQty += Math.abs(diff);
      } else {
        otherAdjQty += diff;
      }
      movements.push({
        id: adj.id,
        rowType: isWaste ? "waste" : "adjustment",
        date: adj.date || "",
        time: adj.time || "00:00:00",
        label: isWaste ? `هالك / تالف (${adj.id})` : `تسوية جردية (${adj.id})`,
        inQty: diff > 0 ? diff : 0,
        outQty: diff < 0 ? Math.abs(diff) : 0,
        notes: adj.reason || "",
      });
    });

    const filteredMovements = movements
      .filter((m) => {
        if (m.rowType === "opening") return true;
        if (stockCardDateFrom && m.date < stockCardDateFrom) return false;
        if (stockCardDateTo && m.date > stockCardDateTo) return false;
        return true;
      })
      .sort((a, b) => {
        if (a.rowType === "opening") return -1;
        if (b.rowType === "opening") return 1;
        return `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`);
      });

    let running = 0;
    const rows = filteredMovements.map((m) => {
      running = Number((running + Number(m.inQty || 0) - Number(m.outQty || 0)).toFixed(2));
      return { ...m, balance: running };
    });

    return {
      item,
      openingStock: Number(openingStock.toFixed(2)),
      producedQty: Number(producedQty.toFixed(2)),
      consumedQty: Number(consumedQty.toFixed(2)),
      purchasedQty: Number(purchasedQty.toFixed(2)),
      soldQty: Number(soldQty.toFixed(2)),
      wasteQty: Number(wasteQty.toFixed(2)),
      otherAdjQty: Number(otherAdjQty.toFixed(2)),
      currentStock: Number(Number(item.stock || 0).toFixed(2)),
      rows,
    };
  };

  const buildJointStatement = (jointKey) => {
    const joint = jointAccounts.find((j) => j.key === jointKey) || jointAccounts[0];
    if (!joint) {
      return {
        joint: null,
        customerBalance: 0,
        supplierBalance: 0,
        netBalance: 0,
        totalSales: 0,
        totalPurchases: 0,
        rows: [],
      };
    }

    const custObj = joint.customerObj;
    const suppObj = joint.supplierObj;
    const entries = [];

    const custOpen = Number(custObj?.openingBalance || 0);
    const suppOpen = Number(suppObj?.openingBalance || 0);
    if (custOpen !== 0) {
      entries.push({
        id: "OPEN-CUST",
        rowType: "opening",
        side: "customer",
        date: "—",
        time: "00:00:00",
        description: "رصيد أول المدة (كعميل)",
        paymentChannel: "افتتاحي عميل",
        debit: custOpen > 0 ? custOpen : 0,
        credit: custOpen < 0 ? Math.abs(custOpen) : 0,
        lineItems: [],
      });
    }
    if (suppOpen !== 0) {
      entries.push({
        id: "OPEN-SUPP",
        rowType: "opening",
        side: "supplier",
        date: "—",
        time: "00:00:01",
        description: "رصيد أول المدة (كمورد)",
        paymentChannel: "افتتاحي مورد",
        debit: suppOpen < 0 ? Math.abs(suppOpen) : 0,
        credit: suppOpen > 0 ? suppOpen : 0,
        lineItems: [],
      });
    }

    let totalSales = 0;
    let totalPurchases = 0;

    invoices
      .filter(
        (inv) =>
          inv.status !== "deleted" &&
          ((custObj && inv.partyType === "customer" && inv.partyId === custObj.id) ||
            (suppObj && inv.partyType === "supplier" && inv.partyId === suppObj.id))
      )
      .forEach((inv) => {
        const total = Number(inv.total || 0);
        const paid = Number(inv.paidAmount || 0);
        const channelLabel =
          paid > 0
            ? `${formatTreasuryLabel(inv.paymentMethod)} (مدفوع: ${paid.toLocaleString()} ج.م)`
            : "آجل (مرتبط تلقائياً)";

        if (inv.partyType === "customer") {
          if (inv.kind === "sale") {
            totalSales += total;
            entries.push({
              id: inv.id,
              rowType: "invoice",
              side: "customer",
              date: inv.date,
              time: inv.time || "00:00:00",
              description: `[عميل] فاتورة مبيعات رقم ${inv.id}${inv.driverName ? ` [${inv.driverName}]` : ""}`,
              paymentChannel: channelLabel,
              debit: total,
              credit: paid,
              lineItems: inv.items || [],
            });
          } else {
            totalSales -= total;
            entries.push({
              id: inv.id,
              rowType: "invoice",
              side: "customer",
              date: inv.date,
              time: inv.time || "00:00:00",
              description: `[عميل] مرتجع مبيعات رقم ${inv.id}`,
              paymentChannel: channelLabel,
              debit: paid,
              credit: total,
              lineItems: inv.items || [],
            });
          }
        } else {
          if (inv.kind === "purchase") {
            totalPurchases += total;
            entries.push({
              id: inv.id,
              rowType: "invoice",
              side: "supplier",
              date: inv.date,
              time: inv.time || "00:00:00",
              description: `[مورد] فاتورة مشتريات / توريد رقم ${inv.id} (خصم تلقائي من الحساب)`,
              paymentChannel: channelLabel,
              debit: paid,
              credit: total,
              lineItems: inv.items || [],
            });
          } else {
            totalPurchases -= total;
            entries.push({
              id: inv.id,
              rowType: "invoice",
              side: "supplier",
              date: inv.date,
              time: inv.time || "00:00:00",
              description: `[مورد] مرتجع مشتريات رقم ${inv.id}`,
              paymentChannel: channelLabel,
              debit: total,
              credit: paid,
              lineItems: inv.items || [],
            });
          }
        }
      });

    vouchers
      .filter(
        (v) =>
          (custObj && v.partyType === "customer" && v.partyId === custObj.id) ||
          (suppObj && v.partyType === "supplier" && v.partyId === suppObj.id)
      )
      .forEach((v) => {
        const amt = Number(v.amount || 0);
        const channelLabel = formatTreasuryLabel(v.treasury);
        let debit = 0;
        let credit = 0;
        let sideLabel = "";
        if (v.partyType === "customer") {
          sideLabel = "[عميل]";
          if (v.type === "customer_payout") debit = amt;
          else credit = amt;
        } else {
          sideLabel = "[مورد]";
          if (v.type === "supplier_receipt") credit = amt;
          else debit = amt;
        }
        entries.push({
          id: v.id,
          rowType: "voucher",
          side: v.partyType,
          date: v.date,
          time: v.time || "00:00:00",
          description: `${sideLabel} ${getVoucherTypeLabel(v.type)} رقم ${v.id}${v.notes ? ` - ${v.notes}` : ""}`,
          paymentChannel: channelLabel,
          debit,
          credit,
          lineItems: [],
        });
      });

    const sorted = entries.sort((a, b) => {
      if (a.rowType === "opening" && b.rowType !== "opening") return -1;
      if (b.rowType === "opening" && a.rowType !== "opening") return 1;
      return `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`);
    });

    let running = 0;
    const rows = [];
    sorted.forEach((r) => {
      running = Number((running + Number(r.debit || 0) - Number(r.credit || 0)).toFixed(2));
      rows.push({ ...r, balance: running });
      if (r.rowType === "invoice" && Array.isArray(r.lineItems) && r.lineItems.length > 0) {
        r.lineItems.forEach((it, idx) => {
          rows.push({
            id: `${r.id}-item-${idx}`,
            rowType: "invoice_item",
            side: r.side,
            date: "",
            paymentChannel: "",
            description: `↳ صنف: ${it.name} | الكمية: ${it.qty} ${it.unit || ""} | السعر: ${Number(it.price || 0).toLocaleString()} ج.م | الإجمالي: ${Number(it.total || 0).toLocaleString()} ج.م`,
            debit: 0,
            credit: 0,
            balance: running,
          });
        });
      }
    });

    const customerBalance = Number(custObj?.balance || 0);
    const supplierBalance = Number(suppObj?.balance || 0);
    const netBalance = Number((customerBalance - supplierBalance).toFixed(2));

    return {
      joint,
      customerBalance,
      supplierBalance,
      netBalance,
      totalSales: Number(totalSales.toFixed(2)),
      totalPurchases: Number(totalPurchases.toFixed(2)),
      rows,
    };
  };

  const currentInvoiceCatalog = getCatalogForKind(invoiceForm.kind);
  const filteredInvoiceCatalog = currentInvoiceCatalog.filter((p) => {
    const pq = invoiceProductSearch.trim().toLowerCase();
    if (!pq) return true;
    return (
      (p.name || "").toLowerCase().includes(pq) ||
      getWarehouseName(p.warehouse).toLowerCase().includes(pq)
    );
  });
  const currentInvoiceParties = getPartyListForKind(invoiceForm.kind);
  const selectedPartyObj =
    currentInvoiceParties.find((p) => p.id === invoiceForm.partyId) || currentInvoiceParties[0];
  const activeCatalogProduct =
    currentInvoiceCatalog.find((p) => p.id === invoiceForm.selectedProductId) ||
    filteredInvoiceCatalog[0] ||
    currentInvoiceCatalog[0];
  const currentIsSaleKind = invoiceForm.kind === "sale" || invoiceForm.kind === "sale_return";
  const currentSuggestedPrice = activeCatalogProduct
    ? getSuggestedPrice(
        selectedPartyObj?.id,
        activeCatalogProduct.id,
        currentIsSaleKind ? Number(activeCatalogProduct.price || 0) : Number(activeCatalogProduct.unitCost ?? activeCatalogProduct.price ?? 0),
        currentIsSaleKind
      )
    : 0;

  const invoiceSubtotal = Number(
    invoiceForm.items.reduce((s, item) => s + Number(item.total || 0), 0).toFixed(2)
  );
  const effectivePaid =
    invoiceForm.paymentMethod === "credit" ? 0 : Math.max(0, Number(invoiceForm.paidAmount || 0));
  const previewIsJoint = Boolean(
    selectedPartyObj &&
      jointAccounts.some(
        (j) =>
          (j.customerObj && j.customerObj.id === selectedPartyObj.id) ||
          (j.supplierObj && j.supplierObj.id === selectedPartyObj.id)
      )
  );
  const previewJointObj = previewIsJoint
    ? jointAccounts.find(
        (j) =>
          (j.customerObj && j.customerObj.id === selectedPartyObj.id) ||
          (j.supplierObj && j.supplierObj.id === selectedPartyObj.id)
      )
    : null;
  const previewPrevBalance = previewJointObj
    ? invoiceForm.kind === "sale" || invoiceForm.kind === "sale_return"
      ? Number((Number(previewJointObj.customerObj?.balance || 0) - Number(previewJointObj.supplierObj?.balance || 0)).toFixed(2))
      : Number((Number(previewJointObj.supplierObj?.balance || 0) - Number(previewJointObj.customerObj?.balance || 0)).toFixed(2))
    : Number(selectedPartyObj?.balance || 0);
  const previewNewBalance =
    invoiceForm.kind === "sale" || invoiceForm.kind === "purchase"
      ? Number((previewPrevBalance + (invoiceSubtotal - effectivePaid)).toFixed(2))
      : Number((previewPrevBalance - (invoiceSubtotal - effectivePaid)).toFixed(2));

  const filteredInvoicesHistory = invoices.filter((inv) => {
    const matchesTab =
      activeTab === "sales"
        ? inv.kind === "sale" || inv.kind === "sale_return"
        : inv.kind === "purchase" || inv.kind === "purchase_return";
    if (!matchesTab) return false;

    const qName = invoiceHistorySearchName.trim().toLowerCase();
    const matchesName =
      !qName ||
      (inv.partyName || "").toLowerCase().includes(qName) ||
      (inv.id || "").toLowerCase().includes(qName);

    const matchesDate = !invoiceHistorySearchDate || inv.date === invoiceHistorySearchDate;

    return matchesName && matchesDate;
  });

  const recent20DaysAuditLogs = pruneAuditLogsToLast20Days(auditLogs);
  const filteredAuditLogs = recent20DaysAuditLogs.filter((log) => {
    const matchDate = !auditFilterDate || log.date === auditFilterDate;
    const matchUser = auditFilterUser === "ALL" || log.userName === auditFilterUser;
    return matchDate && matchUser;
  });

  const voucher30DayCutoff = getVoucherListCutoffDateStr();
  const vouchersLast30Days = vouchers.filter(
    (v) => v && v.date && v.date >= voucher30DayCutoff
  );
  const displayedVouchers =
    voucherListFilterMode === "day"
      ? vouchersLast30Days.filter((v) => v.date === (voucherListFilterDate || todayStr()))
      : vouchersLast30Days;

  const customerStatementData = buildPartyStatement(
    "customer",
    statementCustomerId || customers[0]?.id || ""
  );
  const supplierStatementData = buildPartyStatement(
    "supplier",
    statementSupplierId || suppliers[0]?.id || ""
  );
  const treasuryStatement = buildTreasuryStatement(
    selectedTreasuryId,
    treasuryFilterMode,
    treasuryDateFrom,
    treasuryDateTo
  );
  const partnerStatementData = buildPartnerStatement(
    statementPartnerId || partners[0]?.id || ""
  );
  const jointStatementData = buildJointStatement(
    statementJointKey || jointAccounts[0]?.key || ""
  );
  const stockCardData = buildStockCard(stockCardItemId || allInventoryItems[0]?.id || "");
  const selectedPartyJointInfo = selectedPartyObj
    ? jointAccounts.find(
        (j) =>
          (j.customerObj && j.customerObj.id === selectedPartyObj.id) ||
          (j.supplierObj && j.supplierObj.id === selectedPartyObj.id)
      ) || null
    : null;
  const dailyProductionReport = productionLogs.filter((l) => l.date === dailyReportDate);

  const filteredCustomersForDisplay = customers.filter((c) => {
    if (!showArchivedParties && c.archived) return false;
    return customerCategoryFilter === "ALL" || (c.category || "") === customerCategoryFilter;
  });

  const filteredSuppliersForDisplay = suppliers.filter((s) => {
    if (!showArchivedParties && s.archived) return false;
    return supplierCategoryFilter === "ALL" || (s.category || "") === supplierCategoryFilter;
  });

  const displayedInventoryList = allInventoryItems.filter((it) => {
    if (!showArchivedItems && it.archived) return false;
    return true;
  });

  const totalInventoryQty = Number(
    displayedInventoryList.reduce((sum, it) => sum + Number(it.stock || 0), 0).toFixed(2)
  );
  const totalInventoryValue = Number(
    displayedInventoryList
      .reduce((sum, it) => sum + Number(it.stock || 0) * Number(it.unitCost ?? it.price ?? 0), 0)
      .toFixed(2)
  );

  return (
    <AppErrorBoundary>
      <div dir="rtl" className="min-h-screen bg-slate-100 text-slate-900 flex flex-col">
        <style>{`
          @media print {
            @page {
              size: auto;
              margin: 5mm;
            }
            html, body {
              height: auto !important;
              min-height: 0 !important;
              margin: 0 !important;
              padding: 0 !important;
              overflow: visible !important;
              background: #ffffff !important;
            }
            .no-print {
              display: none !important;
            }
            .print-modal-wrapper {
              position: static !important;
              display: block !important;
              inset: auto !important;
              background: transparent !important;
              padding: 0 !important;
              margin: 0 !important;
              overflow: visible !important;
            }
            .print-modal-card {
              box-shadow: none !important;
              border: none !important;
              border-radius: 0 !important;
              max-width: 100% !important;
              width: 100% !important;
              padding: 0 !important;
              margin: 0 !important;
              background: #ffffff !important;
            }
            #print-area, #print-area * {
              visibility: visible !important;
              color: #000000 !important;
              border-color: #000000 !important;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }
            #print-area {
              position: static !important;
              width: 100% !important;
              page-break-inside: avoid !important;
              break-inside: avoid !important;
              page-break-after: avoid !important;
              break-after: avoid !important;
              background: #ffffff !important;
              margin: 0 auto !important;
              padding: 6px !important;
              box-shadow: none !important;
              border: none !important;
            }
            #print-area th {
              background-color: #e2e8f0 !important;
              color: #000000 !important;
              font-weight: 800 !important;
            }
            .no-print {
              display: none !important;
            }
          }
        `}</style>

        {toast && (
          <div className="fixed bottom-5 left-5 z-50 no-print">
            <div
              className={`px-4 py-3 rounded-2xl shadow-xl text-xs font-bold text-white flex items-center gap-2 ${
                toast.tone === "error"
                  ? "bg-red-600"
                  : toast.tone === "warning"
                  ? "bg-amber-600"
                  : "bg-emerald-700"
              }`}
            >
              <Icon name="Bell" className="w-4 h-4" />
              <span>{toSafeText(toast.message)}</span>
            </div>
          </div>
        )}

        <header className="bg-white border-b border-slate-200 px-4 lg:px-6 py-3 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-700 text-white flex items-center justify-center shadow-sm">
              <Icon name="Milk" className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-base lg:text-lg font-extrabold text-slate-900">{FACTORY_INFO.name}</h1>
              <p className="text-[11px] text-slate-500">
                {FACTORY_INFO.address} • مبيعات: {FACTORY_INFO.salesPhone} • توريد: {FACTORY_INFO.supplyPhone}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden sm:block text-left text-xs bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200">
              <div className="font-bold text-slate-800">{currentUser.name}</div>
              <div className="text-[11px] text-emerald-700 font-semibold">
                {currentUser.role} • {cloudUser ? "متصل بالسحابة" : "تشغيل محلي"}
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="px-3 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-bold flex items-center gap-1.5"
            >
              <Icon name="LogOut" className="w-4 h-4" />
              <span>خروج</span>
            </button>
          </div>
        </header>

        <div className="flex-1 max-w-[1440px] w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5 p-4 lg:p-6 no-print">
          <aside className="lg:col-span-3 xl:col-span-2 bg-white rounded-2xl border border-slate-200 p-3 h-fit shadow-sm no-print">
            <nav className="space-y-1">
              {allowedNavItems.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      if (item.id === "sales") {
                        setInvoiceForm((prev) => ({
                          ...prev,
                          kind: prev.kind === "purchase" || prev.kind === "purchase_return" ? "sale" : prev.kind,
                          partyId: activeCustomers[0]?.id || "",
                          paymentMethod: "credit",
                          items: [],
                          paidAmount: 0,
                        }));
                      } else if (item.id === "purchases") {
                        setInvoiceForm((prev) => ({
                          ...prev,
                          kind: prev.kind === "sale" || prev.kind === "sale_return" ? "purchase" : prev.kind,
                          partyId: activeSuppliers[0]?.id || "",
                          paymentMethod: "credit",
                          items: [],
                          paidAmount: 0,
                        }));
                      }
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold transition text-right ${
                      active
                        ? "bg-emerald-700 text-white shadow-sm"
                        : "text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <Icon name={item.icon} className="w-4 h-4 shrink-0" />
                    <span className="truncate flex-1">{item.label}</span>
                    {item.id === "treasury" && upcomingCheques.length > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-extrabold">
                        {upcomingCheques.length}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </aside>

          <main className="lg:col-span-9 xl:col-span-10 space-y-6">
            {activeTab === "dashboard" && (
              <div className="space-y-6">
                {upcomingCheques.length > 0 && (
                  <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-amber-900 font-extrabold text-sm">
                        <Icon name="BellRing" className="w-4 h-4 text-red-600" />
                        <span>تنبيه شيكات اقترب موعد استحقاقها ({upcomingCheques.length})</span>
                      </div>
                      <div className="text-xs text-amber-800 space-y-0.5">
                        {upcomingCheques.slice(0, 3).map((ch) => (
                          <div key={ch.id}>
                            شيك رقم <strong>{ch.chequeNumber}</strong> — {ch.customerName} — {Number(ch.amount || 0).toLocaleString()} ج.م —{" "}
                            <span className={ch.daysLeft < 0 ? "text-red-700 font-extrabold" : "font-bold"}>
                              {ch.daysLeft < 0
                                ? `متأخر منذ ${Math.abs(ch.daysLeft)} يوم`
                                : ch.daysLeft === 0
                                ? "يستحق اليوم!"
                                : `باقي ${ch.daysLeft} يوم (${ch.dueDate})`}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab("treasury")}
                      className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold"
                    >
                      عرض قائمة الشيكات
                    </button>
                  </div>
                )}
                <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-extrabold text-slate-900">الفترة الزمنية للإحصائيات والتقارير</h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {periodRange.label} — من {periodRange.startDate} إلى {periodRange.endDate}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {[
                      { id: "week", label: "أسبوع" },
                      { id: "month", label: "شهر" },
                      { id: "year", label: "سنة" },
                    ].map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setDashboardPeriod(p.id)}
                        className={`px-4 py-1.5 rounded-xl text-xs font-extrabold transition ${
                          dashboardPeriod === p.id
                            ? "bg-emerald-700 text-white shadow-sm"
                            : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                    <input
                      type="date"
                      value={dashboardRefDate}
                      onChange={(e) => setDashboardRefDate(e.target.value)}
                      className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-bold"
                    />
                  </div>
                </div>

                {isExecutiveManager && (
                  <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h2 className="text-base font-extrabold text-slate-900">
                        النسخ الاحتياطي وإدارة قاعدة البيانات (صلاحية المدير العام والمالي)
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        تصدير أو استيراد نسخة احتياطية كاملة لقاعدة البيانات
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={handleExportBackup}
                        className="px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold flex items-center gap-2"
                      >
                        <Icon name="Download" className="w-4 h-4" />
                        <span>أخذ نسخة احتياطية (JSON)</span>
                      </button>
                      <label className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold flex items-center gap-2 cursor-pointer">
                        <Icon name="Upload" className="w-4 h-4" />
                        <span>استيراد نسخة احتياطية</span>
                        <input
                          type="file"
                          accept="application/json,.json"
                          onChange={handleImportBackupFile}
                          className="hidden"
                        />
                      </label>

                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
                  <button
                    type="button"
                    onClick={() =>
                      setDashboardDrilldown((prev) => (prev === "sales" ? null : "sales"))
                    }
                    className={`text-right bg-white rounded-2xl border p-4 shadow-sm transition ${
                      dashboardDrilldown === "sales"
                        ? "border-emerald-600 ring-2 ring-emerald-500/20"
                        : "border-slate-200 hover:border-emerald-400"
                    }`}
                  >
                    <div className="text-xs text-slate-500 font-semibold">
                      صافي المبيعات ({periodRange.key === "week" ? "أسبوع" : periodRange.key === "year" ? "سنة" : "شهر"})
                    </div>
                    <div className="text-xl font-extrabold text-emerald-700 mt-1">
                      {periodNetSales.toLocaleString()} ج.م
                    </div>
                    <div className="text-[10px] text-emerald-700 font-bold mt-1">انقر لعرض التقرير التفصيلي</div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setDashboardDrilldown((prev) => (prev === "purchases" ? null : "purchases"))
                    }
                    className={`text-right bg-white rounded-2xl border p-4 shadow-sm transition ${
                      dashboardDrilldown === "purchases"
                        ? "border-blue-600 ring-2 ring-blue-500/20"
                        : "border-slate-200 hover:border-blue-400"
                    }`}
                  >
                    <div className="text-xs text-slate-500 font-semibold">صافي المشتريات / التوريد</div>
                    <div className="text-xl font-extrabold text-blue-700 mt-1">
                      {periodNetPurchases.toLocaleString()} ج.م
                    </div>
                    <div className="text-[10px] text-blue-700 font-bold mt-1">انقر لعرض فواتير الفترة</div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setDashboardDrilldown((prev) => (prev === "milk_supply" ? null : "milk_supply"))
                    }
                    className={`text-right bg-white rounded-2xl border p-4 shadow-sm transition ${
                      dashboardDrilldown === "milk_supply"
                        ? "border-cyan-600 ring-2 ring-cyan-500/20"
                        : "border-slate-200 hover:border-cyan-400"
                    }`}
                  >
                    <div className="text-xs text-slate-500 font-semibold">مصاريف توريد الألبان</div>
                    <div className="text-xl font-extrabold text-cyan-700 mt-1">
                      {periodMilkSupplyTotal.toLocaleString()} ج.م
                    </div>
                    <div className="text-[10px] text-cyan-700 font-bold mt-1">انقر لتفاصيل مصاريف التوريد</div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setDashboardDrilldown((prev) => (prev === "expenses" ? null : "expenses"))
                    }
                    className={`text-right bg-white rounded-2xl border p-4 shadow-sm transition ${
                      dashboardDrilldown === "expenses"
                        ? "border-red-600 ring-2 ring-red-500/20"
                        : "border-slate-200 hover:border-red-400"
                    }`}
                  >
                    <div className="text-xs text-slate-500 font-semibold">إجمالي المصروفات</div>
                    <div className="text-xl font-extrabold text-red-600 mt-1">
                      {periodTotalExpenses.toLocaleString()} ج.م
                    </div>
                    <div className="text-[10px] text-red-600 font-bold mt-1">انقر لكشف المصروفات</div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setDashboardDrilldown((prev) => (prev === "balances" ? null : "balances"))
                    }
                    className={`text-right bg-white rounded-2xl border p-4 shadow-sm transition ${
                      dashboardDrilldown === "balances"
                        ? "border-amber-600 ring-2 ring-amber-500/20"
                        : "border-slate-200 hover:border-amber-400"
                    }`}
                  >
                    <div className="text-xs text-slate-500 font-semibold">ذمم العملاء / الموردين</div>
                    <div className="text-sm font-extrabold text-amber-800 mt-1">
                      عملاء: {totalCustomersBalance.toLocaleString()}
                    </div>
                    <div className="text-xs font-extrabold text-slate-700">
                      موردون: {totalSuppliersBalance.toLocaleString()}
                    </div>
                  </button>
                </div>

                {dashboardDrilldown && (
                  <div className="bg-white rounded-2xl border border-emerald-200 p-5 shadow-sm space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                      <h3 className="text-sm font-extrabold text-slate-900">
                        {dashboardDrilldown === "sales" &&
                          `تقرير المبيعات والمرتجعات التفصيلي (${periodRange.startDate} إلى ${periodRange.endDate})`}
                        {dashboardDrilldown === "purchases" &&
                          `تقرير المشتريات والتوريد التفصيلي (${periodRange.startDate} إلى ${periodRange.endDate})`}
                        {dashboardDrilldown === "milk_supply" &&
                          `تفاصيل مصروفات توريد الألبان (${periodRange.startDate} إلى ${periodRange.endDate})`}
                        {dashboardDrilldown === "expenses" &&
                          `تقرير كافة المصروفات المسجلة (${periodRange.startDate} إلى ${periodRange.endDate})`}
                        {dashboardDrilldown === "balances" &&
                          "تقرير أرصدة العملاء والموردين الحالية"}
                      </h3>
                      <button
                        type="button"
                        onClick={() => setDashboardDrilldown(null)}
                        className="px-3 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold"
                      >
                        إغلاق التقرير
                      </button>
                    </div>

                    {(dashboardDrilldown === "sales" || dashboardDrilldown === "purchases") && (
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs text-right">
                          <thead className="bg-slate-100 font-bold">
                            <tr>
                              <th className="p-2">رقم الفاتورة</th>
                              <th className="p-2">التاريخ</th>
                              <th className="p-2">النوع</th>
                              <th className="p-2">الطرف</th>
                              <th className="p-2">الإجمالي</th>
                              <th className="p-2">المدفوع</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {(dashboardDrilldown === "sales"
                              ? periodSalesInvoices
                              : periodPurchaseInvoices
                            ).map((inv) => (
                              <tr key={inv.id}>
                                <td className="p-2 font-bold">{inv.id}</td>
                                <td className="p-2">{inv.date}</td>
                                <td className="p-2">
                                  {inv.kind === "sale"
                                    ? "مبيعات"
                                    : inv.kind === "sale_return"
                                    ? "مرتجع مبيعات"
                                    : inv.kind === "purchase"
                                    ? "مشتريات"
                                    : "مرتجع مشتريات"}
                                </td>
                                <td className="p-2 font-semibold">{inv.partyName}</td>
                                <td className="p-2 font-extrabold">{Number(inv.total || 0).toLocaleString()} ج.م</td>
                                <td className="p-2 text-emerald-700 font-bold">
                                  {Number(inv.paidAmount || 0).toLocaleString()} ج.م
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {(dashboardDrilldown === "expenses" || dashboardDrilldown === "milk_supply") && (
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs text-right">
                          <thead className="bg-slate-100 font-bold">
                            <tr>
                              <th className="p-2">رقم السند</th>
                              <th className="p-2">التاريخ</th>
                              <th className="p-2">البند</th>
                              <th className="p-2">التصنيف</th>
                              <th className="p-2">البيان</th>
                              <th className="p-2">المبلغ</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {(dashboardDrilldown === "milk_supply"
                              ? periodMilkSupplyExpenses
                              : periodExpensesVouchers
                            ).map((v) => (
                              <tr key={v.id}>
                                <td className="p-2 font-bold">{v.id}</td>
                                <td className="p-2">{v.date}</td>
                                <td className="p-2 font-semibold">{v.partyName}</td>
                                <td className="p-2">{v.expenseType || "—"}</td>
                                <td className="p-2">{v.notes || "—"}</td>
                                <td className="p-2 font-extrabold text-red-600">
                                  {Number(v.amount || 0).toLocaleString()} ج.م
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {dashboardDrilldown === "balances" && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                        <div className="border border-slate-200 rounded-xl p-3">
                          <div className="font-extrabold text-blue-800 mb-2">أرصدة العملاء ({activeCustomers.length})</div>
                          {activeCustomers.map((c) => (
                            <div key={c.id} className="flex justify-between py-1 border-b border-slate-100">
                              <span>{c.name}</span>
                              <strong className="text-blue-700">{Number(c.balance || 0).toLocaleString()} ج.م</strong>
                            </div>
                          ))}
                        </div>
                        <div className="border border-slate-200 rounded-xl p-3">
                          <div className="font-extrabold text-amber-800 mb-2">أرصدة الموردين ({activeSuppliers.length})</div>
                          {activeSuppliers.map((s) => (
                            <div key={s.id} className="flex justify-between py-1 border-b border-slate-100">
                              <span>{s.name}</span>
                              <strong className="text-amber-700">{Number(s.balance || 0).toLocaleString()} ج.م</strong>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {treasuriesList.map((tr) => (
                    <div
                      key={tr.id}
                      className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between"
                    >
                      <div>
                        <div className="text-[11px] font-bold text-emerald-700">
                          {TREASURY_KIND_LABELS[tr.kind] || "خزينة"}
                        </div>
                        <div className="text-xs text-slate-700 font-extrabold">{tr.name}</div>
                        <div className="text-xl font-extrabold text-slate-900 mt-1">
                          {Number(tr.balance || 0).toLocaleString()} ج.م
                        </div>
                      </div>
                      <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                        <Icon name="Wallet" className="w-5 h-5" />
                      </div>
                    </div>
                  ))}
                </div>

                {lowStockItems.length > 0 && (
                  <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold">
                      تنبيه مخزون: يوجد ({lowStockItems.length}) صنف وصل إلى الحد الأدنى أو أقل.
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab("inventory")}
                      className="px-3 py-1.5 rounded-xl bg-amber-700 text-white font-bold"
                    >
                      مراجعة المخازن
                    </button>
                  </div>
                )}
              </div>
            )}

            {(activeTab === "sales" || activeTab === "purchases") && (
              <div className="space-y-6">
                <form
                  onSubmit={handleSaveInvoice}
                  className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                    <h2 className="text-base font-extrabold text-slate-900">
                      {invoiceForm.editingId
                        ? `تعديل الفاتورة رقم ${invoiceForm.editingId}`
                        : activeTab === "sales"
                        ? "إصدار فاتورة مبيعات / مرتجع عميل"
                        : "إصدار فاتورة توريد خامات / مرتجع مورد"}
                    </h2>

                    {invoiceForm.editingId && (
                      <button
                        type="button"
                        onClick={() =>
                          setInvoiceForm((prev) => ({
                            ...prev,
                            editingId: null,
                            driverName: "",
                            paymentMethod: "credit",
                            items: [],
                            paidAmount: 0,
                          }))
                        }
                        className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold hover:bg-slate-200"
                      >
                        إلغاء التعديل
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">نوع الفاتورة</label>
                      <select
                        value={invoiceForm.kind}
                        onChange={(e) => {
                          const nextKind = e.target.value;
                          const nextCatalog = getCatalogForKind(nextKind);
                          const nextParties = getPartyListForKind(nextKind);
                          setInvoiceForm((prev) => ({
                            ...prev,
                            kind: nextKind,
                            partyId: nextParties[0]?.id || "",
                            selectedProductId: nextCatalog[0]?.id || "",
                            paymentMethod: "credit",
                            items: [],
                            paidAmount: 0,
                          }));
                        }}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold"
                      >
                        {activeTab === "sales" ? (
                          <>
                            <option value="sale">فاتورة مبيعات (آجل / نقدي)</option>
                            <option value="sale_return">فاتورة مرتجع مبيعات من عميل</option>
                          </>
                        ) : (
                          <>
                            <option value="purchase">فاتورة توريد خامات من مورد</option>
                            <option value="purchase_return">فاتورة مرتجع توريد إلى مورد</option>
                          </>
                        )}
                      </select>
                    </div>

                    {activeTab === "sales" && (
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">تصنيف / نوع العميل</label>
                        <select
                          value={invoiceCustomerCategory}
                          onChange={(e) => {
                            const cat = e.target.value;
                            setInvoiceCustomerCategory(cat);
                            const filtered = activeCustomers.filter(
                              (c) => cat === "ALL" || (c.category || "") === cat
                            );
                            setInvoiceForm((prev) => ({ ...prev, partyId: filtered[0]?.id || "" }));
                          }}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold"
                        >
                          <option value="ALL">كل أنواع العملاء</option>
                          {customerCategories.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className={activeTab === "sales" ? "" : "lg:col-span-2"}>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        بحث بالاسم أو الهاتف ({activeTab === "sales" ? "العملاء فقط" : "الموردون فقط"})
                      </label>
                      <div className="relative flex items-center">
                        <input
                          type="text"
                          value={invoicePartySearch}
                          onChange={(e) => setInvoicePartySearch(e.target.value)}
                          placeholder="اكتب جزء من الاسم للبحث السريع..."
                          className="w-full px-3 py-2 pl-8 rounded-xl border border-slate-300 bg-white text-xs"
                        />
                        <Icon name="Search" className="w-4 h-4 text-slate-400 absolute left-2.5" />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        اختر {activeTab === "sales" ? "العميل" : "المورد"} ({currentInvoiceParties.length})
                      </label>
                      <select
                        value={selectedPartyObj?.id || ""}
                        onChange={(e) => setInvoiceForm({ ...invoiceForm, partyId: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-emerald-500 bg-white text-xs font-bold"
                      >
                        {currentInvoiceParties.length === 0 ? (
                          <option value="">لا توجد نتائج مطابقة</option>
                        ) : (
                          currentInvoiceParties.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                              {p.category ? ` [${p.category}]` : ""} (رصيد:{" "}
                              {Number(p.balance || 0).toLocaleString()} ج.م)
                            </option>
                          ))
                        )}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">تاريخ الفاتورة</label>
                      <input
                        type="date"
                        required
                        value={invoiceForm.date}
                        onChange={(e) => setInvoiceForm({ ...invoiceForm, date: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">اسم السائق (اختياري)</label>
                      <input
                        type="text"
                        value={invoiceForm.driverName}
                        onChange={(e) => setInvoiceForm({ ...invoiceForm, driverName: e.target.value })}
                        placeholder="أدخل اسم السائق عند الحاجة"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                      />
                    </div>

                    {activeTab === "sales" && (
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">تصفية المخزن (الافتراضي: الكل)</label>
                        <select
                          value={invoiceSalesStoreSource}
                          onChange={(e) => {
                            const srcStore = e.target.value;
                            setInvoiceSalesStoreSource(srcStore);
                            const activeAll = allInventoryItems.filter((it) => !it.archived);
                            const nextCat =
                              srcStore === "ALL"
                                ? activeAll
                                : activeAll.filter(
                                    (it) =>
                                      (it.warehouse || getDefaultWarehouseForType(it.itemType || "finished")) === srcStore
                                  );
                            setInvoiceForm((prev) => ({
                              ...prev,
                              selectedProductId: nextCat[0]?.id || "",
                            }));
                          }}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold"
                        >
                          <option value="ALL">جميع المخازن (كل المنتجات)</option>
                          {warehouses.map((w) => (
                            <option key={w.id} value={w.id}>
                              {w.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  <div className={`rounded-2xl p-4 border space-y-3 ${editingInvoiceItemIdx !== null ? "bg-blue-50/70 border-blue-300" : "bg-slate-50 border-slate-200"}`}>
                    {editingInvoiceItemIdx !== null && (
                      <div className="flex items-center justify-between text-xs font-bold text-blue-800">
                        <span>جاري تعديل الصنف رقم {editingInvoiceItemIdx + 1} في الفاتورة</span>
                        <button
                          type="button"
                          onClick={handleCancelEditInvoiceItem}
                          className="px-2.5 py-1 rounded-lg bg-white border border-blue-300 text-blue-700 hover:bg-blue-50"
                        >
                          إلغاء التعديل
                        </button>
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                      <div className="sm:col-span-3">
                        <label className="block text-xs font-bold text-slate-700 mb-1">كتابة / بحث باسم الصنف</label>
                        <input
                          type="text"
                          value={invoiceProductSearch}
                          onChange={(e) => {
                            const val = e.target.value;
                            setInvoiceProductSearch(val);
                            const ql = val.trim().toLowerCase();
                            if (ql) {
                              const match = currentInvoiceCatalog.find(
                                (p) =>
                                  (p.name || "").toLowerCase().includes(ql) ||
                                  getWarehouseName(p.warehouse).toLowerCase().includes(ql)
                              );
                              if (match) {
                                setInvoiceForm((prev) => ({
                                  ...prev,
                                  selectedProductId: match.id,
                                  customPrice: "",
                                }));
                              }
                            }
                          }}
                          placeholder="اكتب اسم الصنف..."
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold"
                        />
                      </div>

                      <div className="sm:col-span-3">
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          اختيار الصنف من جميع المخازن ({filteredInvoiceCatalog.length})
                        </label>
                        <select
                          value={invoiceForm.selectedProductId}
                          onChange={(e) =>
                            setInvoiceForm({ ...invoiceForm, selectedProductId: e.target.value, customPrice: "" })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold"
                        >
                          {filteredInvoiceCatalog.length === 0 ? (
                            <option value="">لا توجد أصناف مطابقة</option>
                          ) : (
                            filteredInvoiceCatalog.map((prod) => (
                              <option key={prod.id} value={prod.id}>
                                {prod.name} — [{getWarehouseName(prod.warehouse)}] — متاح: {prod.stock} {prod.unit}
                              </option>
                            ))
                          )}
                        </select>
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-xs font-bold text-slate-700 mb-1">الكمية</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          value={invoiceForm.qty}
                          onChange={(e) => setInvoiceForm({ ...invoiceForm, qty: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          السعر (مقترح: {currentSuggestedPrice})
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          value={invoiceForm.customPrice}
                          onChange={(e) => setInvoiceForm({ ...invoiceForm, customPrice: e.target.value })}
                          placeholder={`${currentSuggestedPrice}`}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <button
                          type="button"
                          onClick={handleAddItemToInvoice}
                          className={`w-full py-2 px-3 rounded-xl text-white text-xs font-bold ${
                            editingInvoiceItemIdx !== null
                              ? "bg-blue-700 hover:bg-blue-800"
                              : "bg-slate-900 hover:bg-slate-800"
                          }`}
                        >
                          {editingInvoiceItemIdx !== null ? "حفظ تعديل الصنف" : "+ إضافة صنف"}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-xs text-right">
                      <thead className="bg-slate-100 text-slate-700 font-bold">
                        <tr>
                          <th className="p-2.5">الصنف</th>
                          <th className="p-2.5">المخزن</th>
                          <th className="p-2.5">الكمية</th>
                          <th className="p-2.5">السعر</th>
                          <th className="p-2.5">الإجمالي</th>
                          <th className="p-2.5">تعديل / حذف</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {invoiceForm.items.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="p-4 text-center text-slate-400">
                              لم يتم إضافة أصناف بعد
                            </td>
                          </tr>
                        ) : (
                          invoiceForm.items.map((it, i) => (
                            <tr key={`${it.productId}-${i}`} className={editingInvoiceItemIdx === i ? "bg-blue-50" : ""}>
                              <td className="p-2.5 font-semibold">{it.name}</td>
                              <td className="p-2.5 text-slate-600">
                                {it.warehouse
                                  ? getWarehouseName(it.warehouse)
                                  : it.sourceStore === "raw"
                                  ? "مخزن الخامات"
                                  : "مخزن التام"}
                              </td>
                              <td className="p-2.5">{it.qty}</td>
                              <td className="p-2.5">
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  value={it.price}
                                  onChange={(e) => {
                                    const nextP = Math.max(0, Number(e.target.value || 0));
                                    setInvoiceForm((prev) => ({
                                      ...prev,
                                      items: prev.items.map((row, idx) =>
                                        idx === i
                                          ? { ...row, price: nextP, total: Number((Number(row.qty || 0) * nextP).toFixed(2)) }
                                          : row
                                      ),
                                    }));
                                  }}
                                  className="w-24 px-2 py-1 rounded-lg border border-slate-300 bg-white text-xs font-bold text-center"
                                />
                              </td>
                              <td className="p-2.5 font-bold text-emerald-700">
                                {Number(it.total).toLocaleString()} ج.م
                              </td>
                              <td className="p-2.5 flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleStartEditInvoiceItem(i, it)}
                                  className="text-blue-700 hover:underline font-bold"
                                >
                                  تعديل
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveItemFromInvoice(it.productId, it.sourceStore)}
                                  className="text-red-600 hover:underline font-bold"
                                >
                                  حذف
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4 bg-emerald-50/60 border border-emerald-200/70 rounded-2xl p-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">طريقة السداد / الخزينة</label>
                      <select
                        value={invoiceForm.paymentMethod}
                        onChange={(e) => {
                          const pm = e.target.value;
                          setInvoiceForm((prev) => ({
                            ...prev,
                            paymentMethod: pm,
                            paidAmount: pm === "credit" ? 0 : invoiceSubtotal,
                          }));
                        }}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold"
                      >
                        <option value="credit">آجل (على الحساب)</option>
                        {treasuriesList.map((tr) => (
                          <option key={tr.id} value={tr.id}>
                            {TREASURY_KIND_LABELS[tr.kind] || "خزينة"} — {tr.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        المدفوع / المحصل الآن (ج.م)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        disabled={invoiceForm.paymentMethod === "credit"}
                        value={invoiceForm.paidAmount}
                        onChange={(e) => setInvoiceForm({ ...invoiceForm, paidAmount: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs disabled:bg-slate-100 font-bold"
                      />
                    </div>

                    <div className="bg-white rounded-xl p-3 border border-slate-200">
                      <div className="text-[11px] text-slate-500">الرصيد السابق على الحساب</div>
                      <div className="text-sm font-extrabold text-slate-800 mt-0.5">
                        {previewPrevBalance.toLocaleString()} ج.م
                      </div>
                    </div>

                    <div className="bg-white rounded-xl p-3 border border-slate-200">
                      <div className="text-[11px] text-slate-500">إجمالي الفاتورة / الرصيد الجديد</div>
                      <div className="text-sm font-extrabold text-emerald-700 mt-0.5">
                        {invoiceSubtotal.toLocaleString()} ج.م • رصيد: {previewNewBalance.toLocaleString()} ج.م
                      </div>
                    </div>
                  </div>

                  {selectedPartyJointInfo && (() => {
                    const curCust = Number(selectedPartyJointInfo.customerObj?.balance || 0);
                    const curSupp = Number(selectedPartyJointInfo.supplierObj?.balance || 0);
                    const delta = invoiceSubtotal - effectivePaid;
                    const nextCust =
                      invoiceForm.kind === "sale"
                        ? curCust + delta
                        : invoiceForm.kind === "sale_return"
                        ? curCust - delta
                        : curCust;
                    const nextSupp =
                      invoiceForm.kind === "purchase"
                        ? curSupp + delta
                        : invoiceForm.kind === "purchase_return"
                        ? curSupp - delta
                        : curSupp;
                    const netAfter = Number((nextCust - nextSupp).toFixed(2));
                    return (
                      <div className="rounded-xl bg-indigo-50 border border-indigo-200 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-extrabold text-indigo-900">
                          حساب مشترك مرتبط تلقائياً (بدون مقاصة): {selectedPartyJointInfo.name}
                        </span>
                        <div className="flex flex-wrap items-center gap-3 font-bold">
                          <span className="text-blue-700">كعميل: {nextCust.toLocaleString()} ج.م</span>
                          <span className="text-amber-800">كمورد: {nextSupp.toLocaleString()} ج.م</span>
                          <span className={netAfter > 0 ? "text-red-700" : netAfter < 0 ? "text-emerald-700" : "text-slate-700"}>
                            الصافي بعد الفاتورة:{" "}
                            {netAfter > 0
                              ? `عليه ${netAfter.toLocaleString()} ج.م`
                              : netAfter < 0
                              ? `له ${Math.abs(netAfter).toLocaleString()} ج.م`
                              : "خالص (0 ج.م)"}
                          </span>
                        </div>
                      </div>
                    );
                  })()}

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="px-6 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold shadow"
                    >
                      {invoiceForm.editingId ? "حفظ التعديلات وطباعة الفاتورة" : "حفظ الفاتورة وطباعتها"}
                    </button>
                  </div>
                </form>

                {/* سجل الفواتير مع البحث بالاسم أو بالتاريخ */}
                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-sm font-extrabold text-slate-800">سجل الفواتير المسجلة</h3>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative flex items-center">
                        <input
                          type="text"
                          value={invoiceHistorySearchName}
                          onChange={(e) => setInvoiceHistorySearchName(e.target.value)}
                          placeholder="بحث بالاسم أو رقم الفاتورة..."
                          className="px-3 py-1.5 pl-8 rounded-xl border border-slate-300 text-xs"
                        />
                        <Icon name="Search" className="w-3.5 h-3.5 text-slate-400 absolute left-2.5" />
                      </div>
                      <input
                        type="date"
                        value={invoiceHistorySearchDate}
                        onChange={(e) => setInvoiceHistorySearchDate(e.target.value)}
                        className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-bold"
                      />
                      {(invoiceHistorySearchName || invoiceHistorySearchDate) && (
                        <button
                          type="button"
                          onClick={() => {
                            setInvoiceHistorySearchName("");
                            setInvoiceHistorySearchDate("");
                          }}
                          className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700"
                        >
                          مسح البحث
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-right">
                      <thead className="bg-slate-100 text-slate-700 font-bold">
                        <tr>
                          <th className="p-2.5">رقم الفاتورة</th>
                          <th className="p-2.5">التاريخ</th>
                          <th className="p-2.5">الطرف</th>
                          <th className="p-2.5">طريقة السداد</th>
                          <th className="p-2.5">الإجمالي</th>
                          <th className="p-2.5">المدفوع</th>
                          <th className="p-2.5">إجراءات</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredInvoicesHistory.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="p-4 text-center text-slate-400">
                              لا توجد فواتير مطابقة لمعايير البحث
                            </td>
                          </tr>
                        ) : (
                          filteredInvoicesHistory.map((inv) => (
                            <tr key={inv.id}>
                              <td className="p-2.5 font-bold">{inv.id}</td>
                              <td className="p-2.5">{inv.date}</td>
                              <td className="p-2.5 font-semibold">{inv.partyName}</td>
                              <td className="p-2.5">{formatTreasuryLabel(inv.paymentMethod)}</td>
                              <td className="p-2.5 font-extrabold text-slate-900">
                                {Number(inv.total || 0).toLocaleString()} ج.م
                              </td>
                              <td className="p-2.5 font-extrabold text-emerald-700">
                                {Number(inv.paidAmount || 0).toLocaleString()} ج.م
                              </td>
                              <td className="p-2.5 flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPrintModal({
                                      open: true,
                                      type: "invoice",
                                      paperSize: "a4",
                                      data: inv,
                                    })
                                  }
                                  className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold"
                                >
                                  A4
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPrintModal({
                                      open: true,
                                      type: "invoice",
                                      paperSize: "thermal80",
                                      data: inv,
                                    })
                                  }
                                  className="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold"
                                >
                                  80mm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleStartEditInvoice(inv)}
                                  className="px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold"
                                >
                                  تعديل
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeleteConfirm({
                                      kind: "invoice",
                                      id: inv.id,
                                      label: `الفاتورة رقم ${inv.id}`,
                                    })
                                  }
                                  className="px-2 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 font-bold"
                                >
                                  حذف
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {activeTab === "inventory" && (
              <div className="space-y-6">
                <div className="bg-white rounded-2xl border border-slate-200 p-3 shadow-sm flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setInventorySubTab("items")}
                    className={`px-4 py-2 rounded-xl text-xs font-extrabold ${
                      inventorySubTab === "items"
                        ? "bg-emerald-700 text-white"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    الأصناف والأرصدة ({displayedInventoryList.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setInventorySubTab("warehouses")}
                    className={`px-4 py-2 rounded-xl text-xs font-extrabold ${
                      inventorySubTab === "warehouses"
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    المخازن وإدارتها وأرصدتها ({warehouses.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!stockCardItemId && allInventoryItems[0]?.id) {
                        setStockCardItemId(allInventoryItems[0].id);
                      }
                      setInventorySubTab("stock_card");
                    }}
                    className={`px-4 py-2 rounded-xl text-xs font-extrabold ${
                      inventorySubTab === "stock_card"
                        ? "bg-indigo-700 text-white"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    كارتة صنف
                  </button>
                </div>

                {inventorySubTab === "warehouses" && (
                  <div className="space-y-5">
                    <form
                      onSubmit={handleSaveWarehouse}
                      className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
                    >
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">اسم المخزن</label>
                        <input
                          type="text"
                          required
                          value={newWarehouseForm.name}
                          onChange={(e) => setNewWarehouseForm({ ...newWarehouseForm, name: e.target.value })}
                          placeholder="مثال: مخزن التبريد رقم 2 / مخزن الفرع"
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">كود المخزن (اختياري)</label>
                        <input
                          type="text"
                          value={newWarehouseForm.code}
                          onChange={(e) => setNewWarehouseForm({ ...newWarehouseForm, code: e.target.value })}
                          placeholder="WH-05"
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">ملاحظات / موقع</label>
                        <input
                          type="text"
                          value={newWarehouseForm.notes}
                          onChange={(e) => setNewWarehouseForm({ ...newWarehouseForm, notes: e.target.value })}
                          placeholder="وصف أو موقع المخزن"
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          className="flex-1 py-2 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold"
                        >
                          {editingWarehouseId ? "حفظ تعديل المخزن" : "+ إضافة مخزن"}
                        </button>
                        {editingWarehouseId && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingWarehouseId(null);
                              setNewWarehouseForm({ name: "", code: "", notes: "" });
                            }}
                            className="py-2 px-3 rounded-xl bg-slate-100 text-xs font-bold"
                          >
                            إلغاء
                          </button>
                        )}
                      </div>
                    </form>

                    <div className="grid grid-cols-1 gap-4">
                      {warehouses.map((wh) => {
                        const whItems = allInventoryItems.filter(
                          (it) =>
                            !it.archived &&
                            (it.warehouse || getDefaultWarehouseForType(it.itemType || "finished")) === wh.id
                        );
                        const whTotalQty = Number(
                          whItems.reduce((s, it) => s + Number(it.stock || 0), 0).toFixed(2)
                        );
                        const whTotalVal = Number(
                          whItems
                            .reduce((s, it) => s + Number(it.stock || 0) * Number(it.unitCost ?? it.price ?? 0), 0)
                            .toFixed(2)
                        );
                        const isExpanded = expandedWarehouseId === "ALL" || expandedWarehouseId === wh.id;
                        return (
                          <div key={wh.id} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div>
                                <div className="flex items-center gap-2">
                                  <h3 className="text-sm font-extrabold text-slate-900">{wh.name}</h3>
                                  <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-mono">
                                    {wh.code}
                                  </span>
                                </div>
                                <p className="text-xs text-slate-500 mt-0.5">
                                  {wh.notes || "مخزن مسجل في النظام"} • الأصناف: <strong>{whItems.length}</strong> • إجمالي الكميات:{" "}
                                  <strong>{whTotalQty.toLocaleString()}</strong> • القيمة:{" "}
                                  <strong className="text-emerald-700">{whTotalVal.toLocaleString()} ج.م</strong>
                                </p>
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingWarehouseId(wh.id);
                                    setNewWarehouseForm({ name: wh.name, code: wh.code || "", notes: wh.notes || "" });
                                  }}
                                  className="px-3 py-1.5 rounded-xl bg-blue-50 text-blue-700 text-xs font-bold"
                                >
                                  تعديل
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setExpandedWarehouseId(isExpanded ? "" : wh.id)}
                                  className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold"
                                >
                                  {isExpanded ? "إخفاء الأصناف" : "عرض الأصناف"}
                                </button>
                              </div>
                            </div>

                            {isExpanded && (
                              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                                <table className="w-full text-xs text-right">
                                  <thead className="bg-slate-50 text-slate-700 font-bold">
                                    <tr>
                                      <th className="p-2">الصنف</th>
                                      <th className="p-2">التصنيف</th>
                                      <th className="p-2">الرصيد بالمخزن</th>
                                      <th className="p-2">تكلفة الوحدة</th>
                                      <th className="p-2">القيمة</th>
                                      <th className="p-2">إجراءات</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {whItems.length === 0 ? (
                                      <tr>
                                        <td colSpan={6} className="p-3 text-center text-slate-400">
                                          لا توجد أصناف داخل هذا المخزن حالياً
                                        </td>
                                      </tr>
                                    ) : (
                                      whItems.map((it) => {
                                        const c = Number(it.unitCost ?? it.price ?? 0);
                                        const q = Number(it.stock || 0);
                                        return (
                                          <tr key={it.id}>
                                            <td className="p-2 font-bold">{it.name}</td>
                                            <td className="p-2">{ITEM_TYPE_LABELS[it.itemType] || "صنف"}</td>
                                            <td className="p-2 font-extrabold text-slate-900">
                                              {q.toLocaleString()} {it.unit}
                                            </td>
                                            <td className="p-2">{c.toLocaleString()} ج.م</td>
                                            <td className="p-2 font-bold text-emerald-700">
                                              {Number((q * c).toFixed(2)).toLocaleString()} ج.م
                                            </td>
                                            <td className="p-2 flex items-center gap-1.5">
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  setStockCardItemId(it.id);
                                                  setInventorySubTab("stock_card");
                                                }}
                                                className="px-2 py-1 rounded-lg bg-indigo-50 text-indigo-700 font-bold"
                                              >
                                                كارتة صنف
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => handleOpenEditItemModal(it, it._store)}
                                                className="px-2 py-1 rounded-lg bg-blue-50 text-blue-700 font-bold"
                                              >
                                                تعديل
                                              </button>
                                            </td>
                                          </tr>
                                        );
                                      })
                                    )}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {inventorySubTab === "stock_card" && (
                  <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-5">
                    <div className="flex flex-wrap items-end justify-between gap-3">
                      <div className="flex flex-wrap items-end gap-3">
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">بحث باسم الصنف</label>
                          <input
                            type="text"
                            value={stockCardSearch}
                            onChange={(e) => {
                              const v = e.target.value;
                              setStockCardSearch(v);
                              const ql = v.trim().toLowerCase();
                              const found = allInventoryItems.find((it) => (it.name || "").toLowerCase().includes(ql));
                              if (found) setStockCardItemId(found.id);
                            }}
                            placeholder="ابحث عن الصنف..."
                            className="px-3 py-2 rounded-xl border border-slate-300 text-xs min-w-[180px]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">اختر الصنف</label>
                          <select
                            value={stockCardData.item?.id || ""}
                            onChange={(e) => setStockCardItemId(e.target.value)}
                            className="px-3 py-2 rounded-xl border border-indigo-500 bg-white text-xs font-bold min-w-[240px]"
                          >
                            {allInventoryItems
                              .filter((it) => {
                                const q = stockCardSearch.trim().toLowerCase();
                                return !q || (it.name || "").toLowerCase().includes(q);
                              })
                              .map((it) => (
                                <option key={it.id} value={it.id}>
                                  {it.name} — [{getWarehouseName(it.warehouse)}]
                                </option>
                              ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">من تاريخ</label>
                          <input
                            type="date"
                            value={stockCardDateFrom}
                            onChange={(e) => setStockCardDateFrom(e.target.value)}
                            className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">إلى تاريخ</label>
                          <input
                            type="date"
                            value={stockCardDateTo}
                            onChange={(e) => setStockCardDateTo(e.target.value)}
                            className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          exportToExcelCSV(
                            `stock-card-${stockCardData.item?.name || "item"}`,
                            ["التاريخ", "البيان", "وارد", "منصرف", "الرصيد", "ملاحظات"],
                            stockCardData.rows.map((r) => [
                              r.date,
                              r.label,
                              r.inQty || 0,
                              r.outQty || 0,
                              r.balance,
                              r.notes || "",
                            ])
                          )
                        }
                        className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold"
                      >
                        تصدير Excel
                      </button>
                    </div>

                    {stockCardData.item ? (
                      <>
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                            <div className="text-[11px] text-slate-500 font-semibold">رصيد أول المدة</div>
                            <div className="text-lg font-extrabold text-slate-900 mt-1">
                              {stockCardData.openingStock.toLocaleString()} {stockCardData.item.unit}
                            </div>
                          </div>
                          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                            <div className="text-[11px] text-emerald-700 font-semibold">الكمية المنتجة</div>
                            <div className="text-lg font-extrabold text-emerald-800 mt-1">
                              {stockCardData.producedQty.toLocaleString()} {stockCardData.item.unit}
                            </div>
                          </div>
                          <div className="rounded-xl border border-blue-200 bg-blue-50 p-3">
                            <div className="text-[11px] text-blue-700 font-semibold">الكمية المشتراة</div>
                            <div className="text-lg font-extrabold text-blue-800 mt-1">
                              {stockCardData.purchasedQty.toLocaleString()} {stockCardData.item.unit}
                            </div>
                          </div>
                          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                            <div className="text-[11px] text-amber-800 font-semibold">الكمية المباعة</div>
                            <div className="text-lg font-extrabold text-amber-900 mt-1">
                              {stockCardData.soldQty.toLocaleString()} {stockCardData.item.unit}
                            </div>
                          </div>
                          <div className="rounded-xl border border-red-200 bg-red-50 p-3">
                            <div className="text-[11px] text-red-700 font-semibold">كمية الهالك</div>
                            <div className="text-lg font-extrabold text-red-800 mt-1">
                              {stockCardData.wasteQty.toLocaleString()} {stockCardData.item.unit}
                            </div>
                          </div>
                          <div className="rounded-xl border border-indigo-300 bg-indigo-50 p-3">
                            <div className="text-[11px] text-indigo-700 font-semibold">رصيد الصنف في المخزن</div>
                            <div className="text-lg font-extrabold text-indigo-900 mt-1">
                              {stockCardData.currentStock.toLocaleString()} {stockCardData.item.unit}
                            </div>
                            <div className="text-[10px] text-indigo-700 mt-0.5">
                              {getWarehouseName(stockCardData.item.warehouse)}
                            </div>
                          </div>
                        </div>

                        <div className="overflow-x-auto border border-slate-200 rounded-xl">
                          <table className="w-full text-xs text-right">
                            <thead className="bg-slate-100 text-slate-700 font-bold">
                              <tr>
                                <th className="p-2.5">التاريخ</th>
                                <th className="p-2.5">البيان / الحركة</th>
                                <th className="p-2.5">وارد (+)</th>
                                <th className="p-2.5">منصرف (-)</th>
                                <th className="p-2.5">الرصيد</th>
                                <th className="p-2.5">ملاحظات</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {stockCardData.rows.length === 0 ? (
                                <tr>
                                  <td colSpan={6} className="p-4 text-center text-slate-400">
                                    لا توجد حركات مسجلة لهذا الصنف حتى الآن
                                  </td>
                                </tr>
                              ) : (
                                stockCardData.rows.map((r) => (
                                  <tr key={r.id} className={r.rowType === "waste" ? "bg-red-50/70" : ""}>
                                    <td className="p-2.5 whitespace-nowrap">{r.date}</td>
                                    <td className="p-2.5 font-bold">{r.label}</td>
                                    <td className="p-2.5 font-bold text-emerald-700">
                                      {r.inQty > 0 ? `+${r.inQty}` : "—"}
                                    </td>
                                    <td className="p-2.5 font-bold text-red-600">
                                      {r.outQty > 0 ? `-${r.outQty}` : "—"}
                                    </td>
                                    <td className="p-2.5 font-extrabold text-slate-900">{r.balance}</td>
                                    <td className="p-2.5 text-slate-600">{r.notes || "—"}</td>
                                  </tr>
                                ))
                              )}
                            </tbody>
                          </table>
                        </div>
                      </>
                    ) : (
                      <div className="text-center text-xs text-slate-400 py-8">
                        لا توجد أصناف مسجلة لعرض كارتة الصنف.
                      </div>
                    )}
                  </div>
                )}

                {inventorySubTab === "items" && (
                <>
                <form
                  onSubmit={handleAddInventoryProduct}
                  className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-8 gap-3 items-end"
                >
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">تصنيف الصنف</label>
                    <select
                      value={newProductForm.itemType}
                      onChange={(e) => {
                        const t = e.target.value;
                        const wh = getDefaultWarehouseForType(t);
                        const bucket = t === "raw" ? "raw" : "finished";
                        setNewProductForm({
                          ...newProductForm,
                          itemType: t,
                          warehouse: wh,
                          store: bucket,
                        });
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                    >
                      <option value="raw">خامة</option>
                      <option value="semi_finished">نصف مصنع</option>
                      <option value="finished">منتج نهائي</option>
                      <option value="commercial">تجاري (شراء وبيع بدون تصنيع)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">المخزن</label>
                    <select
                      value={newProductForm.warehouse}
                      onChange={(e) => {
                        const wh = e.target.value;
                        setNewProductForm({
                          ...newProductForm,
                          warehouse: wh,
                          store: wh === "raw_store" ? "raw" : "finished",
                        });
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                    >
                      {warehouses.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="lg:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 mb-1">اسم الصنف</label>
                    <input
                      type="text"
                      required
                      value={newProductForm.name}
                      onChange={(e) => setNewProductForm({ ...newProductForm, name: e.target.value })}
                      placeholder="مثال: لبن خام / قشطة / جبن أبيض / صنف تجاري"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                  </div>

                  <div className="lg:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 mb-1">وحدة القياس</label>
                    <div className="flex items-center gap-1.5">
                      <select
                        value={newProductForm.unit}
                        onChange={(e) => setNewProductForm({ ...newProductForm, unit: e.target.value })}
                        className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold"
                      >
                        {measurementUnits.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-center gap-1 mt-1.5">
                      <input
                        type="text"
                        value={newUnitInput}
                        onChange={(e) => setNewUnitInput(e.target.value)}
                        placeholder="وحدة جديدة..."
                        className="w-full px-2 py-1 rounded-lg border border-slate-300 text-[11px]"
                      />
                      <button
                        type="button"
                        onClick={handleAddMeasurementUnit}
                        className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-[11px] font-bold shrink-0"
                      >
                        + وحدة
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">رصيد أول المدة</label>
                    <input
                      type="number"
                      step="0.01"
                      value={newProductForm.openingStock}
                      onChange={(e) => setNewProductForm({ ...newProductForm, openingStock: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">التكلفة الافتتاحية</label>
                    <input
                      type="number"
                      step="0.01"
                      value={newProductForm.costPrice}
                      onChange={(e) => setNewProductForm({ ...newProductForm, costPrice: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-indigo-800 mb-1">سعر البيع المقترح</label>
                    <input
                      type="number"
                      step="0.01"
                      value={newProductForm.price}
                      onChange={(e) => setNewProductForm({ ...newProductForm, price: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-indigo-300 bg-indigo-50/40 text-xs font-bold"
                    />
                  </div>

                  <div>
                    <button
                      type="submit"
                      className="w-full py-2 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold"
                    >
                      + إضافة صنف
                    </button>
                  </div>
                </form>

                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-extrabold text-slate-800">
                        أرصدة وتقييم الأصناف (خامات + نصف مصنع + منتج نهائي)
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        إجمالي الكميات: <strong>{totalInventoryQty.toLocaleString()}</strong> • إجمالي قيمة المخزون:{" "}
                        <strong className="text-emerald-700">{totalInventoryValue.toLocaleString()} ج.م</strong>
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={showArchivedItems}
                          onChange={(e) => setShowArchivedItems(e.target.checked)}
                        />
                        <span>إظهار المؤرشفة</span>
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setPrintModal({
                            open: true,
                            type: "inventory_balances",
                            paperSize: "a4",
                            data: {
                              rows: displayedInventoryList,
                              totalQty: totalInventoryQty,
                              totalValue: totalInventoryValue,
                            },
                          })
                        }
                        className="px-3 py-1.5 rounded-xl bg-emerald-700 text-white text-xs font-bold"
                      >
                        طباعة أرصدة الأصناف
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          exportToExcelCSV(
                            `inventory-balances-${todayStr()}`,
                            ["الصنف", "التصنيف", "المخزن", "الوحدة", "الرصيد", "تكلفة الوحدة", "سعر البيع المقترح", "القيمة الإجمالية"],
                            displayedInventoryList.map((p) => {
                              const c = Number(p.unitCost ?? p.price ?? 0);
                              const sp = Number(p.price ?? c ?? 0);
                              const q = Number(p.stock || 0);
                              return [
                                p.name,
                                ITEM_TYPE_LABELS[p.itemType] || "صنف",
                                getWarehouseName(p.warehouse),
                                p.unit,
                                q,
                                c,
                                sp,
                                Number((q * c).toFixed(2)),
                              ];
                            })
                          )
                        }
                        className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold"
                      >
                        تصدير Excel
                      </button>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-right">
                      <thead className="bg-slate-100 text-slate-700 font-bold">
                        <tr>
                          <th className="p-2.5">الصنف</th>
                          <th className="p-2.5">التصنيف</th>
                          <th className="p-2.5">المخزن</th>
                          <th className="p-2.5">الرصيد الحالي</th>
                          <th className="p-2.5">تكلفة الوحدة</th>
                          <th className="p-2.5">سعر البيع المقترح</th>
                          <th className="p-2.5">القيمة الإجمالية</th>
                          <th className="p-2.5">الحد الأدنى</th>
                          <th className="p-2.5">إجراءات</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {displayedInventoryList.length === 0 ? (
                          <tr>
                            <td colSpan={9} className="p-4 text-center text-slate-400">
                              لا توجد أصناف مسجلة بعد
                            </td>
                          </tr>
                        ) : (
                          displayedInventoryList.map((p) => {
                            const unitC = Number(p.unitCost ?? p.price ?? 0);
                            const currentStock = Number(p.stock || 0);
                            const minStockVal = Number(p.minStock || 0);
                            const totalVal = Number((currentStock * unitC).toFixed(2));
                            const isLowStock = !p.archived && currentStock <= minStockVal;
                            return (
                              <tr
                                key={p.id}
                                className={
                                  isLowStock
                                    ? "bg-red-50/90 border-r-4 border-r-red-600"
                                    : p.archived
                                    ? "bg-slate-100/80 opacity-75"
                                    : ""
                                }
                              >
                                <td className="p-2.5 font-bold">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span>{p.name}</span>
                                    {isLowStock && (
                                      <span className="px-2 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-extrabold">
                                        حد أدنى
                                      </span>
                                    )}
                                    {p.archived && (
                                      <span className="text-[10px] text-amber-700">(مؤرشف)</span>
                                    )}
                                  </div>
                                </td>
                                <td className="p-2.5">
                                  <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-800 text-[10px] font-bold">
                                    {ITEM_TYPE_LABELS[p.itemType] || "صنف"}
                                  </span>
                                </td>
                                <td className="p-2.5 text-slate-600">{getWarehouseName(p.warehouse)}</td>
                                <td
                                  className={`p-2.5 font-extrabold ${
                                    isLowStock ? "text-red-700" : "text-slate-900"
                                  }`}
                                >
                                  {p.stock} {p.unit}
                                </td>
                                <td className="p-2.5 font-bold text-emerald-700">{unitC.toLocaleString()} ج.م</td>
                                <td className="p-2.5 font-bold text-indigo-700">{Number(p.price ?? unitC ?? 0).toLocaleString()} ج.م</td>
                                <td className="p-2.5 font-extrabold text-blue-700">{totalVal.toLocaleString()} ج.م</td>
                                <td className="p-2.5">
                                  <input
                                    type="number"
                                    min="0"
                                    value={p.minStock}
                                    onChange={(e) => handleUpdateMinStock(p._store, p.id, e.target.value)}
                                    className="w-20 px-2 py-1 rounded-lg border border-slate-300 text-xs font-bold"
                                  />
                                </td>
                                <td className="p-2.5 flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setStockCardItemId(p.id);
                                      setInventorySubTab("stock_card");
                                    }}
                                    className="px-2 py-1 rounded-lg bg-indigo-50 text-indigo-700 font-bold"
                                  >
                                    كارتة صنف
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEditItemModal(p, p._store)}
                                    className="px-2 py-1 rounded-lg bg-blue-50 text-blue-700 font-bold"
                                  >
                                    تعديل / تسوية
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleArchiveItem(p._store, p.id)}
                                    className="px-2 py-1 rounded-lg bg-amber-50 text-amber-800 font-bold"
                                  >
                                    {p.archived ? "إلغاء الأرشفة" : "أرشفة"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteInventoryItem(p._store, p)}
                                    className="px-2 py-1 rounded-lg bg-red-50 text-red-700 font-bold"
                                  >
                                    حذف
                                  </button>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
                  <h3 className="text-sm font-extrabold text-slate-800">سجل التسويات المخزنية وتعديلات الرصيد والتكلفة</h3>
                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-xs text-right">
                      <thead className="bg-slate-50 text-slate-700 font-bold">
                        <tr>
                          <th className="p-2">التاريخ</th>
                          <th className="p-2">الصنف</th>
                          <th className="p-2">المخزن</th>
                          <th className="p-2">الرصيد السابق</th>
                          <th className="p-2">الجديد</th>
                          <th className="p-2">الفرق</th>
                          <th className="p-2">تكلفة الوحدة</th>
                          <th className="p-2">السبب / البيان</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {stockAdjustments.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="p-3 text-center text-slate-400">
                              لا توجد تسويات مخزنية مسجلة بعد
                            </td>
                          </tr>
                        ) : (
                          stockAdjustments.map((adj) => (
                            <tr key={adj.id}>
                              <td className="p-2">{adj.date}</td>
                              <td className="p-2 font-bold">{adj.itemName}</td>
                              <td className="p-2">{adj.warehouse}</td>
                              <td className="p-2">{adj.oldStock}</td>
                              <td className="p-2 font-bold">{adj.newStock}</td>
                              <td
                                className={`p-2 font-extrabold ${
                                  Number(adj.diff) >= 0 ? "text-emerald-700" : "text-red-600"
                                }`}
                              >
                                {Number(adj.diff) > 0 ? `+${adj.diff}` : adj.diff}
                              </td>
                              <td className="p-2">{Number(adj.newCost || 0).toLocaleString()} ج.م</td>
                              <td className="p-2">{adj.reason}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
                </>
                )}
              </div>
            )}

            {activeTab === "production" && (
              <div className="space-y-6">
                <form
                  onSubmit={handleSaveProduction}
                  className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-base font-extrabold text-slate-900">
                        {editingProductionId
                          ? `تعديل أمر الإنتاج رقم ${editingProductionId}`
                          : "تسجيل أمر إنتاج وحساب التكلفة المحاسبية للمنتج"}
                      </h2>
                      <p className="text-xs text-slate-500">
                        تكلفة الوحدة = (الخامات ونصف المصنع والتعبئة + الأجور المباشرة + التكاليف الصناعية غير المباشرة) ÷ الكمية المنتجة
                      </p>
                    </div>
                    {editingProductionId && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingProductionId(null);
                          setProductionForm({
                            finishedId: "",
                            producedQty: 0,
                            directLaborCost: 0,
                            indirectOverheadCost: 0,
                            date: todayStr(),
                            consumptions: [],
                          });
                        }}
                        className="px-3 py-1 rounded-xl bg-slate-100 text-xs font-bold"
                      >
                        إلغاء التعديل
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">المنتج المنتَج (نهائي / نصف مصنع)</label>
                      <select
                        value={productionForm.finishedId}
                        onChange={(e) => setProductionForm({ ...productionForm, finishedId: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                      >
                        {producibleTargets.length === 0 ? (
                          <option value="">أضف منتجاً من شاشة المخازن أولاً</option>
                        ) : (
                          producibleTargets.map((fg) => (
                            <option key={fg.id} value={fg.id}>
                              {fg.name} [{ITEM_TYPE_LABELS[fg.itemType] || "منتج"}] (رصيد: {fg.stock})
                            </option>
                          ))
                        )}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">الكمية المنتجة الصالحة</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        value={productionForm.producedQty}
                        onChange={(e) => setProductionForm({ ...productionForm, producedQty: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        الأجور المباشرة للتشغيلة (ج.م)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={productionForm.directLaborCost}
                        onChange={(e) =>
                          setProductionForm({ ...productionForm, directLaborCost: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        تكاليف صناعية غير مباشرة محملة (ج.م)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={productionForm.indirectOverheadCost}
                        onChange={(e) =>
                          setProductionForm({ ...productionForm, indirectOverheadCost: e.target.value })
                        }
                        placeholder="كهرباء، تبريد، صيانة، إشراف..."
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">تاريخ الإنتاج</label>
                      <input
                        type="date"
                        value={productionForm.date}
                        onChange={(e) => setProductionForm({ ...productionForm, date: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                      />
                    </div>
                  </div>

                  <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800">
                        الخامات ومواد التعبئة والأصناف نصف المصنعة المكونة للتشغيلة
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setProductionForm((prev) => ({
                            ...prev,
                            consumptions: [
                              ...prev.consumptions,
                              { materialId: productionComponentOptions[0]?.id || "", qty: 0 },
                            ],
                          }))
                        }
                        className="px-3 py-1 rounded-lg bg-slate-900 text-white text-xs font-bold"
                      >
                        + إضافة خامة / نصف مصنع / عبوة
                      </button>
                    </div>

                    {productionForm.consumptions.map((c, idx) => (
                      <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                        <div className="sm:col-span-7">
                          <select
                            value={c.materialId}
                            onChange={(e) => {
                              const nextC = [...productionForm.consumptions];
                              nextC[idx] = { ...nextC[idx], materialId: e.target.value };
                              setProductionForm({ ...productionForm, consumptions: nextC });
                            }}
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                          >
                            {productionComponentOptions.map((rm) => (
                              <option key={rm.id} value={rm.id}>
                                [{ITEM_TYPE_LABELS[rm.itemType] || "خامة"}] {rm.name} (متاح: {rm.stock} {rm.unit} — تكلفة:{" "}
                                {Number(rm.unitCost ?? rm.price ?? 0)} ج.م)
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="sm:col-span-3">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={c.qty}
                            onChange={(e) => {
                              const nextC = [...productionForm.consumptions];
                              nextC[idx] = { ...nextC[idx], qty: e.target.value };
                              setProductionForm({ ...productionForm, consumptions: nextC });
                            }}
                            placeholder="الكمية المستهلكة"
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <button
                            type="button"
                            onClick={() => {
                              const nextC = productionForm.consumptions.filter((_, i) => i !== idx);
                              setProductionForm({ ...productionForm, consumptions: nextC });
                            }}
                            className="text-red-600 text-xs font-bold hover:underline"
                          >
                            إزالة
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 bg-emerald-50/70 border border-emerald-200 rounded-2xl p-3.5 text-xs">
                    <div>
                      <div className="text-slate-500">خامات ونصف مصنع وتعبئة</div>
                      <div className="font-extrabold text-slate-900 mt-0.5">
                        {productionCostPreview.materialsCost.toLocaleString()} ج.م
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">أجور مباشرة</div>
                      <div className="font-extrabold text-slate-900 mt-0.5">
                        {productionCostPreview.directLabor.toLocaleString()} ج.م
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">صناعية غير مباشرة</div>
                      <div className="font-extrabold text-slate-900 mt-0.5">
                        {productionCostPreview.indirectOverhead.toLocaleString()} ج.م
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">إجمالي تكلفة التشغيلة</div>
                      <div className="font-extrabold text-blue-700 mt-0.5">
                        {productionCostPreview.totalBatchCost.toLocaleString()} ج.م
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">تكلفة الوحدة المنتجة</div>
                      <div className="font-extrabold text-emerald-700 text-sm mt-0.5">
                        {productionCostPreview.unitCost.toLocaleString()} ج.م
                      </div>
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="px-6 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold"
                  >
                    {editingProductionId ? "حفظ تعديل الإنتاج والتكلفة" : "ترحيل الإنتاج واعتماد تكلفة الوحدة"}
                  </button>
                </form>

                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-extrabold text-slate-800">تقرير الإنتاج والتكلفة اليومي</h3>
                      <p className="text-xs text-slate-500">تفصيل تكلفة كل أمر إنتاج وتكلفة الوحدة الفعلية</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="date"
                        value={dailyReportDate}
                        onChange={(e) => setDailyReportDate(e.target.value)}
                        className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-bold"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setPrintModal({
                            open: true,
                            type: "daily_production",
                            paperSize: "a4",
                            data: { date: dailyReportDate, logs: dailyProductionReport },
                          })
                        }
                        className="px-3 py-1.5 rounded-xl bg-emerald-700 text-white text-xs font-bold"
                      >
                        طباعة التقرير
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          exportToExcelCSV(
                            `daily-production-cost-${dailyReportDate}`,
                            [
                              "رقم التشغيل",
                              "التاريخ",
                              "المنتج",
                              "الكمية المنتجة",
                              "تكلفة الخامات والمكونات",
                              "الأجور المباشرة",
                              "غير المباشرة",
                              "إجمالي التكلفة",
                              "تكلفة الوحدة",
                            ],
                            dailyProductionReport.map((l) => [
                              l.id,
                              l.date,
                              l.finishedName,
                              l.producedQty,
                              l.materialsCost ?? 0,
                              l.directLaborCost ?? 0,
                              l.indirectOverheadCost ?? 0,
                              l.totalBatchCost ?? 0,
                              l.unitCost ?? 0,
                            ])
                          )
                        }
                        className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold"
                      >
                        تصدير Excel
                      </button>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-right">
                      <thead className="bg-slate-100 text-slate-700 font-bold">
                        <tr>
                          <th className="p-2.5">رقم التشغيل</th>
                          <th className="p-2.5">المنتج</th>
                          <th className="p-2.5">الكمية</th>
                          <th className="p-2.5">خامات / مكونات</th>
                          <th className="p-2.5">أجور + غير مباشرة</th>
                          <th className="p-2.5">إجمالي التكلفة</th>
                          <th className="p-2.5">تكلفة الوحدة</th>
                          <th className="p-2.5">إجراءات</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {dailyProductionReport.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="p-4 text-center text-slate-400">
                              لا توجد عمليات إنتاج مسجلة في هذا التاريخ
                            </td>
                          </tr>
                        ) : (
                          dailyProductionReport.map((log) => (
                            <tr key={log.id}>
                              <td className="p-2.5 font-bold">{log.id}</td>
                              <td className="p-2.5 font-semibold">{log.finishedName}</td>
                              <td className="p-2.5 font-bold">{log.producedQty}</td>
                              <td className="p-2.5">{Number(log.materialsCost || 0).toLocaleString()} ج.م</td>
                              <td className="p-2.5">
                                {Number(
                                  Number(log.directLaborCost || 0) + Number(log.indirectOverheadCost || 0)
                                ).toLocaleString()}{" "}
                                ج.م
                              </td>
                              <td className="p-2.5 font-bold text-blue-700">
                                {Number(log.totalBatchCost || 0).toLocaleString()} ج.م
                              </td>
                              <td className="p-2.5 font-extrabold text-emerald-700">
                                {Number(log.unitCost || 0).toLocaleString()} ج.م
                              </td>
                              <td className="p-2.5 flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleStartEditProduction(log)}
                                  className="px-2 py-1 rounded-lg bg-blue-50 text-blue-700 font-bold"
                                >
                                  تعديل
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeleteConfirm({
                                      kind: "production",
                                      id: log.id,
                                      label: `تشغيل الإنتاج رقم ${log.id}`,
                                    })
                                  }
                                  className="px-2 py-1 rounded-lg bg-red-50 text-red-700 font-bold"
                                >
                                  حذف
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {activeTab === "treasury" && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {treasuriesList.map((tr) => (
                    <div
                      key={tr.id}
                      onClick={() => {
                        setSelectedTreasuryId(tr.id);
                        setShowTreasuryStatement(true);
                      }}
                      className={`bg-white rounded-2xl border p-4 cursor-pointer transition ${
                        selectedTreasuryId === tr.id && showTreasuryStatement
                          ? "border-emerald-600 ring-2 ring-emerald-500/20"
                          : "border-slate-200 hover:border-slate-300"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800">
                          {TREASURY_KIND_LABELS[tr.kind] || "خزينة"}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          أول المدة: {Number(tr.openingBalance || 0).toLocaleString()}
                        </span>
                      </div>
                      <div className="text-sm text-slate-800 font-extrabold mt-2">{tr.name}</div>
                      <div className="text-2xl font-extrabold text-emerald-700 mt-1">
                        {Number(tr.balance || 0).toLocaleString()} ج.م
                      </div>
                      <div className="flex items-center gap-1.5 mt-3 pt-2 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleStartEditTreasury(tr);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-[11px] font-bold"
                        >
                          تعديل / رصيد أول المدة
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRequestDeleteTreasury(tr);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 text-[11px] font-bold"
                        >
                          حذف
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {editingTreasuryId && (
                  <form
                    onSubmit={handleUpdateTreasury}
                    className="bg-amber-50 rounded-2xl border border-amber-300 p-4 shadow-sm grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
                  >
                    <div>
                      <label className="block text-xs font-bold text-amber-900 mb-1">نوع الخزينة / الحساب</label>
                      <select
                        value={editingTreasuryForm.kind}
                        onChange={(e) =>
                          setEditingTreasuryForm({ ...editingTreasuryForm, kind: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white text-xs font-semibold"
                      >
                        <option value="cash">خزينة نقدية</option>
                        <option value="bank">حساب بنك</option>
                        <option value="wallet">محفظة إلكترونية</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-amber-900 mb-1">مسمى الخزينة الجديد</label>
                      <input
                        type="text"
                        required
                        value={editingTreasuryForm.name}
                        onChange={(e) =>
                          setEditingTreasuryForm({ ...editingTreasuryForm, name: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white text-xs font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-amber-900 mb-1">رصيد أول المدة (ج.م)</label>
                      <input
                        type="number"
                        step="0.01"
                        value={editingTreasuryForm.openingBalance}
                        onChange={(e) =>
                          setEditingTreasuryForm({
                            ...editingTreasuryForm,
                            openingBalance: e.target.value,
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white text-xs font-bold"
                      />
                    </div>
                    <button
                      type="submit"
                      className="py-2 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold"
                    >
                      حفظ التعديل
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingTreasuryId(null)}
                      className="py-2 px-4 rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-bold"
                    >
                      إلغاء
                    </button>
                  </form>
                )}

                <form
                  onSubmit={handleAddTreasury}
                  className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
                >
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">نوع الخزينة / الحساب</label>
                    <select
                      value={newTreasuryForm.kind}
                      onChange={(e) => setNewTreasuryForm({ ...newTreasuryForm, kind: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                    >
                      <option value="cash">خزينة نقدية</option>
                      <option value="bank">حساب بنك</option>
                      <option value="wallet">محفظة إلكترونية</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">اسم الخزينة / البنك / المحفظة</label>
                    <input
                      type="text"
                      required
                      value={newTreasuryForm.name}
                      onChange={(e) => setNewTreasuryForm({ ...newTreasuryForm, name: e.target.value })}
                      placeholder="مثال: البنك الأهلي / فودافون كاش"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">رصيد أول المدة</label>
                    <input
                      type="number"
                      step="0.01"
                      value={newTreasuryForm.openingBalance}
                      onChange={(e) =>
                        setNewTreasuryForm({ ...newTreasuryForm, openingBalance: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                  </div>
                  <button
                    type="submit"
                    className="py-2 px-4 rounded-xl bg-slate-900 text-white text-xs font-bold"
                  >
                    + إضافة خزينة
                  </button>
                </form>

                <form
                  onSubmit={handleTreasuryTransfer}
                  className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3"
                >
                  <h3 className="text-sm font-extrabold text-slate-900">التحويل بين الخزائن والبنوك والمحافظ</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">من خزينة (المحوِّل)</label>
                      <select
                        value={transferForm.fromId}
                        onChange={(e) => setTransferForm({ ...transferForm, fromId: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                      >
                        {treasuriesList.map((tr) => (
                          <option key={tr.id} value={tr.id}>
                            {TREASURY_KIND_LABELS[tr.kind]} — {tr.name} ({Number(tr.balance).toLocaleString()})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">إلى خزينة (المستلِم)</label>
                      <select
                        value={transferForm.toId}
                        onChange={(e) => setTransferForm({ ...transferForm, toId: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                      >
                        {treasuriesList.map((tr) => (
                          <option key={tr.id} value={tr.id}>
                            {TREASURY_KIND_LABELS[tr.kind]} — {tr.name} ({Number(tr.balance).toLocaleString()})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">المبلغ المحوّل (ج.م)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        value={transferForm.amount}
                        onChange={(e) => setTransferForm({ ...transferForm, amount: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">تاريخ التحويل</label>
                      <input
                        type="date"
                        value={transferForm.date}
                        onChange={(e) => setTransferForm({ ...transferForm, date: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                      />
                    </div>
                    <div>
                      <button
                        type="submit"
                        className="w-full py-2 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-extrabold"
                      >
                        تنفيذ التحويل
                      </button>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={transferForm.notes}
                    onChange={(e) => setTransferForm({ ...transferForm, notes: e.target.value })}
                    placeholder="ملاحظات التحويل (اختياري)..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                  />
                </form>

                <form
                  onSubmit={handleSaveVoucher}
                  className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-extrabold text-slate-900">
                      {editingVoucherId
                        ? `تعديل السند رقم ${editingVoucherId}`
                        : "تسجيل سند تحصيل / صرف للعميل (سلفة) / سداد لمورد / قبض من مورد / مصروف"}
                    </h2>
                    {editingVoucherId && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingVoucherId(null);
                          setVoucherForm((prev) => ({ ...prev, amount: "", notes: "" }));
                        }}
                        className="px-3 py-1 rounded-xl bg-slate-100 text-xs font-bold"
                      >
                        إلغاء التعديل
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">نوع الحركة</label>
                      <select
                        value={voucherForm.type}
                        onChange={(e) => {
                          const nextType = e.target.value;
                          const firstActiveAcc = accountsTree.find((a) => a.active !== false);
                          const defaultParty =
                            nextType === "receipt" || nextType === "cheque_receipt" || nextType === "customer_payout"
                              ? activeCustomers[0]?.id || ""
                              : nextType === "payment" || nextType === "supplier_receipt"
                              ? activeSuppliers[0]?.id || ""
                              : firstActiveAcc?.id || "";
                          setVoucherPartySearch("");
                          setVoucherForm({ ...voucherForm, type: nextType, partyId: defaultParty });
                        }}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                      >
                        <option value="receipt">تحصيل من عميل</option>
                        <option value="cheque_receipt">تحصيل من عميل بشيك</option>
                        <option value="customer_payout">صرف نقدية / سحب للعميل (سلفة)</option>
                        <option value="payment">سداد لمورد</option>
                        <option value="supplier_receipt">قبض / استلام نقدية من مورد</option>
                        <option value="expense">مصروف (توريد ألبان / صناعي / بيعي / إداري)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        بحث سريع عن{" "}
                        {voucherForm.type === "receipt" || voucherForm.type === "cheque_receipt" || voucherForm.type === "customer_payout"
                          ? "العميل"
                          : voucherForm.type === "payment" || voucherForm.type === "supplier_receipt"
                          ? "المورد"
                          : "البند"}
                      </label>
                      <div className="relative flex items-center">
                        <input
                          type="text"
                          value={voucherPartySearch}
                          onChange={(e) => {
                            const q = e.target.value;
                            setVoucherPartySearch(q);
                            const ql = q.trim().toLowerCase();
                            if (voucherForm.type === "receipt" || voucherForm.type === "cheque_receipt" || voucherForm.type === "customer_payout") {
                              const found = activeCustomers.filter(
                                (c) =>
                                  (c.name || "").toLowerCase().includes(ql) ||
                                  (c.phone || "").toLowerCase().includes(ql)
                              );
                              if (found.length > 0 && !found.some((x) => x.id === voucherForm.partyId)) {
                                setVoucherForm((prev) => ({ ...prev, partyId: found[0].id }));
                              }
                            } else if (voucherForm.type === "payment" || voucherForm.type === "supplier_receipt") {
                              const found = activeSuppliers.filter(
                                (s) =>
                                  (s.name || "").toLowerCase().includes(ql) ||
                                  (s.phone || "").toLowerCase().includes(ql)
                              );
                              if (found.length > 0 && !found.some((x) => x.id === voucherForm.partyId)) {
                                setVoucherForm((prev) => ({ ...prev, partyId: found[0].id }));
                              }
                            }
                          }}
                          placeholder="اكتب الاسم أو الهاتف..."
                          className="w-full px-3 py-2 pl-8 rounded-xl border border-slate-300 text-xs"
                        />
                        <Icon name="Search" className="w-4 h-4 text-slate-400 absolute left-2.5" />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">الطرف / بند المصروف</label>
                      <select
                        value={voucherForm.partyId}
                        onChange={(e) => setVoucherForm({ ...voucherForm, partyId: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-emerald-500 bg-white text-xs font-semibold"
                      >
                        {(voucherForm.type === "receipt" || voucherForm.type === "cheque_receipt" || voucherForm.type === "customer_payout") &&
                          activeCustomers
                            .filter((c) => {
                              const q = voucherPartySearch.trim().toLowerCase();
                              if (!q) return true;
                              return (
                                (c.name || "").toLowerCase().includes(q) ||
                                (c.phone || "").toLowerCase().includes(q)
                              );
                            })
                            .map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name} (رصيد: {Number(c.balance || 0).toLocaleString()} ج.م)
                              </option>
                            ))}
                        {(voucherForm.type === "payment" || voucherForm.type === "supplier_receipt") &&
                          activeSuppliers
                            .filter((s) => {
                              const q = voucherPartySearch.trim().toLowerCase();
                              if (!q) return true;
                              return (
                                (s.name || "").toLowerCase().includes(q) ||
                                (s.phone || "").toLowerCase().includes(q)
                              );
                            })
                            .map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name} (رصيد: {Number(s.balance || 0).toLocaleString()} ج.م)
                              </option>
                            ))}
                        {voucherForm.type === "expense" &&
                          accountsTree
                            .filter((a) => {
                              if (a.active === false) return false;
                              const q = voucherPartySearch.trim().toLowerCase();
                              if (!q) return true;
                              return (
                                (a.name || "").toLowerCase().includes(q) ||
                                (a.type || "").toLowerCase().includes(q) ||
                                (a.id || "").toLowerCase().includes(q)
                              );
                            })
                            .map((a) => (
                              <option key={a.id} value={a.id}>
                                [{a.type}] {a.name}
                              </option>
                            ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">الخزينة / البنك</label>
                      <select
                        value={voucherForm.treasury}
                        onChange={(e) => {
                          setVoucherForm({ ...voucherForm, treasury: e.target.value });
                          setSelectedTreasuryId(e.target.value);
                        }}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                      >
                        {treasuriesList.map((tr) => (
                          <option key={tr.id} value={tr.id}>
                            {TREASURY_KIND_LABELS[tr.kind]} — {tr.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">المبلغ (ج.م)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        value={voucherForm.amount}
                        onChange={(e) => setVoucherForm({ ...voucherForm, amount: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">التاريخ</label>
                      <input
                        type="date"
                        value={voucherForm.date}
                        onChange={(e) => setVoucherForm({ ...voucherForm, date: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                      />
                    </div>
                  </div>

                  {voucherForm.type === "cheque_receipt" && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-xl bg-amber-50 border border-amber-200">
                      <div>
                        <label className="block text-xs font-bold text-amber-900 mb-1">رقم الشيك</label>
                        <input
                          type="text"
                          required
                          value={voucherForm.chequeNumber}
                          onChange={(e) => setVoucherForm({ ...voucherForm, chequeNumber: e.target.value })}
                          placeholder="مثال: 0045821"
                          className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white text-xs font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-amber-900 mb-1">اسم البنك المسحوب عليه</label>
                        <input
                          type="text"
                          required
                          value={voucherForm.bankName}
                          onChange={(e) => setVoucherForm({ ...voucherForm, bankName: e.target.value })}
                          placeholder="مثال: البنك الأهلي المصري"
                          className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white text-xs font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-amber-900 mb-1">تاريخ استحقاق الشيك</label>
                        <input
                          type="date"
                          required
                          value={voucherForm.chequeDueDate}
                          onChange={(e) => setVoucherForm({ ...voucherForm, chequeDueDate: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white text-xs font-bold"
                        />
                      </div>
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row gap-3">
                    <input
                      type="text"
                      value={voucherForm.notes}
                      onChange={(e) => setVoucherForm({ ...voucherForm, notes: e.target.value })}
                      placeholder="بيان الحركة أو تفاصيل توريد الألبان / النقل / التبريد..."
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                    <button
                      type="submit"
                      className="px-6 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold"
                    >
                      {editingVoucherId
                        ? "حفظ تعديل السند"
                        : voucherForm.type === "cheque_receipt"
                        ? "حفظ الشيك (تحت التحصيل)"
                        : "حفظ السند"}
                    </button>
                  </div>
                </form>

                {/* قائمة الشيكات ومواعيد الاستحقاق */}
                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                        <span>قائمة الشيكات ومواعيد الاستحقاق</span>
                        {upcomingCheques.length > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-700 text-[10px] font-extrabold">
                            {upcomingCheques.length} تنبيه قريب/متأخر
                          </span>
                        )}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        تحت التحصيل:{" "}
                        <strong>
                          {cheques.filter((c) => c.status === "pending").length} شيك
                        </strong>{" "}
                        بإجمالي{" "}
                        <strong className="text-amber-800">
                          {cheques
                            .filter((c) => c.status === "pending")
                            .reduce((s, c) => s + Number(c.amount || 0), 0)
                            .toLocaleString()}{" "}
                          ج.م
                        </strong>
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {[
                        { id: "ALL", label: "الكل" },
                        { id: "pending", label: "تحت التحصيل" },
                        { id: "collected", label: "تم التحصيل" },
                        { id: "endorsed", label: "مظهّر لمورد" },
                        { id: "bounced", label: "مرتجع" },
                      ].map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setChequeFilterStatus(tab.id)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold ${
                            chequeFilterStatus === tab.id
                              ? "bg-slate-900 text-white"
                              : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-xs text-right">
                      <thead className="bg-slate-100 text-slate-700 font-bold">
                        <tr>
                          <th className="p-2.5">رقم الشيك</th>
                          <th className="p-2.5">العميل</th>
                          <th className="p-2.5">البنك</th>
                          <th className="p-2.5">المبلغ</th>
                          <th className="p-2.5">تاريخ الاستحقاق</th>
                          <th className="p-2.5">التنبيه / المدة</th>
                          <th className="p-2.5">الحالة</th>
                          <th className="p-2.5">إجراءات</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {cheques.filter((c) => chequeFilterStatus === "ALL" || c.status === chequeFilterStatus).length === 0 ? (
                          <tr>
                            <td colSpan={8} className="p-4 text-center text-slate-400">
                              لا توجد شيكات مسجلة حالياً
                            </td>
                          </tr>
                        ) : (
                          cheques
                            .filter((c) => chequeFilterStatus === "ALL" || c.status === chequeFilterStatus)
                            .sort((a, b) => (a.dueDate || "").localeCompare(b.dueDate || ""))
                            .map((ch) => {
                              const daysLeft = getChequeDaysRemaining(ch.dueDate);
                              const isAlert = ch.status === "pending" && daysLeft !== null && daysLeft <= 3;
                              return (
                                <tr
                                  key={ch.id}
                                  className={
                                    isAlert
                                      ? "bg-red-50/70"
                                      : ch.status === "collected"
                                      ? "bg-emerald-50/40"
                                      : ""
                                  }
                                >
                                  <td className="p-2.5 font-extrabold">{ch.chequeNumber}</td>
                                  <td className="p-2.5 font-bold">{ch.customerName}</td>
                                  <td className="p-2.5">{ch.bankName}</td>
                                  <td className="p-2.5 font-extrabold text-slate-900">
                                    {Number(ch.amount || 0).toLocaleString()} ج.م
                                  </td>
                                  <td className="p-2.5 whitespace-nowrap">{ch.dueDate}</td>
                                  <td className="p-2.5 whitespace-nowrap font-bold">
                                    {ch.status === "pending" && daysLeft !== null ? (
                                      <span
                                        className={
                                          daysLeft < 0
                                            ? "text-red-700"
                                            : daysLeft === 0
                                            ? "text-amber-700"
                                            : daysLeft <= 3
                                            ? "text-amber-800"
                                            : "text-slate-600"
                                        }
                                      >
                                        {daysLeft < 0
                                          ? `متأخر (${Math.abs(daysLeft)} يوم)`
                                          : daysLeft === 0
                                          ? "يستحق اليوم!"
                                          : `باقي ${daysLeft} يوم`}
                                      </span>
                                    ) : (
                                      <span className="text-slate-400">—</span>
                                    )}
                                  </td>
                                  <td className="p-2.5">
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                        ch.status === "collected"
                                          ? "bg-emerald-100 text-emerald-800"
                                          : ch.status === "endorsed"
                                          ? "bg-indigo-100 text-indigo-800"
                                          : ch.status === "bounced"
                                          ? "bg-red-100 text-red-700"
                                          : "bg-amber-100 text-amber-800"
                                      }`}
                                    >
                                      {ch.status === "collected"
                                        ? "تم التحصيل"
                                        : ch.status === "endorsed"
                                        ? `مظهّر إلى: ${ch.endorsedToSupplierName || "مورد"}`
                                        : ch.status === "bounced"
                                        ? "مرتجع"
                                        : "تحت التحصيل"}
                                    </span>
                                  </td>
                                  <td className="p-2.5 flex flex-wrap items-center gap-1.5">
                                    {ch.status === "pending" && (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() => handleCollectCheque(ch)}
                                          className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                                        >
                                          تحصيل الشيك
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleOpenEndorseModal(ch)}
                                          className="px-2 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
                                        >
                                          تظهير لمورد
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleBounceCheque(ch)}
                                          className="px-2 py-1 rounded-lg bg-amber-100 text-amber-800 font-bold"
                                        >
                                          مرتجع
                                        </button>
                                      </>
                                    )}
                                    {ch.status !== "collected" && ch.status !== "endorsed" && (
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteCheque(ch)}
                                        className="px-2 py-1 rounded-lg bg-red-50 text-red-700 font-bold"
                                      >
                                        حذف
                                      </button>
                                    )}
                                  </td>
                                </tr>
                              );
                            })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setShowExpenseTreePanel((prev) => !prev)}
                      className={`px-4 py-2.5 rounded-xl text-xs font-extrabold flex items-center gap-2 transition ${
                        showExpenseTreePanel
                          ? "bg-slate-900 text-white"
                          : "bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100"
                      }`}
                    >
                      <Icon name="ListTree" className="w-4 h-4" />
                      <span>
                        {showExpenseTreePanel
                          ? "إخفاء دليل بنود المصروفات ومصاريف توريد الألبان"
                          : `دليل بنود المصروفات ومصاريف توريد الألبان (${accountsTree.length})`}
                      </span>
                    </button>
                  </div>

                {showExpenseTreePanel && (
                <div className="space-y-4 pt-2 border-t border-slate-100">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-extrabold text-slate-900">
                        دليل بنود المصروفات ومصاريف توريد الألبان
                      </h3>
                      <p className="text-xs text-slate-500">
                        إضافة بنود جديدة أو تعديل أو إيقاف البنود الحالية
                      </p>
                    </div>
                    {editingExpenseAccountId && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingExpenseAccountId(null);
                          setNewExpenseAccountForm({ code: "", name: "", type: "مصاريف توريد ألبان" });
                        }}
                        className="px-3 py-1 rounded-xl bg-slate-100 text-xs font-bold"
                      >
                        إلغاء التعديل
                      </button>
                    )}
                  </div>

                  <form
                    onSubmit={handleSaveExpenseAccount}
                    className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end bg-slate-50 p-3.5 rounded-xl border border-slate-200"
                  >
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">تصنيف البند</label>
                      <select
                        value={newExpenseAccountForm.type}
                        onChange={(e) =>
                          setNewExpenseAccountForm({ ...newExpenseAccountForm, type: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold"
                      >
                        <option value="مصاريف توريد ألبان">مصاريف توريد ألبان</option>
                        <option value="أجور مباشرة">أجور مباشرة</option>
                        <option value="صناعية غير مباشرة">صناعية غير مباشرة</option>
                        <option value="بيعية">بيعية</option>
                        <option value="إدارية">إدارية</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">كود البند (اختياري)</label>
                      <input
                        type="text"
                        disabled={Boolean(editingExpenseAccountId)}
                        value={newExpenseAccountForm.code}
                        onChange={(e) =>
                          setNewExpenseAccountForm({ ...newExpenseAccountForm, code: e.target.value })
                        }
                        placeholder="مثال: 5430"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs disabled:bg-slate-100"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">اسم بند المصروف</label>
                      <input
                        type="text"
                        required
                        value={newExpenseAccountForm.name}
                        onChange={(e) =>
                          setNewExpenseAccountForm({ ...newExpenseAccountForm, name: e.target.value })
                        }
                        placeholder="مثال: تبريد وتجميع ألبان القرى"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                      />
                    </div>

                    <button
                      type="submit"
                      className="py-2 px-4 rounded-xl bg-slate-900 text-white text-xs font-bold"
                    >
                      {editingExpenseAccountId ? "حفظ تعديل البند" : "+ إضافة بند مصروف"}
                    </button>
                  </form>

                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-xs text-right">
                      <thead className="bg-slate-50 text-slate-700 font-bold">
                        <tr>
                          <th className="p-2">الكود</th>
                          <th className="p-2">اسم البند</th>
                          <th className="p-2">التصنيف</th>
                          <th className="p-2">الحالة</th>
                          <th className="p-2">إجراءات</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {accountsTree.map((acc) => {
                          const isActive = acc.active !== false;
                          return (
                            <tr key={acc.id} className={!isActive ? "bg-slate-100/70 opacity-70" : ""}>
                              <td className="p-2 font-mono">{acc.id}</td>
                              <td className="p-2 font-bold">{acc.name}</td>
                              <td className="p-2">{acc.type}</td>
                              <td className="p-2">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                    isActive
                                      ? "bg-emerald-100 text-emerald-800"
                                      : "bg-red-100 text-red-800"
                                  }`}
                                >
                                  {isActive ? "نشط" : "موقوف"}
                                </span>
                              </td>
                              <td className="p-2 flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingExpenseAccountId(acc.id);
                                    setNewExpenseAccountForm({
                                      code: acc.id,
                                      name: acc.name,
                                      type: acc.type,
                                    });
                                  }}
                                  className="px-2 py-1 rounded-lg bg-blue-50 text-blue-700 font-bold"
                                >
                                  تعديل
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleExpenseAccountActive(acc.id)}
                                  className="px-2 py-1 rounded-lg bg-amber-50 text-amber-800 font-bold"
                                >
                                  {isActive ? "إيقاف" : "تفعيل"}
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
                )}
                </div>

                {showTreasuryStatement ? (
                  <div className="bg-white rounded-2xl border border-emerald-300 p-5 shadow-sm space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-extrabold text-emerald-900">
                          كشف حساب الخزينة ({treasuryStatement.periodLabel}):
                        </span>
                        <select
                          value={selectedTreasuryId}
                          onChange={(e) => setSelectedTreasuryId(e.target.value)}
                          className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-bold"
                        >
                          {treasuriesList.map((tr) => (
                            <option key={tr.id} value={tr.id}>
                              {TREASURY_KIND_LABELS[tr.kind]} — {tr.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setPrintModal({
                              open: true,
                              type: "treasury_statement",
                              paperSize: "a4",
                              data: treasuryStatement,
                            })
                          }
                          className="px-3 py-1.5 rounded-xl bg-emerald-700 text-white text-xs font-bold"
                        >
                          طباعة كشف الخزينة
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            exportToExcelCSV(
                              `treasury-statement-${treasuryStatement.treasury?.id || "cash"}`,
                              ["التاريخ", "البيان", "وارد / مقبوضات", "منصرف / مدفوعات", "الرصيد"],
                              treasuryStatement.rows.map((r) => [
                                r.date,
                                r.description,
                                r.inflow,
                                r.outflow,
                                r.balance,
                              ])
                            )
                          }
                          className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold"
                        >
                          تصدير Excel
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowTreasuryStatement(false)}
                          className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
                        >
                          إغلاق الكشف
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200">
                      <span className="text-xs font-bold text-slate-700">تصفية الفترة:</span>
                      <button
                        type="button"
                        onClick={() => setTreasuryFilterMode("all")}
                        className={`px-3 py-1 rounded-lg text-xs font-bold ${
                          treasuryFilterMode === "all"
                            ? "bg-slate-900 text-white"
                            : "bg-white border border-slate-300 text-slate-700"
                        }`}
                      >
                        كل الحركات
                      </button>
                      <button
                        type="button"
                        onClick={() => setTreasuryFilterMode("day")}
                        className={`px-3 py-1 rounded-lg text-xs font-bold ${
                          treasuryFilterMode === "day"
                            ? "bg-emerald-700 text-white"
                            : "bg-white border border-slate-300 text-slate-700"
                        }`}
                      >
                        يوم محدد
                      </button>
                      <button
                        type="button"
                        onClick={() => setTreasuryFilterMode("range")}
                        className={`px-3 py-1 rounded-lg text-xs font-bold ${
                          treasuryFilterMode === "range"
                            ? "bg-blue-700 text-white"
                            : "bg-white border border-slate-300 text-slate-700"
                        }`}
                      >
                        مدة من - إلى
                      </button>

                      {treasuryFilterMode === "day" && (
                        <input
                          type="date"
                          value={treasuryDateFrom}
                          onChange={(e) => setTreasuryDateFrom(e.target.value)}
                          className="px-3 py-1 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
                        />
                      )}

                      {treasuryFilterMode === "range" && (
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-bold text-slate-600">من:</span>
                          <input
                            type="date"
                            value={treasuryDateFrom}
                            onChange={(e) => setTreasuryDateFrom(e.target.value)}
                            className="px-3 py-1 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
                          />
                          <span className="text-[11px] font-bold text-slate-600">إلى:</span>
                          <input
                            type="date"
                            value={treasuryDateTo}
                            onChange={(e) => setTreasuryDateTo(e.target.value)}
                            className="px-3 py-1 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
                          />
                        </div>
                      )}

                      <div className="mr-auto flex items-center gap-3 text-[11px] font-bold">
                        <span className="text-emerald-700">
                          إجمالي الوارد: {Number(treasuryStatement.totalInflow || 0).toLocaleString()} ج.م
                        </span>
                        <span className="text-red-600">
                          إجمالي المنصرف: {Number(treasuryStatement.totalOutflow || 0).toLocaleString()} ج.م
                        </span>
                      </div>
                    </div>

                    <div className="overflow-x-auto border border-slate-200 rounded-xl">
                      <table className="w-full text-xs text-right">
                        <thead className="bg-slate-100 text-slate-700 font-bold">
                          <tr>
                            <th className="p-2.5">التاريخ</th>
                            <th className="p-2.5">البيان</th>
                            <th className="p-2.5">وارد</th>
                            <th className="p-2.5">منصرف</th>
                            <th className="p-2.5">الرصيد</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {treasuryStatement.rows.map((r, i) => (
                            <tr key={`${r.id}-${i}`} className={r.id === "TR-OPEN" ? "bg-amber-50/70 font-bold" : ""}>
                              <td className="p-2.5">{r.date}</td>
                              <td className="p-2.5 font-medium">{r.description}</td>
                              <td className="p-2.5 font-bold text-emerald-700">
                                {Number(r.inflow || 0).toLocaleString()}
                              </td>
                              <td className="p-2.5 font-bold text-red-600">
                                {Number(r.outflow || 0).toLocaleString()}
                              </td>
                              <td className="p-2.5 font-extrabold">
                                {Number(r.balance || 0).toLocaleString()} ج.م
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : (
                  <div className="bg-slate-50 border border-dashed border-slate-300 rounded-2xl p-4 text-center text-xs font-bold text-slate-600">
                    اضغط على أي كارت خزينة بالأعلى لعرض كشف حسابها عن يوم أو مدة محددة.
                  </div>
                )}

                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
                  <div className="pt-0 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-extrabold text-slate-800">
                          السندات المسجلة (طباعة / تعديل / حذف) — ({displayedVouchers.length})
                        </h4>
                        <p className="text-[11px] text-slate-500">
                          يعرض السندات خلال آخر 30 يوماً فقط لتخفيف الذاكرة وتسريع الموقع (مع بقاء الأرصدة والكشوفات كاملة)
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setVoucherListFilterMode("day")}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold ${
                            voucherListFilterMode === "day"
                              ? "bg-slate-900 text-white"
                              : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                          }`}
                        >
                          تاريخ اليوم المحدد
                        </button>
                        <button
                          type="button"
                          onClick={() => setVoucherListFilterMode("month")}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold ${
                            voucherListFilterMode === "month"
                              ? "bg-emerald-700 text-white"
                              : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                          }`}
                        >
                          كل الأيام (آخر شهر فقط)
                        </button>
                        {voucherListFilterMode === "day" && (
                          <>
                            <input
                              type="date"
                              min={voucher30DayCutoff}
                              max={todayStr()}
                              value={voucherListFilterDate}
                              onChange={(e) => setVoucherListFilterDate(e.target.value)}
                              className="px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs font-bold"
                            />
                            <button
                              type="button"
                              onClick={() => setVoucherListFilterDate(todayStr())}
                              className="px-2.5 py-1.5 rounded-xl bg-blue-50 text-blue-700 text-xs font-bold"
                            >
                              اليوم
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="overflow-x-auto border border-slate-200 rounded-xl">
                      <table className="w-full text-xs text-right">
                        <thead className="bg-slate-50 text-slate-700 font-bold">
                          <tr>
                            <th className="p-2">رقم السند</th>
                            <th className="p-2">النوع</th>
                            <th className="p-2">التاريخ</th>
                            <th className="p-2">الطرف / البند</th>
                            <th className="p-2">الخزينة</th>
                            <th className="p-2">المبلغ</th>
                            <th className="p-2">إجراءات</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {displayedVouchers.length === 0 ? (
                            <tr>
                              <td colSpan={7} className="p-4 text-center text-slate-400">
                                {voucherListFilterMode === "day"
                                  ? `لا توجد سندات مسجلة بتاريخ ${voucherListFilterDate || todayStr()} (ضمن آخر 30 يوماً)`
                                  : "لا توجد سندات مسجلة خلال آخر 30 يوماً"}
                              </td>
                            </tr>
                          ) : (
                          displayedVouchers.map((v) => (
                            <tr key={v.id}>
                              <td className="p-2 font-bold">{v.id}</td>
                              <td className="p-2">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                    v.type === "receipt" || v.type === "supplier_receipt"
                                      ? "bg-emerald-50 text-emerald-800"
                                      : v.type === "customer_payout"
                                      ? "bg-amber-50 text-amber-800"
                                      : "bg-red-50 text-red-700"
                                  }`}
                                >
                                  {getVoucherTypeLabel(v.type)}
                                </span>
                              </td>
                              <td className="p-2">{v.date}</td>
                              <td className="p-2">{v.partyName}</td>
                              <td className="p-2">{formatTreasuryLabel(v.treasury)}</td>
                              <td className="p-2 font-extrabold">{Number(v.amount || 0).toLocaleString()} ج.م</td>
                              <td className="p-2 flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPrintModal({
                                      open: true,
                                      type: "voucher",
                                      paperSize: "a4",
                                      data: v,
                                    })
                                  }
                                  className="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold flex items-center gap-1"
                                >
                                  <Icon name="Printer" className="w-3.5 h-3.5" />
                                  <span>طباعة</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleStartEditVoucher(v)}
                                  className="px-2 py-1 rounded-lg bg-blue-50 text-blue-700 font-bold"
                                >
                                  تعديل
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeleteConfirm({
                                      kind: "voucher",
                                      id: v.id,
                                      label: `السند رقم ${v.id}`,
                                    })
                                  }
                                  className="px-2 py-1 rounded-lg bg-red-50 text-red-700 font-bold"
                                >
                                  حذف
                                </button>
                              </td>
                            </tr>
                          ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === "accounts" && (
              <div className="space-y-6">
                <div className="bg-white rounded-2xl border border-slate-200 p-3 shadow-sm flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setAccountsViewMode("customers");
                        if (!editingPartyId) {
                          setNewPartyForm((prev) => ({
                            ...prev,
                            kind: "customer",
                            isCustomer: true,
                            isSupplier: false,
                          }));
                        }
                      }}
                      className={`px-4 py-2 rounded-xl text-xs font-extrabold ${
                        accountsViewMode === "customers"
                          ? "bg-emerald-700 text-white"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      أرصدة العملاء ({customers.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAccountsViewMode("suppliers");
                        if (!editingPartyId) {
                          setNewPartyForm((prev) => ({
                            ...prev,
                            kind: "supplier",
                            isCustomer: false,
                            isSupplier: true,
                          }));
                        }
                      }}
                      className={`px-4 py-2 rounded-xl text-xs font-extrabold ${
                        accountsViewMode === "suppliers"
                          ? "bg-blue-700 text-white"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      أرصدة الموردين ({suppliers.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setAccountsViewMode("statements")}
                      className={`px-4 py-2 rounded-xl text-xs font-extrabold ${
                        accountsViewMode === "statements"
                          ? "bg-indigo-700 text-white"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      كشوفات الحساب
                    </button>
                    <button
                      type="button"
                      onClick={() => setAccountsViewMode("partners")}
                      className={`px-4 py-2 rounded-xl text-xs font-extrabold ${
                        accountsViewMode === "partners"
                          ? "bg-amber-600 text-white"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      جاري الشركاء ({partners.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAccountsViewMode("joint");
                        if (!editingPartyId) {
                          setNewPartyForm((prev) => ({
                            ...prev,
                            kind: "joint",
                            isCustomer: true,
                            isSupplier: true,
                          }));
                        }
                      }}
                      className={`px-4 py-2 rounded-xl text-xs font-extrabold ${
                        accountsViewMode === "joint"
                          ? "bg-slate-900 text-white"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      الحساب المشترك (ربط تلقائي) ({jointAccounts.length})
                    </button>
                  </div>
                </div>

                {accountsViewMode !== "statements" && accountsViewMode !== "partners" && (
                <form
                  onSubmit={handleSaveParty}
                  className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-extrabold text-slate-900">
                      {editingPartyId
                        ? "تعديل بيانات الحساب"
                        : accountsViewMode === "suppliers"
                        ? "إضافة مورد جديد"
                        : accountsViewMode === "joint"
                        ? "إضافة حساب مشترك (عميل + مورد)"
                        : "إضافة عميل جديد"}
                    </h2>
                    {editingPartyId && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPartyId(null);
                          setNewPartyForm({
                            kind: "customer",
                            isCustomer: true,
                            isSupplier: false,
                            name: "",
                            category: "",
                            phone: "",
                            openingCustomerBalance: 0,
                            openingSupplierBalance: 0,
                          });
                        }}
                        className="px-3 py-1 rounded-xl bg-slate-100 text-xs font-bold"
                      >
                        إلغاء التعديل
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">الاسم</label>
                      <input
                        type="text"
                        required
                        value={newPartyForm.name}
                        onChange={(e) => setNewPartyForm({ ...newPartyForm, name: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">التصنيف / النوع</label>
                      <input
                        type="text"
                        value={newPartyForm.category}
                        onChange={(e) => setNewPartyForm({ ...newPartyForm, category: e.target.value })}
                        placeholder="مثال: جملة / مزارع ألبان"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">رقم الهاتف</label>
                      <input
                        type="text"
                        value={newPartyForm.phone}
                        onChange={(e) => setNewPartyForm({ ...newPartyForm, phone: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                      />
                    </div>

                    {(newPartyForm.kind === "customer" || newPartyForm.kind === "joint") && (
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">رصيد أول المدة (عميل)</label>
                        <input
                          type="number"
                          step="0.01"
                          value={newPartyForm.openingCustomerBalance}
                          onChange={(e) =>
                            setNewPartyForm({ ...newPartyForm, openingCustomerBalance: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                        />
                      </div>
                    )}

                    {(newPartyForm.kind === "supplier" || newPartyForm.kind === "joint") && (
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">رصيد أول المدة (مورد)</label>
                        <input
                          type="number"
                          step="0.01"
                          value={newPartyForm.openingSupplierBalance}
                          onChange={(e) =>
                            setNewPartyForm({ ...newPartyForm, openingSupplierBalance: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                        />
                      </div>
                    )}

                    <div>
                      <button
                        type="submit"
                        className="w-full py-2 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold"
                      >
                        {editingPartyId ? "حفظ التعديل" : "+ إضافة حساب"}
                      </button>
                    </div>
                  </div>
                </form>
                )}

                {accountsViewMode === "customers" && (
                  <>
                    <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-3">
                          <h3 className="text-sm font-extrabold text-slate-800">قائمة وأرصدة العملاء (الذمم المدينة)</h3>
                          <select
                            value={customerCategoryFilter}
                            onChange={(e) => setCustomerCategoryFilter(e.target.value)}
                            className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-bold"
                          >
                            <option value="ALL">كل أنواع العملاء</option>
                            {customerCategories.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>
                          <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={showArchivedParties}
                              onChange={(e) => setShowArchivedParties(e.target.checked)}
                            />
                            <span>إظهار المؤرشفين</span>
                          </label>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setPrintModal({
                                open: true,
                                type: "balances_list",
                                paperSize: "a4",
                                data: {
                                  title: `تقرير أرصدة العملاء (${
                                    customerCategoryFilter === "ALL" ? "الكل" : customerCategoryFilter
                                  })`,
                                  rows: filteredCustomersForDisplay,
                                },
                              })
                            }
                            className="px-3 py-1.5 rounded-xl bg-emerald-700 text-white text-xs font-bold"
                          >
                            طباعة أرصدة العملاء
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              exportToExcelCSV(
                                `customers-balances-${todayStr()}`,
                                ["العميل", "النوع", "الهاتف", "الحالة", "رصيد أول المدة", "الرصيد الحالي"],
                                filteredCustomersForDisplay.map((c) => [
                                  c.name,
                                  c.category || "غير مصنف",
                                  c.phone || "",
                                  c.archived ? "مؤرشف/موقوف" : "نشط",
                                  c.openingBalance ?? 0,
                                  c.balance ?? 0,
                                ])
                              )
                            }
                            className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold"
                          >
                            تصدير Excel
                          </button>
                        </div>
                      </div>

                      <div className="overflow-x-auto border border-slate-200 rounded-xl">
                        <table className="w-full text-xs text-right">
                          <thead className="bg-slate-100 text-slate-700 font-bold">
                            <tr>
                              <th className="p-2.5">العميل</th>
                              <th className="p-2.5">النوع</th>
                              <th className="p-2.5">الهاتف</th>
                              <th className="p-2.5">الحالة</th>
                              <th className="p-2.5">رصيد العميل</th>
                              <th className="p-2.5">إجراءات</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {filteredCustomersForDisplay.length === 0 ? (
                              <tr>
                                <td colSpan={6} className="p-4 text-center text-slate-400">
                                  لا يوجد عملاء مسجلون
                                </td>
                              </tr>
                            ) : (
                              filteredCustomersForDisplay.map((c) => (
                                <tr key={c.id} className={c.archived ? "bg-slate-100/80 opacity-75" : ""}>
                                  <td className="p-2.5 font-bold">
                                    {c.name}{" "}
                                    {c.isSupplier && (
                                      <span className="mr-1 px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 text-[10px]">
                                        مشترك
                                      </span>
                                    )}
                                  </td>
                                  <td className="p-2.5">{c.category || "غير مصنف"}</td>
                                  <td className="p-2.5">{c.phone || "—"}</td>
                                  <td className="p-2.5">
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                        c.archived
                                          ? "bg-amber-100 text-amber-800"
                                          : "bg-emerald-100 text-emerald-800"
                                      }`}
                                    >
                                      {c.archived ? "مؤرشف / موقوف" : "نشط"}
                                    </span>
                                  </td>
                                  <td className="p-2.5 font-extrabold">
                                    {(() => {
                                      const jointMatch = jointAccounts.find((j) => j.customerObj?.id === c.id);
                                      if (!jointMatch) {
                                        return `${Number(c.balance || 0).toLocaleString()} ج.م`;
                                      }
                                      const net = Number(
                                        (Number(jointMatch.customerObj?.balance || 0) - Number(jointMatch.supplierObj?.balance || 0)).toFixed(2)
                                      );
                                      return (
                                        <div>
                                          <div className={net > 0 ? "text-red-700" : net < 0 ? "text-emerald-700" : "text-slate-700"}>
                                            {net > 0
                                              ? `صافي عليه: ${net.toLocaleString()} ج.م`
                                              : net < 0
                                              ? `صافي له: ${Math.abs(net).toLocaleString()} ج.م`
                                              : "صافي خالص: 0 ج.م"}
                                          </div>
                                          <div className="text-[10px] font-semibold text-slate-500">
                                            عميل: {Number(c.balance || 0).toLocaleString()} | مورد: {Number(jointMatch.supplierObj?.balance || 0).toLocaleString()}
                                          </div>
                                        </div>
                                      );
                                    })()}
                                  </td>
                                  <td className="p-2.5 flex flex-wrap items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const jointMatch = jointAccounts.find((j) => j.customerObj?.id === c.id);
                                        if (jointMatch) {
                                          setStatementJointKey(jointMatch.key);
                                          setStatementViewKind("joint");
                                        } else {
                                          setStatementCustomerId(c.id);
                                          setStatementViewKind("customer");
                                        }
                                        setAccountsViewMode("statements");
                                      }}
                                      className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-800 font-bold"
                                    >
                                      كشف الحساب
                                    </button>
                                    {!jointAccounts.some((j) => j.customerObj?.id === c.id) && (
                                      <button
                                        type="button"
                                        onClick={() => handleConvertToJoint("customer", c)}
                                        className="px-2 py-1 rounded-lg bg-purple-50 text-purple-800 font-bold"
                                      >
                                        تحويل لمشترك
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => handleStartEditParty("customer", c)}
                                      className="px-2 py-1 rounded-lg bg-blue-50 text-blue-700 font-bold"
                                    >
                                      تعديل
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleToggleArchiveParty("customer", c.id)}
                                      className="px-2 py-1 rounded-lg bg-amber-50 text-amber-800 font-bold"
                                    >
                                      {c.archived ? "إلغاء الأرشفة" : "أرشفة"}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteParty("customer", c)}
                                      className="px-2 py-1 rounded-lg bg-red-50 text-red-700 font-bold"
                                    >
                                      حذف
                                    </button>
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>

                  </>
                )}

                {accountsViewMode === "suppliers" && (
                  <>
                    <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-3">
                          <h3 className="text-sm font-extrabold text-slate-800">قائمة وأرصدة الموردين (الذمم الدائنة)</h3>
                          <select
                            value={supplierCategoryFilter}
                            onChange={(e) => setSupplierCategoryFilter(e.target.value)}
                            className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-bold"
                          >
                            <option value="ALL">كل الموردين</option>
                            {supplierCategories.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setPrintModal({
                                open: true,
                                type: "balances_list",
                                paperSize: "a4",
                                data: {
                                  title: `تقرير أرصدة الموردين (${
                                    supplierCategoryFilter === "ALL" ? "الكل" : supplierCategoryFilter
                                  })`,
                                  rows: filteredSuppliersForDisplay,
                                },
                              })
                            }
                            className="px-3 py-1.5 rounded-xl bg-emerald-700 text-white text-xs font-bold"
                          >
                            طباعة أرصدة الموردين
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              exportToExcelCSV(
                                `suppliers-balances-${todayStr()}`,
                                ["المورد", "التصنيف", "الهاتف", "الحالة", "رصيد أول المدة", "الرصيد الحالي"],
                                filteredSuppliersForDisplay.map((s) => [
                                  s.name,
                                  s.category || "عام",
                                  s.phone || "",
                                  s.archived ? "مؤرشف/موقوف" : "نشط",
                                  s.openingBalance ?? 0,
                                  s.balance ?? 0,
                                ])
                              )
                            }
                            className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold"
                          >
                            تصدير Excel
                          </button>
                        </div>
                      </div>

                      <div className="overflow-x-auto border border-slate-200 rounded-xl">
                        <table className="w-full text-xs text-right">
                          <thead className="bg-slate-100 text-slate-700 font-bold">
                            <tr>
                              <th className="p-2.5">المورد</th>
                              <th className="p-2.5">التصنيف</th>
                              <th className="p-2.5">الهاتف</th>
                              <th className="p-2.5">الحالة</th>
                              <th className="p-2.5">رصيد المورد</th>
                              <th className="p-2.5">إجراءات</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {filteredSuppliersForDisplay.length === 0 ? (
                              <tr>
                                <td colSpan={6} className="p-4 text-center text-slate-400">
                                  لا يوجد موردون مسجلون
                                </td>
                              </tr>
                            ) : (
                              filteredSuppliersForDisplay.map((s) => (
                                <tr key={s.id} className={s.archived ? "bg-slate-100/80 opacity-75" : ""}>
                                  <td className="p-2.5 font-bold">
                                    {s.name}{" "}
                                    {s.isCustomer && (
                                      <span className="mr-1 px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 text-[10px]">
                                        مشترك
                                      </span>
                                    )}
                                  </td>
                                  <td className="p-2.5">{s.category || "عام"}</td>
                                  <td className="p-2.5">{s.phone || "—"}</td>
                                  <td className="p-2.5">
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                        s.archived
                                          ? "bg-amber-100 text-amber-800"
                                          : "bg-emerald-100 text-emerald-800"
                                      }`}
                                    >
                                      {s.archived ? "مؤرشف / موقوف" : "نشط"}
                                    </span>
                                  </td>
                                  <td className="p-2.5 font-extrabold">
                                    {(() => {
                                      const jointMatch = jointAccounts.find((j) => j.supplierObj?.id === s.id);
                                      if (!jointMatch) {
                                        return `${Number(s.balance || 0).toLocaleString()} ج.م`;
                                      }
                                      const net = Number(
                                        (Number(jointMatch.customerObj?.balance || 0) - Number(jointMatch.supplierObj?.balance || 0)).toFixed(2)
                                      );
                                      return (
                                        <div>
                                          <div className={net > 0 ? "text-red-700" : net < 0 ? "text-emerald-700" : "text-slate-700"}>
                                            {net > 0
                                              ? `صافي عليه: ${net.toLocaleString()} ج.م`
                                              : net < 0
                                              ? `صافي له: ${Math.abs(net).toLocaleString()} ج.م`
                                              : "صافي خالص: 0 ج.م"}
                                          </div>
                                          <div className="text-[10px] font-semibold text-slate-500">
                                            عميل: {Number(jointMatch.customerObj?.balance || 0).toLocaleString()} | مورد: {Number(s.balance || 0).toLocaleString()}
                                          </div>
                                        </div>
                                      );
                                    })()}
                                  </td>
                                  <td className="p-2.5 flex flex-wrap items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const jointMatch = jointAccounts.find((j) => j.supplierObj?.id === s.id);
                                        if (jointMatch) {
                                          setStatementJointKey(jointMatch.key);
                                          setStatementViewKind("joint");
                                        } else {
                                          setStatementSupplierId(s.id);
                                          setStatementViewKind("supplier");
                                        }
                                        setAccountsViewMode("statements");
                                      }}
                                      className="px-2 py-1 rounded-lg bg-blue-50 text-blue-800 font-bold"
                                    >
                                      كشف الحساب
                                    </button>
                                    {!jointAccounts.some((j) => j.supplierObj?.id === s.id) && (
                                      <button
                                        type="button"
                                        onClick={() => handleConvertToJoint("supplier", s)}
                                        className="px-2 py-1 rounded-lg bg-purple-50 text-purple-800 font-bold"
                                      >
                                        تحويل لمشترك
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => handleStartEditParty("supplier", s)}
                                      className="px-2 py-1 rounded-lg bg-blue-50 text-blue-700 font-bold"
                                    >
                                      تعديل
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleToggleArchiveParty("supplier", s.id)}
                                      className="px-2 py-1 rounded-lg bg-amber-50 text-amber-800 font-bold"
                                    >
                                      {s.archived ? "إلغاء الأرشفة" : "أرشفة"}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteParty("supplier", s)}
                                      className="px-2 py-1 rounded-lg bg-red-50 text-red-700 font-bold"
                                    >
                                      حذف
                                    </button>
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>

                  </>
                )}

                {accountsViewMode === "statements" && (
                  <div className="space-y-4">
                    <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center gap-2">
                      <span className="text-xs font-extrabold text-slate-700 ml-2">نوع الكشف:</span>
                      <button
                        type="button"
                        onClick={() => setStatementViewKind("customer")}
                        className={`px-4 py-1.5 rounded-xl text-xs font-bold ${
                          statementViewKind === "customer"
                            ? "bg-emerald-700 text-white"
                            : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        كشف حساب عميل
                      </button>
                      <button
                        type="button"
                        onClick={() => setStatementViewKind("supplier")}
                        className={`px-4 py-1.5 rounded-xl text-xs font-bold ${
                          statementViewKind === "supplier"
                            ? "bg-blue-700 text-white"
                            : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        كشف حساب مورد
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!statementJointKey && jointAccounts[0]?.key) {
                            setStatementJointKey(jointAccounts[0].key);
                          }
                          setStatementViewKind("joint");
                        }}
                        className={`px-4 py-1.5 rounded-xl text-xs font-bold ${
                          statementViewKind === "joint"
                            ? "bg-indigo-700 text-white"
                            : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        كشف حساب مشترك (عميل + مورد)
                      </button>
                      <button
                        type="button"
                        onClick={() => setStatementViewKind("partner")}
                        className={`px-4 py-1.5 rounded-xl text-xs font-bold ${
                          statementViewKind === "partner"
                            ? "bg-amber-600 text-white"
                            : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        كشف حساب شريك
                      </button>
                    </div>

                    {statementViewKind === "joint" && (
                      <div className="bg-white rounded-2xl border border-indigo-200 p-5 shadow-sm space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-3">
                            <span className="text-xs font-extrabold text-indigo-900">
                              كشف حساب مشترك (جميع عمليات العميل والمورد):
                            </span>
                            <input
                              type="text"
                              value={statementJointSearch}
                              onChange={(e) => {
                                const q = e.target.value;
                                setStatementJointSearch(q);
                                const ql = q.trim().toLowerCase();
                                const found = jointAccounts.filter(
                                  (j) =>
                                    (j.name || "").toLowerCase().includes(ql) ||
                                    (j.phone || "").toLowerCase().includes(ql)
                                );
                                if (found.length > 0 && !found.some((x) => x.key === statementJointKey)) {
                                  setStatementJointKey(found[0].key);
                                }
                              }}
                              placeholder="ابحث بالاسم أو الهاتف..."
                              className="px-3 py-2 rounded-xl border border-slate-300 text-xs min-w-[200px]"
                            />
                            <select
                              value={jointStatementData.joint?.key || ""}
                              onChange={(e) => setStatementJointKey(e.target.value)}
                              className="px-3 py-2 rounded-xl border border-indigo-500 bg-white text-xs font-bold min-w-[240px]"
                            >
                              {jointAccounts.length === 0 ? (
                                <option value="">لا توجد حسابات مشتركة مسجلة</option>
                              ) : (
                                jointAccounts
                                  .filter((j) => {
                                    const q = statementJointSearch.trim().toLowerCase();
                                    return (
                                      !q ||
                                      (j.name || "").toLowerCase().includes(q) ||
                                      (j.phone || "").toLowerCase().includes(q)
                                    );
                                  })
                                  .map((j) => (
                                    <option key={j.key} value={j.key}>
                                      {j.name}
                                    </option>
                                  ))
                              )}
                            </select>
                          </div>
                          {jointStatementData.joint && (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setPrintModal({
                                    open: true,
                                    type: "statement",
                                    paperSize: "a4",
                                    data: {
                                      title: `كشف حساب مشترك (عميل + مورد) — ${jointStatementData.joint.name}`,
                                      partyName: jointStatementData.joint.name,
                                      partyTypeLabel: "حساب مشترك (عميل + مورد)",
                                      currentBalance: jointStatementData.netBalance,
                                      rows: jointStatementData.rows,
                                    },
                                  })
                                }
                                className="px-3 py-1.5 rounded-xl bg-emerald-700 text-white text-xs font-bold"
                              >
                                طباعة الكشف المشترك
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  exportStatementToStyledExcel({
                                    filename: `كشف-حساب-مشترك-${jointStatementData.joint.name}-${todayStr()}`,
                                    title: "كشف حساب مشترك (عميل + مورد)",
                                    partyName: jointStatementData.joint.name,
                                    partyTypeLabel: "حساب مشترك (عميل + مورد)",
                                    accentColor: "#3730A3",
                                    accentLight: "#EEF2FF",
                                    headers: ["التاريخ", "البيان (عميل / مورد)", "قناة السداد", "مدين (عليه)", "دائن (له)", "صافي الرصيد"],
                                    rows: jointStatementData.rows,
                                    finalBalance: jointStatementData.netBalance,
                                  })
                                }
                                className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold"
                              >
                                تصدير Excel
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  sendStatementViaWhatsApp({
                                    partyName: jointStatementData.joint.name,
                                    phone: jointStatementData.joint.phone || jointStatementData.joint.customerObj?.phone || jointStatementData.joint.supplierObj?.phone || "",
                                    partyTypeLabel: "حساب مشترك (عميل + مورد)",
                                    rows: jointStatementData.rows,
                                    finalBalance: jointStatementData.netBalance,
                                    onError: (msg) => showToast(msg, "error"),
                                  })
                                }
                                className="px-3 py-1.5 rounded-xl bg-green-600 hover:bg-green-700 text-white text-xs font-bold"
                              >
                                إرسال واتساب
                              </button>
                            </div>
                          )}
                        </div>

                        {jointStatementData.joint ? (
                          <>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                              <div className="rounded-xl border border-blue-200 bg-blue-50 p-3">
                                <div className="text-[11px] text-blue-700 font-semibold">حسابه كعميل (لنا عليه من المبيعات)</div>
                                <div className="text-lg font-extrabold text-blue-900 mt-1">
                                  {jointStatementData.customerBalance.toLocaleString()} ج.م
                                </div>
                                <div className="text-[10px] text-blue-700 mt-0.5">
                                  إجمالي المبيعات: {jointStatementData.totalSales.toLocaleString()} ج.م
                                </div>
                              </div>
                              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                                <div className="text-[11px] text-amber-800 font-semibold">حسابه كمورد (له علينا من المشتريات)</div>
                                <div className="text-lg font-extrabold text-amber-900 mt-1">
                                  {jointStatementData.supplierBalance.toLocaleString()} ج.م
                                </div>
                                <div className="text-[10px] text-amber-800 mt-0.5">
                                  إجمالي المشتريات: {jointStatementData.totalPurchases.toLocaleString()} ج.م
                                </div>
                              </div>
                              <div className="rounded-xl border border-indigo-300 bg-indigo-50 p-3">
                                <div className="text-[11px] text-indigo-700 font-semibold">
                                  صافي الحساب المشترك (بدون مقاصة)
                                </div>
                                <div
                                  className={`text-lg font-extrabold mt-1 ${
                                    jointStatementData.netBalance > 0
                                      ? "text-red-700"
                                      : jointStatementData.netBalance < 0
                                      ? "text-emerald-700"
                                      : "text-slate-900"
                                  }`}
                                >
                                  {jointStatementData.netBalance > 0
                                    ? `عليه: ${jointStatementData.netBalance.toLocaleString()} ج.م`
                                    : jointStatementData.netBalance < 0
                                    ? `له: ${Math.abs(jointStatementData.netBalance).toLocaleString()} ج.م`
                                    : "خالص (0 ج.م)"}
                                </div>
                              </div>
                            </div>

                            <div className="overflow-x-auto border border-slate-200 rounded-xl">
                              <table className="w-full text-xs text-right">
                                <thead className="bg-slate-100 text-slate-700 font-bold">
                                  <tr>
                                    <th className="p-2.5">التاريخ</th>
                                    <th className="p-2.5">البيان (عميل / مورد)</th>
                                    <th className="p-2.5">قناة السداد</th>
                                    <th className="p-2.5">مدين (عليه)</th>
                                    <th className="p-2.5">دائن (له)</th>
                                    <th className="p-2.5">صافي الرصيد</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {jointStatementData.rows.length === 0 ? (
                                    <tr>
                                      <td colSpan={6} className="p-4 text-center text-slate-400">
                                        لا توجد عمليات مسجلة لهذا الحساب المشترك حتى الآن
                                      </td>
                                    </tr>
                                  ) : (
                                    jointStatementData.rows.map((r) => (
                                      <tr
                                        key={r.id}
                                        className={
                                          r.rowType === "invoice_item"
                                            ? "bg-slate-50/70 text-[11px] text-slate-600"
                                            : r.side === "supplier"
                                            ? "bg-amber-50/40"
                                            : ""
                                        }
                                      >
                                        <td className="p-2.5 whitespace-nowrap">{r.date}</td>
                                        <td className="p-2.5 font-semibold">{r.description}</td>
                                        <td className="p-2.5 text-slate-600">{r.paymentChannel || "—"}</td>
                                        <td className="p-2.5 font-bold text-red-700">
                                          {r.debit > 0 ? Number(r.debit).toLocaleString() : "—"}
                                        </td>
                                        <td className="p-2.5 font-bold text-emerald-700">
                                          {r.credit > 0 ? Number(r.credit).toLocaleString() : "—"}
                                        </td>
                                        <td className="p-2.5 font-extrabold">
                                          {r.rowType === "invoice_item"
                                            ? ""
                                            : r.balance > 0
                                            ? `عليه ${r.balance.toLocaleString()} ج.م`
                                            : r.balance < 0
                                            ? `له ${Math.abs(r.balance).toLocaleString()} ج.م`
                                            : "0 ج.م"}
                                        </td>
                                      </tr>
                                    ))
                                  )}
                                </tbody>
                              </table>
                            </div>
                          </>
                        ) : (
                          <div className="text-center text-xs text-slate-400 py-8">
                            لا توجد حسابات مشتركة (عميل + مورد) مسجلة بعد.
                          </div>
                        )}
                      </div>
                    )}

                    {statementViewKind === "customer" && (
                    <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-3">
                          <span className="text-xs font-extrabold text-slate-800">كشف حساب عميل مستقل:</span>
                          <div className="relative flex items-center">
                            <input
                              type="text"
                              value={statementCustomerSearch}
                              onChange={(e) => {
                                const q = e.target.value;
                                setStatementCustomerSearch(q);
                                const ql = q.trim().toLowerCase();
                                const found = customers.filter(
                                  (p) =>
                                    (p.name || "").toLowerCase().includes(ql) ||
                                    (p.phone || "").toLowerCase().includes(ql)
                                );
                                if (found.length > 0 && !found.some((x) => x.id === statementCustomerId)) {
                                  setStatementCustomerId(found[0].id);
                                }
                              }}
                              placeholder="ابحث عن عميل بالاسم أو الهاتف..."
                              className="px-3 py-2 pl-8 rounded-xl border border-slate-300 text-xs min-w-[200px]"
                            />
                            <Icon name="Search" className="w-4 h-4 text-slate-400 absolute left-2.5" />
                          </div>
                          <select
                            value={statementCustomerId}
                            onChange={(e) => setStatementCustomerId(e.target.value)}
                            className="px-3 py-2 rounded-xl border border-emerald-500 bg-white text-xs font-bold min-w-[240px]"
                          >
                            {customers
                              .filter((p) => {
                                const q = statementCustomerSearch.trim().toLowerCase();
                                if (!q) return true;
                                return (
                                  (p.name || "").toLowerCase().includes(q) ||
                                  (p.phone || "").toLowerCase().includes(q)
                                );
                              })
                              .map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name} {p.archived ? "(مؤرشف)" : ""}
                                </option>
                              ))}
                          </select>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setPrintModal({
                                open: true,
                                type: "statement",
                                paperSize: "a4",
                                data: {
                                  partyType: "customer",
                                  party: customerStatementData.party,
                                  rows: customerStatementData.rows,
                                },
                              })
                            }
                            className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold"
                          >
                            طباعة كشف العميل
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              exportStatementToStyledExcel({
                                filename: `كشف-حساب-عميل-${customerStatementData.party?.name || "customer"}-${todayStr()}`,
                                title: "كشف حساب عميل",
                                partyName: customerStatementData.party?.name || "",
                                partyTypeLabel: "عميل",
                                accentColor: "#065F46",
                                accentLight: "#ECFDF5",
                                headers: ["التاريخ", "البيان / تفاصيل الصنف", "وسيلة السداد", "مدين", "دائن", "الرصيد التراكمي"],
                                rows: customerStatementData.rows,
                              })
                            }
                            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
                          >
                            تصدير Excel
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              sendStatementViaWhatsApp({
                                partyName: customerStatementData.party?.name || "",
                                phone: customerStatementData.party?.phone || "",
                                partyTypeLabel: "عميل",
                                rows: customerStatementData.rows,
                                onError: (msg) => showToast(msg, "error"),
                              })
                            }
                            className="px-4 py-2 rounded-xl bg-green-600 hover:bg-green-700 text-white text-xs font-bold"
                          >
                            إرسال واتساب
                          </button>
                        </div>
                      </div>

                      <div className="overflow-x-auto border border-slate-200 rounded-xl">
                        <table className="w-full text-xs text-right">
                          <thead className="bg-slate-100 text-slate-700 font-bold">
                            <tr>
                              <th className="p-2.5">التاريخ</th>
                              <th className="p-2.5">البيان (وتفاصيل الأصناف أسفل الفاتورة)</th>
                              <th className="p-2.5">وسيلة السداد</th>
                              <th className="p-2.5">مدين</th>
                              <th className="p-2.5">دائن</th>
                              <th className="p-2.5">الرصيد التراكمي</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {customerStatementData.rows.length === 0 ? (
                              <tr>
                                <td colSpan={6} className="p-4 text-center text-slate-400">
                                  لا توجد حركات مسجلة لهذا العميل
                                </td>
                              </tr>
                            ) : (
                              customerStatementData.rows.map((r, i) => {
                                const isSubItem = r.rowType === "invoice_item";
                                return (
                                  <tr
                                    key={`${r.id}-${i}`}
                                    style={{ backgroundColor: getStatementOperationRowStyle(r).bg }}
                                    className={isSubItem ? "text-slate-600 text-[11px]" : ""}
                                  >
                                    <td className="p-2 whitespace-nowrap">{r.date}</td>
                                    <td
                                      className={`p-2 ${
                                        isSubItem ? "pr-8 font-normal" : "font-bold text-slate-900"
                                      }`}
                                    >
                                      {r.description}
                                    </td>
                                    <td className="p-2 font-semibold text-emerald-800">{r.paymentChannel}</td>
                                    <td className="p-2 font-bold text-blue-700">
                                      {r.debit !== null && r.debit !== undefined
                                        ? Number(r.debit).toLocaleString()
                                        : ""}
                                    </td>
                                    <td className="p-2 font-bold text-emerald-700">
                                      {r.credit !== null && r.credit !== undefined
                                        ? Number(r.credit).toLocaleString()
                                        : ""}
                                    </td>
                                    <td
                                      className={`p-2 font-extrabold ${
                                        Number(r.balance || 0) > 0
                                          ? "text-red-700"
                                          : Number(r.balance || 0) < 0
                                          ? "text-emerald-700"
                                          : "text-slate-700"
                                      }`}
                                    >
                                      {r.balance !== null && r.balance !== undefined
                                        ? formatNetBalanceLabel(r.balance, "عميل", true)
                                        : ""}
                                    </td>
                                  </tr>
                                );
                              })
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    )}

                    {statementViewKind === "supplier" && (
                    <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-3">
                          <span className="text-xs font-extrabold text-slate-800">كشف حساب مورد مستقل:</span>
                          <div className="relative flex items-center">
                            <input
                              type="text"
                              value={statementSupplierSearch}
                              onChange={(e) => {
                                const q = e.target.value;
                                setStatementSupplierSearch(q);
                                const ql = q.trim().toLowerCase();
                                const found = suppliers.filter(
                                  (p) =>
                                    (p.name || "").toLowerCase().includes(ql) ||
                                    (p.phone || "").toLowerCase().includes(ql)
                                );
                                if (found.length > 0 && !found.some((x) => x.id === statementSupplierId)) {
                                  setStatementSupplierId(found[0].id);
                                }
                              }}
                              placeholder="ابحث عن مورد بالاسم أو الهاتف..."
                              className="px-3 py-2 pl-8 rounded-xl border border-slate-300 text-xs min-w-[200px]"
                            />
                            <Icon name="Search" className="w-4 h-4 text-slate-400 absolute left-2.5" />
                          </div>
                          <select
                            value={statementSupplierId}
                            onChange={(e) => setStatementSupplierId(e.target.value)}
                            className="px-3 py-2 rounded-xl border border-emerald-500 bg-white text-xs font-bold min-w-[240px]"
                          >
                            {suppliers
                              .filter((p) => {
                                const q = statementSupplierSearch.trim().toLowerCase();
                                if (!q) return true;
                                return (
                                  (p.name || "").toLowerCase().includes(q) ||
                                  (p.phone || "").toLowerCase().includes(q)
                                );
                              })
                              .map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name} {p.archived ? "(مؤرشف)" : ""}
                                </option>
                              ))}
                          </select>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setPrintModal({
                                open: true,
                                type: "statement",
                                paperSize: "a4",
                                data: {
                                  partyType: "supplier",
                                  party: supplierStatementData.party,
                                  rows: supplierStatementData.rows,
                                },
                              })
                            }
                            className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold"
                          >
                            طباعة كشف المورد
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              exportStatementToStyledExcel({
                                filename: `كشف-حساب-مورد-${supplierStatementData.party?.name || "supplier"}-${todayStr()}`,
                                title: "كشف حساب مورد",
                                partyName: supplierStatementData.party?.name || "",
                                partyTypeLabel: "مورد",
                                accentColor: "#1E40AF",
                                accentLight: "#EFF6FF",
                                headers: ["التاريخ", "البيان / تفاصيل الصنف", "وسيلة السداد", "مدين", "دائن", "الرصيد التراكمي"],
                                rows: supplierStatementData.rows,
                              })
                            }
                            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
                          >
                            تصدير Excel
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              sendStatementViaWhatsApp({
                                partyName: supplierStatementData.party?.name || "",
                                phone: supplierStatementData.party?.phone || "",
                                partyTypeLabel: "مورد",
                                rows: supplierStatementData.rows,
                                onError: (msg) => showToast(msg, "error"),
                              })
                            }
                            className="px-4 py-2 rounded-xl bg-green-600 hover:bg-green-700 text-white text-xs font-bold"
                          >
                            إرسال واتساب
                          </button>
                        </div>
                      </div>

                      <div className="overflow-x-auto border border-slate-200 rounded-xl">
                        <table className="w-full text-xs text-right">
                          <thead className="bg-slate-100 text-slate-700 font-bold">
                            <tr>
                              <th className="p-2.5">التاريخ</th>
                              <th className="p-2.5">البيان (وتفاصيل الأصناف أسفل الفاتورة)</th>
                              <th className="p-2.5">وسيلة السداد</th>
                              <th className="p-2.5">مدين</th>
                              <th className="p-2.5">دائن</th>
                              <th className="p-2.5">الرصيد التراكمي</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {supplierStatementData.rows.length === 0 ? (
                              <tr>
                                <td colSpan={6} className="p-4 text-center text-slate-400">
                                  لا توجد حركات مسجلة لهذا المورد
                                </td>
                              </tr>
                            ) : (
                              supplierStatementData.rows.map((r, i) => {
                                const isSubItem = r.rowType === "invoice_item";
                                return (
                                  <tr
                                    key={`${r.id}-${i}`}
                                    style={{ backgroundColor: getStatementOperationRowStyle(r).bg }}
                                    className={isSubItem ? "text-slate-600 text-[11px]" : ""}
                                  >
                                    <td className="p-2 whitespace-nowrap">{r.date}</td>
                                    <td
                                      className={`p-2 ${
                                        isSubItem ? "pr-8 font-normal" : "font-bold text-slate-900"
                                      }`}
                                    >
                                      {r.description}
                                    </td>
                                    <td className="p-2 font-semibold text-emerald-800">{r.paymentChannel}</td>
                                    <td className="p-2 font-bold text-blue-700">
                                      {r.debit !== null && r.debit !== undefined
                                        ? Number(r.debit).toLocaleString()
                                        : ""}
                                    </td>
                                    <td className="p-2 font-bold text-emerald-700">
                                      {r.credit !== null && r.credit !== undefined
                                        ? Number(r.credit).toLocaleString()
                                        : ""}
                                    </td>
                                    <td
                                      className={`p-2 font-extrabold ${
                                        Number(r.balance || 0) > 0
                                          ? "text-emerald-700"
                                          : Number(r.balance || 0) < 0
                                          ? "text-red-700"
                                          : "text-slate-700"
                                      }`}
                                    >
                                      {r.balance !== null && r.balance !== undefined
                                        ? formatNetBalanceLabel(r.balance, "مورد", true)
                                        : ""}
                                    </td>
                                  </tr>
                                );
                              })
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    )}

                    {statementViewKind === "partner" && (
                      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-3">
                            <span className="text-xs font-extrabold text-slate-800">كشف حساب شريك:</span>
                            <div className="relative flex items-center">
                              <input
                                type="text"
                                value={statementPartnerSearch}
                                onChange={(e) => {
                                  const q = e.target.value;
                                  setStatementPartnerSearch(q);
                                  const ql = q.trim().toLowerCase();
                                  const found = partners.filter(
                                    (p) =>
                                      (p.name || "").toLowerCase().includes(ql) ||
                                      (p.phone || "").toLowerCase().includes(ql)
                                  );
                                  if (found.length > 0 && !found.some((x) => x.id === statementPartnerId)) {
                                    setStatementPartnerId(found[0].id);
                                  }
                                }}
                                placeholder="ابحث عن شريك..."
                                className="px-3 py-2 pl-8 rounded-xl border border-slate-300 text-xs min-w-[180px]"
                              />
                              <Icon name="Search" className="w-4 h-4 text-slate-400 absolute left-2.5" />
                            </div>
                            <select
                              value={statementPartnerId || partners[0]?.id || ""}
                              onChange={(e) => setStatementPartnerId(e.target.value)}
                              className="px-3 py-2 rounded-xl border border-amber-500 bg-white text-xs font-bold min-w-[220px]"
                            >
                              {partners
                                .filter((p) => {
                                  const q = statementPartnerSearch.trim().toLowerCase();
                                  if (!q) return true;
                                  return (
                                    (p.name || "").toLowerCase().includes(q) ||
                                    (p.phone || "").toLowerCase().includes(q)
                                  );
                                })
                                .map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.name} ({p.sharePercent || 0}%)
                                  </option>
                                ))}
                            </select>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setPrintModal({
                                  open: true,
                                  type: "partner_statement",
                                  paperSize: "a4",
                                  data: partnerStatementData,
                                })
                              }
                              className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold"
                            >
                              طباعة كشف الشريك
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                exportStatementToStyledExcel({
                                  filename: `كشف-حساب-شريك-${partnerStatementData.partner?.name || "partner"}-${todayStr()}`,
                                  title: "كشف حساب شريك",
                                  partyName: partnerStatementData.partner?.name || "",
                                  partyTypeLabel: "شريك",
                                  accentColor: "#92400E",
                                  accentLight: "#FFFBEB",
                                  headers: ["التاريخ", "البيان", "الخزينة / الوسيلة", "مدين (مسحوبات)", "دائن (إيداع/أرباح)", "الرصيد"],
                                  rows: partnerStatementData.rows.map((r) => ({
                                    ...r,
                                    paymentChannel: r.channel || "",
                                  })),
                                })
                              }
                              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
                            >
                              تصدير Excel
                            </button>
                          </div>
                        </div>

                        <div className="overflow-x-auto border border-slate-200 rounded-xl">
                          <table className="w-full text-xs text-right">
                            <thead className="bg-slate-100 text-slate-700 font-bold">
                              <tr>
                                <th className="p-2.5">التاريخ</th>
                                <th className="p-2.5">البيان</th>
                                <th className="p-2.5">الخزينة / الوسيلة</th>
                                <th className="p-2.5">مدين (مسحوبات)</th>
                                <th className="p-2.5">دائن (إيداع/أرباح)</th>
                                <th className="p-2.5">الرصيد</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {partnerStatementData.rows.length === 0 ? (
                                <tr>
                                  <td colSpan="6" className="p-4 text-center text-slate-400">
                                    لا توجد حركات مسجلة لهذا الشريك حتى الآن.
                                  </td>
                                </tr>
                              ) : (
                                partnerStatementData.rows.map((r, i) => (
                                  <tr key={`${r.id}-${i}`}>
                                    <td className="p-2.5">{r.date}</td>
                                    <td className="p-2.5 font-medium">{r.description}</td>
                                    <td className="p-2.5">{r.channel}</td>
                                    <td className="p-2.5 font-bold text-red-600">
                                      {Number(r.debit || 0).toLocaleString()}
                                    </td>
                                    <td className="p-2.5 font-bold text-emerald-700">
                                      {Number(r.credit || 0).toLocaleString()}
                                    </td>
                                    <td className="p-2.5 font-extrabold">
                                      {Number(r.balance || 0).toLocaleString()} ج.م{' '}
                                      <span className="text-[10px] font-bold text-slate-500">
                                        ({Number(r.balance || 0) >= 0 ? "له" : "عليه"})
                                      </span>
                                    </td>
                                  </tr>
                                ))
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {accountsViewMode === "partners" && (
                  <div className="space-y-6">
                    <form
                      onSubmit={handleSavePartner}
                      className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <h2 className="text-sm font-extrabold text-slate-900">
                          {editingPartnerId ? "تعديل بيانات الشريك" : "إضافة شريك جديد إلى حساب جاري الشركاء"}
                        </h2>
                        {editingPartnerId && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingPartnerId(null);
                              setPartnerForm({ name: "", sharePercent: "", phone: "", openingBalance: 0, notes: "" });
                            }}
                            className="px-3 py-1 rounded-xl bg-slate-100 text-xs font-bold"
                          >
                            إلغاء التعديل
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                        <input
                          type="text"
                          required
                          value={partnerForm.name}
                          onChange={(e) => setPartnerForm({ ...partnerForm, name: e.target.value })}
                          placeholder="اسم الشريك"
                          className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                        />
                        <input
                          type="number"
                          step="0.01"
                          value={partnerForm.sharePercent}
                          onChange={(e) => setPartnerForm({ ...partnerForm, sharePercent: e.target.value })}
                          placeholder="نسبة المشاركة %"
                          className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
                        />
                        <input
                          type="text"
                          value={partnerForm.phone}
                          onChange={(e) => setPartnerForm({ ...partnerForm, phone: e.target.value })}
                          placeholder="رقم الهاتف (اختياري)"
                          className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
                        />
                        <input
                          type="number"
                          step="0.01"
                          value={partnerForm.openingBalance}
                          onChange={(e) => setPartnerForm({ ...partnerForm, openingBalance: e.target.value })}
                          placeholder="رصيد أول المدة (+ له / - عليه)"
                          className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
                        />
                        <button
                          type="submit"
                          className="py-2 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold"
                        >
                          {editingPartnerId ? "حفظ تعديل الشريك" : "+ إضافة شريك"}
                        </button>
                      </div>
                    </form>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      {partners.length === 0 ? (
                        <div className="col-span-full bg-slate-50 border border-dashed border-slate-300 rounded-2xl p-6 text-center text-xs font-bold text-slate-500">
                          لا يوجد شركاء مضافون بعد. أضف أول شريك من النموذج بالأعلى.
                        </div>
                      ) : (
                        partners.map((p) => (
                          <div key={p.id} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-sm font-extrabold text-slate-900">{p.name}</span>
                              <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 text-[11px] font-bold">
                                {Number(p.sharePercent || 0)}%
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500">
                              هاتف: {p.phone || "—"} | أول المدة: {Number(p.openingBalance || 0).toLocaleString()} ج.م
                            </div>
                            <div className={`text-xl font-extrabold ${Number(p.balance || 0) >= 0 ? "text-emerald-700" : "text-red-600"}`}>
                              {Number(p.balance || 0).toLocaleString()} ج.م{' '}
                              <span className="text-xs font-bold">
                                ({Number(p.balance || 0) >= 0 ? "له عند الشركة" : "عليه / مسحوبات"})
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 pt-2 border-t border-slate-100">
                              <button
                                type="button"
                                onClick={() => {
                                  setStatementPartnerId(p.id);
                                  setStatementViewKind("partner");
                                  setAccountsViewMode("statements");
                                }}
                                className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-[11px] font-bold"
                              >
                                كشف حساب
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingPartnerId(p.id);
                                  setPartnerForm({
                                    name: p.name || "",
                                    sharePercent: p.sharePercent ?? "",
                                    phone: p.phone || "",
                                    openingBalance: Number(p.openingBalance || 0),
                                    notes: p.notes || "",
                                  });
                                }}
                                className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 text-[11px] font-bold"
                              >
                                تعديل
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>

                    <form
                      onSubmit={handleSavePartnerTransaction}
                      className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3"
                    >
                      <h3 className="text-sm font-extrabold text-slate-900">
                        تسجيل حركة جاري شريك (مسحوبات / إيداع وتمويل / توزيع أرباح)
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">الشريك</label>
                          <select
                            value={partnerTxForm.partnerId || partners[0]?.id || ""}
                            onChange={(e) => setPartnerTxForm({ ...partnerTxForm, partnerId: e.target.value })}
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                          >
                            {partners.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">نوع الحركة</label>
                          <select
                            value={partnerTxForm.type}
                            onChange={(e) => setPartnerTxForm({ ...partnerTxForm, type: e.target.value })}
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                          >
                            <option value="withdrawal">مسحوبات الشريك (تخصم من الخزينة وعليه)</option>
                            <option value="deposit">إيداع / تمويل من الشريك (تزيد الخزينة وله)</option>
                            <option value="profit_share">توزيع أرباح للشريك (له بدون خزينة)</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">الخزينة / البنك</label>
                          <select
                            disabled={partnerTxForm.type === "profit_share"}
                            value={partnerTxForm.treasuryId || treasuriesList[0]?.id || ""}
                            onChange={(e) => setPartnerTxForm({ ...partnerTxForm, treasuryId: e.target.value })}
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold disabled:bg-slate-100"
                          >
                            {treasuriesList.map((tr) => (
                              <option key={tr.id} value={tr.id}>
                                {TREASURY_KIND_LABELS[tr.kind]} — {tr.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">المبلغ (ج.م)</label>
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            required
                            value={partnerTxForm.amount}
                            onChange={(e) => setPartnerTxForm({ ...partnerTxForm, amount: e.target.value })}
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">التاريخ</label>
                          <input
                            type="date"
                            value={partnerTxForm.date}
                            onChange={(e) => setPartnerTxForm({ ...partnerTxForm, date: e.target.value })}
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                          />
                        </div>
                      </div>
                      <div className="flex flex-col sm:flex-row gap-3">
                        <input
                          type="text"
                          value={partnerTxForm.notes}
                          onChange={(e) => setPartnerTxForm({ ...partnerTxForm, notes: e.target.value })}
                          placeholder="البيان / سبب السحب أو الإيداع..."
                          className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs"
                        />
                        <button
                          type="submit"
                          className="px-6 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold"
                        >
                          حفظ حركة الشريك
                        </button>
                      </div>
                    </form>

                    <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
                      <h3 className="text-sm font-extrabold text-slate-900">سجل حركات جاري الشركاء</h3>
                      <div className="overflow-x-auto border border-slate-200 rounded-xl">
                        <table className="w-full text-xs text-right">
                          <thead className="bg-slate-50 text-slate-700 font-bold">
                            <tr>
                              <th className="p-2">رقم الحركة</th>
                              <th className="p-2">التاريخ</th>
                              <th className="p-2">الشريك</th>
                              <th className="p-2">النوع</th>
                              <th className="p-2">الخزينة</th>
                              <th className="p-2">المبلغ</th>
                              <th className="p-2">البيان</th>
                              <th className="p-2">إجراء</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {partnerTransactions.length === 0 ? (
                              <tr>
                                <td colSpan="8" className="p-4 text-center text-slate-400">
                                  لا توجد حركات شركاء مسجلة بعد.
                                </td>
                              </tr>
                            ) : (
                              partnerTransactions.map((tx) => (
                                <tr key={tx.id}>
                                  <td className="p-2 font-mono font-bold">{tx.id}</td>
                                  <td className="p-2">{tx.date}</td>
                                  <td className="p-2 font-bold">{tx.partnerName}</td>
                                  <td className="p-2">
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                        tx.type === "withdrawal"
                                          ? "bg-red-50 text-red-700"
                                          : "bg-emerald-50 text-emerald-800"
                                      }`}
                                    >
                                      {getPartnerTxTypeLabel(tx.type)}
                                    </span>
                                  </td>
                                  <td className="p-2">{tx.treasuryName}</td>
                                  <td className="p-2 font-extrabold">{Number(tx.amount || 0).toLocaleString()} ج.م</td>
                                  <td className="p-2">{tx.notes || "—"}</td>
                                  <td className="p-2">
                                    <button
                                      type="button"
                                      onClick={() => handleDeletePartnerTransaction(tx)}
                                      className="px-2 py-1 rounded-lg bg-red-50 text-red-700 font-bold"
                                    >
                                      حذف
                                    </button>
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}

                {accountsViewMode === "joint" && (
                  <div className="space-y-6">
                    <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
                      <div>
                        <h3 className="text-sm font-extrabold text-slate-900">
                          الحساب المشترك (ربط تلقائي بين العميل والمورد بدون مقاصة)
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          عند الشراء من الحساب المشترك يتم خصم مبلغ الشراء تلقائياً من حسابه كعميل ويظهر فرق الرصيد سواء له أو عليه مباشرة
                        </p>
                      </div>

                      <div className="overflow-x-auto border border-slate-200 rounded-xl">
                        <table className="w-full text-xs text-right">
                          <thead className="bg-slate-100 text-slate-700 font-bold">
                            <tr>
                              <th className="p-2.5">الاسم</th>
                              <th className="p-2.5">الهاتف</th>
                              <th className="p-2.5">رصيده كعميل (مبيعات)</th>
                              <th className="p-2.5">رصيده كمورد (مشتريات)</th>
                              <th className="p-2.5">صافي الرصيد التلقائي (له / عليه)</th>
                              <th className="p-2.5">الكشف</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {jointAccounts.length === 0 ? (
                              <tr>
                                <td colSpan={6} className="p-4 text-center text-slate-400">
                                  لا توجد حسابات مشتركة مسجلة بعد — اختر (مشترك: عميل + مورد) في النموذج أعلاه لإضافة حساب مشترك
                                </td>
                              </tr>
                            ) : (
                              jointAccounts.map((j) => {
                                const custBal = Number(j.customerObj?.balance || 0);
                                const suppBal = Number(j.supplierObj?.balance || 0);
                                const netPos = Number((custBal - suppBal).toFixed(2));
                                return (
                                  <tr key={j.key}>
                                    <td className="p-2.5 font-extrabold">{j.name}</td>
                                    <td className="p-2.5">{j.phone || "—"}</td>
                                    <td className="p-2.5 font-bold text-blue-700">{custBal.toLocaleString()} ج.م</td>
                                    <td className="p-2.5 font-bold text-amber-800">{suppBal.toLocaleString()} ج.م</td>
                                    <td className={`p-2.5 font-extrabold ${netPos > 0 ? "text-red-700" : netPos < 0 ? "text-emerald-700" : "text-slate-700"}`}>
                                      {netPos > 0
                                        ? `لنا عليه (مدين): ${netPos.toLocaleString()} ج.م`
                                        : netPos < 0
                                        ? `له علينا (دائن): ${Math.abs(netPos).toLocaleString()} ج.م`
                                        : "خالص / متوازن: 0 ج.م"}
                                    </td>
                                    <td className="p-2.5">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setStatementJointKey(j.key);
                                          setStatementViewKind("joint");
                                          setAccountsViewMode("statements");
                                        }}
                                        className="px-3 py-1 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white font-bold"
                                      >
                                        عرض الكشف المشترك
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {nettingEntries.length > 0 && (
                      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
                        <h3 className="text-sm font-extrabold text-slate-800">
                          سجل قيود المقاصة السابقة (للمرجعية فقط — الحسابات الآن مرتبطة تلقائياً)
                        </h3>
                        <div className="overflow-x-auto border border-slate-200 rounded-xl">
                          <table className="w-full text-xs text-right">
                            <thead className="bg-slate-50 text-slate-700 font-bold">
                              <tr>
                                <th className="p-2">رقم المقاصة</th>
                                <th className="p-2">التاريخ</th>
                                <th className="p-2">الحساب</th>
                                <th className="p-2">الاتجاه</th>
                                <th className="p-2">المبلغ</th>
                                <th className="p-2">البيان</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {nettingEntries.map((n) => (
                                <tr key={n.id}>
                                  <td className="p-2 font-bold">{n.id}</td>
                                  <td className="p-2">{n.date}</td>
                                  <td className="p-2 font-bold">{n.partyName}</td>
                                  <td className="p-2">{n.directionLabel}</td>
                                  <td className="p-2 font-extrabold text-emerald-700">
                                    {Number(n.amount || 0).toLocaleString()} ج.م
                                  </td>
                                  <td className="p-2">{n.notes || "—"}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {activeTab === "balance_sheet" && (
              <div className="space-y-6">
                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                    <div>
                      <h2 className="text-base font-extrabold text-slate-900">
                        قائمة المركز المالي (الميزانية العمومية)
                      </h2>
                      <p className="text-xs text-slate-500">
                        مرتبطة تلقائياً بأرصدة الخزائن والمخازن (خامات + نصف مصنع + منتج نهائي) والعملاء والموردين وصافي التشغيل
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setPrintModal({
                            open: true,
                            type: "balance_sheet",
                            paperSize: "a4",
                            data: {
                              config: balanceSheetConfig,
                              summary: balanceSheetSummary,
                            },
                          })
                        }
                        className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold"
                      >
                        طباعة قائمة المركز المالي
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          exportToExcelCSV(
                            `balance-sheet-${balanceSheetConfig.asOfDate || todayStr()}`,
                            ["البند المحاسبي", "القيمة (ج.م)"],
                            [
                              ["النقدية والبنوك والمحافظ", balanceSheetSummary.cashAndBankCurrent],
                              ["ذمم العملاء المدينة", balanceSheetSummary.customersReceivables],
                              ["أرصدة مدينة أخرى (شيكات / سلف)", balanceSheetSummary.otherReceivables],
                              ["مخزون الخامات", balanceSheetSummary.rawOnlyVal],
                              ["مخزون الإنتاج تحت التشغيل / نصف مصنع", balanceSheetSummary.semiValuation],
                              ["مخزون المنتج النهائي", balanceSheetSummary.finishedOnlyVal],
                              ["إجمالي الأصول المتداولة", balanceSheetSummary.totalCurrentAssets],
                              ["صافي الأصول الثابتة (بعد الإهلاك)", balanceSheetSummary.netFixedAssets],
                              ["إجمالي الأصول", balanceSheetSummary.totalAssets],
                              ["ذمم الموردين الدائنة", balanceSheetSummary.suppliersPayables],
                              ["قروض والتزامات مستحقة أخرى", balanceSheetSummary.loansAndAccrued],
                              ["إجمالي الخصوم / الالتزامات", balanceSheetSummary.totalLiabilities],
                              ["رأس المال المدفوع", balanceSheetSummary.paidInCapital],
                              ["أرباح مرحلة", balanceSheetSummary.retainedEarnings],
                              ["صافي نتيجة النشاط التشغيلي", balanceSheetSummary.operatingNetIncome],
                              ["مسحوبات الملاك", -balanceSheetSummary.ownerDrawings],
                              ["فروق تسوية / افتتاحية", balanceSheetSummary.balanceDifference],
                              ["إجمالي الخصوم وحقوق الملكية", balanceSheetSummary.totalLiabilitiesAndEquity],
                            ]
                          )
                        }
                        className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
                      >
                        تصدير Excel
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3 bg-slate-50 p-4 rounded-2xl border border-slate-200 text-xs">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">تاريخ الميزانية</label>
                      <input
                        type="date"
                        value={balanceSheetConfig.asOfDate}
                        onChange={(e) => {
                          const nextCfg = { ...balanceSheetConfig, asOfDate: e.target.value };
                          setBalanceSheetConfig(nextCfg);
                          persistCloudState({ balanceSheetConfig: nextCfg });
                        }}
                        className="w-full px-3 py-1.5 rounded-xl border border-slate-300 bg-white font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">صافي الأصول الثابتة (مباني/آلات)</label>
                      <input
                        type="number"
                        step="0.01"
                        value={balanceSheetConfig.fixedAssetsCost}
                        onChange={(e) => {
                          const nextCfg = {
                            ...balanceSheetConfig,
                            fixedAssetsCost: Number(e.target.value || 0),
                          };
                          setBalanceSheetConfig(nextCfg);
                          persistCloudState({ balanceSheetConfig: nextCfg });
                        }}
                        className="w-full px-3 py-1.5 rounded-xl border border-slate-300 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">مجمع الإهلاك</label>
                      <input
                        type="number"
                        step="0.01"
                        value={balanceSheetConfig.accumulatedDepreciation}
                        onChange={(e) => {
                          const nextCfg = {
                            ...balanceSheetConfig,
                            accumulatedDepreciation: Number(e.target.value || 0),
                          };
                          setBalanceSheetConfig(nextCfg);
                          persistCloudState({ balanceSheetConfig: nextCfg });
                        }}
                        className="w-full px-3 py-1.5 rounded-xl border border-slate-300 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">رأس المال المدفوع</label>
                      <input
                        type="number"
                        step="0.01"
                        value={balanceSheetConfig.paidInCapital}
                        onChange={(e) => {
                          const nextCfg = {
                            ...balanceSheetConfig,
                            paidInCapital: Number(e.target.value || 0),
                          };
                          setBalanceSheetConfig(nextCfg);
                          persistCloudState({ balanceSheetConfig: nextCfg });
                        }}
                        className="w-full px-3 py-1.5 rounded-xl border border-slate-300 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">أرباح مرحلة / التزامات أخرى</label>
                      <input
                        type="number"
                        step="0.01"
                        value={balanceSheetConfig.retainedEarnings}
                        onChange={(e) => {
                          const nextCfg = {
                            ...balanceSheetConfig,
                            retainedEarnings: Number(e.target.value || 0),
                          };
                          setBalanceSheetConfig(nextCfg);
                          persistCloudState({ balanceSheetConfig: nextCfg });
                        }}
                        className="w-full px-3 py-1.5 rounded-xl border border-slate-300 bg-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
                    <div className="border border-slate-200 rounded-2xl overflow-hidden">
                      <div className="bg-emerald-700 text-white font-extrabold px-4 py-2.5">
                        أولاً: الأصول (الموجودات)
                      </div>
                      <table className="w-full text-right">
                        <tbody className="divide-y divide-slate-100">
                          <tr>
                            <td className="p-2.5 font-semibold">النقدية بالخزائن والبنوك والمحافظ</td>
                            <td className="p-2.5 font-bold text-left">
                              {balanceSheetSummary.cashAndBankCurrent.toLocaleString()} ج.م
                            </td>
                          </tr>
                          <tr>
                            <td className="p-2.5 font-semibold">ذمم العملاء المدينة</td>
                            <td className="p-2.5 font-bold text-left">
                              {balanceSheetSummary.customersReceivables.toLocaleString()} ج.م
                            </td>
                          </tr>
                          <tr>
                            <td className="p-2.5 font-semibold">مخزون الخامات</td>
                            <td className="p-2.5 font-bold text-left">
                              {balanceSheetSummary.rawOnlyVal.toLocaleString()} ج.م
                            </td>
                          </tr>
                          <tr>
                            <td className="p-2.5 font-semibold">مخزون الإنتاج تحت التشغيل / نصف مصنع</td>
                            <td className="p-2.5 font-bold text-left">
                              {balanceSheetSummary.semiValuation.toLocaleString()} ج.م
                            </td>
                          </tr>
                          <tr>
                            <td className="p-2.5 font-semibold">مخزون المنتج النهائي</td>
                            <td className="p-2.5 font-bold text-left">
                              {balanceSheetSummary.finishedOnlyVal.toLocaleString()} ج.م
                            </td>
                          </tr>
                          <tr className="bg-slate-50 font-extrabold">
                            <td className="p-2.5">إجمالي الأصول المتداولة</td>
                            <td className="p-2.5 text-left text-emerald-800">
                              {balanceSheetSummary.totalCurrentAssets.toLocaleString()} ج.م
                            </td>
                          </tr>
                          <tr>
                            <td className="p-2.5 font-semibold">صافي الأصول الثابتة (بعد الإهلاك)</td>
                            <td className="p-2.5 font-bold text-left">
                              {balanceSheetSummary.netFixedAssets.toLocaleString()} ج.م
                            </td>
                          </tr>
                          <tr className="bg-emerald-50 font-black text-sm">
                            <td className="p-3">إجمالي الأصول</td>
                            <td className="p-3 text-left text-emerald-900">
                              {balanceSheetSummary.totalAssets.toLocaleString()} ج.م
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    <div className="border border-slate-200 rounded-2xl overflow-hidden">
                      <div className="bg-slate-900 text-white font-extrabold px-4 py-2.5">
                        ثانياً: الخصوم وحقوق الملكية
                      </div>
                      <table className="w-full text-right">
                        <tbody className="divide-y divide-slate-100">
                          <tr>
                            <td className="p-2.5 font-semibold">ذمم الموردين الدائنة</td>
                            <td className="p-2.5 font-bold text-left">
                              {balanceSheetSummary.suppliersPayables.toLocaleString()} ج.م
                            </td>
                          </tr>
                          <tr className="bg-slate-50 font-extrabold">
                            <td className="p-2.5">إجمالي الخصوم / الالتزامات</td>
                            <td className="p-2.5 text-left text-amber-800">
                              {balanceSheetSummary.totalLiabilities.toLocaleString()} ج.م
                            </td>
                          </tr>
                          <tr>
                            <td className="p-2.5 font-semibold">رأس المال المدفوع</td>
                            <td className="p-2.5 font-bold text-left">
                              {balanceSheetSummary.paidInCapital.toLocaleString()} ج.م
                            </td>
                          </tr>
                          <tr>
                            <td className="p-2.5 font-semibold">أرباح مرحلة</td>
                            <td className="p-2.5 font-bold text-left">
                              {balanceSheetSummary.retainedEarnings.toLocaleString()} ج.م
                            </td>
                          </tr>
                          <tr>
                            <td className="p-2.5 font-semibold">صافي نتيجة النشاط التشغيلي</td>
                            <td className="p-2.5 font-bold text-left">
                              {balanceSheetSummary.operatingNetIncome.toLocaleString()} ج.م
                            </td>
                          </tr>
                          <tr>
                            <td className="p-2.5 font-semibold">فروق تسوية / أرصدة افتتاحية</td>
                            <td className="p-2.5 font-bold text-left">
                              {balanceSheetSummary.balanceDifference.toLocaleString()} ج.م
                            </td>
                          </tr>
                          <tr className="bg-slate-100 font-black text-sm">
                            <td className="p-3">إجمالي الخصوم وحقوق الملكية</td>
                            <td className="p-3 text-left text-slate-900">
                              {balanceSheetSummary.totalLiabilitiesAndEquity.toLocaleString()} ج.م
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* قسم إثبات بيع آلات ومعدات التصنيع (الأصول الثابتة) */}
                  <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4 mt-6">
                    <div>
                      <h3 className="text-sm font-extrabold text-slate-900">
                        بيع آلات ومعدات التصنيع (الأصول الثابتة)
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        يضيف سعر البيع للخزينة المختارة ويخصم القيمة الدفترية من الأصول الثابتة ويحسب الربح أو الخسارة الرأسمالية تلقائياً
                      </p>
                    </div>

                    <form onSubmit={handleSaveAssetSale} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">اسم الآلة / الأصل</label>
                        <input
                          type="text"
                          required
                          value={assetSaleForm.assetName}
                          onChange={(e) => setAssetSaleForm({ ...assetSaleForm, assetName: e.target.value })}
                          placeholder="مثال: ماكينة تعبئة / خلاط لبن"
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-semibold"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">القيمة الدفترية / التكلفة (ج.م)</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={assetSaleForm.bookValue}
                          onChange={(e) => setAssetSaleForm({ ...assetSaleForm, bookValue: e.target.value })}
                          placeholder="0"
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-bold"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-emerald-800 mb-1">سعر البيع الفعلي (ج.م)</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          required
                          value={assetSaleForm.salePrice}
                          onChange={(e) => setAssetSaleForm({ ...assetSaleForm, salePrice: e.target.value })}
                          placeholder="0"
                          className="w-full px-3 py-2 rounded-xl border border-emerald-400 bg-white font-bold"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">الخزينة / البنك المستلم</label>
                        <select
                          value={assetSaleForm.treasuryId}
                          onChange={(e) => setAssetSaleForm({ ...assetSaleForm, treasuryId: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-semibold"
                        >
                          {treasuriesList.map((tr) => (
                            <option key={tr.id} value={tr.id}>
                              {TREASURY_KIND_LABELS[tr.kind]} — {tr.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">اسم المشتري</label>
                        <input
                          type="text"
                          value={assetSaleForm.buyerName}
                          onChange={(e) => setAssetSaleForm({ ...assetSaleForm, buyerName: e.target.value })}
                          placeholder="اختياري"
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">تاريخ البيع</label>
                        <input
                          type="date"
                          value={assetSaleForm.date}
                          onChange={(e) => setAssetSaleForm({ ...assetSaleForm, date: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">ملاحظات</label>
                        <input
                          type="text"
                          value={assetSaleForm.notes}
                          onChange={(e) => setAssetSaleForm({ ...assetSaleForm, notes: e.target.value })}
                          placeholder="حالة الآلة / سبب البيع"
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                        />
                      </div>
                      <div className="flex items-end">
                        <button
                          type="submit"
                          className="w-full py-2 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold"
                        >
                          + إثبات بيع الآلة
                        </button>
                      </div>
                    </form>

                    <div className="overflow-x-auto border border-slate-200 rounded-xl">
                      <table className="w-full text-xs text-right">
                        <thead className="bg-slate-100 text-slate-700 font-bold">
                          <tr>
                            <th className="p-2.5">التاريخ</th>
                            <th className="p-2.5">الآلة / الأصل</th>
                            <th className="p-2.5">المشتري</th>
                            <th className="p-2.5">القيمة الدفترية</th>
                            <th className="p-2.5">سعر البيع</th>
                            <th className="p-2.5">الربح / الخسارة الرأسمالية</th>
                            <th className="p-2.5">الخزينة المستلمة</th>
                            <th className="p-2.5">إجراء</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {assetSales.length === 0 ? (
                            <tr>
                              <td colSpan={8} className="p-4 text-center text-slate-400">
                                لا توجد عمليات بيع آلات أو أصول ثابتة مسجلة بعد
                              </td>
                            </tr>
                          ) : (
                            assetSales.map((rec) => (
                              <tr key={rec.id}>
                                <td className="p-2.5 whitespace-nowrap">{rec.date}</td>
                                <td className="p-2.5 font-bold">{rec.assetName}</td>
                                <td className="p-2.5">{rec.buyerName || "—"}</td>
                                <td className="p-2.5">{Number(rec.bookValue || 0).toLocaleString()} ج.م</td>
                                <td className="p-2.5 font-extrabold text-emerald-700">{Number(rec.salePrice || 0).toLocaleString()} ج.م</td>
                                <td className={`p-2.5 font-extrabold ${Number(rec.gainOrLoss || 0) >= 0 ? "text-emerald-700" : "text-red-700"}`}>
                                  {Number(rec.gainOrLoss || 0) >= 0
                                    ? `ربح: ${Number(rec.gainOrLoss || 0).toLocaleString()} ج.م`
                                    : `خسارة: ${Math.abs(Number(rec.gainOrLoss || 0)).toLocaleString()} ج.م`}
                                </td>
                                <td className="p-2.5">{formatTreasuryLabel(rec.treasuryId)}</td>
                                <td className="p-2.5">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteAssetSale(rec)}
                                    className="px-2 py-1 rounded-lg bg-red-50 text-red-700 font-bold"
                                  >
                                    حذف
                                  </button>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === "audit" && (
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setAuditSubTab("logs")}
                      className={`px-4 py-2 rounded-xl text-xs font-extrabold ${
                        auditSubTab === "logs"
                          ? "bg-slate-900 text-white"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      سجل الرقابة — آخر 20 يوم فقط ({recent20DaysAuditLogs.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setAuditSubTab("deleted")}
                      className={`px-4 py-2 rounded-xl text-xs font-extrabold ${
                        auditSubTab === "deleted"
                          ? "bg-red-700 text-white"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      سجل المحذوفات والاسترجاع ({deletedRecords.length})
                    </button>
                  </div>

                  {auditSubTab === "logs" && (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="date"
                        value={auditFilterDate}
                        onChange={(e) => setAuditFilterDate(e.target.value)}
                        className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-bold"
                      />
                      <button
                        type="button"
                        onClick={() => setAuditFilterDate("")}
                        className="px-2.5 py-1.5 rounded-xl bg-slate-100 text-xs font-bold"
                      >
                        كل التواريخ
                      </button>
                      <select
                        value={auditFilterUser}
                        onChange={(e) => setAuditFilterUser(e.target.value)}
                        className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-bold"
                      >
                        <option value="ALL">كل المستخدمين</option>
                        {users.map((u) => (
                          <option key={u.id} value={u.name}>
                            {u.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {auditSubTab === "logs" ? (
                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-xs text-right">
                      <thead className="bg-slate-100 text-slate-700 font-bold">
                        <tr>
                          <th className="p-2.5">الوقت / التاريخ</th>
                          <th className="p-2.5">المستخدم</th>
                          <th className="p-2.5">نوع الحركة</th>
                          <th className="p-2.5">التفاصيل</th>
                          <th className="p-2.5">المبلغ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredAuditLogs.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="p-4 text-center text-slate-400">
                              لا توجد حركات رقابية في الفلتر المحدد
                            </td>
                          </tr>
                        ) : (
                          filteredAuditLogs.map((log) => (
                            <tr key={log.id} className={log.flagged ? "bg-amber-50/70" : ""}>
                              <td className="p-2.5 whitespace-nowrap">
                                {log.date} {log.time}
                              </td>
                              <td className="p-2.5 font-bold">{log.userName}</td>
                              <td className="p-2.5 font-semibold">{log.actionType}</td>
                              <td className="p-2.5">{log.details}</td>
                              <td className="p-2.5 font-bold">{Number(log.amount || 0).toLocaleString()} ج.م</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-xs text-right">
                      <thead className="bg-red-50 text-red-900 font-bold">
                        <tr>
                          <th className="p-2.5">النوع</th>
                          <th className="p-2.5">البيان</th>
                          <th className="p-2.5">تاريخ الحذف</th>
                          <th className="p-2.5">بواسطة</th>
                          <th className="p-2.5">إجراء</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {deletedRecords.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="p-4 text-center text-slate-400">
                              لا توجد سجلات محذوفة حالياً
                            </td>
                          </tr>
                        ) : (
                          deletedRecords.map((del) => (
                            <tr key={del.delId}>
                              <td className="p-2.5 font-bold">{del.kindLabel}</td>
                              <td className="p-2.5 font-semibold">{del.summary}</td>
                              <td className="p-2.5">{del.deletedAt}</td>
                              <td className="p-2.5">{del.deletedBy}</td>
                              <td className="p-2.5">
                                <button
                                  type="button"
                                  onClick={() => handleRestoreDeletedRecord(del)}
                                  className="px-3 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold"
                                >
                                  استرجاع السجل
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {activeTab === "users" && (
              <div className="space-y-6">
                <form
                  onSubmit={handleSaveUser}
                  className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-extrabold text-slate-900">
                      {editingUserId ? "تعديل بيانات وصلاحيات وكلمة مرور الموظف" : "إضافة موظف جديد وتحديد صلاحياته"}
                    </h2>
                    {editingUserId && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingUserId(null);
                          setUserForm({
                            name: "",
                            username: "",
                            password: "",
                            role: "مندوب مبيعات",
                            active: true,
                            permissions: ["dashboard", "sales", "accounts"],
                          });
                        }}
                        className="px-3 py-1 rounded-xl bg-slate-100 text-xs font-bold"
                      >
                        إلغاء التعديل
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">اسم الموظف</label>
                      <input
                        type="text"
                        required
                        value={userForm.name}
                        onChange={(e) => setUserForm({ ...userForm, name: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">اسم المستخدم</label>
                      <input
                        type="text"
                        required
                        value={userForm.username}
                        onChange={(e) => setUserForm({ ...userForm, username: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">كلمة المرور</label>
                      <input
                        type="text"
                        required
                        value={userForm.password}
                        onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">المسمى / الدور</label>
                      <input
                        type="text"
                        value={userForm.role}
                        onChange={(e) => setUserForm({ ...userForm, role: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                      />
                    </div>
                    <div>
                      <button
                        type="submit"
                        className="w-full py-2 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold"
                      >
                        {editingUserId ? "حفظ تعديل الموظف" : "+ إضافة موظف"}
                      </button>
                    </div>
                  </div>

                  <div className="pt-1">
                    <span className="block text-xs font-bold text-slate-700 mb-2">صلاحيات الشاشات:</span>
                    <div className="flex flex-wrap gap-2">
                      {NAV_ITEMS.map((nav) => {
                        const checked = userForm.permissions.includes(nav.id);
                        return (
                          <label
                            key={nav.id}
                            className={`px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer flex items-center gap-1.5 ${
                              checked
                                ? "bg-emerald-50 border-emerald-500 text-emerald-900"
                                : "bg-slate-50 border-slate-200 text-slate-600"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {
                                setUserForm((prev) => ({
                                  ...prev,
                                  permissions: prev.permissions.includes(nav.id)
                                    ? prev.permissions.filter((p) => p !== nav.id)
                                    : [...prev.permissions, nav.id],
                                }));
                              }}
                            />
                            <span>{nav.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </form>

                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm overflow-x-auto">
                  <table className="w-full text-xs text-right">
                    <thead className="bg-slate-100 text-slate-700 font-bold">
                      <tr>
                        <th className="p-2.5">الاسم</th>
                        <th className="p-2.5">اسم المستخدم</th>
                        <th className="p-2.5">كلمة المرور</th>
                        <th className="p-2.5">الدور</th>
                        <th className="p-2.5">الحالة</th>
                        <th className="p-2.5">الصلاحيات</th>
                        <th className="p-2.5">إجراءات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {users.map((u) => (
                        <tr key={u.id} className={!u.active ? "bg-slate-100/70 opacity-75" : ""}>
                          <td className="p-2.5 font-bold">{u.name}</td>
                          <td className="p-2.5 font-mono">{u.username}</td>
                          <td className="p-2.5 font-mono text-slate-700">{u.password}</td>
                          <td className="p-2.5">{u.role}</td>
                          <td className="p-2.5">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                u.active
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-red-100 text-red-800"
                              }`}
                            >
                              {u.active ? "مفعل" : "موقوف"}
                            </span>
                          </td>
                          <td className="p-2.5">
                            <div className="flex flex-wrap gap-1.5">
                              {NAV_ITEMS.map((nav) => {
                                const has = u.permissions?.includes(nav.id);
                                return (
                                  <button
                                    key={nav.id}
                                    type="button"
                                    onClick={() => toggleUserPermission(u.id, nav.id)}
                                    className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border ${
                                      has
                                        ? "bg-emerald-600 text-white border-emerald-600"
                                        : "bg-slate-100 text-slate-500 border-slate-200"
                                    }`}
                                  >
                                    {nav.label}
                                  </button>
                                );
                              })}
                            </div>
                          </td>
                          <td className="p-2.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleStartEditUser(u)}
                                className="px-2 py-1 rounded-lg bg-blue-50 text-blue-700 font-bold"
                              >
                                تعديل
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleUserActive(u.id)}
                                className="px-2 py-1 rounded-lg bg-amber-50 text-amber-800 font-bold"
                              >
                                {u.active ? "إيقاف" : "تفعيل"}
                              </button>
                              {u.id !== "u-gm" && u.id !== currentUser?.id && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteUser(u.id)}
                                  className="px-2 py-1 rounded-lg bg-red-50 text-red-700 font-bold"
                                >
                                  حذف
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </main>
        </div>

        {itemEditModal.open && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 no-print">
            <form
              onSubmit={handleSaveItemEditAndAdjustment}
              className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <h3 className="text-sm font-extrabold text-slate-900">
                  تعديل بيانات الصنف وتسوية الرصيد والتكلفة
                </h3>
                <button
                  type="button"
                  onClick={() => setItemEditModal((prev) => ({ ...prev, open: false }))}
                  className="text-xs font-bold text-slate-500 hover:text-slate-800"
                >
                  إغلاق
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">اسم الصنف</label>
                  <input
                    type="text"
                    required
                    value={itemEditModal.name}
                    onChange={(e) => setItemEditModal({ ...itemEditModal, name: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">وحدة القياس</label>
                  <select
                    value={itemEditModal.unit}
                    onChange={(e) => setItemEditModal({ ...itemEditModal, unit: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-semibold"
                  >
                    {measurementUnits.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                  <div className="flex items-center gap-1 mt-1">
                    <input
                      type="text"
                      value={newUnitInput}
                      onChange={(e) => setNewUnitInput(e.target.value)}
                      placeholder="إضافة وحدة..."
                      className="w-full px-2 py-1 rounded-lg border border-slate-300 text-[11px]"
                    />
                    <button
                      type="button"
                      onClick={handleAddMeasurementUnit}
                      className="px-2 py-1 rounded-lg bg-slate-800 text-white text-[11px] font-bold shrink-0"
                    >
                      + وحدة
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">تصنيف الصنف</label>
                  <select
                    value={itemEditModal.itemType}
                    onChange={(e) => {
                      const t = e.target.value;
                      setItemEditModal({
                        ...itemEditModal,
                        itemType: t,
                        warehouse: getDefaultWarehouseForType(t),
                      });
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-semibold"
                  >
                    <option value="raw">خامة</option>
                    <option value="semi_finished">نصف مصنع</option>
                    <option value="finished">منتج نهائي</option>
                    <option value="commercial">تجاري (شراء وبيع بدون تصنيع)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">المخزن</label>
                  <select
                    value={itemEditModal.warehouse}
                    onChange={(e) => setItemEditModal({ ...itemEditModal, warehouse: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-semibold"
                  >
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">الرصيد الفعلي بعد الجرد / التسوية</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={itemEditModal.actualStock}
                    onChange={(e) => setItemEditModal({ ...itemEditModal, actualStock: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">تكلفة الوحدة (ج.م)</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={itemEditModal.unitCost}
                    onChange={(e) => setItemEditModal({ ...itemEditModal, unitCost: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-indigo-800 mb-1">سعر البيع المقترح (ج.م)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={itemEditModal.price}
                    onChange={(e) => setItemEditModal({ ...itemEditModal, price: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-indigo-300 bg-indigo-50/40 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">الحد الأدنى للتنبيه</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={itemEditModal.minStock}
                    onChange={(e) => setItemEditModal({ ...itemEditModal, minStock: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">نوع التسوية</label>
                  <select
                    value={itemEditModal.adjustmentType || "adjustment"}
                    onChange={(e) => setItemEditModal({ ...itemEditModal, adjustmentType: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-semibold"
                  >
                    <option value="adjustment">تسوية جردية / تعديل رصيد</option>
                    <option value="waste">هالك / تالف (يُحسب في كارتة الصنف)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">سبب التسوية / الملاحظات</label>
                  <input
                    type="text"
                    value={itemEditModal.reason}
                    onChange={(e) => setItemEditModal({ ...itemEditModal, reason: e.target.value })}
                    placeholder="جرد فعلي، تلف، هالك، تسوية..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setItemEditModal((prev) => ({ ...prev, open: false }))}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-xs font-bold"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold"
                >
                  حفظ التعديل وتسجيل التسوية
                </button>
              </div>
            </form>
          </div>
        )}

        {deleteConfirm && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 no-print">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4 text-center">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-red-100 text-red-700 flex items-center justify-center">
                <Icon name="Trash2" className="w-6 h-6" />
              </div>
              <h3 className="text-base font-extrabold text-slate-900">تأكيد حذف {deleteConfirm.label}</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                {deleteConfirm.kind === "party"
                  ? "هل أنت متأكد من حذف هذا الحساب نهائياً؟ لا توجد عمليات أو أرصدة مرتبطة به حالياً."
                  : "سيتم عكس أثر العملية على المخازن والخزينة والحسابات ونقل السجل إلى سجل المحذوفات مع إمكانية استرجاعه لاحقاً."}
              </p>
              <div className="flex items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setDeleteConfirm(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold"
                >
                  تراجع
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDeleteOperation}
                  className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold"
                >
                  تأكيد الحذف
                </button>
              </div>
            </div>
          </div>
        )}

        {printModal.open && (
          <div className="print-modal-wrapper fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
            <div className="print-modal-card bg-white rounded-2xl max-w-3xl w-full p-5 shadow-2xl space-y-4 my-auto">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 no-print">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-700">مقاس الطباعة:</span>
                  <button
                    type="button"
                    onClick={() => setPrintModal({ ...printModal, paperSize: "a4" })}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                      printModal.paperSize === "a4"
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    A4 قياسي
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrintModal({ ...printModal, paperSize: "thermal80" })}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                      printModal.paperSize === "thermal80"
                        ? "bg-emerald-700 text-white"
                        : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    حراري 80mm
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="px-4 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-1.5"
                  >
                    <Icon name="Printer" className="w-4 h-4" />
                    <span>طباعة الآن</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrintModal({ ...printModal, open: false })}
                    className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold"
                  >
                    إغلاق
                  </button>
                </div>
              </div>

              <div
                id="print-area"
                className={`bg-white text-black mx-auto ${
                  printModal.paperSize === "thermal80"
                    ? "max-w-[300px] text-[11px] p-2 border border-black"
                    : "w-full text-xs p-4"
                }`}
              >
                <div className="text-center border-b-2 border-black pb-2 mb-3">
                  <div className="text-base font-black">{FACTORY_INFO.name}</div>
                  <div className="text-[11px]">{FACTORY_INFO.address}</div>
                  <div className="text-[11px]">
                    مبيعات: {FACTORY_INFO.salesPhone} | توريد: {FACTORY_INFO.supplyPhone}
                  </div>
                  <div className="text-[11px] font-bold mt-0.5">
                    س.ت: {FACTORY_INFO.commercialReg} | ب.ض: {FACTORY_INFO.taxCard}
                  </div>
                </div>

                {printModal.type === "invoice" && printModal.data && (
                  <div className="space-y-2">
                    <div className="border-b border-black pb-1.5 space-y-1.5">
                      <div className="text-center">
                        <span className="inline-block px-4 py-0.5 border-2 border-black rounded text-sm font-black">
                          {printModal.data.kind === "sale"
                            ? "فاتورة مبيعات"
                            : printModal.data.kind === "sale_return"
                            ? "مرتجع مبيعات"
                            : printModal.data.kind === "purchase"
                            ? "فاتورة مشتريات"
                            : "مرتجع مشتريات"}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold">
                        <span>رقم: {printModal.data.id}</span>
                        <span>التاريخ: {printModal.data.date}</span>
                      </div>
                    </div>
                    <div className="flex flex-wrap justify-between gap-2 text-[11.5px]">
                      <span>
                        {printModal.data.partyType === "customer" ? "العميل" : "المورد"}:{" "}
                        <strong>{printModal.data.partyName}</strong>
                      </span>
                      <span>السداد: {formatTreasuryLabel(printModal.data.paymentMethod)}</span>
                    </div>
                    {printModal.data.driverName && (
                      <div className="text-[11.5px]">
                        السائق: <strong>{printModal.data.driverName}</strong>
                      </div>
                    )}

                    <table className="w-full border-collapse border border-black text-right mt-1">
                      <thead>
                        <tr className="bg-slate-200">
                          <th className="border border-black p-1">الصنف</th>
                          <th className="border border-black p-1">الكمية</th>
                          <th className="border border-black p-1">السعر</th>
                          <th className="border border-black p-1">الإجمالي</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(printModal.data.items || []).map((it, idx) => (
                          <tr key={idx}>
                            <td className="border border-black p-1">{it.name}</td>
                            <td className="border border-black p-1">
                              {it.qty} {it.unit || ""}
                            </td>
                            <td className="border border-black p-1">{Number(it.price).toLocaleString()}</td>
                            <td className="border border-black p-1 font-bold">
                              {Number(it.total).toLocaleString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>

                    <div className="border border-black p-2 space-y-0.5 font-bold text-[11.5px]">
                      <div className="flex justify-between">
                        <span>الرصيد السابق:</span>
                        <span>{Number(printModal.data.previousBalance || 0).toLocaleString()} ج.م</span>
                      </div>
                      <div className="flex justify-between text-xs">
                        <span>إجمالي الفاتورة:</span>
                        <span>{Number(printModal.data.total || 0).toLocaleString()} ج.م</span>
                      </div>
                      <div className="flex justify-between">
                        <span>المدفوع / المحصل:</span>
                        <span>{Number(printModal.data.paidAmount || 0).toLocaleString()} ج.م</span>
                      </div>
                      <div className="flex justify-between border-t border-black pt-0.5 text-xs">
                        <span>الرصيد الجديد:</span>
                        <span>{Number(printModal.data.newBalance || 0).toLocaleString()} ج.م</span>
                      </div>
                    </div>

                    <div className="border-t border-dashed border-black pt-1.5 mt-1 space-y-1">
                      <p className="text-[10px] leading-snug font-semibold m-0">
                        اقر انا الموقع أدناه وبصفتي المفوض بالتوقيع عن الشركة المذكورة بأنني قد أستلمت البضاعة الموضحة بحالة جيدة وأتعهد بسداد قيمتها خلال الفترة المتفق عليها
                      </p>
                      <div className="flex justify-between text-[10px] font-bold pt-0.5">
                        <span>التوقيع: ____________________</span>
                        <span>الختم: ____________</span>
                      </div>
                    </div>
                  </div>
                )}

                {printModal.type === "statement" && printModal.data && (
                  <div className="space-y-3">
                    <div className="flex justify-between font-bold">
                      <span>
                        كشف حساب {printModal.data.partyType === "customer" ? "العميل" : "المورد"}:{" "}
                        {printModal.data.party?.name}
                      </span>
                      <span>الرصيد الحالي: {Number(printModal.data.party?.balance || 0).toLocaleString()} ج.م</span>
                    </div>
                    <table className="w-full border-collapse border border-black text-right">
                      <thead>
                        <tr className="bg-slate-200">
                          <th className="border border-black p-1.5">التاريخ</th>
                          <th className="border border-black p-1.5">البيان</th>
                          <th className="border border-black p-1.5">وسيلة السداد</th>
                          <th className="border border-black p-1.5">مدين</th>
                          <th className="border border-black p-1.5">دائن</th>
                          <th className="border border-black p-1.5">الرصيد</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(printModal.data.rows || []).map((r, idx) => (
                          <tr key={idx}>
                            <td className="border border-black p-1.5">{r.date}</td>
                            <td className="border border-black p-1.5">{r.description}</td>
                            <td className="border border-black p-1.5">{r.paymentChannel || ""}</td>
                            <td className="border border-black p-1.5">
                              {r.debit !== null && r.debit !== undefined
                                ? Number(r.debit).toLocaleString()
                                : ""}
                            </td>
                            <td className="border border-black p-1.5">
                              {r.credit !== null && r.credit !== undefined
                                ? Number(r.credit).toLocaleString()
                                : ""}
                            </td>
                            <td className="border border-black p-1.5 font-bold">
                              {r.balance !== null && r.balance !== undefined
                                ? Number(r.balance).toLocaleString()
                                : ""}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {printModal.type === "balances_list" && printModal.data && (
                  <div className="space-y-3">
                    <div className="font-black text-sm">{printModal.data.title}</div>
                    <table className="w-full border-collapse border border-black text-right">
                      <thead>
                        <tr className="bg-slate-200">
                          <th className="border border-black p-1.5">الاسم</th>
                          <th className="border border-black p-1.5">التصنيف</th>
                          <th className="border border-black p-1.5">الهاتف</th>
                          <th className="border border-black p-1.5">الرصيد الحالي</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(printModal.data.rows || []).map((p, idx) => (
                          <tr key={idx}>
                            <td className="border border-black p-1.5 font-bold">{p.name}</td>
                            <td className="border border-black p-1.5">{p.category || "—"}</td>
                            <td className="border border-black p-1.5">{p.phone || "—"}</td>
                            <td className="border border-black p-1.5 font-bold">
                              {Number(p.balance || 0).toLocaleString()} ج.م
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {printModal.type === "inventory_balances" && printModal.data && (
                  <div className="space-y-3">
                    <div className="flex justify-between font-bold">
                      <span>تقرير أرصدة وتقييم الأصناف</span>
                      <span>إجمالي القيمة: {Number(printModal.data.totalValue || 0).toLocaleString()} ج.م</span>
                    </div>
                    <table className="w-full border-collapse border border-black text-right">
                      <thead>
                        <tr className="bg-slate-200">
                          <th className="border border-black p-1.5">الصنف</th>
                          <th className="border border-black p-1.5">التصنيف</th>
                          <th className="border border-black p-1.5">المخزن</th>
                          <th className="border border-black p-1.5">الرصيد</th>
                          <th className="border border-black p-1.5">التكلفة</th>
                          <th className="border border-black p-1.5">القيمة</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(printModal.data.rows || []).map((p, idx) => {
                          const c = Number(p.unitCost ?? p.price ?? 0);
                          const q = Number(p.stock || 0);
                          return (
                            <tr key={idx}>
                              <td className="border border-black p-1.5 font-bold">{p.name}</td>
                              <td className="border border-black p-1.5">{ITEM_TYPE_LABELS[p.itemType] || ""}</td>
                              <td className="border border-black p-1.5">{getWarehouseName(p.warehouse)}</td>
                              <td className="border border-black p-1.5">
                                {q} {p.unit}
                              </td>
                              <td className="border border-black p-1.5">{c.toLocaleString()}</td>
                              <td className="border border-black p-1.5 font-bold">
                                {(q * c).toLocaleString()} ج.م
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                {printModal.type === "voucher" && printModal.data && (
                  <div className="space-y-4">
                    <div className="text-center border-b border-black pb-2">
                      <span className="inline-block px-5 py-1 border-2 border-black rounded text-sm font-black">
                        {getVoucherTypeLabel(printModal.data.type)}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="border border-black p-2">
                        <span className="font-bold">رقم السند: </span>
                        <span className="font-mono font-bold">{printModal.data.id}</span>
                      </div>
                      <div className="border border-black p-2">
                        <span className="font-bold">التاريخ والوقت: </span>
                        <span>
                          {printModal.data.date} {printModal.data.time ? `— ${printModal.data.time}` : ""}
                        </span>
                      </div>
                      <div className="border border-black p-2 col-span-2">
                        <span className="font-bold">
                          {printModal.data.type === "receipt" || printModal.data.type === "supplier_receipt"
                            ? "استلمنا من السيد / السادة: "
                            : "صرفنا إلى السيد / السادة (البند): "}
                        </span>
                        <span className="font-black">{printModal.data.partyName}</span>
                      </div>
                      <div className="border border-black p-2">
                        <span className="font-bold">الخزينة / الحساب: </span>
                        <span>{formatTreasuryLabel(printModal.data.treasury)}</span>
                      </div>
                      <div className="border border-black p-2 bg-slate-100">
                        <span className="font-bold">المبلغ: </span>
                        <span className="text-base font-black">
                          {Number(printModal.data.amount || 0).toLocaleString()} ج.م
                        </span>
                      </div>
                      {(printModal.data.type === "receipt" ||
                        printModal.data.type === "customer_payout" ||
                        printModal.data.type === "payment" ||
                        printModal.data.type === "supplier_receipt") &&
                        printModal.data.previousBalance !== null &&
                        printModal.data.previousBalance !== undefined && (
                          <>
                            <div className="border border-black p-2 bg-slate-50">
                              <span className="font-bold">الرصيد قبل الحركة: </span>
                              <span className="font-black">
                                {Number(printModal.data.previousBalance || 0).toLocaleString()} ج.م
                              </span>
                            </div>
                            <div className="border border-black p-2 bg-emerald-50">
                              <span className="font-bold">الرصيد بعد الحركة: </span>
                              <span className="font-black">
                                {Number(printModal.data.newBalance || 0).toLocaleString()} ج.م
                              </span>
                            </div>
                          </>
                        )}
                      <div className="border border-black p-2 col-span-2 min-h-[48px]">
                        <span className="font-bold">وذلك عن / البيان: </span>
                        <span>{printModal.data.notes || "—"}</span>
                      </div>
                      <div className="border border-black p-2 col-span-2 text-[11px]">
                        <span className="font-bold">المسجل بواسطة: </span>
                        <span>{printModal.data.createdBy || "—"}</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-4 pt-8 text-center text-[11px] font-bold">
                      <div>
                        <div className="border-t border-black pt-1">توقيع المستلم</div>
                      </div>
                      <div>
                        <div className="border-t border-black pt-1">أمين الخزينة</div>
                      </div>
                      <div>
                        <div className="border-t border-black pt-1">المدير المالي</div>
                      </div>
                    </div>
                  </div>
                )}

                {printModal.type === "partner_statement" && printModal.data && (
                  <div className="space-y-3">
                    <div className="flex justify-between font-bold">
                      <span>كشف حساب الشريك: {printModal.data.partner?.name} ({printModal.data.partner?.sharePercent || 0}%)</span>
                      <span>الرصيد الحالي: {Number(printModal.data.partner?.balance || 0).toLocaleString()} ج.م ({Number(printModal.data.partner?.balance || 0) >= 0 ? "له" : "عليه"})</span>
                    </div>
                    <table className="w-full border-collapse border border-black text-right">
                      <thead>
                        <tr className="bg-slate-200">
                          <th className="border border-black p-1.5">التاريخ</th>
                          <th className="border border-black p-1.5">البيان</th>
                          <th className="border border-black p-1.5">الوسيلة</th>
                          <th className="border border-black p-1.5">مدين (مسحوبات)</th>
                          <th className="border border-black p-1.5">دائن (إيداع/أرباح)</th>
                          <th className="border border-black p-1.5">الرصيد</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(printModal.data.rows || []).map((r, idx) => (
                          <tr key={idx}>
                            <td className="border border-black p-1.5">{r.date}</td>
                            <td className="border border-black p-1.5">{r.description}</td>
                            <td className="border border-black p-1.5">{r.channel}</td>
                            <td className="border border-black p-1.5">{Number(r.debit || 0).toLocaleString()}</td>
                            <td className="border border-black p-1.5">{Number(r.credit || 0).toLocaleString()}</td>
                            <td className="border border-black p-1.5 font-bold">{Number(r.balance || 0).toLocaleString()} ج.م</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {printModal.type === "treasury_statement" && printModal.data && (
                  <div className="space-y-3">
                    <div className="flex justify-between font-bold">
                      <span>كشف حركة الخزينة: {printModal.data.treasury?.name} ({printModal.data.periodLabel || "الكل"})</span>
                      <span>رصيد نهاية الفترة: {Number(printModal.data.closingBalance ?? printModal.data.treasury?.balance ?? 0).toLocaleString()} ج.م</span>
                    </div>
                    <table className="w-full border-collapse border border-black text-right">
                      <thead>
                        <tr className="bg-slate-200">
                          <th className="border border-black p-1.5">التاريخ</th>
                          <th className="border border-black p-1.5">البيان</th>
                          <th className="border border-black p-1.5">وارد</th>
                          <th className="border border-black p-1.5">منصرف</th>
                          <th className="border border-black p-1.5">الرصيد</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(printModal.data.rows || []).map((r, idx) => (
                          <tr key={idx}>
                            <td className="border border-black p-1.5">{r.date}</td>
                            <td className="border border-black p-1.5">{r.description}</td>
                            <td className="border border-black p-1.5">{Number(r.inflow || 0).toLocaleString()}</td>
                            <td className="border border-black p-1.5">{Number(r.outflow || 0).toLocaleString()}</td>
                            <td className="border border-black p-1.5 font-bold">
                              {Number(r.balance || 0).toLocaleString()} ج.م
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {printModal.type === "daily_production" && printModal.data && (
                  <div className="space-y-3">
                    <div className="font-bold">تقرير الإنتاج والتكلفة بتاريخ: {printModal.data.date}</div>
                    <table className="w-full border-collapse border border-black text-right">
                      <thead>
                        <tr className="bg-slate-200">
                          <th className="border border-black p-1.5">رقم التشغيل</th>
                          <th className="border border-black p-1.5">المنتج</th>
                          <th className="border border-black p-1.5">الكمية</th>
                          <th className="border border-black p-1.5">إجمالي التكلفة</th>
                          <th className="border border-black p-1.5">تكلفة الوحدة</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(printModal.data.logs || []).map((l, idx) => (
                          <tr key={idx}>
                            <td className="border border-black p-1.5">{l.id}</td>
                            <td className="border border-black p-1.5 font-bold">{l.finishedName}</td>
                            <td className="border border-black p-1.5">{l.producedQty}</td>
                            <td className="border border-black p-1.5">
                              {Number(l.totalBatchCost || 0).toLocaleString()} ج.م
                            </td>
                            <td className="border border-black p-1.5 font-bold">
                              {Number(l.unitCost || 0).toLocaleString()} ج.م
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {printModal.type === "balance_sheet" && printModal.data && (
                  <div className="space-y-3">
                    <div className="font-black text-sm text-center">
                      قائمة المركز المالي كما في {printModal.data.config?.asOfDate || todayStr()}
                    </div>
                    <table className="w-full border-collapse border border-black text-right">
                      <tbody>
                        <tr>
                          <td className="border border-black p-1.5 font-bold">النقدية بالخزائن والبنوك</td>
                          <td className="border border-black p-1.5">
                            {Number(printModal.data.summary?.cashAndBankCurrent || 0).toLocaleString()} ج.م
                          </td>
                        </tr>
                        <tr>
                          <td className="border border-black p-1.5 font-bold">ذمم العملاء المدينة</td>
                          <td className="border border-black p-1.5">
                            {Number(printModal.data.summary?.customersReceivables || 0).toLocaleString()} ج.م
                          </td>
                        </tr>
                        <tr>
                          <td className="border border-black p-1.5 font-bold">إجمالي قيمة المخزون</td>
                          <td className="border border-black p-1.5">
                            {Number(printModal.data.summary?.totalInventoryValuation || 0).toLocaleString()} ج.م
                          </td>
                        </tr>
                        <tr>
                          <td className="border border-black p-1.5 font-bold">صافي الأصول الثابتة</td>
                          <td className="border border-black p-1.5">
                            {Number(printModal.data.summary?.netFixedAssets || 0).toLocaleString()} ج.م
                          </td>
                        </tr>
                        <tr className="bg-slate-200 font-black">
                          <td className="border border-black p-1.5">إجمالي الأصول</td>
                          <td className="border border-black p-1.5">
                            {Number(printModal.data.summary?.totalAssets || 0).toLocaleString()} ج.م
                          </td>
                        </tr>
                        <tr>
                          <td className="border border-black p-1.5 font-bold">ذمم الموردين الدائنة</td>
                          <td className="border border-black p-1.5">
                            {Number(printModal.data.summary?.suppliersPayables || 0).toLocaleString()} ج.م
                          </td>
                        </tr>
                        <tr className="bg-slate-200 font-black">
                          <td className="border border-black p-1.5">إجمالي الخصوم وحقوق الملكية</td>
                          <td className="border border-black p-1.5">
                            {Number(printModal.data.summary?.totalLiabilitiesAndEquity || 0).toLocaleString()} ج.م
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}

                {null}
              </div>
            </div>
          </div>
        )}

        {endorseModal.open && endorseModal.cheque && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 no-print">
            <form
              onSubmit={handleConfirmEndorseCheque}
              className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <h3 className="text-sm font-extrabold text-indigo-900">
                  تظهير شيك رقم {endorseModal.cheque.chequeNumber} لمورد
                </h3>
                <button
                  type="button"
                  onClick={() => setEndorseModal((prev) => ({ ...prev, open: false, cheque: null }))}
                  className="text-xs font-bold text-slate-500 hover:text-slate-800"
                >
                  إغلاق
                </button>
              </div>
              <div className="rounded-xl bg-indigo-50 border border-indigo-200 p-3 text-xs space-y-1">
                <div><strong>العميل:</strong> {endorseModal.cheque.customerName}</div>
                <div><strong>البنك:</strong> {endorseModal.cheque.bankName}</div>
                <div><strong>المبلغ:</strong> {Number(endorseModal.cheque.amount || 0).toLocaleString()} ج.م</div>
                <div><strong>تاريخ الاستحقاق:</strong> {endorseModal.cheque.dueDate}</div>
              </div>
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">بحث عن المورد</label>
                  <input
                    type="text"
                    value={endorseModal.supplierSearch}
                    onChange={(e) => {
                      const q = e.target.value;
                      const ql = q.trim().toLowerCase();
                      const found = activeSuppliers.filter(
                        (s) =>
                          (s.name || "").toLowerCase().includes(ql) ||
                          (s.phone || "").toLowerCase().includes(ql)
                      );
                      setEndorseModal((prev) => ({
                        ...prev,
                        supplierSearch: q,
                        supplierId: found[0]?.id || prev.supplierId,
                      }));
                    }}
                    placeholder="اكتب اسم المورد أو الهاتف..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">اختر المورد المستلم للشيك</label>
                  <select
                    required
                    value={endorseModal.supplierId}
                    onChange={(e) => setEndorseModal((prev) => ({ ...prev, supplierId: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-indigo-400 bg-white font-bold"
                  >
                    {activeSuppliers
                      .filter((s) => {
                        const ql = (endorseModal.supplierSearch || "").trim().toLowerCase();
                        return !ql || (s.name || "").toLowerCase().includes(ql) || (s.phone || "").toLowerCase().includes(ql);
                      })
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} (رصيد: {Number(s.balance || 0).toLocaleString()} ج.م)
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">تاريخ التظهير</label>
                  <input
                    type="date"
                    required
                    value={endorseModal.date}
                    onChange={(e) => setEndorseModal((prev) => ({ ...prev, date: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">ملاحظات (اختياري)</label>
                  <input
                    type="text"
                    value={endorseModal.notes}
                    onChange={(e) => setEndorseModal((prev) => ({ ...prev, notes: e.target.value }))}
                    placeholder="تفاصيل التسليم أو الملاحظات..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEndorseModal((prev) => ({ ...prev, open: false, cheque: null }))}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-800 text-xs font-bold"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold"
                >
                  تأكيد التظهير للمورد
                </button>
              </div>
            </form>
          </div>
        )}

        <footer className="bg-white border-t border-slate-200 py-3 px-4 text-center text-xs text-slate-600 font-semibold no-print">
          {FACTORY_INFO.copyright}
        </footer>
      </div>
    </AppErrorBoundary>
  );
};

export default App;
