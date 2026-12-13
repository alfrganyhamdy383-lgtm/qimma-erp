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

// إعداد Firebase السحابي لمشروع QEMA مع معالجة آمنة للمتغيرات البيئية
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

// أيقونة آمنة تعتمد على Lucide مع بديل رسومي لتفادي أخطاء العرض
const Icon = ({ name, className = "w-4 h-4", ...props }) => {
  const LucideIcon = LucideIcons?.[name];
  if (typeof LucideIcon === "function" || (typeof LucideIcon === "object" && LucideIcon !== null)) {
    return <LucideIcon className={className} {...props} />;
  }
  return <span className={`inline-block rounded bg-slate-200 ${className}`} {...props} />;
};

// دالة مساعدة تضمن عدم تمرير كائنات أو عناصر React كأطفال نصية أبداً
const toSafeText = (val, fallback = "") => {
  if (val === null || val === undefined) return fallback;
  if (typeof val === "object" && "$$typeof" in val) return fallback;
  if (typeof val === "string" || typeof val === "number" || typeof val === "boolean") {
    return String(val);
  }
  return fallback;
};

// تصدير جدول إلى ملف CSV متوافق مع Excel باللغة العربية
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

// حدود الأخطاء لالتقاط أي خطأ وقت التشغيل ومنع انهيار التطبيق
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
      const rawMsg = this.state.error?.message;
      const safeErrorMessage =
        typeof rawMsg === "string" && !rawMsg.includes("Objects are not valid as a React child")
          ? rawMsg
          : "حدث خطأ في عرض أحد العناصر بالواجهة، يرجى إعادة المحاولة.";

      return (
        <div dir="rtl" className="min-h-screen flex items-center justify-center bg-slate-100 p-6">
          <div className="max-w-md w-full bg-white rounded-2xl shadow-lg p-6 border border-red-200 text-center">
            <h2 className="text-lg font-bold text-red-700 mb-2">حدث خطأ غير متوقع في عرض الواجهة</h2>
            <p className="text-sm text-slate-600 mb-4">{toSafeText(safeErrorMessage)}</p>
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
    name: "حمدي الفرجاني (المدير العام)",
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
      "audit",
      "users",
    ],
  },
  {
    id: "u-fm",
    name: "محمود فوزي سالم (المدير المالي)",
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
      "audit",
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

// أرصدة ابتدائية صفرية بالكامل حسب المطلوب
const INITIAL_TREASURIES_LIST = [
  { id: "cash", name: "الخزينة النقدية", openingBalance: 0, balance: 0 },
  { id: "bank", name: "حساب البنك", openingBalance: 0, balance: 0 },
  { id: "vodafone", name: "محفظة فودافون كاش", openingBalance: 0, balance: 0 },
];

const INITIAL_FINISHED_GOODS = [];
const INITIAL_RAW_MATERIALS = [];
const INITIAL_CUSTOMERS = [];
const INITIAL_SUPPLIERS = [];

const INITIAL_ACCOUNTS_TREE = [
  { id: "acc-ind-1", name: "كهرباء ومياه ووقود المصنع", type: "صناعية" },
  { id: "acc-ind-2", name: "أجور عمال الإنتاج والتشغيل", type: "صناعية" },
  { id: "acc-ind-3", name: "صيانة ماكينات وتبريد الألبان", type: "صناعية" },
  { id: "acc-adm-1", name: "رواتب الإدارة والمحاسبة", type: "إدارية" },
  { id: "acc-adm-2", name: "إيجارات ومطبوعات واتصالات", type: "إدارية" },
  { id: "acc-adm-3", name: "نقل وتوزيع وتسويق", type: "إدارية" },
];

const todayStr = () => new Date().toISOString().split("T")[0];
const nowTimeStr = () =>
  new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

const INITIAL_INVOICES = [];
const INITIAL_VOUCHERS = [];
const INITIAL_PRODUCTION_LOGS = [];
const INITIAL_AUDIT_LOGS = [];

const NAV_ITEMS = [
  { id: "dashboard", label: "لوحة القيادة والنسخ", icon: "LayoutDashboard" },
  { id: "sales", label: "المبيعات والمرتجعات", icon: "ShoppingCart" },
  { id: "purchases", label: "المشتريات والمرتجعات", icon: "Truck" },
  { id: "inventory", label: "المخازن والحد الأدنى", icon: "Boxes" },
  { id: "production", label: "الإنتاج والتقرير اليومي", icon: "Factory" },
  { id: "treasury", label: "الخزائن والمصاريف", icon: "Wallet" },
  { id: "accounts", label: "كشوف الحسابات والعملاء", icon: "FileSpreadsheet" },
  { id: "audit", label: "رقابة الحركات اليومية", icon: "ShieldAlert" },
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

  // بيانات النظام الأساسية
  const [users, setUsers] = useState(INITIAL_USERS);
  const [finishedGoods, setFinishedGoods] = useState(INITIAL_FINISHED_GOODS);
  const [rawMaterials, setRawMaterials] = useState(INITIAL_RAW_MATERIALS);
  const [customers, setCustomers] = useState(INITIAL_CUSTOMERS);
  const [suppliers, setSuppliers] = useState(INITIAL_SUPPLIERS);
  const [accountsTree, setAccountsTree] = useState(INITIAL_ACCOUNTS_TREE);
  const [treasuriesList, setTreasuriesList] = useState(INITIAL_TREASURIES_LIST);
  const [invoices, setInvoices] = useState(INITIAL_INVOICES);
  const [vouchers, setVouchers] = useState(INITIAL_VOUCHERS);
  const [productionLogs, setProductionLogs] = useState(INITIAL_PRODUCTION_LOGS);
  const [auditLogs, setAuditLogs] = useState(INITIAL_AUDIT_LOGS);
  // سجل آخر سعر بيع لكل عميل وصنف، وآخر سعر شراء لكل مورد وصنف: { [partyId_productId]: price }
  const [partyProductPrices, setPartyProductPrices] = useState({});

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
    productionLogs,
    auditLogs,
    partyProductPrices,
  };

  // نافذة الطباعة (A4 أو ريسيت حراري 80mm)
  const [printModal, setPrintModal] = useState({
    open: false,
    type: "invoice",
    paperSize: "a4",
    data: null,
  });

  // نماذج الفواتير
  const [invoiceForm, setInvoiceForm] = useState({
    editingId: null,
    kind: "sale",
    partyId: "",
    date: todayStr(),
    driverName: "",
    paymentMethod: "cash",
    selectedProductId: "",
    qty: 1,
    customPrice: "",
    items: [],
    paidAmount: 0,
  });

  const [deleteConfirm, setDeleteConfirm] = useState(null); // { kind: 'invoice'|'voucher'|'production', id, label }

  // نماذج الخزائن والمصاريف
  const [newTreasuryForm, setNewTreasuryForm] = useState({ name: "", openingBalance: 0 });
  const [selectedTreasuryId, setSelectedTreasuryId] = useState("cash");
  const [editingVoucherId, setEditingVoucherId] = useState(null);
  const [voucherForm, setVoucherForm] = useState({
    type: "receipt",
    partyId: "",
    treasury: "cash",
    amount: "",
    date: todayStr(),
    notes: "",
  });
  const [newAccountForm, setNewAccountForm] = useState({ name: "", type: "صناعية" });

  // نماذج المخازن والإنتاج
  const [newProductForm, setNewProductForm] = useState({
    store: "finished",
    name: "",
    unit: "عبوة",
    openingStock: 0,
    minStock: 0,
    price: 0,
  });

  const [editingProductionId, setEditingProductionId] = useState(null);
  const [productionForm, setProductionForm] = useState({
    finishedId: "",
    producedQty: 0,
    date: todayStr(),
    consumptions: [],
  });
  const [dailyReportDate, setDailyReportDate] = useState(todayStr());

  // نماذج العملاء والموردين والموظفين
  const [editingPartyId, setEditingPartyId] = useState(null);
  const [newPartyForm, setNewPartyForm] = useState({
    kind: "customer",
    name: "",
    category: "",
    phone: "",
    openingBalance: 0,
  });
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [statementKind, setStatementKind] = useState("customer");
  const [statementPartyId, setStatementPartyId] = useState("");
  const [newUserForm, setNewUserForm] = useState({
    name: "",
    username: "",
    password: "",
    role: "مندوب مبيعات",
    permissions: ["dashboard", "sales", "accounts"],
  });

  // فلاتر الرقابة اليومية للمدير المالي
  const [auditFilterDate, setAuditFilterDate] = useState(todayStr());
  const [auditFilterUser, setAuditFilterUser] = useState("ALL");

  const showToast = (message, tone = "success") => {
    setToast({ message: toSafeText(message), tone });
    setTimeout(() => {
      setToast((prev) => (prev?.message === toSafeText(message) ? null : prev));
    }, 3500);
  };

  // تهيئة المصادقة والمزامنة الفورية مع Firestore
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
      if (isMounted) setCloudUser(user);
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
        if (Array.isArray(data.accountsTree)) setAccountsTree(data.accountsTree);
        if (Array.isArray(data.treasuriesList) && data.treasuriesList.length) {
          setTreasuriesList(data.treasuriesList);
        }
        if (Array.isArray(data.invoices)) setInvoices(data.invoices);
        if (Array.isArray(data.vouchers)) setVouchers(data.vouchers);
        if (Array.isArray(data.productionLogs)) setProductionLogs(data.productionLogs);
        if (Array.isArray(data.auditLogs)) setAuditLogs(data.auditLogs);
        if (data.partyProductPrices && typeof data.partyProductPrices === "object") {
          setPartyProductPrices(data.partyProductPrices);
        }
      },
      (error) => {
        console.error("خطأ في الاستماع للتحديثات السحابية:", error);
      }
    );

    return () => unsubscribeSnapshot();
  }, [cloudUser]);

  const persistCloudState = async (patch = {}, replaceAll = false) => {
    if (!db || !cloudUser) {
      showToast("تنبيه: الاتصال السحابي غير نشط حالياً، التغييرات محلية فقط.", "warning");
      return;
    }
    try {
      const stateDocRef = doc(db, "artifacts", appId, "public", "data", "qimma_erp_store", "state");
      const payload = replaceAll
        ? { ...patch, updatedAt: new Date().toISOString() }
        : { ...latestStateRef.current, ...patch, updatedAt: new Date().toISOString() };
      await setDoc(stateDocRef, payload, { merge: !replaceAll });
    } catch (err) {
      console.error("تعذر حفظ الحالة في السحابة:", err);
      showToast("تعذر مزامنة البيانات مع السحابة، تحقق من الاتصال أو الصلاحيات.", "error");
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

  // النسخ الاحتياطي واستيراد النسخة الاحتياطية
  const handleExportBackup = () => {
    const backupPayload = {
      exportedAt: new Date().toISOString(),
      factory: FACTORY_INFO.name,
      data: {
        users,
        finishedGoods,
        rawMaterials,
        customers,
        suppliers,
        accountsTree,
        treasuriesList,
        invoices,
        vouchers,
        productionLogs,
        auditLogs,
        partyProductPrices,
      },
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
        accountsTree: Array.isArray(d.accountsTree) ? d.accountsTree : INITIAL_ACCOUNTS_TREE,
        treasuriesList:
          Array.isArray(d.treasuriesList) && d.treasuriesList.length
            ? d.treasuriesList
            : INITIAL_TREASURIES_LIST,
        invoices: Array.isArray(d.invoices) ? d.invoices : [],
        vouchers: Array.isArray(d.vouchers) ? d.vouchers : [],
        productionLogs: Array.isArray(d.productionLogs) ? d.productionLogs : [],
        auditLogs: Array.isArray(d.auditLogs) ? d.auditLogs : [],
        partyProductPrices:
          d.partyProductPrices && typeof d.partyProductPrices === "object" ? d.partyProductPrices : {},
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
      setProductionLogs(nextState.productionLogs);
      setAuditLogs(nextState.auditLogs);
      setPartyProductPrices(nextState.partyProductPrices);

      await persistCloudState(nextState, true);
      showToast("تم استيراد النسخة الاحتياطية واستعادة البيانات بالكامل.");
    } catch (err) {
      console.error("خطأ في استيراد النسخة الاحتياطية:", err);
      showToast("تعذر قراءة ملف النسخة الاحتياطية، تأكد من صيغة JSON.", "error");
    } finally {
      e.target.value = "";
    }
  };

  // تسجيل الدخول والخروج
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

  const totalSales = useMemo(
    () =>
      invoices
        .filter((i) => i.kind === "sale" && i.status !== "deleted")
        .reduce((sum, i) => sum + Number(i.total || 0), 0),
    [invoices]
  );

  const totalCustomersBalance = useMemo(
    () => customers.reduce((sum, c) => sum + Number(c.balance || 0), 0),
    [customers]
  );

  const totalSuppliersBalance = useMemo(
    () => suppliers.reduce((sum, s) => sum + Number(s.balance || 0), 0),
    [suppliers]
  );

  const lowStockFinished = useMemo(
    () => finishedGoods.filter((p) => Number(p.stock) <= Number(p.minStock)),
    [finishedGoods]
  );

  const lowStockRaw = useMemo(
    () => rawMaterials.filter((p) => Number(p.stock) <= Number(p.minStock)),
    [rawMaterials]
  );

  const customerCategories = useMemo(() => {
    const set = new Set();
    customers.forEach((c) => {
      if (c.category && c.category.trim()) set.add(c.category.trim());
    });
    return Array.from(set);
  }, [customers]);

  const getCatalogForKind = (kind) =>
    kind === "sale" || kind === "sale_return" ? finishedGoods : rawMaterials;

  const getPartyListForKind = (kind) =>
    kind === "sale" || kind === "sale_return" ? customers : suppliers;

  // السعر المقترح حسب آخر سعر تم البيع/الشراء به لهذا العميل/المورد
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
    const prod =
      catalog.find((p) => p.id === invoiceForm.selectedProductId) || catalog[0];
    if (!prod) {
      showToast("لا توجد أصناف مسجلة في المخزن بعد.", "error");
      return;
    }

    const suggested = getSuggestedPrice(invoiceForm.partyId, prod.id, prod.price);
    const qty = Math.max(0.01, Number(invoiceForm.qty || 1));
    const price =
      invoiceForm.customPrice !== "" && !Number.isNaN(Number(invoiceForm.customPrice))
        ? Math.max(0, Number(invoiceForm.customPrice))
        : suggested;
    const total = Number((qty * price).toFixed(2));

    setInvoiceForm((prev) => {
      const existingIdx = prev.items.findIndex((it) => it.productId === prod.id);
      let nextItems;
      if (existingIdx >= 0) {
        nextItems = prev.items.map((it, idx) => {
          if (idx !== existingIdx) return it;
          const mergedQty = Number((Number(it.qty) + qty).toFixed(2));
          return {
            ...it,
            qty: mergedQty,
            price,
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
            total,
          },
        ];
      }
      const grandTotal = nextItems.reduce((s, x) => s + Number(x.total || 0), 0);
      return {
        ...prev,
        items: nextItems,
        paidAmount: prev.paymentMethod === "credit" ? 0 : grandTotal,
        customPrice: "",
      };
    });
  };

  const handleRemoveItemFromInvoice = (productId) => {
    setInvoiceForm((prev) => {
      const nextItems = prev.items.filter((it) => it.productId !== productId);
      const grandTotal = nextItems.reduce((s, x) => s + Number(x.total || 0), 0);
      return {
        ...prev,
        items: nextItems,
        paidAmount: prev.paymentMethod === "credit" ? 0 : Math.min(prev.paidAmount, grandTotal),
      };
    });
  };

  // عكس أثر الفاتورة (مخازن + خزينة + رصيد طرف)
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
      if (inv.kind === "sale") {
        const target = updatedFinished.find((p) => p.id === item.productId);
        if (target) target.stock = Number((Number(target.stock) + Number(item.qty)).toFixed(2));
      } else if (inv.kind === "sale_return") {
        const target = updatedFinished.find((p) => p.id === item.productId);
        if (target) target.stock = Number((Number(target.stock) - Number(item.qty)).toFixed(2));
      } else if (inv.kind === "purchase") {
        const target = updatedRaw.find((p) => p.id === item.productId);
        if (target) target.stock = Number((Number(target.stock) - Number(item.qty)).toFixed(2));
      } else if (inv.kind === "purchase_return") {
        const target = updatedRaw.find((p) => p.id === item.productId);
        if (target) target.stock = Number((Number(target.stock) + Number(item.qty)).toFixed(2));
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

  // تطبيق أثر الفاتورة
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
      if (inv.kind === "sale") {
        const target = updatedFinished.find((p) => p.id === item.productId);
        if (target) target.stock = Number((Number(target.stock) - Number(item.qty)).toFixed(2));
      } else if (inv.kind === "sale_return") {
        const target = updatedFinished.find((p) => p.id === item.productId);
        if (target) target.stock = Number((Number(target.stock) + Number(item.qty)).toFixed(2));
      } else if (inv.kind === "purchase") {
        const target = updatedRaw.find((p) => p.id === item.productId);
        if (target) target.stock = Number((Number(target.stock) + Number(item.qty)).toFixed(2));
      } else if (inv.kind === "purchase_return") {
        const target = updatedRaw.find((p) => p.id === item.productId);
        if (target) target.stock = Number((Number(target.stock) - Number(item.qty)).toFixed(2));
      }
    });

    const total = Number(inv.total || 0);
    const paid = inv.paymentMethod === "credit" ? 0 : Number(inv.paidAmount || 0);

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
      showToast("يرجى إضافة عميل أو مورد أولاً ثم اختياره.", "error");
      return;
    }

    const grandTotal = Number(
      invoiceForm.items.reduce((sum, it) => sum + Number(it.total || 0), 0).toFixed(2)
    );
    const paidAmount =
      invoiceForm.paymentMethod === "credit"
        ? 0
        : Math.min(grandTotal, Number(invoiceForm.paidAmount || 0));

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
      previousBalance: 0,
      items: invoiceForm.items,
      total: grandTotal,
      paidAmount,
      newBalance: 0,
      createdBy: existingInvoice?.createdBy || currentUser?.name || "مستخدم",
      status: isEditing ? "edited" : "active",
    };

    const applied = applyInvoiceImpact(draftInvoice, workingState);

    // تحديث آخر سعر لهذا العميل أو المورد لكل صنف في الفاتورة
    const nextPrices = { ...partyProductPrices };
    invoiceForm.items.forEach((it) => {
      nextPrices[`${party.id}__${it.productId}`] = Number(it.price || 0);
    });

    const nextInvoices = isEditing
      ? invoices.map((inv) => (inv.id === applied.finalInvoice.id ? applied.finalInvoice : inv))
      : [applied.finalInvoice, ...invoices];

    const nextAudit = appendAuditLog(
      isEditing ? "تعديل فاتورة" : "إنشاء فاتورة",
      `${isEditing ? "تعديل" : "إصدار"} فاتورة ${applied.finalInvoice.id} لـ ${party.name}${
        draftInvoice.driverName ? ` (السائق: ${draftInvoice.driverName})` : ""
      } بتاريخ ${draftInvoice.date}`,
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
    setInvoiceForm({
      editingId: inv.id,
      kind: inv.kind,
      partyId: inv.partyId,
      date: inv.date || todayStr(),
      driverName: inv.driverName || "",
      paymentMethod: inv.paymentMethod || "cash",
      selectedProductId: isSaleKind ? finishedGoods[0]?.id || "" : rawMaterials[0]?.id || "",
      qty: 1,
      customPrice: "",
      items: inv.items || [],
      paidAmount: inv.paidAmount || 0,
    });
    showToast(`جاري تعديل الفاتورة رقم ${inv.id}`);
  };

  // عكس أثر السند المالي (تحصيل / سداد / مصروف)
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
    } else if (vch.type === "payment") {
      if (tr) tr.balance = Number((Number(tr.balance) + amt).toFixed(2));
      const supp = updatedSuppliers.find((s) => s.id === vch.partyId);
      if (supp) supp.balance = Number((Number(supp.balance) + amt).toFixed(2));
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

    const tr = updatedTreasuries.find((t) => t.id === vch.treasury);
    if (vch.type === "receipt") {
      const cust = updatedCustomers.find((c) => c.id === vch.partyId);
      partyName = cust?.name || vch.partyName || "";
      if (tr) tr.balance = Number((Number(tr.balance) + amt).toFixed(2));
      if (cust) cust.balance = Number((Number(cust.balance) - amt).toFixed(2));
    } else if (vch.type === "payment") {
      const supp = updatedSuppliers.find((s) => s.id === vch.partyId);
      partyName = supp?.name || vch.partyName || "";
      if (tr) tr.balance = Number((Number(tr.balance) - amt).toFixed(2));
      if (supp) supp.balance = Number((Number(supp.balance) - amt).toFixed(2));
    } else {
      const acc = accountsTree.find((a) => a.id === vch.partyId);
      partyName = acc?.name || vch.partyName || "";
      expenseCategory = partyName;
      expenseType = acc?.type || vch.expenseType || "";
      if (tr) tr.balance = Number((Number(tr.balance) - amt).toFixed(2));
    }

    return {
      finalVoucher: { ...vch, partyName, expenseCategory, expenseType, amount: amt },
      nextTreasuriesList: updatedTreasuries,
      nextCustomers: updatedCustomers,
      nextSuppliers: updatedSuppliers,
    };
  };

  const handleSaveVoucher = async (e) => {
    e.preventDefault();
    const amount = Number(voucherForm.amount || 0);
    if (amount <= 0) {
      showToast("يرجى إدخال مبلغ صحيح أكبر من صفر.", "error");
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
        voucherForm.type === "receipt"
          ? "customer"
          : voucherForm.type === "payment"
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

    const trLabel = treasuryMap[voucherForm.treasury]?.name || voucherForm.treasury;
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

  const handleAddTreasury = async (e) => {
    e.preventDefault();
    if (!newTreasuryForm.name.trim()) return;
    const opening = Number(newTreasuryForm.openingBalance || 0);
    const tr = {
      id: `tr-${Date.now()}`,
      name: newTreasuryForm.name.trim(),
      openingBalance: opening,
      balance: opening,
    };
    const nextList = [...treasuriesList, tr];
    setTreasuriesList(nextList);
    setSelectedTreasuryId(tr.id);
    setVoucherForm((prev) => ({ ...prev, treasury: tr.id }));
    await persistCloudState({ treasuriesList: nextList });
    setNewTreasuryForm({ name: "", openingBalance: 0 });
    showToast("تمت إضافة الخزينة الجديدة برصيد أول المدة.");
  };

  const handleAddAccountItem = async (e) => {
    e.preventDefault();
    if (!newAccountForm.name.trim()) return;
    const item = {
      id: `acc-${Date.now()}`,
      name: newAccountForm.name.trim(),
      type: newAccountForm.type,
    };
    const nextTree = [...accountsTree, item];
    setAccountsTree(nextTree);
    await persistCloudState({ accountsTree: nextTree });
    setNewAccountForm({ name: "", type: "صناعية" });
    showToast("تمت إضافة البند إلى شجرة الحسابات.");
  };

  const handleAddInventoryProduct = async (e) => {
    e.preventDefault();
    if (!newProductForm.name.trim()) return;
    const openingStock = Number(newProductForm.openingStock || 0);
    const entry = {
      id: `${newProductForm.store === "finished" ? "fg" : "rm"}-${Date.now()}`,
      name: newProductForm.name.trim(),
      unit: newProductForm.unit.trim() || "وحدة",
      openingStock,
      stock: openingStock,
      minStock: Number(newProductForm.minStock || 0),
      price: Number(newProductForm.price || 0),
    };

    if (newProductForm.store === "finished") {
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
      store: newProductForm.store,
      name: "",
      unit: "عبوة",
      openingStock: 0,
      minStock: 0,
      price: 0,
    });
    showToast("تمت إضافة الصنف برصيد أول المدة.");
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

  // عكس وتطبيق عمليات الإنتاج (تعديل وحذف)
  const revertProductionImpact = (prodLog, { nextFinished, nextRaw }) => {
    const updatedFinished = nextFinished.map((p) => ({ ...p }));
    const updatedRaw = nextRaw.map((r) => ({ ...r }));

    const fg = updatedFinished.find((p) => p.id === prodLog.finishedId);
    if (fg) fg.stock = Number((Number(fg.stock) - Number(prodLog.producedQty || 0)).toFixed(2));

    (prodLog.consumedMaterials || []).forEach((c) => {
      const rawItem = updatedRaw.find((r) => r.id === c.materialId);
      if (rawItem) rawItem.stock = Number((Number(rawItem.stock) + Number(c.qty || 0)).toFixed(2));
    });

    return { nextFinished: updatedFinished, nextRaw: updatedRaw };
  };

  const applyProductionImpact = (prodLog, { nextFinished, nextRaw }) => {
    const updatedFinished = nextFinished.map((p) => ({ ...p }));
    const updatedRaw = nextRaw.map((r) => ({ ...r }));

    const fg = updatedFinished.find((p) => p.id === prodLog.finishedId);
    if (fg) fg.stock = Number((Number(fg.stock) + Number(prodLog.producedQty || 0)).toFixed(2));

    const consumedDetails = [];
    (prodLog.consumedMaterials || []).forEach((c) => {
      const qty = Number(c.qty || 0);
      const rawItem = updatedRaw.find((r) => r.id === c.materialId);
      if (rawItem && qty > 0) {
        rawItem.stock = Number((Number(rawItem.stock) - qty).toFixed(2));
        consumedDetails.push({ materialId: rawItem.id, name: rawItem.name, qty });
      }
    });

    return {
      finalLog: { ...prodLog, finishedName: fg?.name || prodLog.finishedName, consumedMaterials: consumedDetails },
      nextFinished: updatedFinished,
      nextRaw: updatedRaw,
    };
  };

  const handleSaveProduction = async (e) => {
    e.preventDefault();
    const producedQty = Number(productionForm.producedQty || 0);
    const finishedItem = finishedGoods.find((p) => p.id === productionForm.finishedId);
    if (!finishedItem || producedQty <= 0) {
      showToast("يرجى اختيار منتج تام وإدخال كمية إنتاج صحيحة.", "error");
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
      consumedMaterials: productionForm.consumptions,
      createdBy: oldLog?.createdBy || currentUser?.name || "أمين مخازن وإنتاج",
    };

    const applied = applyProductionImpact(draftLog, invState);
    const nextProdLogs = isEditing
      ? productionLogs.map((l) => (l.id === applied.finalLog.id ? applied.finalLog : l))
      : [applied.finalLog, ...productionLogs];

    const nextAudit = appendAuditLog(
      isEditing ? "تعديل إنتاج يومي" : "إنتاج يومي",
      `${isEditing ? "تعديل" : "إنتاج"} ${producedQty} ${finishedItem.unit} من ${finishedItem.name}`,
      0,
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
    setProductionForm((prev) => ({ ...prev, producedQty: 0, consumptions: [] }));
    showToast(isEditing ? "تم تعديل عملية الإنتاج وتحديث المخازن." : "تم تسجيل الإنتاج وخصم الخامات.");
  };

  const handleStartEditProduction = (log) => {
    setEditingProductionId(log.id);
    setProductionForm({
      finishedId: log.finishedId,
      producedQty: log.producedQty,
      date: log.date || todayStr(),
      consumptions: log.consumedMaterials || [],
    });
    showToast(`جاري تعديل تشغيل الإنتاج رقم ${log.id}`);
  };

  // تأكيد حذف أي عملية (فاتورة / سند / إنتاج) مع عكس أثرها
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

      const nextInvoices = invoices.filter((inv) => inv.id !== id);
      const nextAudit = appendAuditLog(
        "حذف فاتورة",
        `تم حذف الفاتورة ${targetInv.id} وعكس أثرها بالكامل`,
        targetInv.total,
        true
      );

      setFinishedGoods(reverted.nextFinished);
      setRawMaterials(reverted.nextRaw);
      setCustomers(reverted.nextCustomers);
      setSuppliers(reverted.nextSuppliers);
      setTreasuriesList(reverted.nextTreasuriesList);
      setInvoices(nextInvoices);
      setAuditLogs(nextAudit);

      await persistCloudState({
        finishedGoods: reverted.nextFinished,
        rawMaterials: reverted.nextRaw,
        customers: reverted.nextCustomers,
        suppliers: reverted.nextSuppliers,
        treasuriesList: reverted.nextTreasuriesList,
        invoices: nextInvoices,
        auditLogs: nextAudit,
      });
      showToast("تم حذف الفاتورة وعكس أثرها بنجاح.", "warning");
    } else if (kind === "voucher") {
      const targetVch = vouchers.find((v) => v.id === id);
      if (!targetVch) return;

      const reverted = revertVoucherImpact(targetVch, {
        nextTreasuriesList: treasuriesList,
        nextCustomers: customers,
        nextSuppliers: suppliers,
      });

      const nextVouchers = vouchers.filter((v) => v.id !== id);
      const nextAudit = appendAuditLog(
        "حذف سند خزينة",
        `تم حذف السند ${targetVch.id} (${targetVch.partyName}) وعكس أثره`,
        targetVch.amount,
        true
      );

      setTreasuriesList(reverted.nextTreasuriesList);
      setCustomers(reverted.nextCustomers);
      setSuppliers(reverted.nextSuppliers);
      setVouchers(nextVouchers);
      setAuditLogs(nextAudit);

      await persistCloudState({
        treasuriesList: reverted.nextTreasuriesList,
        customers: reverted.nextCustomers,
        suppliers: reverted.nextSuppliers,
        vouchers: nextVouchers,
        auditLogs: nextAudit,
      });
      showToast("تم حذف السند وعكس أثره بنجاح.", "warning");
    } else if (kind === "production") {
      const targetProd = productionLogs.find((p) => p.id === id);
      if (!targetProd) return;

      const reverted = revertProductionImpact(targetProd, {
        nextFinished: finishedGoods,
        nextRaw: rawMaterials,
      });

      const nextProdLogs = productionLogs.filter((p) => p.id !== id);
      const nextAudit = appendAuditLog(
        "حذف عملية إنتاج",
        `تم حذف تشغيل الإنتاج ${targetProd.id} وعكس أثره على المخازن`,
        0,
        true
      );

      setFinishedGoods(reverted.nextFinished);
      setRawMaterials(reverted.nextRaw);
      setProductionLogs(nextProdLogs);
      setAuditLogs(nextAudit);

      await persistCloudState({
        finishedGoods: reverted.nextFinished,
        rawMaterials: reverted.nextRaw,
        productionLogs: nextProdLogs,
        auditLogs: nextAudit,
      });
      showToast("تم حذف عملية الإنتاج وعكس أثرها بنجاح.", "warning");
    }
  };

  // إضافة أو تعديل عميل / مورد مع رصيد أول المدة ونوع العميل
  const handleSaveParty = async (e) => {
    e.preventDefault();
    if (!newPartyForm.name.trim()) return;
    const opening = Number(newPartyForm.openingBalance || 0);

    if (editingPartyId) {
      if (newPartyForm.kind === "customer") {
        const nextCustomers = customers.map((c) => {
          if (c.id !== editingPartyId) return c;
          const oldOpening = Number(c.openingBalance || 0);
          const diff = opening - oldOpening;
          return {
            ...c,
            name: newPartyForm.name.trim(),
            category: newPartyForm.category.trim(),
            phone: newPartyForm.phone.trim(),
            openingBalance: opening,
            balance: Number((Number(c.balance || 0) + diff).toFixed(2)),
          };
        });
        setCustomers(nextCustomers);
        await persistCloudState({ customers: nextCustomers });
      } else {
        const nextSuppliers = suppliers.map((s) => {
          if (s.id !== editingPartyId) return s;
          const oldOpening = Number(s.openingBalance || 0);
          const diff = opening - oldOpening;
          return {
            ...s,
            name: newPartyForm.name.trim(),
            phone: newPartyForm.phone.trim(),
            openingBalance: opening,
            balance: Number((Number(s.balance || 0) + diff).toFixed(2)),
          };
        });
        setSuppliers(nextSuppliers);
        await persistCloudState({ suppliers: nextSuppliers });
      }
      setEditingPartyId(null);
      setNewPartyForm({ kind: newPartyForm.kind, name: "", category: "", phone: "", openingBalance: 0 });
      showToast("تم تحديث بيانات الحساب بنجاح.");
      return;
    }

    const item = {
      id: `${newPartyForm.kind === "customer" ? "c" : "s"}-${Date.now()}`,
      name: newPartyForm.name.trim(),
      category: newPartyForm.kind === "customer" ? newPartyForm.category.trim() : "",
      phone: newPartyForm.phone.trim(),
      openingBalance: opening,
      balance: opening,
    };

    if (newPartyForm.kind === "customer") {
      const nextCustomers = [...customers, item];
      setCustomers(nextCustomers);
      setStatementKind("customer");
      setStatementPartyId(item.id);
      setInvoiceForm((prev) => ({ ...prev, partyId: prev.partyId || item.id }));
      await persistCloudState({ customers: nextCustomers });
    } else {
      const nextSuppliers = [...suppliers, item];
      setSuppliers(nextSuppliers);
      setStatementKind("supplier");
      setStatementPartyId(item.id);
      await persistCloudState({ suppliers: nextSuppliers });
    }

    setNewPartyForm({ kind: newPartyForm.kind, name: "", category: "", phone: "", openingBalance: 0 });
    showToast("تمت إضافة الحساب برصيد أول المدة.");
  };

  const handleStartEditParty = (kind, p) => {
    setEditingPartyId(p.id);
    setNewPartyForm({
      kind,
      name: p.name || "",
      category: p.category || "",
      phone: p.phone || "",
      openingBalance: Number(p.openingBalance ?? p.balance ?? 0),
    });
    showToast(`جاري تعديل ${p.name}`);
  };

  const handleAddUser = async (e) => {
    e.preventDefault();
    if (!newUserForm.name.trim() || !newUserForm.username.trim() || !newUserForm.password.trim()) {
      showToast("يرجى استكمال الاسم واسم المستخدم وكلمة المرور.", "error");
      return;
    }
    const u = {
      id: `u-${Date.now()}`,
      name: newUserForm.name.trim(),
      username: newUserForm.username.trim(),
      password: newUserForm.password,
      role: newUserForm.role,
      active: true,
      permissions: newUserForm.permissions.length ? newUserForm.permissions : ["dashboard"],
    };
    const nextUsers = [...users, u];
    setUsers(nextUsers);
    await persistCloudState({ users: nextUsers });
    setNewUserForm({
      name: "",
      username: "",
      password: "",
      role: "مندوب مبيعات",
      permissions: ["dashboard", "sales", "accounts"],
    });
    showToast("تم إنشاء حساب الموظف وتحديد صلاحياته.");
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
        } catch (err) {
          console.error("تعذر تحديث الجلسة:", err);
        }
      }
    }
    await persistCloudState({ users: nextUsers });
  };

  // بناء كشف حساب العميل أو المورد مع وضع تفاصيل كل فاتورة (صنف + كمية + سعر) في صفوف فرعية أسفلها
  const buildPartyStatement = (partyType, partyId) => {
    const list = partyType === "customer" ? customers : suppliers;
    const party = list.find((p) => p.id === partyId) || list[0];
    if (!party) return { party: null, rows: [] };

    const entries = [];

    // رصيد أول المدة كسطر افتتاحي إن وجد أو كبداية رصيد
    const openingBal = Number(party.openingBalance || 0);
    if (openingBal !== 0) {
      entries.push({
        id: "OPENING",
        rowType: "opening",
        date: "—",
        time: "00:00:00",
        description: "رصيد أول المدة",
        debit: openingBal > 0 ? openingBal : 0,
        credit: openingBal < 0 ? Math.abs(openingBal) : 0,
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
          debit,
          credit,
          lineItems: inv.items || [],
        };
      });

    const partyVouchers = vouchers
      .filter((v) => v.partyType === partyType && v.partyId === party.id)
      .map((v) => ({
        id: v.id,
        rowType: "voucher",
        date: v.date,
        time: v.time || "00:00:00",
        description: `${v.type === "receipt" ? "سند تحصيل" : "سند سداد"} (${
          treasuryMap[v.treasury]?.name || v.treasury
        }) ${v.notes ? `- ${v.notes}` : ""}`,
        debit: partyType === "customer" ? 0 : Number(v.amount || 0),
        credit: partyType === "customer" ? Number(v.amount || 0) : 0,
        lineItems: [],
      }));

    const combined = [...entries, ...partyInvoices, ...partyVouchers].sort((a, b) => {
      if (a.rowType === "opening") return -1;
      if (b.rowType === "opening") return 1;
      return `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`);
    });

    let running = 0;
    const flatRows = [];

    combined.forEach((r) => {
      running = Number((running + r.debit - r.credit).toFixed(2));
      flatRows.push({ ...r, balance: running });

      // إضافة كل صنف وكميته وسعره في صف مستقل كهامش أسفل الفاتورة مباشرة
      if (r.rowType === "invoice" && Array.isArray(r.lineItems) && r.lineItems.length > 0) {
        r.lineItems.forEach((it, idx) => {
          flatRows.push({
            id: `${r.id}-item-${idx}`,
            rowType: "invoice_item",
            parentInvoiceId: r.id,
            date: "",
            description: `↳ صنف: ${it.name} | الكمية: ${it.qty} ${it.unit || ""} | السعر: ${Number(
              it.price || 0
            ).toLocaleString()} ج.م | إجمالي الصنف: ${Number(it.total || 0).toLocaleString()} ج.م`,
            itemName: it.name,
            qty: it.qty,
            price: it.price,
            itemTotal: it.total,
            debit: null,
            credit: null,
            balance: null,
          });
        });
      }
    });

    return { party, rows: flatRows };
  };

  // بناء كشف حساب خزينة محددة
  const buildTreasuryStatement = (trId) => {
    const tr = treasuriesList.find((t) => t.id === trId) || treasuriesList[0];
    if (!tr) return { treasury: null, rows: [] };

    const items = [];
    const opening = Number(tr.openingBalance || 0);
    items.push({
      id: "TR-OPEN",
      date: "—",
      time: "00:00:00",
      description: "رصيد أول المدة للخزينة",
      inflow: opening > 0 ? opening : 0,
      outflow: opening < 0 ? Math.abs(opening) : 0,
    });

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
        const isIn = v.type === "receipt";
        items.push({
          id: v.id,
          date: v.date,
          time: v.time || "00:00:00",
          description: `${
            v.type === "receipt" ? "سند تحصيل" : v.type === "payment" ? "سند سداد" : "مصروف"
          } ${v.id} - ${v.partyName} ${v.notes ? `(${v.notes})` : ""}`,
          inflow: isIn ? amt : 0,
          outflow: !isIn ? amt : 0,
        });
      });

    items.sort((a, b) => {
      if (a.id === "TR-OPEN") return -1;
      if (b.id === "TR-OPEN") return 1;
      return `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`);
    });

    let running = 0;
    const rows = items.map((it) => {
      running = Number((running + it.inflow - it.outflow).toFixed(2));
      return { ...it, balance: running };
    });

    return { treasury: tr, rows };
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
              <h1 className="text-xl font-extrabold">{FACTORY_INFO.name}</h1>
              <p className="text-xs text-emerald-100 mt-1">{FACTORY_INFO.address}</p>
              <p className="text-xs text-emerald-100 mt-0.5">
                المبيعات: {FACTORY_INFO.salesPhone} | التوريد: {FACTORY_INFO.supplyPhone}
              </p>
            </div>

            <form onSubmit={handleLogin} className="p-6 space-y-4">
              <div className="text-sm font-bold text-slate-800 text-center">تسجيل دخول الموظفين والإدارة</div>

              {loginError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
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
                  placeholder="مثال: hamdy أو mahmoud أو sales1"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">كلمة المرور</label>
                <input
                  type="password"
                  required
                  value={loginForm.password}
                  onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow transition"
              >
                دخول إلى النظام
              </button>

              <div className="pt-3 border-t border-slate-100 text-[11px] text-slate-500 space-y-1">
                <div>المدير العام: {FACTORY_INFO.generalManager} (مستخدم: hamdy / كلمة السر: 123)</div>
                <div>المدير المالي: {FACTORY_INFO.financialManager} (مستخدم: mahmoud / كلمة السر: 123)</div>
              </div>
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
    invoiceForm.paymentMethod === "credit"
      ? 0
      : Math.min(invoiceSubtotal, Number(invoiceForm.paidAmount || 0));
  const previewPrevBalance = Number(selectedPartyObj?.balance || 0);
  const previewNewBalance =
    invoiceForm.kind === "sale" || invoiceForm.kind === "purchase"
      ? Number((previewPrevBalance + (invoiceSubtotal - effectivePaid)).toFixed(2))
      : Number((previewPrevBalance - (invoiceSubtotal - effectivePaid)).toFixed(2));

  const filteredAuditLogs = auditLogs.filter((log) => {
    const matchDate = !auditFilterDate || log.date === auditFilterDate;
    const matchUser = auditFilterUser === "ALL" || log.userName === auditFilterUser;
    return matchDate && matchUser;
  });

  const statementData = buildPartyStatement(statementKind, statementPartyId);
  const treasuryStatement = buildTreasuryStatement(selectedTreasuryId);
  const dailyProductionReport = productionLogs.filter((l) => l.date === dailyReportDate);
  const filteredCustomersForDisplay = customers.filter(
    (c) => categoryFilter === "ALL" || (c.category || "") === categoryFilter
  );

  return (
    <AppErrorBoundary>
      <div dir="rtl" className="min-h-screen bg-slate-100 text-slate-900 flex flex-col">
        <style>{`
          @media print {
            body * {
              visibility: hidden !important;
            }
            #print-area, #print-area * {
              visibility: visible !important;
            }
            #print-area {
              position: fixed !important;
              inset: 0 !important;
              width: 100% !important;
              background: #fff !important;
              margin: 0 !important;
              padding: 8px !important;
              box-shadow: none !important;
              border: none !important;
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
                {cloudUser ? "متصل بالسحابة (مزامنة فورية)" : "وضع التشغيل المحلي"}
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
                    onClick={() => setActiveTab(item.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold transition text-right ${
                      active
                        ? "bg-emerald-700 text-white shadow-sm"
                        : "text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <Icon name={item.icon} className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="mt-4 pt-3 border-t border-slate-100 text-[11px] text-slate-500 space-y-1 px-2">
              <div>المدير العام: {FACTORY_INFO.generalManager}</div>
              <div>المدير المالي: {FACTORY_INFO.financialManager}</div>
            </div>
          </aside>

          <main className="lg:col-span-9 xl:col-span-10 space-y-6">
            {/* لوحة القيادة والنسخ الاحتياطي */}
            {activeTab === "dashboard" && (
              <div className="space-y-6">
                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">النسخ الاحتياطي واستعادة البيانات</h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      احفظ نسخة كاملة من بيانات النظام على جهازك أو استعد نسخة سابقة في أي وقت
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

                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                  <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                    <div className="text-xs text-slate-500 font-semibold">إجمالي المبيعات</div>
                    <div className="text-2xl font-extrabold text-emerald-700 mt-1">
                      {totalSales.toLocaleString()} ج.م
                    </div>
                  </div>
                  <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                    <div className="text-xs text-slate-500 font-semibold">أرصدة العملاء</div>
                    <div className="text-2xl font-extrabold text-blue-700 mt-1">
                      {totalCustomersBalance.toLocaleString()} ج.م
                    </div>
                  </div>
                  <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                    <div className="text-xs text-slate-500 font-semibold">مستحقات الموردين</div>
                    <div className="text-2xl font-extrabold text-amber-700 mt-1">
                      {totalSuppliersBalance.toLocaleString()} ج.م
                    </div>
                  </div>
                  <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                    <div className="text-xs text-slate-500 font-semibold">أصناف تحت الحد الأدنى</div>
                    <div className="text-2xl font-extrabold text-red-600 mt-1">
                      {lowStockFinished.length + lowStockRaw.length} صنف
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {treasuriesList.map((tr) => (
                    <div
                      key={tr.id}
                      className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between"
                    >
                      <div>
                        <div className="text-xs text-slate-500 font-bold">{tr.name}</div>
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
              </div>
            )}

            {/* المبيعات والمرتجعات + المشتريات والمرتجعات */}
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

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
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
                            items: [],
                            paidAmount: 0,
                          }));
                        }}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                      >
                        {activeTab === "sales" ? (
                          <>
                            <option value="sale">فاتورة مبيعات (نقدي / آجل)</option>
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

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        {activeTab === "sales" ? "العميل" : "المورد"}
                      </label>
                      <select
                        value={invoiceForm.partyId}
                        onChange={(e) => setInvoiceForm({ ...invoiceForm, partyId: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                      >
                        {currentInvoiceParties.length === 0 ? (
                          <option value="">لا توجد حسابات مسجلة بعد</option>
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

                  {/* إضافة صنف مع السعر المقترح حسب آخر سعر لهذا العميل أو المورد */}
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
                          {currentInvoiceCatalog.length === 0 ? (
                            <option value="">أضف أصنافاً من شاشة المخازن أولاً</option>
                          ) : (
                            currentInvoiceCatalog.map((prod) => (
                              <option key={prod.id} value={prod.id}>
                                {prod.name} — متاح: {prod.stock} {prod.unit}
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

                      <div className="sm:col-span-3">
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
                          className="w-full py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
                        >
                          + إضافة صنف
                        </button>
                      </div>
                    </div>

                    {selectedPartyObj && activeCatalogProduct && (
                      <div className="text-[11px] text-emerald-800 font-bold">
                        السعر المقترح لـ ({selectedPartyObj.name}) على صنف ({activeCatalogProduct.name}):{" "}
                        <span className="underline">{currentSuggestedPrice} ج.م</span> (يعتمد تلقائياً على آخر سعر
                        تم التعامل به معه، ويمكن تعديله يدوياً في خانة السعر).
                      </div>
                    )}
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
                          invoiceForm.items.map((it) => (
                            <tr key={it.productId}>
                              <td className="p-2.5 font-semibold">{it.name}</td>
                              <td className="p-2.5">{it.qty}</td>
                              <td className="p-2.5">{Number(it.price).toLocaleString()} ج.م</td>
                              <td className="p-2.5 font-bold text-emerald-700">
                                {Number(it.total).toLocaleString()} ج.م
                              </td>
                              <td className="p-2.5">
                                <button
                                  type="button"
                                  onClick={() => handleRemoveItemFromInvoice(it.productId)}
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
                        {treasuriesList.map((tr) => (
                          <option key={tr.id} value={tr.id}>
                            {tr.name}
                          </option>
                        ))}
                        <option value="credit">آجل (على الحساب)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">المدفوع الآن (ج.م)</label>
                      <input
                        type="number"
                        step="0.01"
                        disabled={invoiceForm.paymentMethod === "credit"}
                        value={invoiceForm.paidAmount}
                        onChange={(e) => setInvoiceForm({ ...invoiceForm, paidAmount: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs disabled:bg-slate-100"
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

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="px-6 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold shadow"
                    >
                      {invoiceForm.editingId ? "حفظ التعديلات وطباعة الفاتورة" : "حفظ الفاتورة وطباعتها"}
                    </button>
                  </div>
                </form>

                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                  <h3 className="text-sm font-extrabold text-slate-800 mb-3">سجل الفواتير المسجلة</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-right">
                      <thead className="bg-slate-100 text-slate-700 font-bold">
                        <tr>
                          <th className="p-2.5">رقم الفاتورة</th>
                          <th className="p-2.5">التاريخ</th>
                          <th className="p-2.5">الطرف</th>
                          <th className="p-2.5">السائق</th>
                          <th className="p-2.5">الرصيد السابق</th>
                          <th className="p-2.5">الإجمالي</th>
                          <th className="p-2.5">إجراءات</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {invoices
                          .filter((inv) =>
                            activeTab === "sales"
                              ? inv.kind === "sale" || inv.kind === "sale_return"
                              : inv.kind === "purchase" || inv.kind === "purchase_return"
                          )
                          .map((inv) => (
                            <tr key={inv.id}>
                              <td className="p-2.5 font-bold">{inv.id}</td>
                              <td className="p-2.5">{inv.date}</td>
                              <td className="p-2.5 font-semibold">{inv.partyName}</td>
                              <td className="p-2.5">{inv.driverName || "—"}</td>
                              <td className="p-2.5">{Number(inv.previousBalance || 0).toLocaleString()} ج.م</td>
                              <td className="p-2.5 font-extrabold text-emerald-700">
                                {Number(inv.total || 0).toLocaleString()} ج.م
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
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* المخازن والحد الأدنى مع رصيد أول المدة */}
            {activeTab === "inventory" && (
              <div className="space-y-6">
                <form
                  onSubmit={handleAddInventoryProduct}
                  className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3 items-end"
                >
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">المخزن</label>
                    <select
                      value={newProductForm.store}
                      onChange={(e) => setNewProductForm({ ...newProductForm, store: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                    >
                      <option value="finished">مخزن المنتج التام</option>
                      <option value="raw">مخزن الخامات والعبوات</option>
                    </select>
                  </div>
                  <div className="lg:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 mb-1">اسم الصنف</label>
                    <input
                      type="text"
                      required
                      value={newProductForm.name}
                      onChange={(e) => setNewProductForm({ ...newProductForm, name: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">الوحدة</label>
                    <input
                      type="text"
                      value={newProductForm.unit}
                      onChange={(e) => setNewProductForm({ ...newProductForm, unit: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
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
                    <label className="block text-xs font-bold text-slate-700 mb-1">الحد الأدنى</label>
                    <input
                      type="number"
                      step="0.01"
                      value={newProductForm.minStock}
                      onChange={(e) => setNewProductForm({ ...newProductForm, minStock: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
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

                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <h3 className="text-sm font-extrabold text-slate-800">مخزن المنتج التام</h3>
                    <button
                      type="button"
                      onClick={() =>
                        exportToExcelCSV(
                          `finished-inventory-${todayStr()}`,
                          ["الصنف", "الوحدة", "رصيد أول المدة", "الرصيد الحالي", "الحد الأدنى"],
                          finishedGoods.map((p) => [
                            p.name,
                            p.unit,
                            p.openingStock ?? 0,
                            p.stock,
                            p.minStock,
                          ])
                        )
                      }
                      className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold"
                    >
                      تصدير Excel
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-right">
                      <thead className="bg-slate-100 text-slate-700 font-bold">
                        <tr>
                          <th className="p-2.5">الصنف</th>
                          <th className="p-2.5">الوحدة</th>
                          <th className="p-2.5">رصيد أول المدة</th>
                          <th className="p-2.5">الرصيد الحالي</th>
                          <th className="p-2.5">الحد الأدنى</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {finishedGoods.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="p-4 text-center text-slate-400">
                              لا توجد أصناف مسجلة في مخزن المنتج التام (الرصيد الافتراضي صفر)
                            </td>
                          </tr>
                        ) : (
                          finishedGoods.map((p) => (
                            <tr key={p.id}>
                              <td className="p-2.5 font-bold">{p.name}</td>
                              <td className="p-2.5">{p.unit}</td>
                              <td className="p-2.5">{p.openingStock ?? 0}</td>
                              <td className="p-2.5 font-extrabold">{p.stock}</td>
                              <td className="p-2.5">
                                <input
                                  type="number"
                                  min="0"
                                  value={p.minStock}
                                  onChange={(e) => handleUpdateMinStock("finished", p.id, e.target.value)}
                                  className="w-24 px-2 py-1 rounded-lg border border-slate-300 text-xs font-bold"
                                />
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <h3 className="text-sm font-extrabold text-slate-800">مخزن الخامات ومستلزمات التعبئة</h3>
                    <button
                      type="button"
                      onClick={() =>
                        exportToExcelCSV(
                          `raw-inventory-${todayStr()}`,
                          ["الخامة", "الوحدة", "رصيد أول المدة", "الرصيد الحالي", "الحد الأدنى"],
                          rawMaterials.map((p) => [
                            p.name,
                            p.unit,
                            p.openingStock ?? 0,
                            p.stock,
                            p.minStock,
                          ])
                        )
                      }
                      className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold"
                    >
                      تصدير Excel
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-right">
                      <thead className="bg-slate-100 text-slate-700 font-bold">
                        <tr>
                          <th className="p-2.5">الخامة / العبوة</th>
                          <th className="p-2.5">الوحدة</th>
                          <th className="p-2.5">رصيد أول المدة</th>
                          <th className="p-2.5">الرصيد الحالي</th>
                          <th className="p-2.5">الحد الأدنى</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {rawMaterials.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="p-4 text-center text-slate-400">
                              لا توجد خامات مسجلة في المخزن بعد (الرصيد الافتراضي صفر)
                            </td>
                          </tr>
                        ) : (
                          rawMaterials.map((p) => (
                            <tr key={p.id}>
                              <td className="p-2.5 font-bold">{p.name}</td>
                              <td className="p-2.5">{p.unit}</td>
                              <td className="p-2.5">{p.openingStock ?? 0}</td>
                              <td className="p-2.5 font-extrabold">{p.stock}</td>
                              <td className="p-2.5">
                                <input
                                  type="number"
                                  min="0"
                                  value={p.minStock}
                                  onChange={(e) => handleUpdateMinStock("raw", p.id, e.target.value)}
                                  className="w-24 px-2 py-1 rounded-lg border border-slate-300 text-xs font-bold"
                                />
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

            {/* الإنتاج + تعديل وحذف الإنتاج + تقرير الإنتاج اليومي */}
            {activeTab === "production" && (
              <div className="space-y-6">
                <form
                  onSubmit={handleSaveProduction}
                  className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-extrabold text-slate-900">
                      {editingProductionId
                        ? `تعديل تشغيل الإنتاج رقم ${editingProductionId}`
                        : "تسجيل كمية الإنتاج اليومي وخصم الخامات"}
                    </h2>
                    {editingProductionId && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingProductionId(null);
                          setProductionForm({ finishedId: "", producedQty: 0, date: todayStr(), consumptions: [] });
                        }}
                        className="px-3 py-1 rounded-xl bg-slate-100 text-xs font-bold"
                      >
                        إلغاء التعديل
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">المنتج التام المنتَج</label>
                      <select
                        value={productionForm.finishedId}
                        onChange={(e) => setProductionForm({ ...productionForm, finishedId: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                      >
                        {finishedGoods.length === 0 ? (
                          <option value="">أضف منتجاً تاماً من المخازن أولاً</option>
                        ) : (
                          finishedGoods.map((fg) => (
                            <option key={fg.id} value={fg.id}>
                              {fg.name} (رصيد: {fg.stock})
                            </option>
                          ))
                        )}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">الكمية المنتجة</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        value={productionForm.producedQty}
                        onChange={(e) => setProductionForm({ ...productionForm, producedQty: e.target.value })}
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
                      <span className="text-xs font-bold text-slate-800">الخامات ومستلزمات التعبئة المستهلكة</span>
                      <button
                        type="button"
                        onClick={() =>
                          setProductionForm((prev) => ({
                            ...prev,
                            consumptions: [
                              ...prev.consumptions,
                              { materialId: rawMaterials[0]?.id || "", qty: 0 },
                            ],
                          }))
                        }
                        className="px-3 py-1 rounded-lg bg-slate-900 text-white text-xs font-bold"
                      >
                        + إضافة خامة مستهلكة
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
                            {rawMaterials.map((rm) => (
                              <option key={rm.id} value={rm.id}>
                                {rm.name} (رصيد: {rm.stock} {rm.unit})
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

                  <button
                    type="submit"
                    className="px-6 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold"
                  >
                    {editingProductionId ? "حفظ تعديل الإنتاج" : "ترحيل الإنتاج وخصم الخامات"}
                  </button>
                </form>

                {/* تقرير الإنتاج اليومي */}
                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-extrabold text-slate-800">تقرير الإنتاج اليومي</h3>
                      <p className="text-xs text-slate-500">عرض عمليات الإنتاج ليوم محدد مع الطباعة وتصدير Excel</p>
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
                            `daily-production-${dailyReportDate}`,
                            ["رقم التشغيل", "التاريخ", "المنتج التام", "الكمية المنتجة", "الخامات المخصومة"],
                            dailyProductionReport.map((l) => [
                              l.id,
                              l.date,
                              l.finishedName,
                              l.producedQty,
                              (l.consumedMaterials || []).map((m) => `${m.name}: ${m.qty}`).join(" | "),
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
                          <th className="p-2.5">التاريخ</th>
                          <th className="p-2.5">المنتج التام</th>
                          <th className="p-2.5">الكمية المنتجة</th>
                          <th className="p-2.5">الخامات المخصومة</th>
                          <th className="p-2.5">إجراءات</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {dailyProductionReport.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="p-4 text-center text-slate-400">
                              لا توجد عمليات إنتاج مسجلة في هذا التاريخ
                            </td>
                          </tr>
                        ) : (
                          dailyProductionReport.map((log) => (
                            <tr key={log.id}>
                              <td className="p-2.5 font-bold">{log.id}</td>
                              <td className="p-2.5">{log.date}</td>
                              <td className="p-2.5 font-semibold">{log.finishedName}</td>
                              <td className="p-2.5 font-extrabold text-emerald-700">{log.producedQty}</td>
                              <td className="p-2.5">
                                {(log.consumedMaterials || [])
                                  .map((m) => `${m.name}: ${m.qty}`)
                                  .join(" | ") || "—"}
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

            {/* الخزائن + إضافة خزينة برصيد أول مدة + كشف حساب لكل خزينة + تعديل وحذف السندات */}
            {activeTab === "treasury" && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {treasuriesList.map((tr) => (
                    <div
                      key={tr.id}
                      onClick={() => setSelectedTreasuryId(tr.id)}
                      className={`bg-white rounded-2xl border p-4 cursor-pointer transition ${
                        selectedTreasuryId === tr.id
                          ? "border-emerald-600 ring-2 ring-emerald-500/20"
                          : "border-slate-200 hover:border-slate-300"
                      }`}
                    >
                      <div className="text-xs text-slate-500 font-bold">{tr.name}</div>
                      <div className="text-2xl font-extrabold text-emerald-700 mt-1">
                        {Number(tr.balance || 0).toLocaleString()} ج.م
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1">
                        رصيد أول المدة: {Number(tr.openingBalance || 0).toLocaleString()} ج.م
                      </div>
                    </div>
                  ))}
                </div>

                {/* إضافة خزينة جديدة برصيد أول المدة */}
                <form
                  onSubmit={handleAddTreasury}
                  className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-end gap-3"
                >
                  <div className="flex-1 min-w-[200px]">
                    <label className="block text-xs font-bold text-slate-700 mb-1">اسم خزينة / حساب جديد</label>
                    <input
                      type="text"
                      required
                      value={newTreasuryForm.name}
                      onChange={(e) => setNewTreasuryForm({ ...newTreasuryForm, name: e.target.value })}
                      placeholder="مثال: عهدة المبيعات / حساب بنك آخر"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                  </div>
                  <div className="w-44">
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
                    className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold"
                  >
                    + إضافة خزينة
                  </button>
                </form>

                {/* تسجيل أو تعديل سند */}
                <form
                  onSubmit={handleSaveVoucher}
                  className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-extrabold text-slate-900">
                      {editingVoucherId
                        ? `تعديل السند رقم ${editingVoucherId}`
                        : "تسجيل سند تحصيل عميل / سداد مورد / مصروف"}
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

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">نوع الحركة</label>
                      <select
                        value={voucherForm.type}
                        onChange={(e) => {
                          const nextType = e.target.value;
                          const defaultParty =
                            nextType === "receipt"
                              ? customers[0]?.id || ""
                              : nextType === "payment"
                              ? suppliers[0]?.id || ""
                              : accountsTree[0]?.id || "";
                          setVoucherForm({ ...voucherForm, type: nextType, partyId: defaultParty });
                        }}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                      >
                        <option value="receipt">تحصيل من عميل</option>
                        <option value="payment">سداد لمورد</option>
                        <option value="expense">مصروف (صناعي / إداري)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">الطرف / البند</label>
                      <select
                        value={voucherForm.partyId}
                        onChange={(e) => setVoucherForm({ ...voucherForm, partyId: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                      >
                        {voucherForm.type === "receipt" &&
                          customers.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        {voucherForm.type === "payment" &&
                          suppliers.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        {voucherForm.type === "expense" &&
                          accountsTree.map((a) => (
                            <option key={a.id} value={a.id}>
                              [{a.type}] {a.name}
                            </option>
                          ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">الخزينة</label>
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
                            {tr.name}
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

                  <div className="flex flex-col sm:flex-row gap-3">
                    <input
                      type="text"
                      value={voucherForm.notes}
                      onChange={(e) => setVoucherForm({ ...voucherForm, notes: e.target.value })}
                      placeholder="بيان الحركة أو ملاحظات..."
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                    <button
                      type="submit"
                      className="px-6 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold"
                    >
                      {editingVoucherId ? "حفظ تعديل السند" : "حفظ السند"}
                    </button>
                  </div>
                </form>

                {/* كشف حساب الخزينة والعمليات التي تمت عليها */}
                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-slate-700">كشف حساب الخزينة:</span>
                      <select
                        value={selectedTreasuryId}
                        onChange={(e) => setSelectedTreasuryId(e.target.value)}
                        className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-bold"
                      >
                        {treasuriesList.map((tr) => (
                          <option key={tr.id} value={tr.id}>
                            {tr.name}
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
                          <tr key={`${r.id}-${i}`}>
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

                  {/* السندات المسجلة مع إمكانية التعديل والحذف */}
                  <div className="pt-2">
                    <h4 className="text-xs font-extrabold text-slate-800 mb-2">السندات المسجلة (تعديل / حذف)</h4>
                    <div className="overflow-x-auto border border-slate-200 rounded-xl">
                      <table className="w-full text-xs text-right">
                        <thead className="bg-slate-50 text-slate-700 font-bold">
                          <tr>
                            <th className="p-2">رقم السند</th>
                            <th className="p-2">التاريخ</th>
                            <th className="p-2">الطرف / البند</th>
                            <th className="p-2">الخزينة</th>
                            <th className="p-2">المبلغ</th>
                            <th className="p-2">إجراءات</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {vouchers.map((v) => (
                            <tr key={v.id}>
                              <td className="p-2 font-bold">{v.id}</td>
                              <td className="p-2">{v.date}</td>
                              <td className="p-2">{v.partyName}</td>
                              <td className="p-2">{treasuryMap[v.treasury]?.name || v.treasury}</td>
                              <td className="p-2 font-extrabold">{Number(v.amount || 0).toLocaleString()} ج.م</td>
                              <td className="p-2 flex items-center gap-1.5">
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
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>

                {/* شجرة حسابات المصاريف */}
                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
                  <h3 className="text-sm font-extrabold text-slate-800">شجرة حسابات المصاريف (صناعية / إدارية)</h3>
                  <form onSubmit={handleAddAccountItem} className="flex flex-wrap gap-3">
                    <input
                      type="text"
                      required
                      value={newAccountForm.name}
                      onChange={(e) => setNewAccountForm({ ...newAccountForm, name: e.target.value })}
                      placeholder="اسم بند المصروف الجديد"
                      className="px-3 py-2 rounded-xl border border-slate-300 text-xs flex-1 min-w-[200px]"
                    />
                    <select
                      value={newAccountForm.type}
                      onChange={(e) => setNewAccountForm({ ...newAccountForm, type: e.target.value })}
                      className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                    >
                      <option value="صناعية">مصروفات صناعية</option>
                      <option value="إدارية">مصروفات إدارية</option>
                    </select>
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold"
                    >
                      + إضافة بند
                    </button>
                  </form>

                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                    {accountsTree.map((acc) => (
                      <div
                        key={acc.id}
                        className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between text-xs"
                      >
                        <span className="font-bold text-slate-800">{acc.name}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            acc.type === "صناعية"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-indigo-100 text-indigo-800"
                          }`}
                        >
                          {acc.type}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* كشوف الحسابات والعملاء (نوع العميل يدوي + رصيد أول المدة + تفاصيل الفاتورة في صفوف هامشية أسفلها) */}
            {activeTab === "accounts" && (
              <div className="space-y-6">
                <form
                  onSubmit={handleSaveParty}
                  className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-extrabold text-slate-900">
                      {editingPartyId ? "تعديل بيانات الحساب" : "إضافة عميل أو مورد جديد"}
                    </h2>
                    {editingPartyId && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPartyId(null);
                          setNewPartyForm({
                            kind: "customer",
                            name: "",
                            category: "",
                            phone: "",
                            openingBalance: 0,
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
                      <label className="block text-xs font-bold text-slate-700 mb-1">صفة الحساب</label>
                      <select
                        disabled={Boolean(editingPartyId)}
                        value={newPartyForm.kind}
                        onChange={(e) => setNewPartyForm({ ...newPartyForm, kind: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold disabled:bg-slate-100"
                      >
                        <option value="customer">عميل</option>
                        <option value="supplier">مورد</option>
                      </select>
                    </div>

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

                    {newPartyForm.kind === "customer" && (
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">نوع العميل (اكتب النوع)</label>
                        <input
                          type="text"
                          value={newPartyForm.category}
                          onChange={(e) => setNewPartyForm({ ...newPartyForm, category: e.target.value })}
                          placeholder="مثال: جملة / قطاعي / موزع"
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                        />
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">رقم الهاتف</label>
                      <input
                        type="text"
                        value={newPartyForm.phone}
                        onChange={(e) => setNewPartyForm({ ...newPartyForm, phone: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">رصيد أول المدة</label>
                      <input
                        type="number"
                        step="0.01"
                        value={newPartyForm.openingBalance}
                        onChange={(e) =>
                          setNewPartyForm({ ...newPartyForm, openingBalance: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                      />
                    </div>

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

                {/* دليل العملاء المصنفين حسب النوع */}
                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-sm font-extrabold text-slate-800">دليل العملاء وتصنيفهم</h3>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-600">فلترة حسب النوع:</span>
                      <select
                        value={categoryFilter}
                        onChange={(e) => setCategoryFilter(e.target.value)}
                        className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-bold"
                      >
                        <option value="ALL">كل الأنواع</option>
                        {customerCategories.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-xs text-right">
                      <thead className="bg-slate-100 text-slate-700 font-bold">
                        <tr>
                          <th className="p-2.5">العميل</th>
                          <th className="p-2.5">النوع</th>
                          <th className="p-2.5">الهاتف</th>
                          <th className="p-2.5">رصيد أول المدة</th>
                          <th className="p-2.5">الرصيد الحالي</th>
                          <th className="p-2.5">تعديل</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredCustomersForDisplay.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="p-4 text-center text-slate-400">
                              لا يوجد عملاء مسجلون بعد
                            </td>
                          </tr>
                        ) : (
                          filteredCustomersForDisplay.map((c) => (
                            <tr key={c.id}>
                              <td className="p-2.5 font-bold">{c.name}</td>
                              <td className="p-2.5">
                                <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 font-bold text-[10px]">
                                  {c.category || "غير مصنف"}
                                </span>
                              </td>
                              <td className="p-2.5">{c.phone || "—"}</td>
                              <td className="p-2.5">{Number(c.openingBalance || 0).toLocaleString()} ج.م</td>
                              <td className="p-2.5 font-extrabold">{Number(c.balance || 0).toLocaleString()} ج.م</td>
                              <td className="p-2.5">
                                <button
                                  type="button"
                                  onClick={() => handleStartEditParty("customer", c)}
                                  className="px-2 py-1 rounded-lg bg-blue-50 text-blue-700 font-bold"
                                >
                                  تعديل
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* كشف الحساب التفصيلي مع صفوف هامشية لكل صنف أسفل الفاتورة */}
                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <select
                        value={statementKind}
                        onChange={(e) => {
                          const k = e.target.value;
                          setStatementKind(k);
                          setStatementPartyId(k === "supplier" ? suppliers[0]?.id || "" : customers[0]?.id || "");
                        }}
                        className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold"
                      >
                        <option value="customer">كشف حساب عميل</option>
                        <option value="supplier">كشف حساب مورد</option>
                      </select>

                      <select
                        value={statementPartyId}
                        onChange={(e) => setStatementPartyId(e.target.value)}
                        className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold min-w-[240px]"
                      >
                        {(statementKind === "supplier" ? suppliers : customers).map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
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
                              partyType: statementKind,
                              party: statementData.party,
                              rows: statementData.rows,
                            },
                          })
                        }
                        className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold"
                      >
                        طباعة كشف الحساب
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          exportToExcelCSV(
                            `statement-${statementData.party?.name || "account"}`,
                            ["التاريخ", "البيان / تفاصيل الصنف", "مدين", "دائن", "الرصيد التراكمي"],
                            statementData.rows.map((r) => [
                              r.date,
                              r.description,
                              r.debit ?? "",
                              r.credit ?? "",
                              r.balance ?? "",
                            ])
                          )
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
                          <th className="p-2.5">البيان (وتفاصيل الأصناف أسفل الفاتورة)</th>
                          <th className="p-2.5">مدين</th>
                          <th className="p-2.5">دائن</th>
                          <th className="p-2.5">الرصيد التراكمي</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {statementData.rows.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="p-4 text-center text-slate-400">
                              لا توجد حركات مسجلة لهذا الحساب
                            </td>
                          </tr>
                        ) : (
                          statementData.rows.map((r, i) => {
                            const isSubItem = r.rowType === "invoice_item";
                            return (
                              <tr
                                key={`${r.id}-${i}`}
                                className={isSubItem ? "bg-slate-50/90 text-slate-600 text-[11px]" : ""}
                              >
                                <td className="p-2 whitespace-nowrap">{r.date}</td>
                                <td className={`p-2 ${isSubItem ? "pr-8 font-normal" : "font-bold text-slate-900"}`}>
                                  {r.description}
                                </td>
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
                                <td className="p-2 font-extrabold text-slate-900">
                                  {r.balance !== null && r.balance !== undefined
                                    ? `${Number(r.balance).toLocaleString()} ج.م`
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
              </div>
            )}

            {/* رقابة الحركات اليومية */}
            {activeTab === "audit" && (
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">
                      مراقبة الحركات اليومية للموظفين (الرقابة المالية)
                    </h2>
                    <p className="text-xs text-slate-500">
                      متابعة كافة العمليات المسجلة والتعديلات والحذف لمنع التلاعب
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <input
                      type="date"
                      value={auditFilterDate}
                      onChange={(e) => setAuditFilterDate(e.target.value)}
                      className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                    />
                    <select
                      value={auditFilterUser}
                      onChange={(e) => setAuditFilterUser(e.target.value)}
                      className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                    >
                      <option value="ALL">كل الموظفين</option>
                      {users.map((u) => (
                        <option key={u.id} value={u.name}>
                          {u.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-right">
                    <thead className="bg-slate-100 text-slate-700 font-bold">
                      <tr>
                        <th className="p-2.5">الوقت</th>
                        <th className="p-2.5">الموظف</th>
                        <th className="p-2.5">نوع الحركة</th>
                        <th className="p-2.5">التفاصيل</th>
                        <th className="p-2.5">القيمة</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredAuditLogs.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="p-4 text-center text-slate-400">
                            لا توجد حركات مسجلة في التاريخ المحدد
                          </td>
                        </tr>
                      ) : (
                        filteredAuditLogs.map((log) => (
                          <tr key={log.id} className={log.flagged ? "bg-amber-50/80" : ""}>
                            <td className="p-2.5 whitespace-nowrap font-mono">{log.time}</td>
                            <td className="p-2.5 font-bold text-slate-800">{log.userName}</td>
                            <td className="p-2.5">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  log.flagged
                                    ? "bg-red-100 text-red-800"
                                    : "bg-emerald-100 text-emerald-800"
                                }`}
                              >
                                {log.actionType}
                              </span>
                            </td>
                            <td className="p-2.5 text-slate-700">{log.details}</td>
                            <td className="p-2.5 font-extrabold">
                              {Number(log.amount || 0) > 0
                                ? `${Number(log.amount).toLocaleString()} ج.م`
                                : "—"}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* الموظفون والصلاحيات */}
            {activeTab === "users" && (
              <div className="space-y-6">
                <form
                  onSubmit={handleAddUser}
                  className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4"
                >
                  <h2 className="text-base font-extrabold text-slate-900">إضافة موظف جديد وتحديد صلاحياته</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <input
                      type="text"
                      required
                      value={newUserForm.name}
                      onChange={(e) => setNewUserForm({ ...newUserForm, name: e.target.value })}
                      placeholder="اسم الموظف"
                      className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                    <input
                      type="text"
                      required
                      value={newUserForm.username}
                      onChange={(e) => setNewUserForm({ ...newUserForm, username: e.target.value })}
                      placeholder="اسم المستخدم"
                      className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                    <input
                      type="password"
                      required
                      value={newUserForm.password}
                      onChange={(e) => setNewUserForm({ ...newUserForm, password: e.target.value })}
                      placeholder="كلمة المرور"
                      className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                    <button
                      type="submit"
                      className="py-2 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold"
                    >
                      + إنشاء حساب الموظف
                    </button>
                  </div>
                </form>

                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
                  <h3 className="text-sm font-extrabold text-slate-800">مصفوفة صلاحيات الموظفين</h3>
                  <div className="space-y-4">
                    {users.map((u) => (
                      <div key={u.id} className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70">
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                          <div>
                            <span className="font-extrabold text-sm text-slate-900">{u.name}</span>
                            <span className="text-xs text-slate-500 mr-2">(@{u.username})</span>
                          </div>
                          <span className="text-xs font-bold text-emerald-700">{u.role}</span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {NAV_ITEMS.map((nav) => {
                            const checked = u.permissions?.includes(nav.id);
                            return (
                              <button
                                key={nav.id}
                                type="button"
                                onClick={() => toggleUserPermission(u.id, nav.id)}
                                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                                  checked
                                    ? "bg-emerald-700 text-white border-emerald-700"
                                    : "bg-white text-slate-600 border-slate-300"
                                }`}
                              >
                                {nav.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </main>
        </div>

        {/* نافذة تأكيد حذف أي عملية */}
        {deleteConfirm && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 no-print">
            <div className="max-w-sm w-full bg-white rounded-2xl p-6 shadow-2xl border border-slate-200 text-center space-y-4">
              <h3 className="text-base font-extrabold text-red-700">تأكيد الحذف</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                هل أنت متأكد من حذف <strong>{deleteConfirm.label}</strong>؟ سيتم عكس أثر العملية على الأرصدة
                والمخازن تلقائياً.
              </p>
              <div className="flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={handleConfirmDeleteOperation}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold"
                >
                  تأكيد الحذف
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteConfirm(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold"
                >
                  إلغاء
                </button>
              </div>
            </div>
          </div>
        )}

        {/* نافذة الطباعة (A4 و 80mm) بدون ذكر المدير العام أو المدير المالي في الفواتير */}
        {printModal.open && (
          <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
            <div className="max-w-4xl w-full bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden my-auto">
              <div className="bg-slate-900 text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 no-print">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold">مقاس الطباعة:</span>
                  <button
                    type="button"
                    onClick={() => setPrintModal((prev) => ({ ...prev, paperSize: "a4" }))}
                    className={`px-3 py-1 rounded-lg text-xs font-bold ${
                      printModal.paperSize === "a4" ? "bg-emerald-600 text-white" : "bg-slate-800 text-slate-300"
                    }`}
                  >
                    A4 رسمي
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrintModal((prev) => ({ ...prev, paperSize: "thermal80" }))}
                    className={`px-3 py-1 rounded-lg text-xs font-bold ${
                      printModal.paperSize === "thermal80"
                        ? "bg-emerald-600 text-white"
                        : "bg-slate-800 text-slate-300"
                    }`}
                  >
                    ريسيت 80mm
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                  >
                    طباعة الآن
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrintModal({ open: false, type: "invoice", paperSize: "a4", data: null })}
                    className="px-3 py-1.5 rounded-xl bg-slate-700 hover:bg-slate-600 text-white text-xs font-bold"
                  >
                    إغلاق
                  </button>
                </div>
              </div>

              <div className="p-6 bg-slate-100 flex justify-center">
                <div
                  id="print-area"
                  className={`bg-white text-slate-900 border border-slate-300 ${
                    printModal.paperSize === "thermal80"
                      ? "w-[80mm] p-2.5 text-[11px] leading-snug"
                      : "w-full max-w-[210mm] p-6 text-xs leading-relaxed"
                  }`}
                >
                  <div className="border-b-2 border-slate-800 pb-2.5 mb-3 text-center">
                    <div className="font-extrabold text-sm">{FACTORY_INFO.name}</div>
                    <div className="text-[10px] text-slate-700 mt-0.5">{FACTORY_INFO.address}</div>
                    <div className="text-[10px] text-slate-700">
                      مبيعات: {FACTORY_INFO.salesPhone} | توريد: {FACTORY_INFO.supplyPhone}
                    </div>
                  </div>

                  {printModal.type === "invoice" && printModal.data && (
                    <div className="space-y-3">
                      <div className="flex flex-wrap justify-between gap-1 text-[11px] bg-slate-50 p-2 rounded border border-slate-200">
                        <div>
                          <strong>رقم الفاتورة:</strong> {printModal.data.id}
                        </div>
                        <div>
                          <strong>التاريخ:</strong> {printModal.data.date}
                        </div>
                        <div className="w-full">
                          <strong>الحساب:</strong> {printModal.data.partyName}
                        </div>
                        {printModal.data.driverName && (
                          <div className="w-full">
                            <strong>السائق:</strong> {printModal.data.driverName}
                          </div>
                        )}
                      </div>

                      <table className="w-full border-collapse border border-slate-300 text-[11px]">
                        <thead>
                          <tr className="bg-slate-100">
                            <th className="border border-slate-300 p-1.5 text-right">الصنف</th>
                            <th className="border border-slate-300 p-1.5 text-center">الكمية</th>
                            <th className="border border-slate-300 p-1.5 text-center">السعر</th>
                            <th className="border border-slate-300 p-1.5 text-left">الإجمالي</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(printModal.data.items || []).map((it, idx) => (
                            <tr key={`${it.productId}-${idx}`}>
                              <td className="border border-slate-300 p-1.5">{it.name}</td>
                              <td className="border border-slate-300 p-1.5 text-center">{it.qty}</td>
                              <td className="border border-slate-300 p-1.5 text-center">{it.price}</td>
                              <td className="border border-slate-300 p-1.5 text-left font-bold">{it.total}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>

                      <div className="space-y-1 bg-slate-50 p-2.5 rounded border border-slate-200 text-[11px]">
                        <div className="flex justify-between">
                          <span>الرصيد السابق:</span>
                          <strong>{Number(printModal.data.previousBalance || 0).toLocaleString()} ج.م</strong>
                        </div>
                        <div className="flex justify-between">
                          <span>إجمالي الفاتورة:</span>
                          <strong>{Number(printModal.data.total || 0).toLocaleString()} ج.م</strong>
                        </div>
                        <div className="flex justify-between">
                          <span>المدفوع:</span>
                          <strong>{Number(printModal.data.paidAmount || 0).toLocaleString()} ج.م</strong>
                        </div>
                        <div className="flex justify-between border-t border-slate-300 pt-1 text-emerald-800 font-extrabold">
                          <span>الرصيد النهائي:</span>
                          <span>{Number(printModal.data.newBalance || 0).toLocaleString()} ج.م</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {printModal.type === "statement" && printModal.data && (
                    <div className="space-y-3">
                      <div className="font-bold text-xs">كشف حساب: {printModal.data.party?.name || ""}</div>
                      <table className="w-full border-collapse border border-slate-300 text-[10px]">
                        <thead>
                          <tr className="bg-slate-100">
                            <th className="border border-slate-300 p-1">التاريخ</th>
                            <th className="border border-slate-300 p-1">البيان</th>
                            <th className="border border-slate-300 p-1">مدين</th>
                            <th className="border border-slate-300 p-1">دائن</th>
                            <th className="border border-slate-300 p-1">الرصيد</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(printModal.data.rows || []).map((r, i) => (
                            <tr key={i} className={r.rowType === "invoice_item" ? "bg-slate-50 text-[9px]" : ""}>
                              <td className="border border-slate-300 p-1">{r.date}</td>
                              <td className="border border-slate-300 p-1">{r.description}</td>
                              <td className="border border-slate-300 p-1">
                                {r.debit !== null && r.debit !== undefined ? r.debit : ""}
                              </td>
                              <td className="border border-slate-300 p-1">
                                {r.credit !== null && r.credit !== undefined ? r.credit : ""}
                              </td>
                              <td className="border border-slate-300 p-1 font-bold">
                                {r.balance !== null && r.balance !== undefined ? r.balance : ""}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {printModal.type === "treasury_statement" && printModal.data && (
                    <div className="space-y-3">
                      <div className="font-bold text-xs">
                        كشف حساب خزينة: {printModal.data.treasury?.name || ""}
                      </div>
                      <table className="w-full border-collapse border border-slate-300 text-[10px]">
                        <thead>
                          <tr className="bg-slate-100">
                            <th className="border border-slate-300 p-1">التاريخ</th>
                            <th className="border border-slate-300 p-1">البيان</th>
                            <th className="border border-slate-300 p-1">وارد</th>
                            <th className="border border-slate-300 p-1">منصرف</th>
                            <th className="border border-slate-300 p-1">الرصيد</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(printModal.data.rows || []).map((r, i) => (
                            <tr key={i}>
                              <td className="border border-slate-300 p-1">{r.date}</td>
                              <td className="border border-slate-300 p-1">{r.description}</td>
                              <td className="border border-slate-300 p-1">{r.inflow}</td>
                              <td className="border border-slate-300 p-1">{r.outflow}</td>
                              <td className="border border-slate-300 p-1 font-bold">{r.balance}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {printModal.type === "daily_production" && printModal.data && (
                    <div className="space-y-3">
                      <div className="font-bold text-xs">تقرير الإنتاج اليومي بتاريخ: {printModal.data.date}</div>
                      <table className="w-full border-collapse border border-slate-300 text-[10px]">
                        <thead>
                          <tr className="bg-slate-100">
                            <th className="border border-slate-300 p-1">رقم التشغيل</th>
                            <th className="border border-slate-300 p-1">المنتج التام</th>
                            <th className="border border-slate-300 p-1">الكمية المنتجة</th>
                            <th className="border border-slate-300 p-1">الخامات المخصومة</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(printModal.data.logs || []).map((l, i) => (
                            <tr key={i}>
                              <td className="border border-slate-300 p-1">{l.id}</td>
                              <td className="border border-slate-300 p-1">{l.finishedName}</td>
                              <td className="border border-slate-300 p-1 font-bold">{l.producedQty}</td>
                              <td className="border border-slate-300 p-1">
                                {(l.consumedMaterials || []).map((m) => `${m.name}: ${m.qty}`).join(" | ")}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* تذييل الفاتورة بدون ذكر المدير العام أو المدير المالي */}
                  <div className="mt-4 pt-2 border-t border-slate-300 text-center text-[10px] text-slate-600">
                    <div className="font-semibold">{FACTORY_INFO.copyright}</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        <footer className="bg-white border-t border-slate-200 px-4 py-3 text-center text-xs text-slate-600 font-semibold no-print">
          {FACTORY_INFO.copyright}
        </footer>
      </div>
    </AppErrorBoundary>
  );
};

export default App;
