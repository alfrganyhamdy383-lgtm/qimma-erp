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
  generalManager: "حمدي الفرجاني",
  financialManager: "محمود فوزي سالم",
  copyright: "جميع الحقوق محفوظة للمهندس محمود فوزي سالم 01007895652",
};

const SESSION_STORAGE_KEY = "qimma_erp_current_user";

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
      "dashboard", "sales", "purchases", "inventory", "warehouses",
      "production", "treasury", "accounts", "reports", "balance_sheet", "audit", "users",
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
      "dashboard", "sales", "purchases", "inventory", "warehouses",
      "production", "treasury", "accounts", "reports", "balance_sheet", "audit", "users",
    ],
  },
  {
    id: "u-rep1",
    name: "مندوب مبيعات - كفر الشيخ",
    username: "sales1",
    password: "123",
    role: "مندوب مبيعات",
    active: true,
    permissions: ["dashboard", "sales", "accounts", "reports"],
  },
  {
    id: "u-wh",
    name: "أمين مخازن وإنتاج",
    username: "store1",
    password: "123",
    role: "أمين مخزن",
    active: true,
    permissions: ["dashboard", "inventory", "warehouses", "production", "purchases"],
  },
];

const INITIAL_UNITS = ["كجم", "لتر", "قطعة", "كرتونة", "جركن", "صفيحة"];

const INITIAL_PARTNERS = [
  { id: "p-gm", name: "حمدي الفرجاني" },
  { id: "p-fm", name: "محمود فوزي سالم" },
];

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
  commercial: "صنف تجاري (شراء وبيع)",
  versatile: "صنف متنوع (شراء وبيع وتصنيع)",
};

const WAREHOUSE_LABELS = {
  raw_store: "مخزن الخامات",
  semi_store: "مخزن الإنتاج / النصف مصنع",
  finished_store: "مخزن التام",
};

const getDefaultWarehouseForType = (itemType) => {
  if (itemType === "raw") return "raw_store";
  if (itemType === "semi_finished") return "semi_store";
  if (itemType === "commercial") return "finished_store";
  return "finished_store";
};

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
    return { key: "week", label: "الأسبوع الحالي (السبت إلى الجمعة)", startDate: fmt(start), endDate: fmt(end) };
  }
  if (periodKey === "year") {
    const y = safeBase.getFullYear();
    return { key: "year", label: `السنة المالية ${y}`, startDate: `${y}-01-01`, endDate: `${y}-12-31` };
  }
  const y = safeBase.getFullYear();
  const m = safeBase.getMonth();
  const start = new Date(y, m, 1);
  const end = new Date(y, m + 1, 0);
  return { key: "month", label: `الشهر الحالي (${fmt(start)} إلى ${fmt(end)})`, startDate: fmt(start), endDate: fmt(end) };
};

const isDateInRange = (dateStr, startDate, endDate) => dateStr && dateStr >= startDate && dateStr <= endDate;

