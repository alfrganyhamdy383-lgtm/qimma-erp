import React, { useState, useEffect, useMemo } from "react";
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

// إعداد Firebase السحابي مع معالجة آمنة للمتغيرات البيئية
let db = null;
let auth = null;
let appId = "qimma-dairy-erp";

try {
  const rawConfig = typeof __firebase_config !== "undefined" ? __firebase_config : null;
  if (rawConfig) {
    const firebaseConfig = typeof rawConfig === "string" ? JSON.parse(rawConfig) : rawConfig;
    const app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = getFirestore(app);
  }
  if (typeof __app_id !== "undefined" && __app_id) {
    appId = __app_id;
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

// البيانات الأولية للنظام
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

const INITIAL_FINISHED_GOODS = [
  { id: "fg-1", name: "جبن أبيض دوبل كريم 1 كجم", unit: "عبوة", stock: 320, minStock: 60, price: 85 },
  { id: "fg-2", name: "لبن طازج مبستر كامل الدسم 1 لتر", unit: "زجاجة", stock: 450, minStock: 100, price: 38 },
  { id: "fg-3", name: "زبادي طبيعي 105 جم", unit: "كوب", stock: 90, minStock: 120, price: 7.5 },
  { id: "fg-4", name: "قشطة بلدي طازجة 500 جم", unit: "عبوة", stock: 55, minStock: 40, price: 110 },
];

const INITIAL_RAW_MATERIALS = [
  { id: "rm-1", name: "لبن بقري خام طازج", unit: "كجم", stock: 2400, minStock: 500, price: 21 },
  { id: "rm-2", name: "منفحة وملح طعام نقي", unit: "كجم", stock: 85, minStock: 20, price: 35 },
  { id: "rm-3", name: "عبوات بلاستيك محكمة + أغطية", unit: "قطعة", stock: 950, minStock: 250, price: 3.2 },
  { id: "rm-4", name: "أكواب زبادي + فويل حراري", unit: "قطعة", stock: 400, minStock: 500, price: 1.4 },
];

const INITIAL_CUSTOMERS = [
  { id: "c-1", name: "سوبر ماركت البركة - سيدي سالم", phone: "01011112222", balance: 4500 },
  { id: "c-2", name: "تجار الجملة بالسوق الرئيسي", phone: "01033334444", balance: 12800 },
  { id: "c-3", name: "ميني ماركت النور - شوغي", phone: "01055556666", balance: 0 },
];

const INITIAL_SUPPLIERS = [
  { id: "s-1", name: "مزرعة الأمل للألبان", phone: "01211112222", balance: 18500 },
  { id: "s-2", name: "المصرية للعبوات الغذائية", phone: "01233334444", balance: 6200 },
];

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

const INITIAL_TREASURIES = {
  cash: 35000,
  bank: 92000,
  vodafone: 14500,
};

const INITIAL_INVOICES = [
  {
    id: "INV-1001",
    kind: "sale", // sale | sale_return | purchase | purchase_return
    partyType: "customer", // customer | supplier
    partyId: "c-1",
    partyName: "سوبر ماركت البركة - سيدي سالم",
    date: todayStr(),
    time: "09:30:00",
    driverName: "أحمد حسن",
    paymentMethod: "cash", // cash | bank | vodafone | credit
    previousBalance: 2500,
    items: [
      { productId: "fg-1", name: "جبن أبيض دوبل كريم 1 كجم", qty: 40, price: 85, total: 3400 },
      { id: "fg-2", name: "لبن طازج مبستر كامل الدسم 1 لتر", qty: 50, price: 38, total: 1900 },
    ],
    total: 5300,
    paidAmount: 3300,
    newBalance: 4500,
    createdBy: "مندوب مبيعات - كفر الشيخ",
    status: "active", // active | edited | deleted
  },
];

const INITIAL_VOUCHERS = [
  {
    id: "VCH-2001",
    type: "receipt", // receipt | payment | expense
    partyType: "customer", // customer | supplier | expense
    partyId: "c-1",
    partyName: "سوبر ماركت البركة - سيدي سالم",
    expenseCategory: "",
    expenseType: "",
    treasury: "cash", // cash | bank | vodafone
    amount: 2000,
    date: todayStr(),
    time: "10:15:00",
    notes: "تحصيل دفعة نقدية من حساب العميل",
    createdBy: "محمود فوزي سالم (المدير المالي)",
    status: "active",
  },
  {
    id: "VCH-2002",
    type: "expense",
    partyType: "expense",
    partyId: "acc-ind-1",
    partyName: "كهرباء ومياه ووقود المصنع",
    expenseCategory: "كهرباء ومياه ووقود المصنع",
    expenseType: "صناعية",
    treasury: "bank",
    amount: 4200,
    date: todayStr(),
    time: "11:00:00",
    notes: "سداد فاتورة كهرباء عنبر التبريد والإنتاج",
    createdBy: "محمود فوزي سالم (المدير المالي)",
    status: "active",
  },
];

const INITIAL_PRODUCTION_LOGS = [
  {
    id: "PRD-3001",
    date: todayStr(),
    time: "08:15:00",
    finishedId: "fg-1",
    finishedName: "جبن أبيض دوبل كريم 1 كجم",
    producedQty: 120,
    consumedMaterials: [
      { materialId: "rm-1", name: "لبن بقري خام طازج", qty: 480 },
      { materialId: "rm-3", name: "عبوات بلاستيك محكمة + أغطية", qty: 120 },
    ],
    createdBy: "أمين مخازن وإنتاج",
  },
];

const INITIAL_AUDIT_LOGS = [
  {
    id: "AUD-1",
    date: todayStr(),
    time: "08:15:00",
    userName: "أمين مخازن وإنتاج",
    actionType: "إنتاج يومي",
    details: "إنتاج 120 عبوة جبن أبيض دوبل كريم 1 كجم وخصم الخامات المستهلكة",
    amount: 0,
    flagged: false,
  },
  {
    id: "AUD-2",
    date: todayStr(),
    time: "09:30:00",
    userName: "مندوب مبيعات - كفر الشيخ",
    actionType: "فاتورة مبيعات",
    details: "إنشاء فاتورة بيع رقم INV-1001 للعميل سوبر ماركت البركة - سيدي سالم (السائق: أحمد حسن)",
    amount: 5300,
    flagged: false,
  },
];

const NAV_ITEMS = [
  { id: "dashboard", label: "لوحة القيادة", icon: "LayoutDashboard" },
  { id: "sales", label: "المبيعات والمرتجعات", icon: "ShoppingCart" },
  { id: "purchases", label: "المشتريات والمرتجعات", icon: "Truck" },
  { id: "inventory", label: "المخازن والحد الأدنى", icon: "Boxes" },
  { id: "production", label: "الإنتاج واستهلاك الخامات", icon: "Factory" },
  { id: "treasury", label: "الخزائن والمصاريف", icon: "Wallet" },
  { id: "accounts", label: "كشوف الحسابات", icon: "FileSpreadsheet" },
  { id: "audit", label: "رقابة الحركات اليومية", icon: "ShieldAlert" },
  { id: "users", label: "الموظفون والصلاحيات", icon: "Users" },
];

const TREASURY_LABELS = {
  cash: "الخزينة النقدية",
  bank: "حساب البنك",
  vodafone: "محفظة فودافون كاش",
};

const App = () => {
  // حالة الجلسة والمستخدم الحالي
  const [cloudUser, setCloudUser] = useState(null);
  const [currentUser, setCurrentUser] = useState(null);
  const [loginForm, setLoginForm] = useState({ username: "", password: "" });
  const [loginError, setLoginError] = useState("");
  const [activeTab, setActiveTab] = useState("dashboard");
  const [toast, setToast] = useState(null);

  // بيانات النظام الأساسية
  const [users, setUsers] = useState(INITIAL_USERS);
  const [finishedGoods, setFinishedGoods] = useState(INITIAL_FINISHED_GOODS);
  const [rawMaterials, setRawMaterials] = useState(INITIAL_RAW_MATERIALS);
  const [customers, setCustomers] = useState(INITIAL_CUSTOMERS);
  const [suppliers, setSuppliers] = useState(INITIAL_SUPPLIERS);
  const [accountsTree, setAccountsTree] = useState(INITIAL_ACCOUNTS_TREE);
  const [treasuries, setTreasuries] = useState(INITIAL_TREASURIES);
  const [invoices, setInvoices] = useState(INITIAL_INVOICES);
  const [vouchers, setVouchers] = useState(INITIAL_VOUCHERS);
  const [productionLogs, setProductionLogs] = useState(INITIAL_PRODUCTION_LOGS);
  const [auditLogs, setAuditLogs] = useState(INITIAL_AUDIT_LOGS);

  // نافذة الطباعة (A4 أو ريسيت حراري 80mm)
  const [printModal, setPrintModal] = useState({
    open: false,
    type: "invoice", // invoice | customer_statement | supplier_statement
    paperSize: "a4", // a4 | thermal80
    data: null,
  });

  // نماذج الفواتير (إنشاء وتعديل وحذف)
  const [invoiceForm, setInvoiceForm] = useState({
    editingId: null,
    kind: "sale", // sale | sale_return | purchase | purchase_return
    partyId: "c-1",
    date: todayStr(),
    driverName: "",
    paymentMethod: "cash", // cash | bank | vodafone | credit
    selectedProductId: "fg-1",
    qty: 1,
    customPrice: "",
    items: [],
    paidAmount: 0,
  });

  // نافذة تأكيد حذف الفاتورة
  const [deleteConfirmId, setDeleteConfirmId] = useState(null);

  // نماذج الخزينة والمصاريف
  const [voucherForm, setVoucherForm] = useState({
    type: "receipt", // receipt | payment | expense
    partyId: "c-1",
    treasury: "cash",
    amount: "",
    date: todayStr(),
    notes: "",
  });
  const [newAccountForm, setNewAccountForm] = useState({ name: "", type: "صناعية" });

  // نماذج المخازن والإنتاج
  const [newProductForm, setNewProductForm] = useState({
    store: "finished", // finished | raw
    name: "",
    unit: "عبوة",
    stock: 0,
    minStock: 20,
    price: 0,
  });
  const [productionForm, setProductionForm] = useState({
    finishedId: "fg-1",
    producedQty: 50,
    date: todayStr(),
    consumptions: [{ materialId: "rm-1", qty: 200 }],
  });

  // نماذج العملاء والموردين والموظفين
  const [newPartyForm, setNewPartyForm] = useState({
    kind: "customer", // customer | supplier
    name: "",
    phone: "",
    openingBalance: 0,
  });
  const [statementPartyId, setStatementPartyId] = useState("c-1");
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
    const stateDocRef = doc(db, "artifacts", appId, "public", "data", "qimma_erp_state");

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
        if (data.treasuries) setTreasuries(data.treasuries);
        if (Array.isArray(data.invoices)) setInvoices(data.invoices);
        if (Array.isArray(data.vouchers)) setVouchers(data.vouchers);
        if (Array.isArray(data.productionLogs)) setProductionLogs(data.productionLogs);
        if (Array.isArray(data.auditLogs)) setAuditLogs(data.auditLogs);
      },
      (error) => {
        console.error("خطأ في الاستماع للتحديثات السحابية:", error);
      }
    );

    return () => unsubscribeSnapshot();
  }, [cloudUser]);

  const persistCloudState = async (patch) => {
    if (!db || !cloudUser) return;
    try {
      const stateDocRef = doc(db, "artifacts", appId, "public", "data", "qimma_erp_state");
      await setDoc(
        stateDocRef,
        {
          users,
          finishedGoods,
          rawMaterials,
          customers,
          suppliers,
          accountsTree,
          treasuries,
          invoices,
          vouchers,
          productionLogs,
          auditLogs,
          updatedAt: new Date().toISOString(),
          ...patch,
        },
        { merge: true }
      );
    } catch (err) {
      console.error("تعذر حفظ الحالة في السحابة:", err);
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
    setLoginError("");
    const firstAllowed = matched.permissions?.[0] || "dashboard";
    setActiveTab(firstAllowed);
    showToast(`مرحباً بك ${matched.name}`);
  };

  const handleLogout = () => {
    setCurrentUser(null);
    setLoginForm({ username: "", password: "" });
  };

  const allowedNavItems = useMemo(() => {
    if (!currentUser) return [];
    return NAV_ITEMS.filter((item) => currentUser.permissions?.includes(item.id));
  }, [currentUser]);

  // حساب إجماليات لوحة القيادة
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

  // دوال مساعدة لإدارة الفواتير (إضافة / تعديل / حذف) وعكس الأثر المخزني والمالي
  const getCatalogForKind = (kind) => {
    return kind === "sale" || kind === "sale_return" ? finishedGoods : rawMaterials;
  };

  const getPartyListForKind = (kind) => {
    return kind === "sale" || kind === "sale_return" ? customers : suppliers;
  };

  const handleAddItemToInvoice = () => {
    const catalog = getCatalogForKind(invoiceForm.kind);
    const prod = catalog.find((p) => p.id === invoiceForm.selectedProductId) || catalog[0];
    if (!prod) return;
    const qty = Math.max(0.01, Number(invoiceForm.qty || 1));
    const price =
      invoiceForm.customPrice !== "" && !Number.isNaN(Number(invoiceForm.customPrice))
        ? Math.max(0, Number(invoiceForm.customPrice))
        : Number(prod.price || 0);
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

  // عكس أثر فاتورة قائمة عند التعديل أو الحذف
  const revertInvoiceImpact = (
    inv,
    { nextFinished, nextRaw, nextCustomers, nextSuppliers, nextTreasuries }
  ) => {
    if (!inv || inv.status === "deleted") {
      return { nextFinished, nextRaw, nextCustomers, nextSuppliers, nextTreasuries };
    }

    const updatedFinished = nextFinished.map((p) => ({ ...p }));
    const updatedRaw = nextRaw.map((p) => ({ ...p }));
    const updatedCustomers = nextCustomers.map((c) => ({ ...c }));
    const updatedSuppliers = nextSuppliers.map((s) => ({ ...s }));
    const updatedTreasuries = { ...nextTreasuries };

    // 1. عكس المخزون
    (inv.items || []).forEach((item) => {
      if (inv.kind === "sale") {
        // البيع كان يخصم من المنتج التام -> نعيده
        const target = updatedFinished.find((p) => p.id === item.productId);
        if (target) target.stock = Number((Number(target.stock) + Number(item.qty)).toFixed(2));
      } else if (inv.kind === "sale_return") {
        // مرتجع البيع كان يضيف للمنتج التام -> نخصمه
        const target = updatedFinished.find((p) => p.id === item.productId);
        if (target) target.stock = Number((Number(target.stock) - Number(item.qty)).toFixed(2));
      } else if (inv.kind === "purchase") {
        // الشراء كان يضيف للخامات -> نخصمه
        const target = updatedRaw.find((p) => p.id === item.productId);
        if (target) target.stock = Number((Number(target.stock) - Number(item.qty)).toFixed(2));
      } else if (inv.kind === "purchase_return") {
        // مرتجع الشراء كان يخصم من الخامات -> نعيده
        const target = updatedRaw.find((p) => p.id === item.productId);
        if (target) target.stock = Number((Number(target.stock) + Number(item.qty)).toFixed(2));
      }
    });

    // 2. عكس الخزينة
    const paid = Number(inv.paidAmount || 0);
    if (paid > 0 && updatedTreasuries[inv.paymentMethod] !== undefined) {
      if (inv.kind === "sale" || inv.kind === "purchase_return") {
        updatedTreasuries[inv.paymentMethod] = Number(
          (Number(updatedTreasuries[inv.paymentMethod]) - paid).toFixed(2)
        );
      } else if (inv.kind === "purchase" || inv.kind === "sale_return") {
        updatedTreasuries[inv.paymentMethod] = Number(
          (Number(updatedTreasuries[inv.paymentMethod]) + paid).toFixed(2)
        );
      }
    }

    // 3. عكس رصيد العميل أو المورد إلى الرصيد السابق قبل هذه الفاتورة
    if (inv.partyType === "customer") {
      const cust = updatedCustomers.find((c) => c.id === inv.partyId);
      if (cust && typeof inv.previousBalance === "number") {
        cust.balance = Number(inv.previousBalance);
      }
    } else if (inv.partyType === "supplier") {
      const supp = updatedSuppliers.find((s) => s.id === inv.partyId);
      if (supp && typeof inv.previousBalance === "number") {
        supp.balance = Number(inv.previousBalance);
      }
    }

    return {
      nextFinished: updatedFinished,
      nextRaw: updatedRaw,
      nextCustomers: updatedCustomers,
      nextSuppliers: updatedSuppliers,
      nextTreasuries: updatedTreasuries,
    };
  };

  // تطبيق أثر فاتورة جديدة أو معدّلة
  const applyInvoiceImpact = (
    inv,
    { nextFinished, nextRaw, nextCustomers, nextSuppliers, nextTreasuries }
  ) => {
    const updatedFinished = nextFinished.map((p) => ({ ...p }));
    const updatedRaw = nextRaw.map((p) => ({ ...p }));
    const updatedCustomers = nextCustomers.map((c) => ({ ...c }));
    const updatedSuppliers = nextSuppliers.map((s) => ({ ...s }));
    const updatedTreasuries = { ...nextTreasuries };

    // 1. تحديث المخزون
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

    // 2. تحديث الخزينة
    if (paid > 0 && updatedTreasuries[inv.paymentMethod] !== undefined) {
      if (inv.kind === "sale" || inv.kind === "purchase_return") {
        updatedTreasuries[inv.paymentMethod] = Number(
          (Number(updatedTreasuries[inv.paymentMethod]) + paid).toFixed(2)
        );
      } else if (inv.kind === "purchase" || inv.kind === "sale_return") {
        updatedTreasuries[inv.paymentMethod] = Number(
          (Number(updatedTreasuries[inv.paymentMethod]) - paid).toFixed(2)
        );
      }
    }

    // 3. حساب الرصيد السابق والرصيد الجديد
    let previousBalance = 0;
    let newBalance = 0;
    const netDelta = total - paid;

    if (inv.partyType === "customer") {
      const cust = updatedCustomers.find((c) => c.id === inv.partyId);
      if (cust) {
        previousBalance = Number(cust.balance || 0);
        if (inv.kind === "sale") {
          newBalance = Number((previousBalance + netDelta).toFixed(2));
        } else if (inv.kind === "sale_return") {
          // مرتجع البيع يخفض مديونية العميل (أو يرد له المدفوع)
          newBalance = Number((previousBalance - (total - paid)).toFixed(2));
        }
        cust.balance = newBalance;
      }
    } else if (inv.partyType === "supplier") {
      const supp = updatedSuppliers.find((s) => s.id === inv.partyId);
      if (supp) {
        previousBalance = Number(supp.balance || 0);
        if (inv.kind === "purchase") {
          newBalance = Number((previousBalance + netDelta).toFixed(2));
        } else if (inv.kind === "purchase_return") {
          newBalance = Number((previousBalance - (total - paid)).toFixed(2));
        }
        supp.balance = newBalance;
      }
    }

    return {
      finalInvoice: { ...inv, paidAmount: paid, previousBalance, newBalance },
      nextFinished: updatedFinished,
      nextRaw: updatedRaw,
      nextCustomers: updatedCustomers,
      nextSuppliers: updatedSuppliers,
      nextTreasuries: updatedTreasuries,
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
      showToast("يرجى اختيار عميل أو مورد صحيح.", "error");
      return;
    }

    const grandTotal = Number(
      invoiceForm.items.reduce((sum, it) => sum + Number(it.total || 0), 0).toFixed(2)
    );
    const paidAmount =
      invoiceForm.paymentMethod === "credit" ? 0 : Math.min(grandTotal, Number(invoiceForm.paidAmount || 0));

    let workingState = {
      nextFinished: finishedGoods,
      nextRaw: rawMaterials,
      nextCustomers: customers,
      nextSuppliers: suppliers,
      nextTreasuries: treasuries,
    };

    const isEditing = Boolean(invoiceForm.editingId);
    const existingInvoice = isEditing
      ? invoices.find((inv) => inv.id === invoiceForm.editingId)
      : null;

    if (existingInvoice) {
      workingState = revertInvoiceImpact(existingInvoice, workingState);
    }

    const draftInvoice = {
      id: existingInvoice ? existingInvoice.id : `INV-${Math.floor(1000 + Math.random() * 9000)}`,
      kind: invoiceForm.kind,
      partyType: invoiceForm.kind === "sale" || invoiceForm.kind === "sale_return" ? "customer" : "supplier",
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
    setTreasuries(applied.nextTreasuries);
    setInvoices(nextInvoices);
    setAuditLogs(nextAudit);

    await persistCloudState({
      finishedGoods: applied.nextFinished,
      rawMaterials: applied.nextRaw,
      customers: applied.nextCustomers,
      suppliers: applied.nextSuppliers,
      treasuries: applied.nextTreasuries,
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

  const handleConfirmDeleteInvoice = async () => {
    const targetInv = invoices.find((inv) => inv.id === deleteConfirmId);
    setDeleteConfirmId(null);
    if (!targetInv || targetInv.status === "deleted") return;

    const reverted = revertInvoiceImpact(targetInv, {
      nextFinished: finishedGoods,
      nextRaw: rawMaterials,
      nextCustomers: customers,
      nextSuppliers: suppliers,
      nextTreasuries: treasuries,
    });

    const nextInvoices = invoices.map((inv) =>
      inv.id === targetInv.id ? { ...inv, status: "deleted" } : inv
    );

    const nextAudit = appendAuditLog(
      "حذف فاتورة",
      `تم حذف الفاتورة رقم ${targetInv.id} الخاصة بـ ${targetInv.partyName} وعكس أثرها المخزني والمالي`,
      targetInv.total,
      true
    );

    setFinishedGoods(reverted.nextFinished);
    setRawMaterials(reverted.nextRaw);
    setCustomers(reverted.nextCustomers);
    setSuppliers(reverted.nextSuppliers);
    setTreasuries(reverted.nextTreasuries);
    setInvoices(nextInvoices);
    setAuditLogs(nextAudit);

    await persistCloudState({
      finishedGoods: reverted.nextFinished,
      rawMaterials: reverted.nextRaw,
      customers: reverted.nextCustomers,
      suppliers: reverted.nextSuppliers,
      treasuries: reverted.nextTreasuries,
      invoices: nextInvoices,
      auditLogs: nextAudit,
    });

    showToast("تم حذف الفاتورة وعكس أثرها بنجاح.", "warning");
  };

  // تسجيل سندات التحصيل / السداد / المصاريف من الخزائن الثلاثة
  const handleSaveVoucher = async (e) => {
    e.preventDefault();
    const amount = Number(voucherForm.amount || 0);
    if (amount <= 0) {
      showToast("يرجى إدخال مبلغ صحيح أكبر من صفر.", "error");
      return;
    }

    const nextTreasuries = { ...treasuries };
    const nextCustomers = customers.map((c) => ({ ...c }));
    const nextSuppliers = suppliers.map((s) => ({ ...s }));

    let partyName = "";
    let expenseType = "";
    let expenseCategory = "";

    if (voucherForm.type === "receipt") {
      // تحصيل من عميل -> يزود الخزينة ويخفض مديونية العميل
      const cust = nextCustomers.find((c) => c.id === voucherForm.partyId);
      if (!cust) return;
      partyName = cust.name;
      nextTreasuries[voucherForm.treasury] = Number(
        (Number(nextTreasuries[voucherForm.treasury]) + amount).toFixed(2)
      );
      cust.balance = Number((Number(cust.balance) - amount).toFixed(2));
    } else if (voucherForm.type === "payment") {
      // سداد لمورد -> يخصم من الخزينة ويخفض مستحق المورد
      const supp = nextSuppliers.find((s) => s.id === voucherForm.partyId);
      if (!supp) return;
      partyName = supp.name;
      nextTreasuries[voucherForm.treasury] = Number(
        (Number(nextTreasuries[voucherForm.treasury]) - amount).toFixed(2)
      );
      supp.balance = Number((Number(supp.balance) - amount).toFixed(2));
    } else {
      // مصروف صناعي أو إداري -> يخصم من الخزينة
      const acc = accountsTree.find((a) => a.id === voucherForm.partyId);
      if (!acc) return;
      partyName = acc.name;
      expenseCategory = acc.name;
      expenseType = acc.type;
      nextTreasuries[voucherForm.treasury] = Number(
        (Number(nextTreasuries[voucherForm.treasury]) - amount).toFixed(2)
      );
    }

    const newVoucher = {
      id: `VCH-${Math.floor(2000 + Math.random() * 7999)}`,
      type: voucherForm.type,
      partyType: voucherForm.type === "receipt" ? "customer" : voucherForm.type === "payment" ? "supplier" : "expense",
      partyId: voucherForm.partyId,
      partyName,
      expenseCategory,
      expenseType,
      treasury: voucherForm.treasury,
      amount,
      date: voucherForm.date || todayStr(),
      time: nowTimeStr(),
      notes: voucherForm.notes.trim(),
      createdBy: currentUser?.name || "مستخدم",
      status: "active",
    };

    const nextVouchers = [newVoucher, ...vouchers];
    const actionLabel =
      voucherForm.type === "receipt"
        ? "سند تحصيل عميل"
        : voucherForm.type === "payment"
        ? "سند سداد مورد"
        : `مصروف (${expenseType})`;

    const nextAudit = appendAuditLog(
      actionLabel,
      `${actionLabel}: ${partyName} عبر ${TREASURY_LABELS[voucherForm.treasury]} - ${voucherForm.notes || ""}`,
      amount,
      false
    );

    setTreasuries(nextTreasuries);
    setCustomers(nextCustomers);
    setSuppliers(nextSuppliers);
    setVouchers(nextVouchers);
    setAuditLogs(nextAudit);

    await persistCloudState({
      treasuries: nextTreasuries,
      customers: nextCustomers,
      suppliers: nextSuppliers,
      vouchers: nextVouchers,
      auditLogs: nextAudit,
    });

    setVoucherForm((prev) => ({ ...prev, amount: "", notes: "" }));
    showToast("تم تسجيل الحركة المالية وتحديث الخزينة بنجاح.");
  };

  // إضافة بند في شجرة الحسابات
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

  // إضافة صنف جديد وتعديل الحد الأدنى يدوياً
  const handleAddInventoryProduct = async (e) => {
    e.preventDefault();
    if (!newProductForm.name.trim()) return;
    const entry = {
      id: `${newProductForm.store === "finished" ? "fg" : "rm"}-${Date.now()}`,
      name: newProductForm.name.trim(),
      unit: newProductForm.unit.trim() || "وحدة",
      stock: Number(newProductForm.stock || 0),
      minStock: Number(newProductForm.minStock || 0),
      price: Number(newProductForm.price || 0),
    };

    if (newProductForm.store === "finished") {
      const nextFinished = [...finishedGoods, entry];
      setFinishedGoods(nextFinished);
      await persistCloudState({ finishedGoods: nextFinished });
    } else {
      const nextRaw = [...rawMaterials, entry];
      setRawMaterials(nextRaw);
      await persistCloudState({ rawMaterials: nextRaw });
    }

    setNewProductForm({ store: newProductForm.store, name: "", unit: "عبوة", stock: 0, minStock: 20, price: 0 });
    showToast("تمت إضافة الصنف إلى المخزن وتحديد حده الأدنى.");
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

  // تسجيل الإنتاج اليومي وخصم الخامات المستهلكة تلقائياً
  const handleSaveProduction = async (e) => {
    e.preventDefault();
    const producedQty = Number(productionForm.producedQty || 0);
    const finishedItem = finishedGoods.find((p) => p.id === productionForm.finishedId);
    if (!finishedItem || producedQty <= 0) {
      showToast("يرجى إدخال منتج وكمية إنتاج صحيحة.", "error");
      return;
    }

    const nextFinished = finishedGoods.map((p) =>
      p.id === finishedItem.id
        ? { ...p, stock: Number((Number(p.stock) + producedQty).toFixed(2)) }
        : p
    );

    const nextRaw = rawMaterials.map((r) => ({ ...r }));
    const consumedDetails = [];

    productionForm.consumptions.forEach((c) => {
      const qty = Number(c.qty || 0);
      const rawItem = nextRaw.find((r) => r.id === c.materialId);
      if (rawItem && qty > 0) {
        rawItem.stock = Number((Number(rawItem.stock) - qty).toFixed(2));
        consumedDetails.push({ materialId: rawItem.id, name: rawItem.name, qty });
      }
    });

    const logEntry = {
      id: `PRD-${Math.floor(3000 + Math.random() * 6999)}`,
      date: productionForm.date || todayStr(),
      time: nowTimeStr(),
      finishedId: finishedItem.id,
      finishedName: finishedItem.name,
      producedQty,
      consumedMaterials: consumedDetails,
      createdBy: currentUser?.name || "أمين مخازن وإنتاج",
    };

    const nextProdLogs = [logEntry, ...productionLogs];
    const nextAudit = appendAuditLog(
      "إنتاج يومي",
      `إنتاج ${producedQty} ${finishedItem.unit} من ${finishedItem.name} وخصم الخامات المستهلكة`,
      0,
      false
    );

    setFinishedGoods(nextFinished);
    setRawMaterials(nextRaw);
    setProductionLogs(nextProdLogs);
    setAuditLogs(nextAudit);

    await persistCloudState({
      finishedGoods: nextFinished,
      rawMaterials: nextRaw,
      productionLogs: nextProdLogs,
      auditLogs: nextAudit,
    });

    showToast("تمت إضافة الإنتاج إلى المخزن وخصم الخامات المستهلكة.");
  };

  // إضافة عميل أو مورد جديد
  const handleAddParty = async (e) => {
    e.preventDefault();
    if (!newPartyForm.name.trim()) return;
    const item = {
      id: `${newPartyForm.kind === "customer" ? "c" : "s"}-${Date.now()}`,
      name: newPartyForm.name.trim(),
      phone: newPartyForm.phone.trim(),
      balance: Number(newPartyForm.openingBalance || 0),
    };

    if (newPartyForm.kind === "customer") {
      const nextCustomers = [...customers, item];
      setCustomers(nextCustomers);
      setStatementPartyId(item.id);
      await persistCloudState({ customers: nextCustomers });
    } else {
      const nextSuppliers = [...suppliers, item];
      setSuppliers(nextSuppliers);
      setStatementPartyId(item.id);
      await persistCloudState({ suppliers: nextSuppliers });
    }

    setNewPartyForm({ kind: newPartyForm.kind, name: "", phone: "", openingBalance: 0 });
    showToast("تمت إضافة الحساب بنجاح.");
  };

  // إضافة موظف وتحديد صلاحياته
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
      if (updatedSelf) setCurrentUser(updatedSelf);
    }
    await persistCloudState({ users: nextUsers });
  };

  // بناء كشف الحساب التفصيلي مع عرض (اسم المنتج × الكمية × السعر) في البيان
  const buildPartyStatement = (partyType, partyId) => {
    const list = partyType === "customer" ? customers : suppliers;
    const party = list.find((p) => p.id === partyId) || list[0];
    if (!party) return { party: null, rows: [] };

    const partyInvoices = invoices
      .filter((inv) => inv.partyType === partyType && inv.partyId === party.id && inv.status !== "deleted")
      .map((inv) => {
        const itemsSummary = (inv.items || [])
          .map((it) => `${it.name} (${it.qty} × ${it.price})`)
          .join(" + ");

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
          date: inv.date,
          description: `${kindArabic} رقم ${inv.id}${
            inv.driverName ? ` [السائق: ${inv.driverName}]` : ""
          } — الأصناف: ${itemsSummary}`,
          debit,
          credit,
        };
      });

    const partyVouchers = vouchers
      .filter((v) => v.partyType === partyType && v.partyId === party.id && v.status !== "deleted")
      .map((v) => ({
        id: v.id,
        date: v.date,
        description: `${v.type === "receipt" ? "سند تحصيل" : "سند سداد"} (${
          TREASURY_LABELS[v.treasury] || v.treasury
        }) ${v.notes ? `- ${v.notes}` : ""}`,
        debit: partyType === "customer" ? 0 : Number(v.amount || 0),
        credit: partyType === "customer" ? Number(v.amount || 0) : 0,
      }));

    const combined = [...partyInvoices, ...partyVouchers].sort((a, b) =>
      String(a.date).localeCompare(String(b.date))
    );

    let running = 0;
    const rows = combined.map((r) => {
      running = Number((running + r.debit - r.credit).toFixed(2));
      return { ...r, balance: running };
    });

    return { party, rows };
  };

  // شاشة تسجيل الدخول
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
  const invoiceSubtotal = Number(
    invoiceForm.items.reduce((s, item) => s + Number(item.total || 0), 0).toFixed(2)
  );
  const effectivePaid =
    invoiceForm.paymentMethod === "credit" ? 0 : Math.min(invoiceSubtotal, Number(invoiceForm.paidAmount || 0));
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

  const statementData = buildPartyStatement(
    activeTab === "accounts" && newPartyForm.kind === "supplier" ? "supplier" : "customer",
    statementPartyId
  );

  return (
    <AppErrorBoundary>
      <div dir="rtl" className="min-h-screen bg-slate-100 text-slate-900 flex flex-col">
        {/* أنماط الطباعة الخاصة بـ A4 والريسيت الحراري 80mm */}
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

        {/* إشعار عائم */}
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

        {/* الشريط العلوي */}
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

        {/* جسم النظام: قائمة جانبية + محتوى */}
        <div className="flex-1 max-w-[1440px] w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5 p-4 lg:p-6">
          {/* القائمة الجانبية */}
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

          {/* المحتوى الرئيسي */}
          <main className="lg:col-span-9 xl:col-span-10 space-y-6">
            {/* 1. لوحة القيادة */}
            {activeTab === "dashboard" && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                  <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                    <div className="text-xs text-slate-500 font-semibold">إجمالي المبيعات النشطة</div>
                    <div className="text-2xl font-extrabold text-emerald-700 mt-1">
                      {totalSales.toLocaleString()} ج.م
                    </div>
                  </div>
                  <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                    <div className="text-xs text-slate-500 font-semibold">أرصدة العملاء المستحقة</div>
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

                {/* أرصدة الخزائن الثلاث */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between">
                    <div>
                      <div className="text-xs text-slate-500 font-bold">الخزينة النقدية</div>
                      <div className="text-xl font-extrabold text-slate-900 mt-1">
                        {Number(treasuries.cash || 0).toLocaleString()} ج.م
                      </div>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                      <Icon name="Banknote" className="w-5 h-5" />
                    </div>
                  </div>

                  <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between">
                    <div>
                      <div className="text-xs text-slate-500 font-bold">حساب البنك</div>
                      <div className="text-xl font-extrabold text-slate-900 mt-1">
                        {Number(treasuries.bank || 0).toLocaleString()} ج.م
                      </div>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center">
                      <Icon name="Landmark" className="w-5 h-5" />
                    </div>
                  </div>

                  <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between">
                    <div>
                      <div className="text-xs text-slate-500 font-bold">محفظة فودافون كاش</div>
                      <div className="text-xl font-extrabold text-slate-900 mt-1">
                        {Number(treasuries.vodafone || 0).toLocaleString()} ج.م
                      </div>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-red-50 text-red-700 flex items-center justify-center">
                      <Icon name="Smartphone" className="w-5 h-5" />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 2 & 3. قسم المبيعات والمرتجعات / المشتريات والمرتجعات مع التعديل والحذف والسائق والتاريخ */}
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
                        {currentInvoiceParties.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} (رصيد: {Number(p.balance || 0).toLocaleString()} ج.م)
                          </option>
                        ))}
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

                  {/* إضافة أصناف للفاتورة */}
                  <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                    <div className="sm:col-span-5">
                      <label className="block text-xs font-bold text-slate-700 mb-1">الصنف</label>
                      <select
                        value={invoiceForm.selectedProductId}
                        onChange={(e) => setInvoiceForm({ ...invoiceForm, selectedProductId: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold"
                      >
                        {currentInvoiceCatalog.map((prod) => (
                          <option key={prod.id} value={prod.id}>
                            {prod.name} — متاح: {prod.stock} {prod.unit} — سعر: {prod.price}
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
                      <label className="block text-xs font-bold text-slate-700 mb-1">سعر الوحدة (اختياري)</label>
                      <input
                        type="number"
                        step="0.01"
                        value={invoiceForm.customPrice}
                        onChange={(e) => setInvoiceForm({ ...invoiceForm, customPrice: e.target.value })}
                        placeholder="السعر الافتراضي للصنف"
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

                  {/* جدول أصناف الفاتورة الحالية */}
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

                  {/* السداد والرصيد السابق والحالي */}
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4 bg-emerald-50/60 border border-emerald-200/70 rounded-2xl p-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">طريقة السداد</label>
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
                        <option value="cash">نقدي (الخزينة النقدية)</option>
                        <option value="bank">تحويل بنكي (حساب البنك)</option>
                        <option value="vodafone">فودافون كاش</option>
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

                {/* سجل الفواتير مع أزرار التعديل والحذف والطباعة (A4 و 80mm) */}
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
                          <th className="p-2.5">الحالة</th>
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
                          .map((inv) => {
                            const isDeleted = inv.status === "deleted";
                            return (
                              <tr key={inv.id} className={isDeleted ? "bg-red-50/50 text-slate-400" : ""}>
                                <td className="p-2.5 font-bold">{inv.id}</td>
                                <td className="p-2.5">{inv.date}</td>
                                <td className="p-2.5 font-semibold">{inv.partyName}</td>
                                <td className="p-2.5">{inv.driverName || "—"}</td>
                                <td className="p-2.5">{Number(inv.previousBalance || 0).toLocaleString()} ج.م</td>
                                <td className="p-2.5 font-extrabold text-emerald-700">
                                  {Number(inv.total || 0).toLocaleString()} ج.م
                                </td>
                                <td className="p-2.5">
                                  {isDeleted ? (
                                    <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-700 text-[10px] font-bold">
                                      محذوفة
                                    </span>
                                  ) : inv.status === "edited" ? (
                                    <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                                      معدّلة
                                    </span>
                                  ) : (
                                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                                      نشطة
                                    </span>
                                  )}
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
                                  {!isDeleted && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => handleStartEditInvoice(inv)}
                                        className="px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold"
                                      >
                                        تعديل
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setDeleteConfirmId(inv.id)}
                                        className="px-2 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 font-bold"
                                      >
                                        حذف
                                      </button>
                                    </>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* 4. المخازن والحد الأدنى المخصص لكل منتج */}
            {activeTab === "inventory" && (
              <div className="space-y-6">
                <form
                  onSubmit={handleAddInventoryProduct}
                  className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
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
                    <label className="block text-xs font-bold text-slate-700 mb-1">الرصيد الحالي</label>
                    <input
                      type="number"
                      step="0.01"
                      value={newProductForm.stock}
                      onChange={(e) => setNewProductForm({ ...newProductForm, stock: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">الحد الأدنى (تحديدك)</label>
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

                {/* جدول مخزن المنتج التام */}
                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                  <h3 className="text-sm font-extrabold text-slate-800 mb-3">مخزن المنتج التام (الألبان والأجبان)</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-right">
                      <thead className="bg-slate-100 text-slate-700 font-bold">
                        <tr>
                          <th className="p-2.5">الصنف</th>
                          <th className="p-2.5">الوحدة</th>
                          <th className="p-2.5">الرصيد الحالي</th>
                          <th className="p-2.5">الحد الأدنى (قابل للتعديل)</th>
                          <th className="p-2.5">الحالة</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {finishedGoods.map((p) => {
                          const isLow = Number(p.stock) <= Number(p.minStock);
                          return (
                            <tr key={p.id} className={isLow ? "bg-red-50/60" : ""}>
                              <td className="p-2.5 font-bold">{p.name}</td>
                              <td className="p-2.5">{p.unit}</td>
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
                              <td className="p-2.5">
                                {isLow ? (
                                  <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-bold text-[10px]">
                                    تحت الحد الأدنى
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-bold text-[10px]">
                                    آمن
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* جدول مخزن الخامات والعبوات */}
                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                  <h3 className="text-sm font-extrabold text-slate-800 mb-3">مخزن الخامات ومستلزمات التعبئة</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-right">
                      <thead className="bg-slate-100 text-slate-700 font-bold">
                        <tr>
                          <th className="p-2.5">الخامة / العبوة</th>
                          <th className="p-2.5">الوحدة</th>
                          <th className="p-2.5">الرصيد الحالي</th>
                          <th className="p-2.5">الحد الأدنى (قابل للتعديل)</th>
                          <th className="p-2.5">الحالة</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {rawMaterials.map((p) => {
                          const isLow = Number(p.stock) <= Number(p.minStock);
                          return (
                            <tr key={p.id} className={isLow ? "bg-red-50/60" : ""}>
                              <td className="p-2.5 font-bold">{p.name}</td>
                              <td className="p-2.5">{p.unit}</td>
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
                              <td className="p-2.5">
                                {isLow ? (
                                  <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-bold text-[10px]">
                                    تحت الحد الأدنى
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-bold text-[10px]">
                                    آمن
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* 5. الإنتاج اليومي وخصم الخامات المستهلكة */}
            {activeTab === "production" && (
              <div className="space-y-6">
                <form
                  onSubmit={handleSaveProduction}
                  className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4"
                >
                  <h2 className="text-base font-extrabold text-slate-900">تسجيل كمية الإنتاج اليومي وخصم الخامات</h2>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">المنتج التام المنتَج</label>
                      <select
                        value={productionForm.finishedId}
                        onChange={(e) => setProductionForm({ ...productionForm, finishedId: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                      >
                        {finishedGoods.map((fg) => (
                          <option key={fg.id} value={fg.id}>
                            {fg.name} (رصيد حالي: {fg.stock})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">الكمية المنتجة اليوم</label>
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
                              { materialId: rawMaterials[0]?.id || "", qty: 10 },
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
                    ترحيل الإنتاج وخصم الخامات
                  </button>
                </form>

                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                  <h3 className="text-sm font-extrabold text-slate-800 mb-3">سجل أوامر الإنتاج اليومية</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-right">
                      <thead className="bg-slate-100 text-slate-700 font-bold">
                        <tr>
                          <th className="p-2.5">رقم التشغيل</th>
                          <th className="p-2.5">التاريخ</th>
                          <th className="p-2.5">المنتج التام</th>
                          <th className="p-2.5">الكمية المنتجة</th>
                          <th className="p-2.5">الخامات المخصومة</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {productionLogs.map((log) => (
                          <tr key={log.id}>
                            <td className="p-2.5 font-bold">{log.id}</td>
                            <td className="p-2.5">{log.date}</td>
                            <td className="p-2.5 font-semibold">{log.finishedName}</td>
                            <td className="p-2.5 font-extrabold text-emerald-700">{log.producedQty}</td>
                            <td className="p-2.5">
                              {(log.consumedMaterials || [])
                                .map((m) => `${m.name}: ${m.qty}`)
                                .join(" | ")}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* 6. الخزائن الثلاث والمصاريف (صناعية وإدارية) */}
            {activeTab === "treasury" && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="bg-white rounded-2xl border border-slate-200 p-4">
                    <div className="text-xs text-slate-500 font-bold">الخزينة النقدية</div>
                    <div className="text-2xl font-extrabold text-emerald-700 mt-1">
                      {Number(treasuries.cash || 0).toLocaleString()} ج.م
                    </div>
                  </div>
                  <div className="bg-white rounded-2xl border border-slate-200 p-4">
                    <div className="text-xs text-slate-500 font-bold">حساب البنك</div>
                    <div className="text-2xl font-extrabold text-blue-700 mt-1">
                      {Number(treasuries.bank || 0).toLocaleString()} ج.م
                    </div>
                  </div>
                  <div className="bg-white rounded-2xl border border-slate-200 p-4">
                    <div className="text-xs text-slate-500 font-bold">محفظة فودافون كاش</div>
                    <div className="text-2xl font-extrabold text-red-700 mt-1">
                      {Number(treasuries.vodafone || 0).toLocaleString()} ج.م
                    </div>
                  </div>
                </div>

                <form
                  onSubmit={handleSaveVoucher}
                  className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4"
                >
                  <h2 className="text-base font-extrabold text-slate-900">
                    تسجيل سند تحصيل عميل / سداد مورد / مصروف (صناعي أو إداري)
                  </h2>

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
                        <option value="expense">مصروف (حسب شجرة الحسابات)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        {voucherForm.type === "receipt"
                          ? "العميل"
                          : voucherForm.type === "payment"
                          ? "المورد"
                          : "بند المصروف"}
                      </label>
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
                        onChange={(e) => setVoucherForm({ ...voucherForm, treasury: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                      >
                        <option value="cash">الخزينة النقدية</option>
                        <option value="bank">حساب البنك</option>
                        <option value="vodafone">محفظة فودافون كاش</option>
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
                      حفظ السند
                    </button>
                  </div>
                </form>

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

            {/* 7. كشوف الحسابات التفصيلية (مع عرض كمية كل منتج وسعره في البيان) */}
            {activeTab === "accounts" && (
              <div className="space-y-6">
                <form
                  onSubmit={handleAddParty}
                  className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
                >
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">نوع الحساب</label>
                    <select
                      value={newPartyForm.kind}
                      onChange={(e) => setNewPartyForm({ ...newPartyForm, kind: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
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
                    <label className="block text-xs font-bold text-slate-700 mb-1">رصيد افتتاحي</label>
                    <input
                      type="number"
                      step="0.01"
                      value={newPartyForm.openingBalance}
                      onChange={(e) => setNewPartyForm({ ...newPartyForm, openingBalance: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                  </div>
                  <div>
                    <button
                      type="submit"
                      className="w-full py-2 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold"
                    >
                      + إضافة حساب
                    </button>
                  </div>
                </form>

                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <select
                        value={newPartyForm.kind}
                        onChange={(e) => {
                          const k = e.target.value;
                          setNewPartyForm({ ...newPartyForm, kind: k });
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
                        {(newPartyForm.kind === "supplier" ? suppliers : customers).map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setPrintModal({
                          open: true,
                          type: "statement",
                          paperSize: "a4",
                          data: {
                            partyType: newPartyForm.kind,
                            party: statementData.party,
                            rows: statementData.rows,
                          },
                        })
                      }
                      className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
                    >
                      طباعة كشف الحساب
                    </button>
                  </div>

                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-xs text-right">
                      <thead className="bg-slate-100 text-slate-700 font-bold">
                        <tr>
                          <th className="p-2.5">التاريخ</th>
                          <th className="p-2.5">البيان (وتفاصيل الكميات والأسعار)</th>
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
                          statementData.rows.map((r, i) => (
                            <tr key={`${r.id}-${i}`}>
                              <td className="p-2.5 whitespace-nowrap">{r.date}</td>
                              <td className="p-2.5 font-medium text-slate-800">{r.description}</td>
                              <td className="p-2.5 font-bold text-blue-700">
                                {Number(r.debit || 0).toLocaleString()}
                              </td>
                              <td className="p-2.5 font-bold text-emerald-700">
                                {Number(r.credit || 0).toLocaleString()}
                              </td>
                              <td className="p-2.5 font-extrabold text-slate-900">
                                {Number(r.balance || 0).toLocaleString()} ج.م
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

            {/* 8. رقابة الحركات اليومية للمدير المالي */}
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

            {/* 9. إدارة الموظفين والصلاحيات */}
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

        {/* نافذة تأكيد حذف الفاتورة */}
        {deleteConfirmId && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 no-print">
            <div className="max-w-sm w-full bg-white rounded-2xl p-6 shadow-2xl border border-slate-200 text-center space-y-4">
              <h3 className="text-base font-extrabold text-red-700">تأكيد حذف الفاتورة</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                هل أنت متأكد من حذف الفاتورة رقم <strong>{deleteConfirmId}</strong>؟ سيتم عكس أثرها على المخزون
                والخزينة والرصيد تلقائياً.
              </p>
              <div className="flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={handleConfirmDeleteInvoice}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold"
                >
                  تأكيد الحذف
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteConfirmId(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold"
                >
                  إلغاء
                </button>
              </div>
            </div>
          </div>
        )}

        {/* نافذة معاينة وطباعة الفواتير وكشوف الحسابات (A4 و ريسيت حراري 80mm) */}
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
                  {/* ترويسة الشركة الرسمية */}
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
                      <div className="font-bold text-xs">
                        كشف حساب: {printModal.data.party?.name || ""}
                      </div>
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
                            <tr key={i}>
                              <td className="border border-slate-300 p-1">{r.date}</td>
                              <td className="border border-slate-300 p-1">{r.description}</td>
                              <td className="border border-slate-300 p-1">{r.debit}</td>
                              <td className="border border-slate-300 p-1">{r.credit}</td>
                              <td className="border border-slate-300 p-1 font-bold">{r.balance}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <div className="mt-4 pt-2 border-t border-slate-300 text-center text-[10px] text-slate-600">
                    <div>
                      المدير العام: {FACTORY_INFO.generalManager} | المدير المالي: {FACTORY_INFO.financialManager}
                    </div>
                    <div className="mt-0.5 font-semibold">{FACTORY_INFO.copyright}</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* التذييل الرسمي */}
        <footer className="bg-white border-t border-slate-200 px-4 py-3 text-center text-xs text-slate-600 font-semibold no-print">
          {FACTORY_INFO.copyright}
        </footer>
      </div>
    </AppErrorBoundary>
  );
};

export default App;
