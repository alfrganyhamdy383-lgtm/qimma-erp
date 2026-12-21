import React, { useState, useEffect, useMemo, useRef } from "react";
import * as LucideIcons from "lucide-react";
import { initializeApp } from "firebase/app";
import { getAuth, signInAnonymously, signInWithCustomToken, onAuthStateChanged } from "firebase/auth";
import { getFirestore, doc, setDoc, onSnapshot } from "firebase/firestore";

// بيانات المصنع الرسمية والإدارة
const FACTORY_INFO = {
  name: "شركة القمة لمنتجات الألبان",
  commercialRegister: "30930",
  taxCard: "142/5/00942/131/20/02",
  salesPhone: "01050585001",
  supplyPhone: "01050585003",
  address: "شوغي _ سيدي سالم _ كفرالشيخ _ مصر",
  generalManager: "حمدي الفرجاني",
  financialManager: "محمود فوزي سالم",
  copyright: "جميع الحقوق محفوظة للمهندس محمود فوزي سالم 01007895652",
};

const SALES_PLEDGE_TEXT =
  "أقر أنا الموقع أدناه، وبصفتي المفوض بالتوقيع عن الشركة المذكورة بأنني قد استلمت البضاعة الموضحة بحالة جيدة واتعهد بسدادقيمتها خلال الفترة المتفق عليها";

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
};

const WAREHOUSE_LABELS = {
  raw_store: "مخزن الخامات",
  semi_store: "مخزن الإنتاج / النصف مصنع",
  finished_store: "مخزن التام",
};

const getDefaultWarehouseForType = (itemType) => {
  if (itemType === "raw") return "raw_store";
  if (itemType === "semi_finished") return "semi_store";
  return "finished_store";
};