const NAV_ITEMS = [
  { id: "dashboard", label: "لوحة القيادة والنسخ", icon: "LayoutDashboard" },
  { id: "sales", label: "المبيعات والمرتجعات", icon: "ShoppingCart" },
  { id: "purchases", label: "المشتريات والمرتجعات", icon: "Truck" },
  { id: "inventory", label: "المخازن والأصناف", icon: "Boxes" },
  { id: "warehouses", label: "شاشة المخازن", icon: "Warehouse" },
  { id: "production", label: "الإنتاج والتكلفة", icon: "Factory" },
  { id: "treasury", label: "الخزائن والمصروفات", icon: "Wallet" },
  { id: "accounts", label: "العملاء والموردون والحساب المشترك", icon: "FileSpreadsheet" },
  { id: "reports", label: "التقارير وكشف الحساب", icon: "FileText" },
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
  const [unitsList, setUnitsList] = useState(INITIAL_UNITS);
  const [partnersList, setPartnersList] = useState(INITIAL_PARTNERS);
  const [partnerDraws, setPartnerDraws] = useState([]);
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
  const [balanceSheetConfig, setBalanceSheetConfig] = useState(INITIAL_BALANCE_SHEET_CONFIG);

  // شاشة المخازن المنفصلة
  const [selectedWarehouseTab, setSelectedWarehouseTab] = useState("raw_store");
  const [warehouseSearch, setWarehouseSearch] = useState("");

  // شاشة التقارير المستقلة (بحث فوري)
  const [reportKind, setReportKind] = useState("customer");
  const [reportSearch, setReportSearch] = useState("");

  // جاري الشركاء
  const [partnerDrawForm, setPartnerDrawForm] = useState({
    partnerId: INITIAL_PARTNERS[0]?.id || "",
    treasuryId: "cash",
    amount: "",
    date: todayStr(),
    notes: "",
  });

  // تعديل الخزينة
  const [editingTreasuryId, setEditingTreasuryId] = useState(null);
  const [editingTreasuryForm, setEditingTreasuryForm] = useState({ name: "", openingBalance: 0 });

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
    open: false, store: "finished", id: "", name: "", unit: "كجم",
    itemType: "finished", warehouse: "finished_store", actualStock: 0,
    unitCost: 0, price: 0, minStock: 0, reason: "",
  });
  const [showArchivedItems, setShowArchivedItems] = useState(false);

  const latestStateRef = useRef({});
  latestStateRef.current = {
    users, unitsList, partnersList, partnerDraws,
    finishedGoods, rawMaterials, customers, suppliers, accountsTree,
    treasuriesList, invoices, vouchers, treasuryTransfers, productionLogs,
    stockAdjustments, nettingEntries, auditLogs, deletedRecords,
    partyProductPrices, balanceSheetConfig,
  };

  const [printModal, setPrintModal] = useState({ open: false, type: "invoice", paperSize: "a4", data: null });
  const [invoiceHistorySearchName, setInvoiceHistorySearchName] = useState("");
  const [invoiceHistorySearchDate, setInvoiceHistorySearchDate] = useState("");

  const [invoiceCustomerCategory, setInvoiceCustomerCategory] = useState("ALL");
  const [invoicePartySearch, setInvoicePartySearch] = useState("");
  const [invoiceSalesStoreSource, setInvoiceSalesStoreSource] = useState("finished_all");
  const [invoiceForm, setInvoiceForm] = useState({
    editingId: null, kind: "sale", partyId: "", date: todayStr(), driverName: "",
    paymentMethod: "credit", selectedProductId: "", qty: 1, customPrice: "", items: [], paidAmount: 0,
  });

  const [deleteConfirm, setDeleteConfirm] = useState(null);
  const [newTreasuryForm, setNewTreasuryForm] = useState({ name: "", kind: "cash", openingBalance: 0 });
  const [transferForm, setTransferForm] = useState({ fromId: "cash", toId: "bank", amount: "", date: todayStr(), notes: "" });
  const [selectedTreasuryId, setSelectedTreasuryId] = useState("cash");
  const [editingVoucherId, setEditingVoucherId] = useState(null);
  const [voucherForm, setVoucherForm] = useState({ type: "receipt", partyId: "", treasury: "cash", amount: "", date: todayStr(), notes: "" });

  const [newProductForm, setNewProductForm] = useState({
    store: "finished", itemType: "commercial", warehouse: "finished_store",
    name: "", unit: "كجم", openingStock: 0, minStock: 0, price: 0, costPrice: 0,
  });

  const [editingProductionId, setEditingProductionId] = useState(null);
  const [productionForm, setProductionForm] = useState({
    finishedId: "", producedQty: 0, directLaborCost: 0, indirectOverheadCost: 0, date: todayStr(), consumptions: [],
  });
  const [dailyReportDate, setDailyReportDate] = useState(todayStr());

  const [editingPartyId, setEditingPartyId] = useState(null);
  const [newPartyForm, setNewPartyForm] = useState({
    kind: "customer", isCustomer: true, isSupplier: false, name: "", category: "", phone: "",
    openingCustomerBalance: 0, openingSupplierBalance: 0,
  });
  const [customerCategoryFilter, setCustomerCategoryFilter] = useState("ALL");
  const [supplierCategoryFilter, setSupplierCategoryFilter] = useState("ALL");
  const [showArchivedParties, setShowArchivedParties] = useState(false);

  const [editingUserId, setEditingUserId] = useState(null);
  const [userForm, setUserForm] = useState({
    name: "", username: "", password: "", role: "مندوب مبيعات", active: true, permissions: ["dashboard", "sales", "accounts", "reports"],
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
    const unsubscribeSnapshot = onSnapshot(stateDocRef, (snap) => {
      if (!snap.exists()) return;
      const data = snap.data();
      if (Array.isArray(data.users) && data.users.length) setUsers(data.users);
      if (Array.isArray(data.unitsList) && data.unitsList.length) setUnitsList(data.unitsList);
      if (Array.isArray(data.partnersList) && data.partnersList.length) setPartnersList(data.partnersList);
      if (Array.isArray(data.partnerDraws)) setPartnerDraws(data.partnerDraws);
      if (Array.isArray(data.finishedGoods)) setFinishedGoods(data.finishedGoods);
      if (Array.isArray(data.rawMaterials)) setRawMaterials(data.rawMaterials);
      if (Array.isArray(data.customers)) setCustomers(data.customers);
      if (Array.isArray(data.suppliers)) setSuppliers(data.suppliers);
      if (Array.isArray(data.accountsTree) && data.accountsTree.length) setAccountsTree(data.accountsTree);
      if (Array.isArray(data.treasuriesList) && data.treasuriesList.length) setTreasuriesList(data.treasuriesList);
      if (Array.isArray(data.invoices)) setInvoices(data.invoices);
      if (Array.isArray(data.vouchers)) setVouchers(data.vouchers);
      if (Array.isArray(data.treasuryTransfers)) setTreasuryTransfers(data.treasuryTransfers);
      if (Array.isArray(data.productionLogs)) setProductionLogs(data.productionLogs);
      if (Array.isArray(data.stockAdjustments)) setStockAdjustments(data.stockAdjustments);
      if (Array.isArray(data.nettingEntries)) setNettingEntries(data.nettingEntries);
      if (Array.isArray(data.auditLogs)) setAuditLogs(data.auditLogs);
      if (Array.isArray(data.deletedRecords)) setDeletedRecords(data.deletedRecords);
      if (data.partyProductPrices && typeof data.partyProductPrices === "object") setPartyProductPrices(data.partyProductPrices);
      if (data.balanceSheetConfig && typeof data.balanceSheetConfig === "object") {
        setBalanceSheetConfig((prev) => ({ ...prev, ...data.balanceSheetConfig }));
      }
    });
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
    return [entry, ...baseLogs];
  };

  // إضافة وحدة قياس جديدة من القائمة المنسدلة
  const handleAddUnitPrompt = async () => {
    const rawName = window.prompt("أدخل اسم وحدة القياس الجديدة (مثال: كرتونة، جركن، طن):");
    const clean = (rawName || "").trim();
    if (!clean) return;
    const exists = unitsList.find((u) => u.toLowerCase() === clean.toLowerCase());
    if (exists) {
      setNewProductForm((prev) => ({ ...prev, unit: exists }));
      showToast("وحدة القياس موجودة بالفعل وتم اختيارها.");
      return;
    }
    const nextUnits = [...unitsList, clean];
    setUnitsList(nextUnits);
    setNewProductForm((prev) => ({ ...prev, unit: clean }));
    await persistCloudState({ unitsList: nextUnits });
    showToast(`تمت إضافة وحدة القياس "${clean}".`);
  };

  // تعديل اسم الخزينة ورصيد أول المدة
  const handleSaveTreasuryEdit = async (trId) => {
    const name = editingTreasuryForm.name.trim();
    const newOpening = Number(editingTreasuryForm.openingBalance || 0);
    if (!name) return;
    const nextList = treasuriesList.map((t) => {
      if (t.id !== trId) return t;
      const oldOpening = Number(t.openingBalance || 0);
      const diff = newOpening - oldOpening;
      return {
        ...t,
        name,
        openingBalance: newOpening,
        balance: Number((Number(t.balance || 0) + diff).toFixed(2)),
      };
    });
    const nextAudit = appendAuditLog("تعديل خزينة", `تعديل بيانات الخزينة (${name}) ورصيد أول المدة إلى ${newOpening}`, newOpening, true);
    setTreasuriesList(nextList);
    setAuditLogs(nextAudit);
    setEditingTreasuryId(null);
    await persistCloudState({ treasuriesList: nextList, auditLogs: nextAudit });
    showToast("تم تعديل الخزينة وإعادة حساب الرصيد الحالي.");
  };

  // حذف الخزينة (يُمنع إذا كان عليها حركات)
  const handleDeleteTreasury = async (tr) => {
    const hasTx =
      invoices.some((inv) => inv.paymentMethod === tr.id && inv.status !== "deleted") ||
      vouchers.some((v) => v.treasury === tr.id) ||
      treasuryTransfers.some((tf) => tf.fromId === tr.id || tf.toId === tr.id) ||
      partnerDraws.some((pd) => pd.treasuryId === tr.id);

    if (hasTx) {
      showToast("لا يمكن حذف الخزينة لوجود حركات مالية مرتبطة بها.", "error");
      return;
    }
    const nextList = treasuriesList.filter((t) => t.id !== tr.id);
    setTreasuriesList(nextList);
    if (selectedTreasuryId === tr.id) setSelectedTreasuryId(nextList[0]?.id || "");
    await persistCloudState({ treasuriesList: nextList });
    showToast("تم حذف الخزينة.");
  };

  // سحب فلوس جاري شركاء
  const handleAddPartnerDraw = async (e) => {
    e.preventDefault();
    const amt = Number(partnerDrawForm.amount || 0);
    if (amt <= 0) {
      showToast("يرجى إدخال مبلغ سحب صحيح أكبر من صفر.", "error");
      return;
    }
    const partner = partnersList.find((p) => p.id === partnerDrawForm.partnerId) || partnersList[0];
    const tr = treasuriesList.find((t) => t.id === partnerDrawForm.treasuryId);
    if (!partner || !tr) {
      showToast("يرجى اختيار الشريك والخزينة.", "error");
      return;
    }
    const nextTreasuries = treasuriesList.map((t) =>
      t.id === tr.id ? { ...t, balance: Number((Number(t.balance || 0) - amt).toFixed(2)) } : t
    );
    const drawEntry = {
      id: `PD-${Date.now().toString().slice(-6)}`,
      partnerId: partner.id,
      partnerName: partner.name,
      treasuryId: tr.id,
      treasuryName: `${TREASURY_KIND_LABELS[tr.kind] || "خزينة"} - ${tr.name}`,
      amount: amt,
      date: partnerDrawForm.date || todayStr(),
      time: nowTimeStr(),
      notes: partnerDrawForm.notes.trim() || "سحب جاري شريك",
      createdBy: currentUser?.name || "مستخدم",
    };
    const nextDraws = [drawEntry, ...partnerDraws];
    const nextAudit = appendAuditLog(
      "سحب جاري شركاء",
      `سحب ${amt.toLocaleString()} ج.م جاري شريك (${partner.name}) من (${drawEntry.treasuryName})`,
      amt,
      true
    );
    setTreasuriesList(nextTreasuries);
    setPartnerDraws(nextDraws);
    setAuditLogs(nextAudit);
    await persistCloudState({ treasuriesList: nextTreasuries, partnerDraws: nextDraws, auditLogs: nextAudit });
    setPartnerDrawForm((prev) => ({ ...prev, amount: "", notes: "" }));
    showToast("تم تسجيل سحب جاري الشريك وخصمه من الخزينة.");
  };

  const handleResetSystemToZero = async () => {
    if (!isExecutiveManager) {
      showToast("هذه الصلاحية متاحة للمدير العام والمدير المالي فقط.", "error");
      return;
    }
    if (!window.confirm("هل أنت متأكد من تصفير كافة الأرصدة ومسح جميع العمليات؟")) return;
    const zeroState = {
      users, unitsList: INITIAL_UNITS, partnersList: INITIAL_PARTNERS, partnerDraws: [],
      finishedGoods: [], rawMaterials: [], customers: [], suppliers: [],
      accountsTree: INITIAL_ACCOUNTS_TREE, treasuriesList: INITIAL_TREASURIES_LIST,
      invoices: [], vouchers: [], treasuryTransfers: [], productionLogs: [],
      stockAdjustments: [], nettingEntries: [], auditLogs: [], deletedRecords: [],
      partyProductPrices: {}, balanceSheetConfig: INITIAL_BALANCE_SHEET_CONFIG,
    };
    setUnitsList(INITIAL_UNITS);
    setPartnersList(INITIAL_PARTNERS);
    setPartnerDraws([]);
    setFinishedGoods([]);
    setRawMaterials([]);
    setCustomers([]);
    setSuppliers([]);
    setAccountsTree(INITIAL_ACCOUNTS_TREE);
    setTreasuriesList(INITIAL_TREASURIES_LIST);
    setInvoices([]);
    setVouchers([]);
    setTreasuryTransfers([]);
    setProductionLogs([]);
    setStockAdjustments([]);
    setNettingEntries([]);
    setAuditLogs([]);
    setDeletedRecords([]);
    setPartyProductPrices({});
    setBalanceSheetConfig(INITIAL_BALANCE_SHEET_CONFIG);
    await persistCloudState(zeroState, true);
    showToast("تم تصفير النظام بالكامل.");
  };

  const handleExportBackup = () => {
    if (!isExecutiveManager) return;
    const backupPayload = { exportedAt: new Date().toISOString(), factory: FACTORY_INFO.name, data: latestStateRef.current };
    const blob = new Blob([JSON.stringify(backupPayload, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `qimma-backup-${todayStr()}.json`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast("تم تنزيل النسخة الاحتياطية.");
  };

  const handleImportBackupFile = async (e) => {
    if (!isExecutiveManager) return;
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const d = parsed?.data || parsed;
      const nextState = {
        users: Array.isArray(d.users) && d.users.length ? d.users : INITIAL_USERS,
        unitsList: Array.isArray(d.unitsList) && d.unitsList.length ? d.unitsList : INITIAL_UNITS,
        partnersList: Array.isArray(d.partnersList) && d.partnersList.length ? d.partnersList : INITIAL_PARTNERS,
        partnerDraws: Array.isArray(d.partnerDraws) ? d.partnerDraws : [],
        finishedGoods: Array.isArray(d.finishedGoods) ? d.finishedGoods : [],
        rawMaterials: Array.isArray(d.rawMaterials) ? d.rawMaterials : [],
        customers: Array.isArray(d.customers) ? d.customers : [],
        suppliers: Array.isArray(d.suppliers) ? d.suppliers : [],
        accountsTree: Array.isArray(d.accountsTree) && d.accountsTree.length ? d.accountsTree : INITIAL_ACCOUNTS_TREE,
        treasuriesList: Array.isArray(d.treasuriesList) && d.treasuriesList.length ? d.treasuriesList : INITIAL_TREASURIES_LIST,
        invoices: Array.isArray(d.invoices) ? d.invoices : [],
        vouchers: Array.isArray(d.vouchers) ? d.vouchers : [],
        treasuryTransfers: Array.isArray(d.treasuryTransfers) ? d.treasuryTransfers : [],
        productionLogs: Array.isArray(d.productionLogs) ? d.productionLogs : [],
        stockAdjustments: Array.isArray(d.stockAdjustments) ? d.stockAdjustments : [],
        nettingEntries: Array.isArray(d.nettingEntries) ? d.nettingEntries : [],
        auditLogs: Array.isArray(d.auditLogs) ? d.auditLogs : [],
        deletedRecords: Array.isArray(d.deletedRecords) ? d.deletedRecords : [],
        partyProductPrices: d.partyProductPrices || {},
        balanceSheetConfig: { ...INITIAL_BALANCE_SHEET_CONFIG, ...(d.balanceSheetConfig || {}) },
      };
      setUsers(nextState.users);
      setUnitsList(nextState.unitsList);
      setPartnersList(nextState.partnersList);
      setPartnerDraws(nextState.partnerDraws);
      setFinishedGoods(nextState.finishedGoods);
      setRawMaterials(nextState.rawMaterials);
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
      setPartyProductPrices(nextState.partyProductPrices);
      setBalanceSheetConfig(nextState.balanceSheetConfig);
      await persistCloudState(nextState, true);
      showToast("تم استيراد النسخة الاحتياطية بنجاح.");
    } catch {
      showToast("تعذر قراءة ملف النسخة الاحتياطية.", "error");
    } finally {
      e.target.value = "";
    }
  };

  const handleLogin = (e) => {
    e.preventDefault();
    const matched = users.find(
      (u) => u.username.trim().toLowerCase() === loginForm.username.trim().toLowerCase() && u.password === loginForm.password
    );
    if (!matched) return setLoginError("اسم المستخدم أو كلمة المرور غير صحيحة.");
    if (!matched.active) return setLoginError("هذا الحساب موقوف حالياً.");
    setCurrentUser(matched);
    try { localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(matched)); } catch {}
    setLoginError("");
    setActiveTab(matched.permissions?.[0] || "dashboard");
    showToast(`مرحباً بك ${matched.name}`);
  };

  const handleLogout = () => {
    setCurrentUser(null);
    setLoginForm({ username: "", password: "" });
    try { localStorage.removeItem(SESSION_STORAGE_KEY); } catch {}
  };

  const allowedNavItems = useMemo(
    () => (!currentUser ? [] : NAV_ITEMS.filter((item) => currentUser.permissions?.includes(item.id))),
    [currentUser]
  );

  const treasuryMap = useMemo(() => {
    const map = {};
    treasuriesList.forEach((t) => { map[t.id] = t; });
    return map;
  }, [treasuriesList]);

  const formatTreasuryLabel = (trId) => {
    if (trId === "credit") return "آجل (على الحساب)";
    const tr = treasuryMap[trId];
    if (!tr) return trId;
    return `${TREASURY_KIND_LABELS[tr.kind] || "خزينة"} - ${tr.name}`;
  };

  const activeCustomers = useMemo(() => customers.filter((c) => !c.archived && c.isCustomer !== false), [customers]);
  const activeSuppliers = useMemo(() => suppliers.filter((s) => !s.archived && s.isSupplier !== false), [suppliers]);

  const jointAccounts = useMemo(() => {
    const byNameMap = new Map();
    customers.forEach((c) => {
      const key = (c.name || "").trim().toLowerCase();
      if (!key) return;
      byNameMap.set(key, { key, name: c.name, phone: c.phone || "", category: c.category || "", customerObj: c, supplierObj: null, isCustomer: c.isCustomer !== false, isSupplier: Boolean(c.isSupplier) });
    });
    suppliers.forEach((s) => {
      const key = (s.name || "").trim().toLowerCase();
      if (!key) return;
      const existing = byNameMap.get(key);
      if (existing) {
        existing.supplierObj = s;
        existing.isSupplier = s.isSupplier !== false;
      } else {
        byNameMap.set(key, { key, name: s.name, phone: s.phone || "", category: s.category || "", customerObj: null, supplierObj: s, isCustomer: Boolean(s.isCustomer), isSupplier: s.isSupplier !== false });
      }
    });
    return Array.from(byNameMap.values()).filter((item) => item.isCustomer && item.isSupplier);
  }, [customers, suppliers]);

  const allInventoryItems = useMemo(() => {
    const raws = rawMaterials.map((r) => ({ ...r, _store: "raw", itemType: r.itemType || "raw", warehouse: r.warehouse || getDefaultWarehouseForType(r.itemType || "raw") }));
    const fins = finishedGoods.map((f) => ({ ...f, _store: "finished", itemType: f.itemType || "finished", warehouse: f.warehouse || getDefaultWarehouseForType(f.itemType || "finished") }));
    return [...raws, ...fins];
  }, [rawMaterials, finishedGoods]);

  const productionComponentOptions = useMemo(
    () => allInventoryItems.filter((item) => !item.archived && item.itemType !== "finished" && item.itemType !== "commercial"),
    [allInventoryItems]
  );

  const producibleTargets = useMemo(
    () => finishedGoods.filter((f) => !f.archived && (f.itemType === "finished" || f.itemType === "semi_finished" || f.itemType === "versatile")),
    [finishedGoods]
  );

  const periodRange = useMemo(() => getPeriodRange(dashboardPeriod, dashboardRefDate), [dashboardPeriod, dashboardRefDate]);
  const periodInvoices = useMemo(() => invoices.filter((inv) => inv.status !== "deleted" && isDateInRange(inv.date, periodRange.startDate, periodRange.endDate)), [invoices, periodRange]);
  const periodVouchers = useMemo(() => vouchers.filter((v) => isDateInRange(v.date, periodRange.startDate, periodRange.endDate)), [vouchers, periodRange]);
  const periodNetSales = useMemo(() => periodInvoices.reduce((s, inv) => inv.kind === "sale" ? s + Number(inv.total || 0) : inv.kind === "sale_return" ? s - Number(inv.total || 0) : s, 0), [periodInvoices]);
  const periodNetPurchases = useMemo(() => periodInvoices.reduce((s, inv) => inv.kind === "purchase" ? s + Number(inv.total || 0) : inv.kind === "purchase_return" ? s - Number(inv.total || 0) : s, 0), [periodInvoices]);
  const periodTotalExpenses = useMemo(() => periodVouchers.filter((v) => v.type === "expense").reduce((s, v) => s + Number(v.amount || 0), 0), [periodVouchers]);
  const totalCustomersBalance = useMemo(() => activeCustomers.reduce((s, c) => s + Number(c.balance || 0), 0), [activeCustomers]);
  const totalSuppliersBalance = useMemo(() => activeSuppliers.reduce((s, sItem) => s + Number(sItem.balance || 0), 0), [activeSuppliers]);

  const customerCategories = useMemo(() => Array.from(new Set(customers.map((c) => (c.category || "").trim()).filter(Boolean))), [customers]);
  const supplierCategories = useMemo(() => Array.from(new Set(suppliers.map((s) => (s.category || "").trim()).filter(Boolean))), [suppliers]);

  const getCatalogForKind = (kind) => {
    if (kind === "sale" || kind === "sale_return") {
      if (invoiceSalesStoreSource === "raw_store") return rawMaterials.filter((r) => !r.archived);
      if (invoiceSalesStoreSource === "semi_store") return allInventoryItems.filter((it) => !it.archived && it.itemType === "semi_finished");
      return finishedGoods.filter((f) => !f.archived);
    }
    // في الشراء نسمح بالخامات + الأصناف التجارية + الأصناف المتنوعة
    return allInventoryItems.filter((it) => !it.archived && (it.itemType === "raw" || it.itemType === "commercial" || it.itemType === "versatile"));
  };

  const getPartyListForKind = (kind) => {
    const q = invoicePartySearch.trim().toLowerCase();
    if (kind === "sale" || kind === "sale_return") {
      return activeCustomers.filter((c) => (invoiceCustomerCategory === "ALL" || (c.category || "") === invoiceCustomerCategory) && (!q || c.name.toLowerCase().includes(q) || (c.phone || "").includes(q)));
    }
    return activeSuppliers.filter((s) => !q || s.name.toLowerCase().includes(q) || (s.phone || "").includes(q));
  };

  const getSuggestedPrice = (partyId, productId, fallbackPrice = 0) => {
    const key = `${partyId}__${productId}`;
    return partyProductPrices[key] !== undefined ? Number(partyProductPrices[key]) : Number(fallbackPrice || 0);
  };

  const handleAddItemToInvoice = () => {
    const catalog = getCatalogForKind(invoiceForm.kind);
    const prod = catalog.find((p) => p.id === invoiceForm.selectedProductId) || catalog[0];
    if (!prod) return showToast("لا توجد أصناف متاحة.", "error");
    const partyList = getPartyListForKind(invoiceForm.kind);
    const activePartyId = invoiceForm.partyId || partyList[0]?.id || "";
    const qty = Math.max(0.01, Number(invoiceForm.qty || 1));
    const price = invoiceForm.customPrice !== "" ? Math.max(0, Number(invoiceForm.customPrice)) : getSuggestedPrice(activePartyId, prod.id, prod.price);
    const sourceStore = prod._store || "finished";
    setInvoiceForm((prev) => {
      const nextItems = [...prev.items, { productId: prod.id, name: prod.name, unit: prod.unit, qty, price, unitCost: Number(prod.unitCost ?? prod.price ?? 0), sourceStore, total: Number((qty * price).toFixed(2)) }];
      const grandTotal = nextItems.reduce((s, x) => s + Number(x.total || 0), 0);
      return { ...prev, partyId: activePartyId, items: nextItems, paidAmount: prev.paymentMethod === "credit" ? 0 : grandTotal, customPrice: "" };
    });
  };

  const revertInvoiceImpact = (inv, { nextFinished, nextRaw, nextCustomers, nextSuppliers, nextTreasuriesList }) => {
    const updatedFinished = nextFinished.map((p) => ({ ...p }));
    const updatedRaw = nextRaw.map((p) => ({ ...p }));
    const updatedCustomers = nextCustomers.map((c) => ({ ...c }));
    const updatedSuppliers = nextSuppliers.map((s) => ({ ...s }));
    const updatedTreasuries = nextTreasuriesList.map((t) => ({ ...t }));

    (inv.items || []).forEach((item) => {
      const isRawLine = item.sourceStore === "raw" || updatedRaw.some((r) => r.id === item.productId);
      const target = (isRawLine ? updatedRaw : updatedFinished).find((p) => p.id === item.productId);
      if (target) target.stock = Number((Number(target.stock) + (inv.kind === "sale" || inv.kind === "purchase_return" ? Number(item.qty) : -Number(item.qty))).toFixed(2));
    });
    const paid = Number(inv.paidAmount || 0);
    if (paid > 0 && inv.paymentMethod !== "credit") {
      const tr = updatedTreasuries.find((t) => t.id === inv.paymentMethod);
      if (tr) tr.balance = Number((Number(tr.balance) + (inv.kind === "sale" || inv.kind === "purchase_return" ? -paid : paid)).toFixed(2));
    }
    const netDelta = Number(inv.total || 0) - paid;
    if (inv.partyType === "customer") {
      const cust = updatedCustomers.find((c) => c.id === inv.partyId);
      if (cust) cust.balance = Number((Number(cust.balance || 0) + (inv.kind === "sale" ? -netDelta : netDelta)).toFixed(2));
    } else {
      const supp = updatedSuppliers.find((s) => s.id === inv.partyId);
      if (supp) supp.balance = Number((Number(supp.balance || 0) + (inv.kind === "purchase" ? -netDelta : netDelta)).toFixed(2));
    }
    return { nextFinished: updatedFinished, nextRaw: updatedRaw, nextCustomers: updatedCustomers, nextSuppliers: updatedSuppliers, nextTreasuriesList: updatedTreasuries };
  };

  const applyInvoiceImpact = (inv, { nextFinished, nextRaw, nextCustomers, nextSuppliers, nextTreasuriesList }) => {
    const updatedFinished = nextFinished.map((p) => ({ ...p }));
    const updatedRaw = nextRaw.map((p) => ({ ...p }));
    const updatedCustomers = nextCustomers.map((c) => ({ ...c }));
    const updatedSuppliers = nextSuppliers.map((s) => ({ ...s }));
    const updatedTreasuries = nextTreasuriesList.map((t) => ({ ...t }));

    (inv.items || []).forEach((item) => {
      const isRawLine = item.sourceStore === "raw" || updatedRaw.some((r) => r.id === item.productId);
      const target = (isRawLine ? updatedRaw : updatedFinished).find((p) => p.id === item.productId);
      if (target) target.stock = Number((Number(target.stock) + (inv.kind === "sale" || inv.kind === "purchase_return" ? -Number(item.qty) : Number(item.qty))).toFixed(2));
    });
    const paid = inv.paymentMethod === "credit" ? 0 : Math.max(0, Number(inv.paidAmount || 0));
    if (paid > 0) {
      const tr = updatedTreasuries.find((t) => t.id === inv.paymentMethod);
      if (tr) tr.balance = Number((Number(tr.balance) + (inv.kind === "sale" || inv.kind === "purchase_return" ? paid : -paid)).toFixed(2));
    }
    let previousBalance = 0, newBalance = 0;
    const netDelta = Number(inv.total || 0) - paid;
    if (inv.partyType === "customer") {
      const cust = updatedCustomers.find((c) => c.id === inv.partyId);
      if (cust) { previousBalance = Number(cust.balance || 0); newBalance = Number((previousBalance + (inv.kind === "sale" ? netDelta : -netDelta)).toFixed(2)); cust.balance = newBalance; }
    } else {
      const supp = updatedSuppliers.find((s) => s.id === inv.partyId);
      if (supp) { previousBalance = Number(supp.balance || 0); newBalance = Number((previousBalance + (inv.kind === "purchase" ? netDelta : -netDelta)).toFixed(2)); supp.balance = newBalance; }
    }
    return { finalInvoice: { ...inv, paidAmount: paid, previousBalance, newBalance }, nextFinished: updatedFinished, nextRaw: updatedRaw, nextCustomers: updatedCustomers, nextSuppliers: updatedSuppliers, nextTreasuriesList: updatedTreasuries };
  };

  const handleSaveInvoice = async (e) => {
    e.preventDefault();
    if (!invoiceForm.items.length) return showToast("يرجى إضافة صنف واحد على الأقل.", "error");
    const partyList = getPartyListForKind(invoiceForm.kind);
    const party = partyList.find((p) => p.id === invoiceForm.partyId) || partyList[0];
    if (!party) return showToast("يرجى اختيار عميل أو مورد.", "error");
    const grandTotal = Number(invoiceForm.items.reduce((s, it) => s + Number(it.total || 0), 0).toFixed(2));
    let workingState = { nextFinished: finishedGoods, nextRaw: rawMaterials, nextCustomers: customers, nextSuppliers: suppliers, nextTreasuriesList: treasuriesList };
    const isEditing = Boolean(invoiceForm.editingId);
    const existing = isEditing ? invoices.find((inv) => inv.id === invoiceForm.editingId) : null;
    if (existing) workingState = revertInvoiceImpact(existing, workingState);

    const draftInvoice = {
      id: existing ? existing.id : `INV-${Date.now().toString().slice(-6)}`,
      kind: invoiceForm.kind,
      partyType: invoiceForm.kind === "sale" || invoiceForm.kind === "sale_return" ? "customer" : "supplier",
      partyId: party.id, partyName: party.name, date: invoiceForm.date || todayStr(), time: existing?.time || nowTimeStr(),
      driverName: invoiceForm.driverName.trim(), paymentMethod: invoiceForm.paymentMethod,
      items: invoiceForm.items, total: grandTotal, paidAmount: invoiceForm.paymentMethod === "credit" ? 0 : Number(invoiceForm.paidAmount || 0),
      createdBy: existing?.createdBy || currentUser?.name || "مستخدم", status: isEditing ? "edited" : "active",
    };
    const applied = applyInvoiceImpact(draftInvoice, workingState);
    const nextInvoices = isEditing ? invoices.map((inv) => (inv.id === applied.finalInvoice.id ? applied.finalInvoice : inv)) : [applied.finalInvoice, ...invoices];
    const nextAudit = appendAuditLog(isEditing ? "تعديل فاتورة" : "إنشاء فاتورة", `فاتورة ${applied.finalInvoice.id} لـ ${party.name} (${grandTotal})`, grandTotal, isEditing);

    setFinishedGoods(applied.nextFinished); setRawMaterials(applied.nextRaw); setCustomers(applied.nextCustomers);
    setSuppliers(applied.nextSuppliers); setTreasuriesList(applied.nextTreasuriesList); setInvoices(nextInvoices); setAuditLogs(nextAudit);
    await persistCloudState({ finishedGoods: applied.nextFinished, rawMaterials: applied.nextRaw, customers: applied.nextCustomers, suppliers: applied.nextSuppliers, treasuriesList: applied.nextTreasuriesList, invoices: nextInvoices, auditLogs: nextAudit });
    setInvoiceForm((prev) => ({ ...prev, editingId: null, driverName: "", paymentMethod: "credit", items: [], paidAmount: 0, customPrice: "" }));
    setPrintModal({ open: true, type: "invoice", paperSize: "a4", data: applied.finalInvoice });
  };

  const handleAddInventoryProduct = async (e) => {
    e.preventDefault();
    if (!newProductForm.name.trim()) return;
    const openingStock = Number(newProductForm.openingStock || 0);
    const itemType = newProductForm.itemType || "commercial";
    const warehouse = newProductForm.warehouse || getDefaultWarehouseForType(itemType);
    const storeBucket = itemType === "raw" ? "raw" : "finished";
    const unitCostVal = Number(newProductForm.costPrice || newProductForm.price || 0);
    const entry = {
      id: `${storeBucket === "finished" ? "fg" : "rm"}-${Date.now()}`,
      name: newProductForm.name.trim(),
      unit: newProductForm.unit || "كجم",
      itemType, warehouse, openingStock, stock: openingStock,
      minStock: Number(newProductForm.minStock || 0),
      price: Number(newProductForm.price || unitCostVal || 0),
      unitCost: unitCostVal, archived: false,
    };
    if (storeBucket === "finished") {
      const nextFinished = [...finishedGoods, entry];
      setFinishedGoods(nextFinished);
      await persistCloudState({ finishedGoods: nextFinished });
    } else {
      const nextRaw = [...rawMaterials, entry];
      setRawMaterials(nextRaw);
      await persistCloudState({ rawMaterials: nextRaw });
    }
    setNewProductForm((prev) => ({ ...prev, name: "", openingStock: 0, minStock: 0, price: 0, costPrice: 0 }));
    showToast(`تمت إضافة الصنف (${ITEM_TYPE_LABELS[itemType]}).`);
  };

  const handleSaveVoucher = async (e) => {
    e.preventDefault();
    const amount = Number(voucherForm.amount || 0);
    if (amount <= 0) return showToast("أدخل مبلغاً صحيحاً.", "error");
    const updatedTreasuries = treasuriesList.map((t) => ({ ...t }));
    const updatedCustomers = customers.map((c) => ({ ...c }));
    const updatedSuppliers = suppliers.map((s) => ({ ...s }));
    const tr = updatedTreasuries.find((t) => t.id === voucherForm.treasury);
    let partyName = "";
    if (voucherForm.type === "receipt") {
      const cust = updatedCustomers.find((c) => c.id === voucherForm.partyId);
      partyName = cust?.name || "";
      if (tr) tr.balance = Number((Number(tr.balance) + amount).toFixed(2));
      if (cust) cust.balance = Number((Number(cust.balance || 0) - amount).toFixed(2));
    } else if (voucherForm.type === "payment") {
      const supp = updatedSuppliers.find((s) => s.id === voucherForm.partyId);
      partyName = supp?.name || "";
      if (tr) tr.balance = Number((Number(tr.balance) - amount).toFixed(2));
      if (supp) supp.balance = Number((Number(supp.balance || 0) - amount).toFixed(2));
    } else {
      const acc = accountsTree.find((a) => a.id === voucherForm.partyId);
      partyName = acc?.name || "";
      if (tr) tr.balance = Number((Number(tr.balance) - amount).toFixed(2));
    }
    const vch = { id: `VCH-${Date.now().toString().slice(-6)}`, type: voucherForm.type, partyType: voucherForm.type === "receipt" ? "customer" : voucherForm.type === "payment" ? "supplier" : "expense", partyId: voucherForm.partyId, partyName, treasury: voucherForm.treasury, amount, date: voucherForm.date || todayStr(), time: nowTimeStr(), notes: voucherForm.notes.trim(), createdBy: currentUser?.name || "مستخدم" };
    const nextVouchers = [vch, ...vouchers];
    setTreasuriesList(updatedTreasuries); setCustomers(updatedCustomers); setSuppliers(updatedSuppliers); setVouchers(nextVouchers);
    await persistCloudState({ treasuriesList: updatedTreasuries, customers: updatedCustomers, suppliers: updatedSuppliers, vouchers: nextVouchers });
    setVoucherForm((prev) => ({ ...prev, amount: "", notes: "" }));
    showToast("تم حفظ السند.");
  };

  const handleAddTreasury = async (e) => {
    e.preventDefault();
    if (!newTreasuryForm.name.trim()) return;
    const opening = Number(newTreasuryForm.openingBalance || 0);
    const tr = { id: `tr-${Date.now()}`, name: newTreasuryForm.name.trim(), kind: newTreasuryForm.kind || "cash", openingBalance: opening, balance: opening };
    const nextList = [...treasuriesList, tr];
    setTreasuriesList(nextList);
    await persistCloudState({ treasuriesList: nextList });
    setNewTreasuryForm({ name: "", kind: "cash", openingBalance: 0 });
    showToast("تمت إضافة الخزينة.");
  };

  const handleSaveParty = async (e) => {
    e.preventDefault();
    if (!newPartyForm.name.trim()) return;
    const openingCust = Number(newPartyForm.openingCustomerBalance || 0);
    const openingSupp = Number(newPartyForm.openingSupplierBalance || 0);
    const isCust = newPartyForm.kind === "customer" || newPartyForm.kind === "joint";
    const isSupp = newPartyForm.kind === "supplier" || newPartyForm.kind === "joint";
    let nextCustomers = [...customers];
    let nextSuppliers = [...suppliers];
    if (isCust) {
      const item = { id: `c-${Date.now()}`, name: newPartyForm.name.trim(), category: newPartyForm.category.trim(), phone: newPartyForm.phone.trim(), isCustomer: true, isSupplier: isSupp, openingBalance: openingCust, balance: openingCust, archived: false };
      nextCustomers.push(item);
      setStatementCustomerId(item.id);
    }
    if (isSupp) {
      const item = { id: `s-${Date.now() + 1}`, name: newPartyForm.name.trim(), category: newPartyForm.category.trim(), phone: newPartyForm.phone.trim(), isCustomer: isCust, isSupplier: true, openingBalance: openingSupp, balance: openingSupp, archived: false };
      nextSuppliers.push(item);
      setStatementSupplierId(item.id);
    }
    setCustomers(nextCustomers); setSuppliers(nextSuppliers);
    await persistCloudState({ customers: nextCustomers, suppliers: nextSuppliers });
    setNewPartyForm({ kind: "customer", isCustomer: true, isSupplier: false, name: "", category: "", phone: "", openingCustomerBalance: 0, openingSupplierBalance: 0 });
    showToast("تم حفظ الحساب.");
  };

  const buildPartyStatement = (partyType, partyId) => {
    const list = partyType === "customer" ? customers : suppliers;
    const party = list.find((p) => p.id === partyId) || list[0];
    if (!party) return { party: null, rows: [] };
    const entries = [];
    const openingBal = Number(party.openingBalance || 0);
    if (openingBal !== 0) entries.push({ id: "OPEN", date: "—", description: "رصيد أول المدة", debit: openingBal > 0 ? openingBal : 0, credit: openingBal < 0 ? Math.abs(openingBal) : 0 });
    invoices.filter((inv) => inv.partyType === partyType && inv.partyId === party.id && inv.status !== "deleted").forEach((inv) => {
      const debit = partyType === "customer" ? (inv.kind === "sale" ? Number(inv.total || 0) : 0) : (inv.kind === "purchase_return" ? Number(inv.total || 0) : 0);
      const credit = partyType === "customer" ? (inv.kind === "sale_return" ? Number(inv.total || 0) : Number(inv.paidAmount || 0)) : (inv.kind === "purchase" ? Number(inv.total || 0) : Number(inv.paidAmount || 0));
      entries.push({ id: inv.id, date: inv.date, description: `فاتورة ${inv.id}`, debit, credit });
    });
    vouchers.filter((v) => v.partyType === partyType && v.partyId === party.id).forEach((v) => {
      entries.push({ id: v.id, date: v.date, description: `${v.type === "receipt" ? "سند تحصيل" : "سند سداد"} ${v.id}`, debit: partyType === "customer" ? 0 : Number(v.amount || 0), credit: partyType === "customer" ? Number(v.amount || 0) : 0 });
    });
    let running = 0;
    const rows = entries.map((r) => {
      running = Number((running + r.debit - r.credit).toFixed(2));
      return { ...r, balance: running };
    });
    return { party, rows };
  };

  if (!currentUser) {
    return (
      <AppErrorBoundary>
        <div dir="rtl" className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
          <form onSubmit={handleLogin} className="max-w-md w-full bg-white rounded-3xl shadow-2xl overflow-hidden">
            <div className="bg-emerald-700 text-white p-6 text-center">
              <h1 className="text-xl font-black">{FACTORY_INFO.name}</h1>
              <p className="text-xs text-emerald-100 mt-1">النظام المحاسبي المتكامل</p>
            </div>
            <div className="p-6 space-y-4">
              {loginError && <div className="p-3 rounded-xl bg-red-50 text-red-700 text-xs font-bold">{loginError}</div>}
              <input type="text" required value={loginForm.username} onChange={(e) => setLoginForm({ ...loginForm, username: e.target.value })} placeholder="اسم المستخدم" className="w-full px-3.5 py-2.5 rounded-xl border text-sm" />
              <input type="password" required value={loginForm.password} onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })} placeholder="كلمة المرور" className="w-full px-3.5 py-2.5 rounded-xl border text-sm" />
              <button type="submit" className="w-full py-3 rounded-xl bg-emerald-600 text-white font-bold text-sm">دخول</button>
            </div>
          </form>
        </div>
      </AppErrorBoundary>
    );
  }

  const warehouseProducts = allInventoryItems.filter((it) => {
    if (!showArchivedItems && it.archived) return false;
    if (it.warehouse !== selectedWarehouseTab) return false;
    const q = warehouseSearch.trim().toLowerCase();
    return !q || it.name.toLowerCase().includes(q);
  });

  const searchedCustomers = customers.filter((c) => !reportSearch.trim() || c.name.toLowerCase().includes(reportSearch.trim().toLowerCase()) || (c.phone || "").includes(reportSearch.trim()));
  const searchedSuppliers = suppliers.filter((s) => !reportSearch.trim() || s.name.toLowerCase().includes(reportSearch.trim().toLowerCase()) || (s.phone || "").includes(reportSearch.trim()));

  const activeStatement = reportKind === "customer"
    ? buildPartyStatement("customer", statementCustomerId || searchedCustomers[0]?.id || "")
    : buildPartyStatement("supplier", statementSupplierId || searchedSuppliers[0]?.id || "");

  return (
    <AppErrorBoundary>
      <div dir="rtl" className="min-h-screen bg-slate-100 text-slate-900 flex flex-col">
        <style>{`@media print { body * { visibility:hidden !important; } #print-area, #print-area * { visibility:visible !important; color:#000 !important; } #print-area { position:fixed; inset:0; width:100%; background:#fff; } .invoice-declaration { break-inside:avoid; page-break-inside:avoid; } .no-print { display:none !important; } }`}</style>

        {toast && (
          <div className={`fixed bottom-5 left-5 z-50 px-4 py-3 rounded-2xl shadow-xl text-xs font-bold text-white ${toast.tone === "error" ? "bg-red-600" : "bg-emerald-700"}`}>
            {toast.message}
          </div>
        )}

        <header className="bg-white border-b px-4 py-3 flex items-center justify-between sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center"><Icon name="Milk" className="w-5 h-5" /></div>
            <div>
              <div className="font-extrabold text-sm">{FACTORY_INFO.name}</div>
              <div className="text-[11px] text-slate-500">{currentUser.name} • {currentUser.role}</div>
            </div>
          </div>
          <button type="button" onClick={handleLogout} className="px-3 py-1.5 rounded-xl bg-red-50 text-red-700 text-xs font-bold">خروج</button>
        </header>

        <div className="flex-1 max-w-[1440px] w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5 p-4 lg:p-6">
          <aside className="lg:col-span-3 xl:col-span-2 bg-white rounded-2xl border p-3 h-fit space-y-1 no-print">
            {allowedNavItems.map((item) => (
              <button key={item.id} type="button" onClick={() => setActiveTab(item.id)} className={`w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-bold text-right ${activeTab === item.id ? "bg-emerald-700 text-white" : "text-slate-700 hover:bg-slate-100"}`}>
                <Icon name={item.icon} className="w-4 h-4" />
                <span className="truncate">{item.label}</span>
              </button>
            ))}
          </aside>

          <main className="lg:col-span-9 xl:col-span-10 space-y-6">
            {activeTab === "dashboard" && (
              <div className="space-y-4">
                {isExecutiveManager && (
                  <div className="bg-white rounded-2xl border p-4 flex flex-wrap gap-2 justify-between items-center">
                    <span className="text-xs font-extrabold">إدارة النسخ الاحتياطي والتصفير</span>
                    <div className="flex gap-2">
                      <button type="button" onClick={handleExportBackup} className="px-3 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold">تصدير JSON</button>
                      <label className="px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer">
                        استيراد JSON <input type="file" accept=".json" onChange={handleImportBackupFile} className="hidden" />
                      </label>
                      <button type="button" onClick={handleResetSystemToZero} className="px-3 py-2 rounded-xl bg-red-600 text-white text-xs font-bold">تصفير النظام</button>
                    </div>
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-white rounded-2xl border p-4"><div className="text-xs text-slate-500">صافي المبيعات</div><div className="text-xl font-extrabold text-emerald-700 mt-1">{periodNetSales.toLocaleString()} ج.م</div></div>
                  <div className="bg-white rounded-2xl border p-4"><div className="text-xs text-slate-500">صافي المشتريات</div><div className="text-xl font-extrabold text-blue-700 mt-1">{periodNetPurchases.toLocaleString()} ج.م</div></div>
                  <div className="bg-white rounded-2xl border p-4"><div className="text-xs text-slate-500">المصروفات</div><div className="text-xl font-extrabold text-red-600 mt-1">{periodTotalExpenses.toLocaleString()} ج.م</div></div>
                  <div className="bg-white rounded-2xl border p-4"><div className="text-xs text-slate-500">ذمم العملاء / الموردين</div><div className="text-xs font-extrabold mt-1">عملاء: {totalCustomersBalance.toLocaleString()} | موردون: {totalSuppliersBalance.toLocaleString()}</div></div>
                </div>
              </div>
            )}

            {(activeTab === "sales" || activeTab === "purchases") && (
              <div className="space-y-6">
                <form onSubmit={handleSaveInvoice} className="bg-white rounded-2xl border p-5 space-y-4">
                  <h2 className="text-base font-extrabold">{activeTab === "sales" ? "فاتورة مبيعات / مرتجع" : "فاتورة مشتريات / مرتجع"}</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <select value={invoiceForm.kind} onChange={(e) => setInvoiceForm({ ...invoiceForm, kind: e.target.value, items: [] })} className="px-3 py-2 rounded-xl border text-xs font-bold">
                      {activeTab === "sales" ? <><option value="sale">مبيعات</option><option value="sale_return">مرتجع مبيعات</option></> : <><option value="purchase">مشتريات</option><option value="purchase_return">مرتجع مشتريات</option></>}
                    </select>
                    <input type="text" value={invoicePartySearch} onChange={(e) => setInvoicePartySearch(e.target.value)} placeholder="بحث بالاسم..." className="px-3 py-2 rounded-xl border text-xs" />
                    <select value={invoiceForm.partyId} onChange={(e) => setInvoiceForm({ ...invoiceForm, partyId: e.target.value })} className="px-3 py-2 rounded-xl border text-xs font-bold">
                      {(activeTab === "sales" ? activeCustomers : activeSuppliers).map((p) => <option key={p.id} value={p.id}>{p.name} ({Number(p.balance || 0).toLocaleString()})</option>)}
                    </select>
                    <input type="date" value={invoiceForm.date} onChange={(e) => setInvoiceForm({ ...invoiceForm, date: e.target.value })} className="px-3 py-2 rounded-xl border text-xs" />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                    <select value={invoiceForm.selectedProductId} onChange={(e) => setInvoiceForm({ ...invoiceForm, selectedProductId: e.target.value })} className="px-3 py-2 rounded-xl border text-xs">
                      {getCatalogForKind(invoiceForm.kind).map((p) => <option key={p.id} value={p.id}>{p.name} [{ITEM_TYPE_LABELS[p.itemType] || ""}] ({p.stock} {p.unit})</option>)}
                    </select>
                    <input type="number" step="0.01" min="0.01" value={invoiceForm.qty} onChange={(e) => setInvoiceForm({ ...invoiceForm, qty: e.target.value })} className="px-3 py-2 rounded-xl border text-xs" />
                    <input type="number" step="0.01" value={invoiceForm.customPrice} onChange={(e) => setInvoiceForm({ ...invoiceForm, customPrice: e.target.value })} placeholder="سعر مخصص" className="px-3 py-2 rounded-xl border text-xs" />
                    <button type="button" onClick={handleAddItemToInvoice} className="py-2 px-3 rounded-xl bg-slate-900 text-white text-xs font-bold">+ إضافة صنف</button>
                  </div>
                  <table className="w-full text-xs border">
                    <thead className="bg-slate-100"><tr><th className="p-2">الصنف</th><th className="p-2">الكمية</th><th className="p-2">السعر</th><th className="p-2">الإجمالي</th></tr></thead>
                    <tbody>{invoiceForm.items.map((it, i) => <tr key={i}><td className="p-2">{it.name}</td><td className="p-2">{it.qty} {it.unit}</td><td className="p-2">{it.price}</td><td className="p-2 font-bold">{it.total}</td></tr>)}</tbody>
                  </table>
                  <div className="flex flex-wrap gap-3 items-center justify-between">
                    <div className="flex gap-2 items-center">
                      <select value={invoiceForm.paymentMethod} onChange={(e) => setInvoiceForm({ ...invoiceForm, paymentMethod: e.target.value })} className="px-3 py-2 rounded-xl border text-xs font-bold">
                        <option value="credit">آجل</option>
                        {treasuriesList.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                      </select>
                      <input type="number" disabled={invoiceForm.paymentMethod === "credit"} value={invoiceForm.paidAmount} onChange={(e) => setInvoiceForm({ ...invoiceForm, paidAmount: e.target.value })} placeholder="المدفوع" className="px-3 py-2 rounded-xl border text-xs" />
                    </div>
                    <button type="submit" className="px-6 py-2.5 rounded-xl bg-emerald-700 text-white text-xs font-extrabold">حفظ وطباعة الفاتورة</button>
                  </div>
                </form>

                <div className="bg-white rounded-2xl border p-5 space-y-3">
                  <div className="flex flex-wrap gap-2 justify-between items-center">
                    <h3 className="text-sm font-extrabold">سجل الفواتير</h3>
                    <div className="flex gap-2">
                      <input type="text" value={invoiceHistorySearchName} onChange={(e) => setInvoiceHistorySearchName(e.target.value)} placeholder="بحث بالاسم..." className="px-3 py-1.5 rounded-xl border text-xs" />
                      <input type="date" value={invoiceHistorySearchDate} onChange={(e) => setInvoiceHistorySearchDate(e.target.value)} className="px-3 py-1.5 rounded-xl border text-xs" />
                    </div>
                  </div>
                  <table className="w-full text-xs border">
                    <thead className="bg-slate-100"><tr><th className="p-2">الرقم</th><th className="p-2">التاريخ</th><th className="p-2">الطرف</th><th className="p-2">الإجمالي</th><th className="p-2">طباعة</th></tr></thead>
                    <tbody>
                      {invoices.filter((inv) => (activeTab === "sales" ? inv.kind.startsWith("sale") : inv.kind.startsWith("purchase")) && (!invoiceHistorySearchName || inv.partyName.includes(invoiceHistorySearchName)) && (!invoiceHistorySearchDate || inv.date === invoiceHistorySearchDate)).map((inv) => (
                        <tr key={inv.id}><td className="p-2 font-bold">{inv.id}</td><td className="p-2">{inv.date}</td><td className="p-2">{inv.partyName}</td><td className="p-2 font-bold">{inv.total}</td><td className="p-2"><button type="button" onClick={() => setPrintModal({ open: true, type: "invoice", paperSize: "a4", data: inv })} className="px-2 py-1 rounded bg-emerald-50 text-emerald-800 font-bold">طباعة</button></td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {activeTab === "inventory" && (
              <div className="space-y-6">
                <form onSubmit={handleAddInventoryProduct} className="bg-white rounded-2xl border p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3 items-end">
                  <div>
                    <label className="block text-xs font-bold mb-1">نوع الصنف</label>
                    <select value={newProductForm.itemType} onChange={(e) => setNewProductForm({ ...newProductForm, itemType: e.target.value, warehouse: getDefaultWarehouseForType(e.target.value) })} className="w-full px-3 py-2 rounded-xl border text-xs font-bold">
                      <option value="commercial">صنف تجاري (شراء وبيع)</option>
                      <option value="versatile">صنف متنوع (شراء وبيع وتصنيع)</option>
                      <option value="raw">خامة</option>
                      <option value="semi_finished">نصف مصنع</option>
                      <option value="finished">منتج نهائي</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">المخزن</label>
                    <select value={newProductForm.warehouse} onChange={(e) => setNewProductForm({ ...newProductForm, warehouse: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs">
                      <option value="raw_store">مخزن الخامات</option>
                      <option value="semi_store">مخزن الإنتاج / النصف مصنع</option>
                      <option value="finished_store">مخزن التام</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">اسم الصنف</label>
                    <input type="text" required value={newProductForm.name} onChange={(e) => setNewProductForm({ ...newProductForm, name: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">وحدة القياس</label>
                    <div className="flex gap-1">
                      <select value={newProductForm.unit} onChange={(e) => setNewProductForm({ ...newProductForm, unit: e.target.value })} className="w-full px-2 py-2 rounded-xl border text-xs font-bold">
                        {unitsList.map((u) => <option key={u} value={u}>{u}</option>)}
                      </select>
                      <button type="button" onClick={handleAddUnitPrompt} className="px-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold">+</button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">رصيد أول المدة</label>
                    <input type="number" step="0.01" value={newProductForm.openingStock} onChange={(e) => setNewProductForm({ ...newProductForm, openingStock: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">سعر / تكلفة</label>
                    <input type="number" step="0.01" value={newProductForm.price} onChange={(e) => setNewProductForm({ ...newProductForm, price: e.target.value, costPrice: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs" />
                  </div>
                  <button type="submit" className="py-2 px-3 rounded-xl bg-emerald-700 text-white text-xs font-bold">+ حفظ الصنف</button>
                </form>

                <div className="bg-white rounded-2xl border p-5 overflow-x-auto">
                  <table className="w-full text-xs border">
                    <thead className="bg-slate-100"><tr><th className="p-2">الصنف</th><th className="p-2">النوع</th><th className="p-2">الوحدة</th><th className="p-2">المخزن</th><th className="p-2">الرصيد</th><th className="p-2">السعر</th></tr></thead>
                    <tbody>{allInventoryItems.map((it) => <tr key={it.id}><td className="p-2 font-bold">{it.name}</td><td className="p-2">{ITEM_TYPE_LABELS[it.itemType] || it.itemType}</td><td className="p-2">{it.unit}</td><td className="p-2">{WAREHOUSE_LABELS[it.warehouse] || it.warehouse}</td><td className="p-2 font-bold">{it.stock}</td><td className="p-2">{it.price}</td></tr>)}</tbody>
                  </table>
                </div>
              </div>
            )}

            {/* شاشة المخازن المنفصلة */}
            {activeTab === "warehouses" && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {Object.entries(WAREHOUSE_LABELS).map(([whId, whLabel]) => {
                    const count = allInventoryItems.filter((i) => !i.archived && i.warehouse === whId).length;
                    const active = selectedWarehouseTab === whId;
                    return (
                      <button key={whId} type="button" onClick={() => setSelectedWarehouseTab(whId)} className={`p-4 rounded-2xl border text-right transition ${active ? "bg-emerald-700 text-white border-emerald-700" : "bg-white text-slate-900 border-slate-200 hover:border-emerald-400"}`}>
                        <div className="text-sm font-extrabold">{whLabel}</div>
                        <div className={`text-xs mt-1 ${active ? "text-emerald-100" : "text-slate-500"}`}>عدد المنتجات: {count}</div>
                      </button>
                    );
                  })}
                </div>

                <div className="bg-white rounded-2xl border p-5 space-y-4">
                  <div className="flex flex-wrap justify-between items-center gap-2">
                    <h3 className="text-sm font-extrabold">منتجات {WAREHOUSE_LABELS[selectedWarehouseTab]}</h3>
                    <input type="text" value={warehouseSearch} onChange={(e) => setWarehouseSearch(e.target.value)} placeholder="بحث داخل المخزن..." className="px-3 py-1.5 rounded-xl border text-xs" />
                  </div>
                  <table className="w-full text-xs border">
                    <thead className="bg-slate-100"><tr><th className="p-2">المنتج</th><th className="p-2">النوع</th><th className="p-2">الوحدة</th><th className="p-2">الكمية المتاحة</th><th className="p-2">السعر</th></tr></thead>
                    <tbody>
                      {warehouseProducts.length === 0 ? (
                        <tr><td colSpan={5} className="p-4 text-center text-slate-400">لا توجد منتجات في هذا المخزن</td></tr>
                      ) : (
                        warehouseProducts.map((p) => <tr key={p.id}><td className="p-2 font-bold">{p.name}</td><td className="p-2">{ITEM_TYPE_LABELS[p.itemType] || p.itemType}</td><td className="p-2">{p.unit}</td><td className="p-2 font-extrabold text-emerald-700">{p.stock}</td><td className="p-2">{p.price} ج.م</td></tr>)
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {activeTab === "treasury" && (
              <div className="space-y-6">
                <div className="bg-white rounded-2xl border p-5 space-y-3">
                  <h3 className="text-sm font-extrabold">إدارة الخزائن (تعديل الاسم + رصيد أول المدة + حذف)</h3>
                  <table className="w-full text-xs border">
                    <thead className="bg-slate-100"><tr><th className="p-2">الخزينة</th><th className="p-2">رصيد أول المدة</th><th className="p-2">الرصيد الحالي</th><th className="p-2">إجراءات</th></tr></thead>
                    <tbody>
                      {treasuriesList.map((tr) => {
                        const isEd = editingTreasuryId === tr.id;
                        return (
                          <tr key={tr.id}>
                            <td className="p-2">{isEd ? <input value={editingTreasuryForm.name} onChange={(e) => setEditingTreasuryForm({ ...editingTreasuryForm, name: e.target.value })} className="px-2 py-1 border rounded" /> : <strong>{tr.name}</strong>}</td>
                            <td className="p-2">{isEd ? <input type="number" value={editingTreasuryForm.openingBalance} onChange={(e) => setEditingTreasuryForm({ ...editingTreasuryForm, openingBalance: e.target.value })} className="px-2 py-1 border rounded w-28" /> : Number(tr.openingBalance || 0).toLocaleString()}</td>
                            <td className="p-2 font-extrabold text-emerald-700">{Number(tr.balance || 0).toLocaleString()} ج.م</td>
                            <td className="p-2 flex gap-2">
                              {isEd ? (
                                <button type="button" onClick={() => handleSaveTreasuryEdit(tr.id)} className="px-2.5 py-1 rounded bg-emerald-700 text-white font-bold">حفظ</button>
                              ) : (
                                <button type="button" onClick={() => { setEditingTreasuryId(tr.id); setEditingTreasuryForm({ name: tr.name, openingBalance: tr.openingBalance || 0 }); }} className="px-2.5 py-1 rounded bg-blue-50 text-blue-700 font-bold">تعديل</button>
                              )}
                              <button type="button" onClick={() => handleDeleteTreasury(tr)} className="px-2.5 py-1 rounded bg-red-50 text-red-700 font-bold">حذف</button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  <form onSubmit={handleAddTreasury} className="flex flex-wrap gap-2 pt-2">
                    <input type="text" required value={newTreasuryForm.name} onChange={(e) => setNewTreasuryForm({ ...newTreasuryForm, name: e.target.value })} placeholder="اسم خزينة جديدة" className="px-3 py-2 rounded-xl border text-xs" />
                    <input type="number" value={newTreasuryForm.openingBalance} onChange={(e) => setNewTreasuryForm({ ...newTreasuryForm, openingBalance: e.target.value })} placeholder="رصيد أول المدة" className="px-3 py-2 rounded-xl border text-xs" />
                    <button type="submit" className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold">+ إضافة خزينة</button>
                  </form>
                </div>

                {/* سحب فلوس جاري شركاء */}
                <form onSubmit={handleAddPartnerDraw} className="bg-white rounded-2xl border p-5 space-y-3">
                  <h3 className="text-sm font-extrabold">سحب فلوس جاري شركاء</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <select value={partnerDrawForm.partnerId} onChange={(e) => setPartnerDrawForm({ ...partnerDrawForm, partnerId: e.target.value })} className="px-3 py-2 rounded-xl border text-xs font-bold">
                      {partnersList.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                    <select value={partnerDrawForm.treasuryId} onChange={(e) => setPartnerDrawForm({ ...partnerDrawForm, treasuryId: e.target.value })} className="px-3 py-2 rounded-xl border text-xs font-bold">
                      {treasuriesList.map((t) => <option key={t.id} value={t.id}>{t.name} ({Number(t.balance).toLocaleString()})</option>)}
                    </select>
                    <input type="number" step="0.01" min="0.01" required value={partnerDrawForm.amount} onChange={(e) => setPartnerDrawForm({ ...partnerDrawForm, amount: e.target.value })} placeholder="المبلغ" className="px-3 py-2 rounded-xl border text-xs font-bold" />
                    <button type="submit" className="py-2 px-4 rounded-xl bg-red-600 text-white text-xs font-bold">تسجيل سحب جاري شريك</button>
                  </div>
                  <input type="text" value={partnerDrawForm.notes} onChange={(e) => setPartnerDrawForm({ ...partnerDrawForm, notes: e.target.value })} placeholder="بيان / ملاحظات السحب..." className="w-full px-3 py-2 rounded-xl border text-xs" />
                  {partnerDraws.length > 0 && (
                    <table className="w-full text-xs border mt-2">
                      <thead className="bg-slate-100"><tr><th className="p-2">التاريخ</th><th className="p-2">الشريك</th><th className="p-2">الخزينة</th><th className="p-2">المبلغ</th><th className="p-2">البيان</th></tr></thead>
                      <tbody>{partnerDraws.map((pd) => <tr key={pd.id}><td className="p-2">{pd.date}</td><td className="p-2 font-bold">{pd.partnerName}</td><td className="p-2">{pd.treasuryName}</td><td className="p-2 font-extrabold text-red-600">{Number(pd.amount).toLocaleString()} ج.م</td><td className="p-2">{pd.notes}</td></tr>)}</tbody>
                    </table>
                  )}
                </form>

                <form onSubmit={handleSaveVoucher} className="bg-white rounded-2xl border p-5 space-y-3">
                  <h3 className="text-sm font-extrabold">سند تحصيل / سداد / مصروف</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
                    <select value={voucherForm.type} onChange={(e) => setVoucherForm({ ...voucherForm, type: e.target.value })} className="px-3 py-2 rounded-xl border text-xs font-bold">
                      <option value="receipt">تحصيل من عميل</option>
                      <option value="payment">سداد لمورد</option>
                      <option value="expense">مصروف</option>
                    </select>
                    <select value={voucherForm.partyId} onChange={(e) => setVoucherForm({ ...voucherForm, partyId: e.target.value })} className="px-3 py-2 rounded-xl border text-xs">
                      {(voucherForm.type === "receipt" ? activeCustomers : voucherForm.type === "payment" ? activeSuppliers : accountsTree).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                    </select>
                    <select value={voucherForm.treasury} onChange={(e) => setVoucherForm({ ...voucherForm, treasury: e.target.value })} className="px-3 py-2 rounded-xl border text-xs">
                      {treasuriesList.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                    <input type="number" step="0.01" required value={voucherForm.amount} onChange={(e) => setVoucherForm({ ...voucherForm, amount: e.target.value })} placeholder="المبلغ" className="px-3 py-2 rounded-xl border text-xs" />
                    <button type="submit" className="py-2 px-3 rounded-xl bg-emerald-700 text-white text-xs font-bold">حفظ السند</button>
                  </div>
                </form>
              </div>
            )}

            {activeTab === "accounts" && (
              <div className="space-y-4">
                <form onSubmit={handleSaveParty} className="bg-white rounded-2xl border p-5 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
                  <select value={newPartyForm.kind} onChange={(e) => setNewPartyForm({ ...newPartyForm, kind: e.target.value })} className="px-3 py-2 rounded-xl border text-xs font-bold">
                    <option value="customer">عميل</option>
                    <option value="supplier">مورد</option>
                    <option value="joint">مشترك (عميل + مورد)</option>
                  </select>
                  <input type="text" required value={newPartyForm.name} onChange={(e) => setNewPartyForm({ ...newPartyForm, name: e.target.value })} placeholder="الاسم" className="px-3 py-2 rounded-xl border text-xs" />
                  <input type="text" value={newPartyForm.phone} onChange={(e) => setNewPartyForm({ ...newPartyForm, phone: e.target.value })} placeholder="الهاتف" className="px-3 py-2 rounded-xl border text-xs" />
                  <input type="number" value={newPartyForm.openingCustomerBalance} onChange={(e) => setNewPartyForm({ ...newPartyForm, openingCustomerBalance: e.target.value, openingSupplierBalance: e.target.value })} placeholder="رصيد أول المدة" className="px-3 py-2 rounded-xl border text-xs" />
                  <button type="submit" className="py-2 px-3 rounded-xl bg-emerald-700 text-white text-xs font-bold">+ إضافة حساب</button>
                </form>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="bg-white rounded-2xl border p-4">
                    <h3 className="text-sm font-extrabold mb-2">العملاء</h3>
                    {activeCustomers.map((c) => <div key={c.id} className="flex justify-between py-1.5 border-b text-xs"><span>{c.name}</span><strong>{Number(c.balance || 0).toLocaleString()} ج.م</strong></div>)}
                  </div>
                  <div className="bg-white rounded-2xl border p-4">
                    <h3 className="text-sm font-extrabold mb-2">الموردون</h3>
                    {activeSuppliers.map((s) => <div key={s.id} className="flex justify-between py-1.5 border-b text-xs"><span>{s.name}</span><strong>{Number(s.balance || 0).toLocaleString()} ج.م</strong></div>)}
                  </div>
                </div>
              </div>
            )}

            {/* شاشة التقارير المستقلة: كشف حساب العميل والمورد مع البحث */}
            {activeTab === "reports" && (
              <div className="bg-white rounded-2xl border p-5 space-y-4">
                <div className="flex flex-wrap gap-3 items-center justify-between">
                  <div className="flex flex-wrap gap-2 items-center">
                    <select value={reportKind} onChange={(e) => setReportKind(e.target.value)} className="px-3 py-2 rounded-xl border text-xs font-bold">
                      <option value="customer">كشف حساب عميل</option>
                      <option value="supplier">كشف حساب مورد</option>
                    </select>
                    <input type="text" value={reportSearch} onChange={(e) => setReportSearch(e.target.value)} placeholder="بحث بالاسم أو الهاتف..." className="px-3 py-2 rounded-xl border text-xs" />
                    <select
                      value={reportKind === "customer" ? statementCustomerId : statementSupplierId}
                      onChange={(e) => (reportKind === "customer" ? setStatementCustomerId(e.target.value) : setStatementSupplierId(e.target.value))}
                      className="px-3 py-2 rounded-xl border text-xs font-bold min-w-[220px]"
                    >
                      {(reportKind === "customer" ? searchedCustomers : searchedSuppliers).map((p) => <option key={p.id} value={p.id}>{p.name} ({Number(p.balance || 0).toLocaleString()})</option>)}
                    </select>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setPrintModal({ open: true, type: "statement", paperSize: "a4", data: { partyType: reportKind, party: activeStatement.party, rows: activeStatement.rows } })} className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold">طباعة الكشف</button>
                    <button type="button" onClick={() => exportToExcelCSV(`statement-${activeStatement.party?.name || "report"}`, ["التاريخ", "البيان", "مدين", "دائن", "الرصيد"], activeStatement.rows.map((r) => [r.date, r.description, r.debit, r.credit, r.balance]))} className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold">تصدير Excel</button>
                  </div>
                </div>
                <table className="w-full text-xs border">
                  <thead className="bg-slate-100"><tr><th className="p-2">التاريخ</th><th className="p-2">البيان</th><th className="p-2">مدين</th><th className="p-2">دائن</th><th className="p-2">الرصيد التراكمي</th></tr></thead>
                  <tbody>
                    {activeStatement.rows.map((r, i) => <tr key={i}><td className="p-2">{r.date}</td><td className="p-2 font-bold">{r.description}</td><td className="p-2 text-blue-700 font-bold">{Number(r.debit || 0).toLocaleString()}</td><td className="p-2 text-emerald-700 font-bold">{Number(r.credit || 0).toLocaleString()}</td><td className="p-2 font-extrabold">{Number(r.balance || 0).toLocaleString()} ج.م</td></tr>)}
                  </tbody>
                </table>
              </div>
            )}

            {activeTab === "users" && (
              <div className="bg-white rounded-2xl border p-5 overflow-x-auto">
                <table className="w-full text-xs border">
                  <thead className="bg-slate-100"><tr><th className="p-2">الاسم</th><th className="p-2">المستخدم</th><th className="p-2">الدور</th><th className="p-2">الصلاحيات</th></tr></thead>
                  <tbody>{users.map((u) => <tr key={u.id}><td className="p-2 font-bold">{u.name}</td><td className="p-2">{u.username}</td><td className="p-2">{u.role}</td><td className="p-2">{(u.permissions || []).join(" ، ")}</td></tr>)}</tbody>
                </table>
              </div>
            )}
          </main>
        </div>

        {printModal.open && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-white rounded-2xl max-w-3xl w-full p-5 shadow-2xl space-y-4">
              <div className="flex justify-between items-center border-b pb-2 no-print">
                <div className="flex gap-2">
                  <button type="button" onClick={() => setPrintModal({ ...printModal, paperSize: "a4" })} className={`px-3 py-1 rounded text-xs font-bold ${printModal.paperSize === "a4" ? "bg-slate-900 text-white" : "bg-slate-100"}`}>A4</button>
                  <button type="button" onClick={() => setPrintModal({ ...printModal, paperSize: "thermal80" })} className={`px-3 py-1 rounded text-xs font-bold ${printModal.paperSize === "thermal80" ? "bg-emerald-700 text-white" : "bg-slate-100"}`}>80mm</button>
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => window.print()} className="px-4 py-1.5 rounded-xl bg-emerald-700 text-white text-xs font-bold">طباعة</button>
                  <button type="button" onClick={() => setPrintModal({ ...printModal, open: false })} className="px-3 py-1.5 rounded-xl bg-slate-100 text-xs font-bold">إغلاق</button>
                </div>
              </div>

              <div id="print-area" className={printModal.paperSize === "thermal80" ? "max-w-[300px] mx-auto text-[11px]" : "text-xs p-3"}>
                <div className="text-center border-b-2 border-black pb-2 mb-3">
                  <div className="text-base font-black">{FACTORY_INFO.name}</div>
                  <div className="text-[11px]">{FACTORY_INFO.address}</div>
                </div>

                {printModal.type === "invoice" && printModal.data && (
                  <div className="space-y-3">
                    <div className="flex justify-between font-bold"><span>فاتورة رقم: {printModal.data.id}</span><span>التاريخ: {printModal.data.date}</span></div>
                    <div>الطرف: <strong>{printModal.data.partyName}</strong></div>
                    <table className="w-full border-collapse border border-black">
                      <thead><tr className="bg-slate-200"><th className="border border-black p-1.5">الصنف</th><th className="border border-black p-1.5">الكمية</th><th className="border border-black p-1.5">السعر</th><th className="border border-black p-1.5">الإجمالي</th></tr></thead>
                      <tbody>{(printModal.data.items || []).map((it, i) => <tr key={i}><td className="border border-black p-1.5">{it.name}</td><td className="border border-black p-1.5">{it.qty} {it.unit}</td><td className="border border-black p-1.5">{it.price}</td><td className="border border-black p-1.5 font-bold">{it.total}</td></tr>)}</tbody>
                    </table>
                    <div className="border border-black p-2 font-bold flex justify-between">
                      <span>الإجمالي: {Number(printModal.data.total || 0).toLocaleString()} ج.م</span>
                      <span>الرصيد الجديد: {Number(printModal.data.newBalance || 0).toLocaleString()} ج.م</span>
                    </div>

                    {/* بند الإقرار والتوقيع أسفل فاتورة المبيعات */}
                    {printModal.data.kind === "sale" && (
                      <div dir="rtl" className="invoice-declaration mt-4 p-3 border border-black rounded">
                        <p className="m-0 mb-3 leading-relaxed font-bold">
                          أقر أنا الموقع أدناه، وبصفتي المفوض بالتوقيع عن الشركة المذكورة بأنني قد استلمت البضاعة الموضحة بحالة جيدة وأتعهد بسداد قيمتها خلال الفترة المتفق عليها
                        </p>
                        <div className="flex justify-between mt-4 font-bold">
                          <div>التوقيع / ........................................</div>
                          <div>التاريخ / ........ / ........ / {new Date().getFullYear()}</div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {printModal.type === "statement" && printModal.data && (
                  <div className="space-y-3">
                    <div className="font-bold">كشف حساب: {printModal.data.party?.name}</div>
                    <table className="w-full border-collapse border border-black">
                      <thead><tr className="bg-slate-200"><th className="border border-black p-1.5">التاريخ</th><th className="border border-black p-1.5">البيان</th><th className="border border-black p-1.5">مدين</th><th className="border border-black p-1.5">دائن</th><th className="border border-black p-1.5">الرصيد</th></tr></thead>
                      <tbody>{(printModal.data.rows || []).map((r, i) => <tr key={i}><td className="border border-black p-1.5">{r.date}</td><td className="border border-black p-1.5">{r.description}</td><td className="border border-black p-1.5">{r.debit}</td><td className="border border-black p-1.5">{r.credit}</td><td className="border border-black p-1.5 font-bold">{r.balance}</td></tr>)}</tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        <footer className="bg-white border-t py-3 text-center text-xs text-slate-600 font-semibold no-print">{FACTORY_INFO.copyright}</footer>
      </div>
    </AppErrorBoundary>
  );
};

export default App;