// شجرة حسابات المصاريف والتكاليف الصناعية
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
  const [balanceSheetConfig, setBalanceSheetConfig] = useState(INITIAL_BALANCE_SHEET_CONFIG);

  const [dashboardPeriod, setDashboardPeriod] = useState("month");
  const [dashboardRefDate, setDashboardRefDate] = useState(todayStr());
  const [dashboardDrilldown, setDashboardDrilldown] = useState(null);

  const [statementCustomerId, setStatementCustomerId] = useState("");
  const [statementSupplierId, setStatementSupplierId] = useState("");

  const [showArchivedItems, setShowArchivedItems] = useState(false);

  const latestStateRef = useRef({});
  latestStateRef.current = {
    users,
    finishedGoods,
    rawMaterials,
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
    balanceSheetConfig,
  };

  const [printModal, setPrintModal] = useState({
    open: false,
    type: "invoice",
    paperSize: "a4",
    data: null,
  });

  const [invoiceHistorySearchName, setInvoiceHistorySearchName] = useState("");
  const [invoiceHistorySearchDate, setInvoiceHistorySearchDate] = useState("");

  const [invoiceCustomerCategory, setInvoiceCustomerCategory] = useState("ALL");
  const [invoicePartySearch, setInvoicePartySearch] = useState("");
  const [invoiceSalesStoreSource, setInvoiceSalesStoreSource] = useState("finished_all");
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
        if (Array.isArray(data.auditLogs)) setAuditLogs(data.auditLogs);
        if (Array.isArray(data.deletedRecords)) setDeletedRecords(data.deletedRecords);
        if (data.partyProductPrices && typeof data.partyProductPrices === "object") {
          setPartyProductPrices(data.partyProductPrices);
        }
        if (data.balanceSheetConfig && typeof data.balanceSheetConfig === "object") {
          setBalanceSheetConfig((prev) => ({ ...prev, ...data.balanceSheetConfig }));
        }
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
    return [entry, ...baseLogs];
  };

  const handleResetSystemToZero = async () => {
    if (!isExecutiveManager) {
      showToast("هذه الصلاحية متاحة للمدير العام والمدير المالي فقط.", "error");
      return;
    }
    if (!window.confirm("هل أنت متأكد من تصفير كافة الأرصدة ومسح جميع العمليات لبدء الإدخال الفعلي من الصفر؟")) {
      return;
    }
    const zeroState = {
      users,
      finishedGoods: [],
      rawMaterials: [],
      customers: [],
      suppliers: [],
      accountsTree: INITIAL_ACCOUNTS_TREE,
      treasuriesList: INITIAL_TREASURIES_LIST,
      invoices: [],
      vouchers: [],
      treasuryTransfers: [],
      productionLogs: [],
      stockAdjustments: [],
      nettingEntries: [],
      auditLogs: [],
      deletedRecords: [],
      partyProductPrices: {},
      balanceSheetConfig: INITIAL_BALANCE_SHEET_CONFIG,
    };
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
    showToast("تم تصفير النظام بالكامل ومسح جميع العمليات بنجاح.");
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
        auditLogs: Array.isArray(d.auditLogs) ? d.auditLogs : [],
        deletedRecords: Array.isArray(d.deletedRecords) ? d.deletedRecords : [],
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

  const getCatalogForKind = (kind) => {
    if (kind === "sale" || kind === "sale_return") {
      if (invoiceSalesStoreSource === "raw_store") {
        return rawMaterials.filter(
          (r) => !r.archived && (r.warehouse || getDefaultWarehouseForType(r.itemType || "raw")) === "raw_store"
        );
      }
      if (invoiceSalesStoreSource === "semi_store") {
        return allInventoryItems.filter((it) => !it.archived && it.itemType === "semi_finished");
      }
      if (invoiceSalesStoreSource === "finished_store") {
        return finishedGoods.filter((f) => !f.archived && (f.itemType || "finished") === "finished");
      }
      return finishedGoods.filter((f) => !f.archived);
    }
    return rawMaterials.filter((r) => !r.archived);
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

  const getSuggestedPrice = (partyId, productId, fallbackPrice = 0) => {
    if (!partyId || !productId) return Number(fallbackPrice || 0);
    const key = `${partyId}__${productId}`;
    if (partyProductPrices[key] !== undefined && partyProductPrices[key] !== null) {
      return Number(partyProductPrices[key]);
    }
    return Number(fallbackPrice || 0);
  };

  const handleAddItemToInvoice = () => {
    const catalog = getCatalogForKind(invoiceForm.kind);
    const prod = catalog.find((p) => p.id === invoiceForm.selectedProductId) || catalog[0];
    if (!prod) {
      showToast("لا توجد أصناف متاحة في المخزن المحدد.", "error");
      return;
    }

    const partyList = getPartyListForKind(invoiceForm.kind);
    const activePartyId = invoiceForm.partyId || partyList[0]?.id || "";
    const suggested = getSuggestedPrice(activePartyId, prod.id, prod.price);
    const qty = Math.max(0.01, Number(invoiceForm.qty || 1));
    const price =
      invoiceForm.customPrice !== "" && !Number.isNaN(Number(invoiceForm.customPrice))
        ? Math.max(0, Number(invoiceForm.customPrice))
        : suggested;
    const total = Number((qty * price).toFixed(2));
    const unitCost = Number(prod.unitCost ?? prod.price ?? 0);
    const sourceStore =
      invoiceForm.kind === "sale" || invoiceForm.kind === "sale_return"
        ? prod._store === "raw"
          ? "raw"
          : "finished"
        : "raw";

    setInvoiceForm((prev) => {
      const existingIdx = prev.items.findIndex(
        (it) => it.productId === prod.id && (it.sourceStore || sourceStore) === sourceStore
      );
      let nextItems;
      if (existingIdx >= 0) {
        nextItems = prev.items.map((it, idx) => {
          if (idx !== existingIdx) return it;
          const mergedQty = Number((Number(it.qty) + qty).toFixed(2));
          return {
            ...it,
            qty: mergedQty,
            price,
            unitCost,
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
            total,
          },
        ];
      }
      const grandTotal = nextItems.reduce((s, x) => s + Number(x.total || 0), 0);
      return {
        ...prev,
        partyId: activePartyId,
        items: nextItems,
        paidAmount: prev.paymentMethod === "credit" ? 0 : grandTotal,
        customPrice: "",
      };
    });
  };

  const handleRemoveItemFromInvoice = (productId, sourceStore = "") => {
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
      const isRawLine = item.sourceStore === "raw" || updatedRaw.some((r) => r.id === item.productId);
      const targetList =
        inv.kind === "sale" || inv.kind === "sale_return"
          ? isRawLine
            ? updatedRaw
            : updatedFinished
          : updatedRaw;
      const target = targetList.find((p) => p.id === item.productId);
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
      const isRawLine = item.sourceStore === "raw" || updatedRaw.some((r) => r.id === item.productId);
      const targetList =
        inv.kind === "sale" || inv.kind === "sale_return"
          ? isRawLine
            ? updatedRaw
            : updatedFinished
          : updatedRaw;
      const target = targetList.find((p) => p.id === item.productId);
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
        previousBalance = Number(cust.balance || 0);
        newBalance =
          inv.kind === "sale"
            ? Number((previousBalance + netDelta).toFixed(2))
            : Number((previousBalance - netDelta).toFixed(2));
        cust.balance = newBalance;
      }
    } else if (inv.partyType === "supplier") {
      const supp = updatedSuppliers.find((s) => s.id === inv.partyId);
      if (supp) {
        previousBalance = Number(supp.balance || 0);
        newBalance =
          inv.kind === "purchase"
            ? Number((previousBalance + netDelta).toFixed(2))
            : Number((previousBalance - netDelta).toFixed(2));
        supp.balance = newBalance;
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
      invoiceForm.paymentMethod === "credit" ? 0 : Math.max(0, Number(invoiceForm.paidAmount || 0));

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

  const handleAddInventoryProduct = async (e) => {
    e.preventDefault();
    if (!newProductForm.name.trim()) return;
    const openingStock = Number(newProductForm.openingStock || 0);
    const itemType = newProductForm.itemType || (newProductForm.store === "raw" ? "raw" : "finished");
    const warehouse = newProductForm.warehouse || getDefaultWarehouseForType(itemType);
    const storeBucket = itemType === "raw" ? "raw" : "finished";
    const unitCostVal = Number(newProductForm.costPrice || newProductForm.price || 0);

    const entry = {
      id: `${storeBucket === "finished" ? "fg" : "rm"}-${Date.now()}`,
      name: newProductForm.name.trim(),
      unit: newProductForm.unit.trim() || "وحدة",
      itemType,
      warehouse,
      openingStock,
      stock: openingStock,
      minStock: Number(newProductForm.minStock || 0),
      price: Number(newProductForm.price || unitCostVal || 0),
      unitCost: unitCostVal,
      archived: false,
    };

    if (storeBucket === "finished") {
      const nextFinished = [...finishedGoods, entry];
      setFinishedGoods(nextFinished);
      setInvoiceForm((prev) => ({ ...prev, selectedProductId: prev.selectedProductId || entry.id }));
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
    showToast(`تمت إضافة الصنف (${ITEM_TYPE_LABELS[itemType]}) في ${WAREHOUSE_LABELS[warehouse]}.`);
  };

  const handleToggleArchiveItem = async (store, id) => {
    if (store === "finished") {
      const nextFinished = finishedGoods.map((p) => (p.id === id ? { ...p, archived: !p.archived } : p));
      setFinishedGoods(nextFinished);
      await persistCloudState({ finishedGoods: nextFinished });
    } else {
      const nextRaw = rawMaterials.map((p) => (p.id === id ? { ...p, archived: !p.archived } : p));
      setRawMaterials(nextRaw);
      await persistCloudState({ rawMaterials: nextRaw });
    }
    showToast("تم تحديث حالة أرشفة الصنف.");
  };

  const handleUpdateMinStock = async (store, id, value) => {
    const numericMin = Math.max(0, Number(value || 0));
    if (store === "finished") {
      const nextFinished = finishedGoods.map((p) => (p.id === id ? { ...p, minStock: numericMin } : p));
      setFinishedGoods(nextFinished);
      await persistCloudState({ finishedGoods: nextFinished });
    } else {
      const nextRaw = rawMaterials.map((p) => (p.id === id ? { ...p, minStock: numericMin } : p));
      setRawMaterials(nextRaw);
      await persistCloudState({ rawMaterials: nextRaw });
    }
    showToast("تم تحديث الحد الأدنى للصنف.");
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
    }
  };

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

  const currentInvoiceCatalog = getCatalogForKind(invoiceForm.kind);
  const currentInvoiceParties = getPartyListForKind(invoiceForm.kind);
  const selectedPartyObj =
    currentInvoiceParties.find((p) => p.id === invoiceForm.partyId) || currentInvoiceParties[0];
  const activeCatalogProduct =
    currentInvoiceCatalog.find((p) => p.id === invoiceForm.selectedProductId) ||
    currentInvoiceCatalog[0];
  const currentSuggestedPrice = activeCatalogProduct
    ? getSuggestedPrice(selectedPartyObj?.id, activeCatalogProduct.id, activeCatalogProduct.price)
    : 0;

  const invoiceSubtotal = Number(
    invoiceForm.items.reduce((s, item) => s + Number(item.total || 0), 0).toFixed(2)
  );
  const effectivePaid =
    invoiceForm.paymentMethod === "credit" ? 0 : Math.max(0, Number(invoiceForm.paidAmount || 0));
  const previewPrevBalance = Number(selectedPartyObj?.balance || 0);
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

  const isPrintSalesInvoice =
    printModal.type === "invoice" &&
    (printModal.data?.kind === "sale" || printModal.data?.kind === "sale_return");

  const printInvoiceBadgeLabel =
    printModal.data?.kind === "sale"
      ? "فاتورة مبيعات"
      : printModal.data?.kind === "sale_return"
      ? "فاتورة مرتجع مبيعات"
      : printModal.data?.kind === "purchase"
      ? "فاتورة مشتريات"
      : "فاتورة مرتجع مشتريات";

  return (
    <AppErrorBoundary>
      <div dir="rtl" className="min-h-screen bg-slate-100 text-slate-900 flex flex-col">
        <style>{`
          @media print {
            body * {
              visibility: hidden !important;
              color: #000000 !important;
            }
            #print-area, #print-area * {
              visibility: visible !important;
              color: #000000 !important;
              border-color: #000000 !important;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }
            #print-area {
              position: fixed !important;
              inset: 0 !important;
              width: 100% !important;
              background: #ffffff !important;
              margin: 0 !important;
              padding: 8px !important;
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
                {FACTORY_INFO.address} • س.ت: {FACTORY_INFO.commercialRegister} • ب.ض: {FACTORY_INFO.taxCard}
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

        <div className="flex-1 max-w-[1440px] w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5 p-4 lg:p-6">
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
                          kind:
                            prev.kind === "purchase" || prev.kind === "purchase_return"
                              ? "sale"
                              : prev.kind,
                          partyId: activeCustomers[0]?.id || "",
                          paymentMethod: "credit",
                          items: [],
                          paidAmount: 0,
                        }));
                      } else if (item.id === "purchases") {
                        setInvoiceForm((prev) => ({
                          ...prev,
                          kind:
                            prev.kind === "sale" || prev.kind === "sale_return"
                              ? "purchase"
                              : prev.kind,
                          partyId: activeSuppliers[0]?.id || "",
                          paymentMethod: "credit",
                          items: [],
                          paidAmount: 0,
                        }));
                      }
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold transition text-right ${
                      active ? "bg-emerald-700 text-white shadow-sm" : "text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <Icon name={item.icon} className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>

          <main className="lg:col-span-9 xl:col-span-10 space-y-6">
            {activeTab === "dashboard" && (
              <div className="space-y-6">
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
                        تصدير أو استيراد نسخة احتياطية كاملة أو تصفير النظام للبدء الفعلي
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
                      <button
                        type="button"
                        onClick={handleResetSystemToZero}
                        className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold flex items-center gap-2"
                      >
                        <Icon name="RotateCcw" className="w-4 h-4" />
                        <span>تصفير النظام بالكامل</span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
                  <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                    <div className="text-xs text-slate-500 font-semibold">صافي المبيعات</div>
                    <div className="text-xl font-extrabold text-emerald-700 mt-1">
                      {periodNetSales.toLocaleString()} ج.م
                    </div>
                  </div>
                  <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                    <div className="text-xs text-slate-500 font-semibold">صافي المشتريات</div>
                    <div className="text-xl font-extrabold text-blue-700 mt-1">
                      {periodNetPurchases.toLocaleString()} ج.م
                    </div>
                  </div>
                  <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                    <div className="text-xs text-slate-500 font-semibold">مصاريف توريد الألبان</div>
                    <div className="text-xl font-extrabold text-cyan-700 mt-1">
                      {periodMilkSupplyTotal.toLocaleString()} ج.م
                    </div>
                  </div>
                  <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                    <div className="text-xs text-slate-500 font-semibold">إجمالي المصروفات</div>
                    <div className="text-xl font-extrabold text-red-600 mt-1">
                      {periodTotalExpenses.toLocaleString()} ج.م
                    </div>
                  </div>
                  <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                    <div className="text-xs text-slate-500 font-semibold">ذمم العملاء / الموردين</div>
                    <div className="text-sm font-extrabold text-amber-800 mt-1">
                      عملاء: {totalCustomersBalance.toLocaleString()}
                    </div>
                    <div className="text-xs font-extrabold text-slate-700">
                      موردون: {totalSuppliersBalance.toLocaleString()}
                    </div>
                  </div>
                </div>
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
                        : "إصدار فاتورة مشتريات (توريد خامات) / مرتجع مورد"}
                    </h2>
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
                            <option value="purchase">فاتورة مشتريات / توريد خامات من مورد</option>
                            <option value="purchase_return">فاتورة مرتجع مشتريات إلى مورد</option>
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
                      <input
                        type="text"
                        value={invoicePartySearch}
                        onChange={(e) => setInvoicePartySearch(e.target.value)}
                        placeholder="اكتب جزء من الاسم للبحث السريع..."
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                      />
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
                              {p.name} (رصيد: {Number(p.balance || 0).toLocaleString()} ج.م)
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
                  </div>

                  <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                      <div className="sm:col-span-5">
                        <label className="block text-xs font-bold text-slate-700 mb-1">الصنف</label>
                        <select
                          value={invoiceForm.selectedProductId}
                          onChange={(e) =>
                            setInvoiceForm({ ...invoiceForm, selectedProductId: e.target.value, customPrice: "" })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold"
                        >
                          {currentInvoiceCatalog.map((prod) => (
                            <option key={prod.id} value={prod.id}>
                              {prod.name} — متاح: {prod.stock} {prod.unit}
                            </option>
                          ))}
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
                      <div className="sm:col-span-3">
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          السعر (مقترح: {currentSuggestedPrice})
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          value={invoiceForm.customPrice}
                          onChange={(e) => setInvoiceForm({ ...invoiceForm, customPrice: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <button
                          type="button"
                          onClick={handleAddItemToInvoice}
                          className="w-full py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
                        >
                          + إضافة صنف
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-xs text-right">
                      <thead className="bg-slate-100 text-slate-700 font-bold">
                        <tr>
                          <th className="p-2.5">الصنف</th>
                          <th className="p-2.5">الكمية</th>
                          <th className="p-2.5">السعر</th>
                          <th className="p-2.5">الإجمالي</th>
                          <th className="p-2.5">حذف</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {invoiceForm.items.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="p-4 text-center text-slate-400">
                              لم يتم إضافة أصناف بعد
                            </td>
                          </tr>
                        ) : (
                          invoiceForm.items.map((it, i) => (
                            <tr key={`${it.productId}-${i}`}>
                              <td className="p-2.5 font-semibold">{it.name}</td>
                              <td className="p-2.5">{it.qty}</td>
                              <td className="p-2.5">{Number(it.price).toLocaleString()} ج.م</td>
                              <td className="p-2.5 font-bold text-emerald-700">
                                {Number(it.total).toLocaleString()} ج.م
                              </td>
                              <td className="p-2.5">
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
                      <label className="block text-xs font-bold text-slate-700 mb-1">المدفوع / المحصل الآن</label>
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
                      <div className="text-[11px] text-slate-500">الرصيد السابق</div>
                      <div className="text-sm font-extrabold text-slate-800 mt-0.5">
                        {previewPrevBalance.toLocaleString()} ج.م
                      </div>
                    </div>
                    <div className="bg-white rounded-xl p-3 border border-slate-200">
                      <div className="text-[11px] text-slate-500">الإجمالي / الرصيد الجديد</div>
                      <div className="text-sm font-extrabold text-emerald-700 mt-0.5">
                        {invoiceSubtotal.toLocaleString()} ج.م • {previewNewBalance.toLocaleString()} ج.م
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="px-6 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold shadow"
                    >
                      {invoiceForm.editingId ? "حفظ التعديلات وطباعة الفاتورة" : "حفظ الفاتورة وطباعتها"}
                    </button>
                  </div>
                </form>

                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-sm font-extrabold text-slate-800">سجل الفواتير المسجلة</h3>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={invoiceHistorySearchName}
                        onChange={(e) => setInvoiceHistorySearchName(e.target.value)}
                        placeholder="بحث بالاسم أو رقم الفاتورة..."
                        className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs"
                      />
                      <input
                        type="date"
                        value={invoiceHistorySearchDate}
                        onChange={(e) => setInvoiceHistorySearchDate(e.target.value)}
                        className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-bold"
                      />
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-right">
                      <thead className="bg-slate-100 text-slate-700 font-bold">
                        <tr>
                          <th className="p-2.5">رقم الفاتورة</th>
                          <th className="p-2.5">التاريخ</th>
                          <th className="p-2.5">الطرف</th>
                          <th className="p-2.5">الإجمالي</th>
                          <th className="p-2.5">إجراءات</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredInvoicesHistory.map((inv) => (
                          <tr key={inv.id}>
                            <td className="p-2.5 font-bold">{inv.id}</td>
                            <td className="p-2.5">{inv.date}</td>
                            <td className="p-2.5 font-semibold">{inv.partyName}</td>
                            <td className="p-2.5 font-extrabold">{Number(inv.total || 0).toLocaleString()} ج.م</td>
                            <td className="p-2.5 flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setPrintModal({ open: true, type: "invoice", paperSize: "a4", data: inv })
                                }
                                className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold"
                              >
                                A4
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setPrintModal({ open: true, type: "invoice", paperSize: "thermal80", data: inv })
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
                                  setDeleteConfirm({ kind: "invoice", id: inv.id, label: `الفاتورة رقم ${inv.id}` })
                                }
                                className="px-2 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 font-bold"
                              >
                                حذف
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {printModal.open && (
              <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
                <div className="bg-white rounded-2xl max-w-3xl w-full p-5 shadow-2xl space-y-4 my-auto">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 no-print">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-700">مقاس الطباعة:</span>
                      <button
                        type="button"
                        onClick={() => setPrintModal({ ...printModal, paperSize: "a4" })}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                          printModal.paperSize === "a4" ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700"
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
                      <div className="text-[11px] font-bold mt-0.5">
                        س.ت: {FACTORY_INFO.commercialRegister} | ب.ض: {FACTORY_INFO.taxCard}
                      </div>
                      <div className="text-[11px]">
                        مبيعات: {FACTORY_INFO.salesPhone} | توريد: {FACTORY_INFO.supplyPhone}
                      </div>
                      {printModal.type === "invoice" && printModal.data && (
                        <div className="mt-2 inline-block px-3 py-0.5 border-2 border-black font-black text-xs">
                          {printInvoiceBadgeLabel}
                        </div>
                      )}
                    </div>

                    {printModal.type === "invoice" && printModal.data && (
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
                          <span>رقم فاتورة: {printModal.data.id}</span>
                          <span>التاريخ: {printModal.data.date}</span>
                        </div>

                        <div className="flex flex-wrap justify-between gap-2">
                          <span>
                            {printModal.data.partyType === "customer" ? "العميل" : "المورد"}:{" "}
                            <strong>{printModal.data.partyName}</strong>
                          </span>
                          <span>السداد: {formatTreasuryLabel(printModal.data.paymentMethod)}</span>
                        </div>

                        {printModal.data.driverName && (
                          <div>
                            السائق: <strong>{printModal.data.driverName}</strong>
                          </div>
                        )}

                        <table className="w-full border-collapse border border-black text-right mt-2">
                          <thead>
                            <tr className="bg-slate-200">
                              <th className="border border-black p-1.5">الصنف</th>
                              <th className="border border-black p-1.5">الكمية</th>
                              <th className="border border-black p-1.5">السعر</th>
                              <th className="border border-black p-1.5">الإجمالي</th>
                            </tr>
                          </thead>
                          <tbody>
                            {(printModal.data.items || []).map((it, idx) => (
                              <tr key={idx}>
                                <td className="border border-black p-1.5">{it.name}</td>
                                <td className="border border-black p-1.5">
                                  {it.qty} {it.unit || ""}
                                </td>
                                <td className="border border-black p-1.5">{Number(it.price).toLocaleString()}</td>
                                <td className="border border-black p-1.5 font-bold">
                                  {Number(it.total).toLocaleString()}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>

                        <div className="border border-black p-2.5 space-y-1 font-bold">
                          <div className="flex justify-between">
                            <span>الرصيد السابق:</span>
                            <span>{Number(printModal.data.previousBalance || 0).toLocaleString()} ج.م</span>
                          </div>
                          <div className="flex justify-between text-sm">
                            <span>إجمالي الفاتورة:</span>
                            <span>{Number(printModal.data.total || 0).toLocaleString()} ج.م</span>
                          </div>
                          <div className="flex justify-between">
                            <span>المدفوع / المحصل:</span>
                            <span>{Number(printModal.data.paidAmount || 0).toLocaleString()} ج.م</span>
                          </div>
                          <div className="flex justify-between border-t border-black pt-1 text-sm">
                            <span>الرصيد الجديد:</span>
                            <span>{Number(printModal.data.newBalance || 0).toLocaleString()} ج.م</span>
                          </div>
                        </div>

                        {isPrintSalesInvoice && (
                          <div className="border-2 border-black p-2.5 mt-3 text-[11px] font-bold leading-relaxed">
                            <p>{SALES_PLEDGE_TEXT}</p>
                            <div className="mt-4 flex items-center justify-start">
                              <span>التوقيع: .................................</span>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {deleteConfirm && (
              <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
                <div className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl space-y-4 text-center">
                  <h3 className="text-sm font-extrabold text-red-700">تأكيد الحذف</h3>
                  <p className="text-xs text-slate-600">
                    هل أنت متأكد من حذف {deleteConfirm.label}؟ سيتم عكس أثرها وحفظها في سجل المحذوفات.
                  </p>
                  <div className="flex justify-center gap-2">
                    <button
                      type="button"
                      onClick={handleConfirmDeleteOperation}
                      className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-bold"
                    >
                      تأكيد الحذف
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteConfirm(null)}
                      className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold"
                    >
                      إلغاء
                    </button>
                  </div>
                </div>
              </div>
            )}
          </main>
        </div>

        <footer className="bg-white border-t border-slate-200 py-3 px-4 text-center text-xs text-slate-600 font-semibold no-print">
          {FACTORY_INFO.copyright}
        </footer>
      </div>
    </AppErrorBoundary>
  );
};

export default App;
