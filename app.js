const GOOGLE_SCRIPT_URL =
  "https://script.google.com/macros/s/AKfycbzTjob_VO3CAPjVUyycBEDbJJBZT_CLfMSub2nT-ltO_8wVQ7mqHGgSUqqLpDHwqPnN/exec";

const CUSTOM_PINS_STORAGE_KEY = "pos_custom_pins";
const BRANCHES = ["Betapane Waiheru", "Betapane Kate-kate"];

const ACCOUNTS = {
  waiheru: {
    role: "branch",
    branchName: "Betapane Waiheru",
    label: "Cabang Betapane Waiheru",
    roleLabel: "Kasir Cabang",
    pin: "1111"
  },
  katekate: {
    role: "branch",
    branchName: "Betapane Kate-kate",
    label: "Cabang Betapane Kate-kate",
    roleLabel: "Kasir Cabang",
    pin: "2222"
  },
  owner: {
    role: "owner",
    branchName: "ALL",
    label: "Owner / Admin (Akses Semua Cabang)",
    roleLabel: "Owner / Admin",
    pin: "9999"
  }
};

const BARBERS_BY_BRANCH = {
  "Betapane Waiheru": [
    "Barber Waiheru 1",
    "Barber Waiheru 2",
    "Barber Waiheru 3"
  ],
  "Betapane Kate-kate": [
    "Barber Kate-kate 1",
    "Barber Kate-kate 2"
  ]
};

const services = [
  { id: 1, name: "Anak", price: 30000 },
  { id: 2, name: "Basic", price: 35000 },
  { id: 3, name: "Senior", price: 45000 },
  { id: 4, name: "Executive", price: 50000 },
  { id: 5, name: "Cukur Jenggot", price: 15000 }
];

const DEFAULT_STOCK_CATALOG = [
  {
    id: "silet",
    name: "Silet",
    unit: "pcs",
    sellPrice: 0,
    forSale: false,
    isHighlight: true,
    defaultQty: 20,
    minAlert: 6,
    note: "Perlengkapan cukur (aturan 1 silet = 2 pelanggan)"
  },
  {
    id: "token-listrik",
    name: "Listrik",
    unit: "kWh",
    sellPrice: 0,
    forSale: false,
    isHighlight: true,
    defaultQty: 50,
    minAlert: 10,
    note: "Penggunaan daya operasional cabang (satuan kWh)"
  },
  {
    id: "pomade",
    name: "Pomade",
    unit: "pcs",
    sellPrice: 45000,
    forSale: true,
    isHighlight: false,
    defaultQty: 12,
    minAlert: 3,
    note: "Produk styling rambut dijual di kasir"
  },
  {
    id: "hair-tonic",
    name: "Hair Tonic",
    unit: "botol",
    sellPrice: 35000,
    forSale: true,
    isHighlight: false,
    defaultQty: 10,
    minAlert: 3,
    note: "Produk perawatan rambut dijual di kasir"
  },
  {
    id: "powder-cooling",
    name: "Bedak Dingin / Cooling Powder",
    unit: "botol",
    sellPrice: 25000,
    forSale: true,
    isHighlight: false,
    defaultQty: 10,
    minAlert: 3,
    note: "Produk setelah cukur dijual di kasir"
  }
];

function safeJsonParse(raw, fallback) {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch (err) {
    console.warn("Gagal parse JSON:", err);
    return fallback;
  }
}

function loadAccountPins() {
  const saved = safeJsonParse(localStorage.getItem(CUSTOM_PINS_STORAGE_KEY), {});
  Object.keys(ACCOUNTS).forEach((key) => {
    const customPin = saved?.[key];
    if (typeof customPin === "string" && /^\d{4,6}$/.test(customPin)) {
      ACCOUNTS[key].pin = customPin;
    }
  });
}

function saveAccountPin(accountKey, newPin) {
  const saved = safeJsonParse(localStorage.getItem(CUSTOM_PINS_STORAGE_KEY), {});
  saved[accountKey] = newPin;
  localStorage.setItem(CUSTOM_PINS_STORAGE_KEY, JSON.stringify(saved));
  if (ACCOUNTS[accountKey]) {
    ACCOUNTS[accountKey].pin = newPin;
  }
}

function roundQty(val) {
  return Math.round((Number(val) || 0) * 100) / 100;
}

function formatQty(val, unit = "") {
  const num = roundQty(val);
  const formatted = Number.isInteger(num) ? String(num) : num.toLocaleString("id-ID");
  return unit ? `${formatted} ${unit}` : formatted;
}

function loadStockCatalog() {
  const customItems = safeJsonParse(localStorage.getItem("pos_custom_stock_items"), []);
  const catalog = DEFAULT_STOCK_CATALOG.map((item) => ({ ...item }));

  if (Array.isArray(customItems)) {
    customItems.forEach((custom) => {
      if (!custom || !custom.id || !custom.name) return;
      if (!catalog.some((c) => c.id === custom.id)) {
        catalog.push({
          id: String(custom.id),
          name: String(custom.name),
          unit: String(custom.unit || "pcs"),
          sellPrice: Math.max(0, Number(custom.sellPrice || 0)),
          forSale: custom.forSale !== false,
          isHighlight: false,
          defaultQty: Math.max(0, Number(custom.defaultQty || 0)),
          minAlert: Math.max(0, Number(custom.minAlert ?? 3)),
          note: String(custom.note || "Produk dijual di kasir")
        });
      }
    });
  }

  return catalog;
}

function loadMinThresholds(catalog) {
  const saved = safeJsonParse(localStorage.getItem("pos_min_thresholds"), {});
  const result = {};

  BRANCHES.forEach((branch) => {
    result[branch] = {};
    catalog.forEach((item) => {
      const branchSaved = saved && saved[branch] ? saved[branch][item.id] : undefined;
      const val =
        typeof branchSaved === "number" && !Number.isNaN(branchSaved)
          ? branchSaved
          : item.minAlert;
      result[branch][item.id] = Math.max(0, roundQty(val));
    });
  });

  return result;
}

function loadStockData(catalog) {
  const saved = safeJsonParse(localStorage.getItem("pos_branch_stock"), {});
  const result = {};

  BRANCHES.forEach((branch) => {
    result[branch] = {};
    catalog.forEach((item) => {
      const savedVal =
        saved && saved[branch] && typeof saved[branch][item.id] === "number"
          ? saved[branch][item.id]
          : item.defaultQty;
      result[branch][item.id] = Math.max(0, roundQty(savedVal));
    });
  });

  return result;
}

let stockCatalog = loadStockCatalog();
let minThresholds = loadMinThresholds(stockCatalog);
let branchStock = loadStockData(stockCatalog);
let stockLogs = safeJsonParse(localStorage.getItem("pos_stock_logs"), []);
let mondayChecks = safeJsonParse(localStorage.getItem("pos_monday_blade_checks"), {});

let currentUser = safeJsonParse(sessionStorage.getItem("pos_current_user"), null);
let isSideMenuCollapsed = sessionStorage.getItem("pos_side_menu_collapsed") === "true";
let activeMenuView = "pos";
let activeCatalogTab = "services";
let cart = [];
let transactions = safeJsonParse(localStorage.getItem("pos_transactions"), []);
let loginLogs = safeJsonParse(localStorage.getItem("pos_login_logs"), []);

// Elemen Login, Menu Samping & Status Sync
const loginScreenEl = document.getElementById("login-screen");
const posAppEl = document.getElementById("pos-app");
const loginFormEl = document.getElementById("login-form");
const loginUserEl = document.getElementById("login-user");
const loginPinEl = document.getElementById("login-pin");
const loginErrorEl = document.getElementById("login-error");
const logoutBtnEl = document.getElementById("logout-btn");
const syncStatusEl = document.getElementById("sync-status");
const refreshCloudBtnEl = document.getElementById("refresh-cloud-btn");

const appShellEl = document.getElementById("app-shell");
const leftSidebarEl = document.getElementById("left-sidebar");
const sidebarToggleBtnEl = document.getElementById("sidebar-toggle-btn");
const sidebarUserLabelEl = document.getElementById("sidebar-user-label");
const sidebarRoleLabelEl = document.getElementById("sidebar-role-label");

const menuButtons = Array.from(document.querySelectorAll(".menu-item"));
const ownerOnlyMenuEls = Array.from(document.querySelectorAll(".owner-only-menu"));
const sidebarPeriodTextEl = document.getElementById("sidebar-period-text");
const sharedFilterBarEl = document.getElementById("shared-filter-bar");
const viewPosEl = document.getElementById("view-pos");
const viewStockEl = document.getElementById("view-stock");
const viewReportEl = document.getElementById("view-report");
const viewAnalyticsEl = document.getElementById("view-analytics");
const viewBarberEl = document.getElementById("view-barber");
const viewHistoryEl = document.getElementById("view-history");

const tabServicesBtnEl = document.getElementById("tab-services-btn");
const tabProductsBtnEl = document.getElementById("tab-products-btn");
const posProductListEl = document.getElementById("pos-product-list");

const stockScopeSubtitleEl = document.getElementById("stock-scope-subtitle");
const stockOwnerBranchWrapperEl = document.getElementById("stock-owner-branch-wrapper");
const stockBranchSelectEl = document.getElementById("stock-branch-select");
const mondayBladeAlertEl = document.getElementById("monday-blade-alert");
const mondayBladeAlertTextEl = document.getElementById("monday-blade-alert-text");
const confirmMondayCheckBtnEl = document.getElementById("confirm-monday-check-btn");
const highlightStockGridEl = document.getElementById("highlight-stock-grid");
const stockUpdateFormEl = document.getElementById("stock-update-form");
const stockItemSelectEl = document.getElementById("stock-item-select");
const stockActionSelectEl = document.getElementById("stock-action-select");
const stockQtyLabelEl = document.getElementById("stock-qty-label");
const stockQtyInputEl = document.getElementById("stock-qty-input");
const stockNoteInputEl = document.getElementById("stock-note-input");
const stockFeedbackEl = document.getElementById("stock-feedback");

const addProductFormEl = document.getElementById("add-product-form");
const newProductNameEl = document.getElementById("new-product-name");
const newProductPriceEl = document.getElementById("new-product-price");
const newProductUnitEl = document.getElementById("new-product-unit");
const newProductInitialQtyEl = document.getElementById("new-product-initial-qty");
const newProductMinAlertEl = document.getElementById("new-product-min-alert");
const newProductNoteEl = document.getElementById("new-product-note");

const minThresholdFormEl = document.getElementById("min-threshold-form");
const minTargetItemEl = document.getElementById("min-target-item");
const minValueLabelEl = document.getElementById("min-value-label");
const minValueInputEl = document.getElementById("min-value-input");
const minThresholdInfoEl = document.getElementById("min-threshold-info");

const electricityCombinedChartEl = document.getElementById("electricity-combined-chart");
const stockTableWrapEl = document.getElementById("stock-table-wrap");
const stockLogsWrapEl = document.getElementById("stock-logs-wrap");

const reportScopeSubtitleEl = document.getElementById("report-scope-subtitle");
const resetReportFilterBtnEl = document.getElementById("reset-report-filter-btn");
const reportMonthFilterEl = document.getElementById("report-month-filter");
const reportStartDateEl = document.getElementById("report-start-date");
const reportEndDateEl = document.getElementById("report-end-date");
const reportCapsterFilterEl = document.getElementById("report-capster-filter");
const reportOwnerBranchWrapperEl = document.getElementById("report-owner-branch-wrapper");
const reportBranchFilterEl = document.getElementById("report-branch-filter");
const kpiTotalRevenueEl = document.getElementById("kpi-total-revenue");
const kpiTotalCustomersEl = document.getElementById("kpi-total-customers");
const kpiRevenueNoteEl = document.getElementById("kpi-revenue-note");
const kpiCustomersNoteEl = document.getElementById("kpi-customers-note");
const reportChartContainerEl = document.getElementById("report-chart-container");
const reportHistoryCountEl = document.getElementById("report-history-count");
const reportHistoryListEl = document.getElementById("report-history-list");

const resetAnalyticsFilterBtnEl = document.getElementById("reset-analytics-filter-btn");
const analyticsMonthFilterEl = document.getElementById("analytics-month-filter");
const analyticsStartDateEl = document.getElementById("analytics-start-date");
const analyticsEndDateEl = document.getElementById("analytics-end-date");
const analyticsCapsterFilterEl = document.getElementById("analytics-capster-filter");
const analyticsBranchFilterEl = document.getElementById("analytics-branch-filter");
const analyticsKpiRevenueEl = document.getElementById("analytics-kpi-revenue");
const analyticsKpiRevenueSubEl = document.getElementById("analytics-kpi-revenue-sub");
const analyticsKpiCustomersEl = document.getElementById("analytics-kpi-customers");
const analyticsKpiCustomersSubEl = document.getElementById("analytics-kpi-customers-sub");
const analyticsKpiBladesEl = document.getElementById("analytics-kpi-blades");
const analyticsKpiBladesSubEl = document.getElementById("analytics-kpi-blades-sub");
const patternDayListEl = document.getElementById("pattern-day-list");
const patternTimeListEl = document.getElementById("pattern-time-list");
const loginPatternListEl = document.getElementById("login-pattern-list");
const topServicesListEl = document.getElementById("top-services-list");

const changePinFormEl = document.getElementById("change-pin-form");
const pinTargetAccountEl = document.getElementById("pin-target-account");
const pinOwnerCurrentEl = document.getElementById("pin-owner-current");
const pinNewValueEl = document.getElementById("pin-new-value");
const pinConfirmValueEl = document.getElementById("pin-confirm-value");
const pinManageFeedbackEl = document.getElementById("pin-manage-feedback");

const activeRoleBadgeEl = document.getElementById("active-role-badge");
const activeBranchLabelEl = document.getElementById("active-branch-label");
const ownerBranchWrapperEl = document.getElementById("owner-branch-wrapper");
const posBranchSelectEl = document.getElementById("pos-branch-select");
const ownerFilterWrapperEl = document.getElementById("owner-filter-wrapper");
const historyBranchFilterEl = document.getElementById("history-branch-filter");
const historyDateModeEl = document.getElementById("history-date-mode");
const customDateWrapperEl = document.getElementById("custom-date-wrapper");
const historyCustomDateEl = document.getElementById("history-custom-date");
const historyTitleEl = document.getElementById("history-title");
const historyPeriodLabelEl = document.getElementById("history-period-label");
const historyTotalAmountEl = document.getElementById("history-total-amount");
const barberSummaryTitleEl = document.getElementById("barber-summary-title");
const barberSummaryGridEl = document.getElementById("barber-summary-grid");

const serviceListEl = document.getElementById("service-list");
const cartItemsEl = document.getElementById("cart-items");
const cartTotalEl = document.getElementById("cart-total");
const paymentMethodSelectEl = document.getElementById("payment-method-select");
const cashInputWrapperEl = document.getElementById("cash-input-wrapper");
const cashInputEl = document.getElementById("cash-input");
const changeOutputEl = document.getElementById("change-output");
const barberSelectEl = document.getElementById("barber-select");
const checkoutBtnEl = document.getElementById("checkout-btn");
const clearBtnEl = document.getElementById("clear-btn");
const historyListEl = document.getElementById("history-list");
const receiptPrintAreaEl = document.getElementById("receipt-print-area");

const formatRp = (num) => "Rp" + Number(num || 0).toLocaleString("id-ID");

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function showLoginError(message) {
  if (!loginErrorEl) return;
  loginErrorEl.textContent = message;
  loginErrorEl.hidden = false;
}

function showPinManageFeedback(msg, isSuccess) {
  if (!pinManageFeedbackEl) return;
  pinManageFeedbackEl.hidden = false;
  pinManageFeedbackEl.textContent = msg;
  pinManageFeedbackEl.className = `pin-feedback ${isSuccess ? "is-success" : "is-error"}`;
}

function getTodayIsoDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getMondayWeekKey(isoDateStr) {
  const base =
    isoDateStr && /^\d{4}-\d{2}-\d{2}$/.test(isoDateStr)
      ? new Date(
          Number(isoDateStr.slice(0, 4)),
          Number(isoDateStr.slice(5, 7)) - 1,
          Number(isoDateStr.slice(8, 10))
        )
      : new Date();
  const day = base.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(base.getFullYear(), base.getMonth(), base.getDate() + diffToMonday);
  const y = monday.getFullYear();
  const m = String(monday.getMonth() + 1).padStart(2, "0");
  const d = String(monday.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function isMondayDate(isoDateStr) {
  if (!isoDateStr || !/^\d{4}-\d{2}-\d{2}$/.test(isoDateStr)) return false;
  const [y, m, d] = isoDateStr.split("-").map(Number);
  return new Date(y, m - 1, d).getDay() === 1;
}

function formatIsoToIdDate(isoDate) {
  if (!isoDate) return "";
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  const [y, m, d] = parts;
  return new Date(Number(y), Number(m) - 1, Number(d)).toLocaleDateString("id-ID");
}

function normalizeDateKey(rawDate) {
  if (!rawDate) return "";
  const str = String(rawDate).trim();

  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return str;
  }

  const slashMatch = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (slashMatch) {
    const day = slashMatch[1].padStart(2, "0");
    const month = slashMatch[2].padStart(2, "0");
    const year = slashMatch[3];
    return `${year}-${month}-${day}`;
  }

  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, "0");
    const d = String(parsed.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  return str;
}

function parseHourFromTime(rawTime) {
  if (!rawTime) return null;
  const cleaned = String(rawTime).trim();
  const match = cleaned.match(/^(\d{1,2})[:.](\d{1,2})/);
  if (!match) return null;
  let hour = Number(match[1]);
  const lower = cleaned.toLowerCase();
  if (lower.includes("pm") && hour < 12) hour += 12;
  if (lower.includes("am") && hour === 12) hour = 0;
  return hour >= 0 && hour <= 23 ? hour : null;
}

function getTimeSlotLabel(hour) {
  if (hour === null || hour === undefined) return "Waktu Tidak Tercatat";
  if (hour >= 6 && hour < 12) return "Pagi (06:00–11:59)";
  if (hour >= 12 && hour < 15) return "Siang (12:00–14:59)";
  if (hour >= 15 && hour < 18) return "Sore (15:00–17:59)";
  return "Malam (18:00–05:59)";
}

function getDayNameFromIso(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  if (Number.isNaN(dt.getTime())) return null;
  const days = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
  return days[dt.getDay()];
}

function recordUserLogin(accountKey, accountObj) {
  const now = new Date();
  const entry = {
    id: Date.now(),
    userKey: accountKey,
    role: accountObj.role,
    branch: accountObj.branchName,
    label: accountObj.label,
    isoDate: getTodayIsoDate(),
    date: now.toLocaleDateString("id-ID"),
    time: now.toLocaleTimeString("id-ID"),
    hour: now.getHours()
  };

  loginLogs = [entry, ...loginLogs].slice(0, 120);
  localStorage.setItem("pos_login_logs", JSON.stringify(loginLogs));
}

if (historyCustomDateEl && !historyCustomDateEl.value) {
  historyCustomDateEl.value = getTodayIsoDate();
}

function isCloudConfigured() {
  return (
    GOOGLE_SCRIPT_URL &&
    GOOGLE_SCRIPT_URL.startsWith("https://script.google.com/")
  );
}

function setSyncStatus(text, type = "normal") {
  if (!syncStatusEl) return;
  syncStatusEl.textContent = text;
  syncStatusEl.className = "sync-badge";
  if (type === "ok") syncStatusEl.classList.add("is-ok");
  if (type === "warn") syncStatusEl.classList.add("is-warn");
}

function applySideMenuState() {
  const isExpanded = !isSideMenuCollapsed;
  appShellEl.classList.toggle("is-collapsed", isSideMenuCollapsed);
  leftSidebarEl.classList.toggle("is-collapsed", isSideMenuCollapsed);
  sidebarToggleBtnEl.setAttribute("aria-expanded", String(isExpanded));
}

sidebarToggleBtnEl.addEventListener("click", () => {
  isSideMenuCollapsed = !isSideMenuCollapsed;
  sessionStorage.setItem("pos_side_menu_collapsed", String(isSideMenuCollapsed));
  applySideMenuState();
});

function getActiveTransactionBranch() {
  if (!currentUser) return "Betapane Waiheru";
  if (currentUser.role === "owner") {
    return posBranchSelectEl.value || "Betapane Waiheru";
  }
  return currentUser.branchName;
}

function getStockActiveBranch() {
  if (!currentUser) return "Betapane Waiheru";
  if (currentUser.role === "owner") {
    return stockBranchSelectEl.value || "Betapane Waiheru";
  }
  return currentUser.branchName;
}

function getMinAlertForItem(branchName, itemId) {
  const catalogItem = stockCatalog.find((i) => i.id === itemId);
  const fallback = catalogItem ? Number(catalogItem.minAlert || 0) : 0;
  const val = minThresholds?.[branchName]?.[itemId];
  return typeof val === "number" && !Number.isNaN(val) ? Math.max(0, roundQty(val)) : fallback;
}

function saveStockState() {
  const customOnly = stockCatalog.filter(
    (item) => !DEFAULT_STOCK_CATALOG.some((def) => def.id === item.id)
  );
  localStorage.setItem("pos_custom_stock_items", JSON.stringify(customOnly));
  localStorage.setItem("pos_min_thresholds", JSON.stringify(minThresholds));
  localStorage.setItem("pos_branch_stock", JSON.stringify(branchStock));
  localStorage.setItem("pos_stock_logs", JSON.stringify(stockLogs));
  localStorage.setItem("pos_monday_blade_checks", JSON.stringify(mondayChecks));
}

function recordStockLog(
  branchName,
  itemObj,
  actionLabel,
  deltaLabel,
  beforeQty,
  afterQty,
  noteText,
  elecUsageKwh = 0
) {
  const now = new Date();
  stockLogs.unshift({
    id: Date.now() + Math.random(),
    isoDate: getTodayIsoDate(),
    date: now.toLocaleDateString("id-ID"),
    time: now.toLocaleTimeString("id-ID"),
    branch: branchName,
    itemId: itemObj.id,
    itemName: itemObj.name,
    unit: itemObj.unit,
    isHighlight: Boolean(itemObj.isHighlight),
    actionLabel,
    deltaLabel,
    beforeQty: roundQty(beforeQty),
    afterQty: roundQty(afterQty),
    elecUsageKwh: roundQty(elecUsageKwh),
    note: noteText || "-"
  });
  stockLogs = stockLogs.slice(0, 250);
  saveStockState();
}

function populateStockSelects() {
  const prevStockVal = stockItemSelectEl.value;
  stockItemSelectEl.innerHTML = stockCatalog
    .map((item) => {
      const tag = item.isHighlight
        ? ` [HIGHLIGHT - ${item.unit}]`
        : item.forSale
        ? ` [Dijual - ${item.unit}]`
        : ` [${item.unit}]`;
      return `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}${escapeHtml(tag)}</option>`;
    })
    .join("");
  if (prevStockVal && stockCatalog.some((i) => i.id === prevStockVal)) {
    stockItemSelectEl.value = prevStockVal;
  }

  const prevMinVal = minTargetItemEl.value;
  minTargetItemEl.innerHTML = stockCatalog
    .map((item) => {
      return `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)} (${escapeHtml(item.unit)})</option>`;
    })
    .join("");
  if (prevMinVal && stockCatalog.some((i) => i.id === prevMinVal)) {
    minTargetItemEl.value = prevMinVal;
  }

  syncStockFormLabels();
  syncMinThresholdForm();
}

function syncStockFormLabels() {
  const item = stockCatalog.find((i) => i.id === stockItemSelectEl.value);
  if (!item) return;
  stockQtyLabelEl.textContent = `Jumlah (${item.unit})`;
  if (item.id === "token-listrik") {
    stockQtyInputEl.step = "0.1";
    stockQtyInputEl.min = "0.1";
    stockNoteInputEl.placeholder = "Misal: Pemakaian listrik harian / catat meter kWh";
  } else {
    stockQtyInputEl.step = "1";
    stockQtyInputEl.min = "1";
    stockNoteInputEl.placeholder = "Misal: Belanja bulanan / pemakaian rutin";
  }
}

function syncMinThresholdForm() {
  const branchName = getStockActiveBranch();
  const item = stockCatalog.find((i) => i.id === minTargetItemEl.value) || stockCatalog[0];
  if (!item) return;
  const threshold = getMinAlertForItem(branchName, item.id);
  minValueLabelEl.textContent = `Batas Stok Minimum (${item.unit})`;
  minValueInputEl.value = String(threshold);
  minValueInputEl.step = item.unit === "kWh" ? "0.1" : "1";
  minThresholdInfoEl.textContent = `Cabang ${branchName}: jika stok ${item.name} di bawah atau sama dengan ${formatQty(threshold, item.unit)}, status ditandai perlu isi ulang.`;
}

function renderMondayBladeAlert(branchName) {
  const todayIso = getTodayIsoDate();
  const weekKey = getMondayWeekKey(todayIso);
  const isCheckedThisWeek = Boolean(mondayChecks?.[branchName]?.[weekKey]);

  if (!isMondayDate(todayIso) || isCheckedThisWeek) {
    mondayBladeAlertEl.hidden = true;
    return;
  }

  const bladeQty = roundQty(branchStock?.[branchName]?.silet ?? 0);
  const bladeMin = getMinAlertForItem(branchName, "silet");
  mondayBladeAlertTextEl.textContent = `Hari ini Senin (${formatIsoToIdDate(todayIso)}). Periksa fisik stok Silet di ${branchName} (tercatat ${formatQty(bladeQty, "pcs")}, batas minimum ${formatQty(bladeMin, "pcs")}).`;
  mondayBladeAlertEl.hidden = false;
}

confirmMondayCheckBtnEl.addEventListener("click", () => {
  if (!currentUser) return;
  const branchName = getStockActiveBranch();
  const weekKey = getMondayWeekKey(getTodayIsoDate());
  if (!mondayChecks[branchName]) {
    mondayChecks[branchName] = {};
  }
  mondayChecks[branchName][weekKey] = true;
  saveStockState();
  renderMondayBladeAlert(branchName);
  showStockFeedback(`Stock check silet hari Senin untuk ${branchName} sudah ditandai selesai.`, true);
});

function renderElectricityCombinedChart() {
  const elecLogs = stockLogs.filter((log) => log.itemId === "token-listrik");
  const dateMap = new Map();

  elecLogs.forEach((log) => {
    const dateKey = log.isoDate || normalizeDateKey(log.date) || getTodayIsoDate();
    const usage =
      typeof log.elecUsageKwh === "number" && log.elecUsageKwh > 0
        ? log.elecUsageKwh
        : log.actionLabel === "Pakai / Kurangi"
        ? Math.max(0, roundQty(log.beforeQty - log.afterQty))
        : 0;

    if (usage <= 0) return;
    if (!dateMap.has(dateKey)) {
      dateMap.set(dateKey, {
        dateKey,
        waiheru: 0,
        katekate: 0
      });
    }
    const bucket = dateMap.get(dateKey);
    if (log.branch === "Betapane Waiheru") {
      bucket.waiheru = roundQty(bucket.waiheru + usage);
    } else if (log.branch === "Betapane Kate-kate") {
      bucket.katekate = roundQty(bucket.katekate + usage);
    }
  });

  if (dateMap.size === 0) {
    const todayKey = getTodayIsoDate();
    const waiheruCurrent = roundQty(branchStock?.["Betapane Waiheru"]?.["token-listrik"] ?? 0);
    const katekateCurrent = roundQty(branchStock?.["Betapane Kate-kate"]?.["token-listrik"] ?? 0);
    dateMap.set(todayKey, {
      dateKey: todayKey,
      waiheru: waiheruCurrent,
      katekate: katekateCurrent
    });
  }

  const rows = Array.from(dateMap.values())
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey))
    .slice(-8);

  const maxKwh = Math.max(1, ...rows.map((r) => Math.max(r.waiheru, r.katekate)));

  electricityCombinedChartEl.innerHTML = rows
    .map((row) => {
      const hWaiheru = Math.max(6, Math.round((row.waiheru / maxKwh) * 115));
      const hKatekate = Math.max(6, Math.round((row.katekate / maxKwh) * 115));
      return `
        <div class="elec-col">
          <div class="elec-metrics">
            <span class="elec-waiheru-text">WHR: ${formatQty(row.waiheru, "kWh")}</span>
            <span class="elec-katekate-text">KTK: ${formatQty(row.katekate, "kWh")}</span>
          </div>
          <div class="elec-bars-pair">
            <div class="bar-waiheru" style="height: ${hWaiheru}px;" title="Betapane Waiheru: ${formatQty(row.waiheru, "kWh")}"></div>
            <div class="bar-katekate" style="height: ${hKatekate}px;" title="Betapane Kate-kate: ${formatQty(row.katekate, "kWh")}"></div>
          </div>
          <span class="chart-date-label">${escapeHtml(formatIsoToIdDate(row.dateKey))}</span>
        </div>
      `;
    })
    .join("");
}

function renderStockView() {
  if (!currentUser) return;
  const branchName = getStockActiveBranch();
  const stockMap = branchStock[branchName] || {};

  stockScopeSubtitleEl.textContent = `Cabang aktif: ${branchName} — Silet & Listrik (kWh) di-highlight khusus.`;
  renderMondayBladeAlert(branchName);
  syncMinThresholdForm();

  const highlightItems = stockCatalog.filter((item) => item.isHighlight);
  highlightStockGridEl.innerHTML = highlightItems
    .map((item) => {
      const qty = roundQty(stockMap[item.id] ?? 0);
      const minVal = getMinAlertForItem(branchName, item.id);
      const isLow = qty <= minVal;
      return `
        <div class="highlight-stock-card">
          <div class="highlight-card-top">
            <span class="highlight-card-title">${escapeHtml(item.name)}</span>
            <span class="highlight-pill">${isLow ? `PERLU ISI (≤ ${formatQty(minVal, item.unit)})` : "HIGHLIGHT"}</span>
          </div>
          <div class="highlight-card-qty">${escapeHtml(formatQty(qty, item.unit))}</div>
          <div class="highlight-card-sub">Batas min: ${escapeHtml(formatQty(minVal, item.unit))} · ${escapeHtml(item.note)}</div>
        </div>
      `;
    })
    .join("");

  renderElectricityCombinedChart();

  const latestByItem = new Map();
  stockLogs
    .filter((log) => log.branch === branchName)
    .forEach((log) => {
      if (!latestByItem.has(log.itemId)) {
        latestByItem.set(log.itemId, log);
      }
    });

  const stockRowsHtml = stockCatalog
    .map((item) => {
      const afterQty = roundQty(stockMap[item.id] ?? 0);
      const lastLog = latestByItem.get(item.id);
      const beforeQty = lastLog ? roundQty(lastLog.beforeQty) : afterQty;
      const minVal = getMinAlertForItem(branchName, item.id);
      const isLow = afterQty <= minVal;
      const rowClass = item.isHighlight ? ' class="stock-row-highlight"' : "";
      const badgeHtml = item.isHighlight
        ? `<span class="highlight-badge">HIGHLIGHT</span>`
        : item.forSale
        ? `<span class="method-tag">Dijual</span>`
        : `<span class="branch-tag">Operasional</span>`;
      const priceText = item.forSale && item.sellPrice > 0 ? formatRp(item.sellPrice) : "-";
      const statusText = isLow
        ? `<span class="stock-low-text">Perlu Isi (≤ ${escapeHtml(formatQty(minVal, item.unit))})</span>`
        : `<span class="stock-ok-text">Aman (Min ${escapeHtml(formatQty(minVal, item.unit))})</span>`;

      return `
        <tr${rowClass}>
          <td><span class="branch-tag">${escapeHtml(branchName)}</span></td>
          <td><strong>${escapeHtml(item.name)}</strong>${badgeHtml}</td>
          <td>${escapeHtml(priceText)}</td>
          <td>${escapeHtml(formatQty(beforeQty, item.unit))}</td>
          <td><strong>${escapeHtml(formatQty(afterQty, item.unit))}</strong></td>
          <td>${statusText}</td>
        </tr>
      `;
    })
    .join("");

  stockTableWrapEl.innerHTML = `
    <table class="trx-table">
      <thead>
        <tr>
          <th>Cabang</th>
          <th>Nama Item</th>
          <th>Harga Jual</th>
          <th>Stok Sebelum</th>
          <th>Stok Sesudah</th>
          <th>Status</th>
        </tr>
      </thead>
      <tbody>
        ${stockRowsHtml}
      </tbody>
    </table>
  `;

  const visibleLogs =
    currentUser.role === "owner"
      ? stockLogs.slice(0, 20)
      : stockLogs.filter((log) => log.branch === currentUser.branchName).slice(0, 20);

  if (visibleLogs.length === 0) {
    stockLogsWrapEl.innerHTML = `
      <table class="trx-table">
        <thead>
          <tr>
            <th>Tanggal &amp; Waktu</th>
            <th>Cabang</th>
            <th>Item</th>
            <th>Aksi</th>
            <th>Stok Sebelum</th>
            <th>Stok Sesudah</th>
            <th>Catatan</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td colspan="7" class="trx-empty-cell">Belum ada mutasi stok tercatat.</td>
          </tr>
        </tbody>
      </table>
    `;
  } else {
    const logRowsHtml = visibleLogs
      .map((log) => {
        const unit = log.unit || "";
        const badge = log.isHighlight ? `<span class="highlight-badge">HIGHLIGHT</span>` : "";
        return `
          <tr${log.isHighlight ? ' class="stock-row-highlight"' : ""}>
            <td>${escapeHtml(`${log.date} ${log.time}`)}</td>
            <td><span class="branch-tag">${escapeHtml(log.branch)}</span></td>
            <td><strong>${escapeHtml(log.itemName)}</strong>${badge}</td>
            <td>${escapeHtml(`${log.actionLabel} (${log.deltaLabel || ""})`)}</td>
            <td>${escapeHtml(formatQty(log.beforeQty ?? log.finalQty, unit))}</td>
            <td><strong>${escapeHtml(formatQty(log.afterQty ?? log.finalQty, unit))}</strong></td>
            <td>${escapeHtml(log.note || "-")}</td>
          </tr>
        `;
      })
      .join("");

    stockLogsWrapEl.innerHTML = `
      <table class="trx-table">
        <thead>
          <tr>
            <th>Tanggal &amp; Waktu</th>
            <th>Cabang</th>
            <th>Item</th>
            <th>Aksi</th>
            <th>Stok Sebelum</th>
            <th>Stok Sesudah</th>
            <th>Catatan</th>
          </tr>
        </thead>
        <tbody>
          ${logRowsHtml}
        </tbody>
      </table>
    `;
  }
}

function showStockFeedback(msg, isSuccess) {
  stockFeedbackEl.hidden = false;
  stockFeedbackEl.textContent = msg;
  stockFeedbackEl.className = `pin-feedback ${isSuccess ? "is-success" : "is-error"}`;
}

stockItemSelectEl.addEventListener("change", () => {
  syncStockFormLabels();
});

minTargetItemEl.addEventListener("change", () => {
  syncMinThresholdForm();
});

stockUpdateFormEl.addEventListener("submit", (e) => {
  e.preventDefault();
  if (!currentUser) return;

  const branchName = getStockActiveBranch();
  const itemId = stockItemSelectEl.value;
  const action = stockActionSelectEl.value;
  const rawQty = Number(stockQtyInputEl.value);
  if (Number.isNaN(rawQty) || rawQty <= 0) {
    showStockFeedback("Masukkan jumlah yang lebih besar dari 0.", false);
    return;
  }

  const catalogItem = stockCatalog.find((i) => i.id === itemId);
  if (!catalogItem) return;

  const qtyInput = catalogItem.unit === "kWh" ? roundQty(rawQty) : Math.max(1, Math.floor(rawQty));
  const noteText = stockNoteInputEl.value.trim();

  if (!branchStock[branchName]) {
    branchStock[branchName] = {};
  }

  const beforeQty = roundQty(branchStock[branchName][itemId] ?? 0);
  let afterQty = beforeQty;
  let actionLabel = "Tambah Stok";
  let deltaLabel = `+${formatQty(qtyInput, catalogItem.unit)}`;
  let elecUsageKwh = 0;

  if (action === "ADD") {
    afterQty = roundQty(beforeQty + qtyInput);
    actionLabel = "Tambah Stok";
    deltaLabel = `+${formatQty(qtyInput, catalogItem.unit)}`;
  } else if (action === "USE") {
    const used = Math.min(beforeQty, qtyInput);
    afterQty = roundQty(Math.max(0, beforeQty - qtyInput));
    actionLabel = "Pakai / Kurangi";
    deltaLabel = `-${formatQty(used, catalogItem.unit)}`;
    if (catalogItem.id === "token-listrik") {
      elecUsageKwh = used;
    }
  } else if (action === "SET") {
    afterQty = roundQty(Math.max(0, qtyInput));
    actionLabel = "Set Stok";
    deltaLabel = `= ${formatQty(afterQty, catalogItem.unit)}`;
    if (catalogItem.id === "token-listrik" && afterQty < beforeQty) {
      elecUsageKwh = roundQty(beforeQty - afterQty);
    }
  }

  branchStock[branchName][itemId] = afterQty;
  recordStockLog(
    branchName,
    catalogItem,
    actionLabel,
    deltaLabel,
    beforeQty,
    afterQty,
    noteText,
    elecUsageKwh
  );

  stockQtyInputEl.value = "1";
  stockNoteInputEl.value = "";
  renderStockView();
  renderPosProducts();
  showStockFeedback(
    `Stok ${catalogItem.name} di ${branchName}: ${formatQty(beforeQty, catalogItem.unit)} → ${formatQty(afterQty, catalogItem.unit)}.`,
    true
  );
});

addProductFormEl.addEventListener("submit", (e) => {
  e.preventDefault();
  if (!currentUser) return;

  const name = newProductNameEl.value.trim();
  const price = Math.max(500, Number(newProductPriceEl.value || 0));
  const unit = newProductUnitEl.value.trim() || "pcs";
  const initialQty = Math.max(0, roundQty(newProductInitialQtyEl.value || 0));
  const minAlert = Math.max(0, roundQty(newProductMinAlertEl.value ?? 3));
  const note = newProductNoteEl.value.trim() || "Produk retail di kasir";

  if (!name) {
    showStockFeedback("Nama produk wajib diisi.", false);
    return;
  }

  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const uniqueId = `${slug || "produk"}-${Date.now().toString().slice(-4)}`;

  const newItem = {
    id: uniqueId,
    name,
    unit,
    sellPrice: price,
    forSale: true,
    isHighlight: false,
    defaultQty: initialQty,
    minAlert,
    note
  };

  stockCatalog.push(newItem);

  BRANCHES.forEach((b) => {
    if (!branchStock[b]) branchStock[b] = {};
    if (!minThresholds[b]) minThresholds[b] = {};
    branchStock[b][uniqueId] = initialQty;
    minThresholds[b][uniqueId] = minAlert;
  });

  const activeBranch = getStockActiveBranch();
  recordStockLog(
    activeBranch,
    newItem,
    "Produk Baru",
    `+${formatQty(initialQty, unit)}`,
    0,
    initialQty,
    `Tambah produk baru (${formatRp(price)})`
  );

  addProductFormEl.reset();
  newProductUnitEl.value = "pcs";
  newProductInitialQtyEl.value = "10";
  newProductMinAlertEl.value = "3";

  populateStockSelects();
  renderStockView();
  renderPosProducts();
  showStockFeedback(
    `Produk "${name}" (${formatRp(price)}) berhasil ditambahkan ke stok & katalog kasir.`,
    true
  );
});

minThresholdFormEl.addEventListener("submit", (e) => {
  e.preventDefault();
  if (!currentUser) return;

  const branchName = getStockActiveBranch();
  const itemId = minTargetItemEl.value;
  const catalogItem = stockCatalog.find((i) => i.id === itemId);
  if (!catalogItem) return;

  const rawMin = Number(minValueInputEl.value);
  if (Number.isNaN(rawMin) || rawMin < 0) {
    showStockFeedback("Batas stok minimum tidak boleh negatif.", false);
    return;
  }

  const nextMin = catalogItem.unit === "kWh" ? roundQty(rawMin) : Math.floor(rawMin);
  if (!minThresholds[branchName]) minThresholds[branchName] = {};
  minThresholds[branchName][itemId] = nextMin;
  saveStockState();

  renderStockView();
  showStockFeedback(
    `Batas minimum ${catalogItem.name} di ${branchName} diatur ke ${formatQty(nextMin, catalogItem.unit)}.`,
    true
  );
});

stockBranchSelectEl.addEventListener("change", () => {
  stockFeedbackEl.hidden = true;
  renderStockView();
});

function applyCatalogTab() {
  const isServices = activeCatalogTab === "services";
  tabServicesBtnEl.classList.toggle("is-active", isServices);
  tabProductsBtnEl.classList.toggle("is-active", !isServices);
  serviceListEl.hidden = !isServices;
  posProductListEl.hidden = isServices;
  if (!isServices) {
    renderPosProducts();
  }
}

tabServicesBtnEl.addEventListener("click", () => {
  activeCatalogTab = "services";
  applyCatalogTab();
});

tabProductsBtnEl.addEventListener("click", () => {
  activeCatalogTab = "products";
  applyCatalogTab();
});

function addToCart(item) {
  const existing = cart.find((c) => c.id === item.id);
  if (item.isProduct && item.stockId) {
    const branchName = getActiveTransactionBranch();
    const availableStock = Number(branchStock?.[branchName]?.[item.stockId] ?? 0);
    const currentInCart = existing ? existing.qty : 0;
    if (currentInCart + 1 > availableStock) {
      return;
    }
  }

  if (existing) {
    existing.qty += 1;
  } else {
    cart.push({
      id: item.id,
      stockId: item.stockId || null,
      name: item.name,
      price: item.price,
      qty: 1,
      isProduct: Boolean(item.isProduct)
    });
  }

  renderServices();
  renderPosProducts();
  renderCart();
}

function removeFromCart(itemId) {
  cart = cart.filter((c) => c.id !== itemId);
  renderServices();
  renderPosProducts();
  renderCart();
}

function getCartTotal() {
  return cart.reduce((sum, item) => sum + item.price * item.qty, 0);
}

function syncPaymentUI() {
  const isCash = paymentMethodSelectEl.value === "Tunai";
  cashInputWrapperEl.hidden = !isCash;
  if (!isCash) {
    cashInputEl.value = "";
  }
  renderChange();
}

function renderChange() {
  const total = getCartTotal();
  if (paymentMethodSelectEl.value !== "Tunai") {
    changeOutputEl.textContent = formatRp(0);
    return;
  }
  const cash = Number(cashInputEl.value || 0);
  const diff = Math.max(0, cash - total);
  changeOutputEl.textContent = formatRp(diff);
}

function renderCart() {
  cartItemsEl.innerHTML = "";
  if (cart.length === 0) {
    cartItemsEl.innerHTML = `<li class="empty-summary">Belum ada item dipilih.</li>`;
  } else {
    cart.forEach((item) => {
      const li = document.createElement("li");
      li.innerHTML = `
        <span>${escapeHtml(item.name)} x${item.qty} — <strong>${formatRp(item.price * item.qty)}</strong></span>
        <button type="button" class="cart-item-remove" data-remove-id="${escapeHtml(String(item.id))}">Hapus</button>
      `;
      li.querySelector("[data-remove-id]").addEventListener("click", () => {
        removeFromCart(item.id);
      });
      cartItemsEl.appendChild(li);
    });
  }

  const total = getCartTotal();
  cartTotalEl.textContent = formatRp(total);
  renderChange();
}

paymentMethodSelectEl.addEventListener("change", syncPaymentUI);
cashInputEl.addEventListener("input", renderChange);

clearBtnEl.addEventListener("click", () => {
  cart = [];
  cashInputEl.value = "";
  renderServices();
  renderPosProducts();
  renderCart();
});

function buildReceiptHtml(trx) {
  const itemsHtml = (trx.items || [])
    .map(
      (i) => `
      <div class="receipt-line">
        <span>${escapeHtml(i.name)} x${i.qty}</span>
        <span>${formatRp(i.price * i.qty)}</span>
      </div>
    `
    )
    .join("");

  return `
    <div class="receipt-center">
      <p class="receipt-title">BETAPANE BARBERSHOP</p>
      <div>${escapeHtml(trx.branch)}</div>
      <div>${escapeHtml(trx.date)} ${escapeHtml(trx.time)}</div>
    </div>
    <div class="receipt-divider"></div>
    <div>Capster: ${escapeHtml(trx.barber)}</div>
    <div>Bayar: ${escapeHtml(trx.paymentMethod)}</div>
    <div class="receipt-divider"></div>
    ${itemsHtml}
    <div class="receipt-divider"></div>
    <div class="receipt-line receipt-total">
      <span>TOTAL</span>
      <span>${formatRp(trx.total)}</span>
    </div>
    <div class="receipt-line">
      <span>Tunai</span>
      <span>${formatRp(trx.cashReceived)}</span>
    </div>
    <div class="receipt-line">
      <span>Kembali</span>
      <span>${formatRp(trx.change)}</span>
    </div>
    <div class="receipt-divider"></div>
    <div class="receipt-center">Terima kasih telah berkunjung!</div>
  `;
}

function printTransactionReceipt(trx) {
  receiptPrintAreaEl.innerHTML = buildReceiptHtml(trx);
  receiptPrintAreaEl.setAttribute("aria-hidden", "false");
  window.print();
  receiptPrintAreaEl.setAttribute("aria-hidden", "true");
}

async function postToGas(payload) {
  const res = await fetch(GOOGLE_SCRIPT_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload)
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return res.json();
}

async function sendTransactionToCloud(trx) {
  if (!isCloudConfigured()) {
    setSyncStatus("Mode Lokal", "warn");
    return;
  }

  setSyncStatus("Menyimpan ke cloud...", "warn");
  try {
    await fetch(GOOGLE_SCRIPT_URL, {
      method: "POST",
      mode: "no-cors",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action: "addTransaction", transaction: trx })
    });
    setSyncStatus("Tersinkron Cloud", "ok");
  } catch (err) {
    console.warn("Gagal kirim ke Google Script:", err);
    setSyncStatus("Simpan Lokal (Offline)", "warn");
  }
}

async function fetchCloudTransactions() {
  if (!isCloudConfigured()) {
    setSyncStatus("Penyimpanan Lokal", "normal");
    return;
  }

  setSyncStatus("Sinkronisasi...", "warn");
  try {
    const res = await fetch(`${GOOGLE_SCRIPT_URL}?action=getTransactions`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (Array.isArray(data.transactions)) {
      const mergedMap = new Map();
      [...data.transactions, ...transactions].forEach((t) => {
        if (t && t.id) mergedMap.set(String(t.id), t);
      });
      transactions = Array.from(mergedMap.values()).sort(
        (a, b) => Number(b.id || 0) - Number(a.id || 0)
      );
      localStorage.setItem("pos_transactions", JSON.stringify(transactions));
      populateAllCapsterFilters();
      renderHistory();
      renderReport();
      renderAnalytics();
    }
    setSyncStatus("Cloud Terhubung", "ok");
  } catch (err) {
    console.warn("Sinkronisasi cloud gagal:", err);
    setSyncStatus("Mode Lokal", "warn");
  }
}

checkoutBtnEl.addEventListener("click", async () => {
  if (!currentUser) return;
  if (cart.length === 0) {
    alert("Pilih minimal satu layanan atau produk terlebih dahulu.");
    return;
  }

  const total = getCartTotal();
  const paymentMethod = paymentMethodSelectEl.value;
  const cashReceived = paymentMethod === "Tunai" ? Number(cashInputEl.value || 0) : total;

  if (paymentMethod === "Tunai" && cashReceived < total) {
    alert("Uang diterima kurang dari total transaksi.");
    return;
  }

  const change = paymentMethod === "Tunai" ? Math.max(0, cashReceived - total) : 0;
  const branchName = getActiveTransactionBranch();
  const barberName = barberSelectEl.value || (BARBERS_BY_BRANCH[branchName]?.[0] ?? "Barber");
  const now = new Date();

  cart.forEach((item) => {
    if (item.isProduct && item.stockId) {
      const prodObj = stockCatalog.find((s) => s.id === item.stockId);
      if (prodObj) {
        const beforeQty = roundQty(branchStock?.[branchName]?.[item.stockId] ?? 0);
        const afterQty = roundQty(Math.max(0, beforeQty - item.qty));
        branchStock[branchName][item.stockId] = afterQty;
        recordStockLog(
          branchName,
          prodObj,
          "Terjual POS",
          `-${formatQty(item.qty, prodObj.unit)}`,
          beforeQty,
          afterQty,
          `Transaksi ${barberName}`
        );
      }
    }
  });

  const trx = {
    id: Date.now(),
    isoDate: getTodayIsoDate(),
    date: now.toLocaleDateString("id-ID"),
    time: now.toLocaleTimeString("id-ID"),
    hour: now.getHours(),
    branch: branchName,
    barber: barberName,
    paymentMethod,
    items: cart.map((c) => ({ ...c })),
    total,
    cashReceived,
    change
  };

  transactions.unshift(trx);
  localStorage.setItem("pos_transactions", JSON.stringify(transactions));

  cart = [];
  cashInputEl.value = "";
  populateAllCapsterFilters();
  renderServices();
  renderPosProducts();
  renderCart();
  renderStockView();
  renderHistory();
  renderReport();
  renderAnalytics();

  await sendTransactionToCloud(trx);
  printTransactionReceipt(trx);
});

function getFilteredHistoryTransactions() {
  if (!currentUser) return [];
  const mode = historyDateModeEl.value;
  const todayIso = getTodayIsoDate();
  const customIso = historyCustomDateEl.value || todayIso;

  return transactions.filter((trx) => {
    const trxBranch = trx.branch || "Betapane Waiheru";
    if (currentUser.role === "branch" && trxBranch !== currentUser.branchName) {
      return false;
    }
    if (
      currentUser.role === "owner" &&
      historyBranchFilterEl.value !== "ALL" &&
      trxBranch !== historyBranchFilterEl.value
    ) {
      return false;
    }

    const trxIso = trx.isoDate || normalizeDateKey(trx.date);
    if (mode === "TODAY" && trxIso !== todayIso) return false;
    if (mode === "CUSTOM" && trxIso !== customIso) return false;
    return true;
  });
}

function getPeriodLabelText() {
  const mode = historyDateModeEl.value;
  const todayIso = getTodayIsoDate();
  if (mode === "TODAY") return `Hari Ini (${formatIsoToIdDate(todayIso)})`;
  if (mode === "CUSTOM") return `Tanggal ${formatIsoToIdDate(historyCustomDateEl.value || todayIso)}`;
  return "Semua Tanggal";
}

function renderBarberSummary(list) {
  const periodText = getPeriodLabelText();
  barberSummaryTitleEl.textContent = `Ringkasan per Barber — ${periodText}`;

  const map = new Map();
  list.forEach((trx) => {
    const name = trx.barber || "Tanpa Barber";
    if (!map.has(name)) {
      map.set(name, { name, count: 0, revenue: 0 });
    }
    const entry = map.get(name);
    entry.count += 1;
    entry.revenue += Number(trx.total || 0);
  });

  const entries = Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
  if (entries.length === 0) {
    barberSummaryGridEl.innerHTML = `<p class="empty-summary">Belum ada transaksi pada periode ini.</p>`;
    return;
  }

  barberSummaryGridEl.innerHTML = entries
    .map(
      (b) => `
      <div class="barber-card">
        <div class="barber-card-name">${escapeHtml(b.name)}</div>
        <div class="barber-card-count">${b.count} transaksi</div>
        <div class="barber-card-revenue">${formatRp(b.revenue)}</div>
      </div>
    `
    )
    .join("");
}

function renderHistory() {
  if (!currentUser) return;
  const periodText = getPeriodLabelText();
  sidebarPeriodTextEl.textContent = periodText;
  historyPeriodLabelEl.textContent = `Total Pendapatan (${periodText}):`;

  const filtered = getFilteredHistoryTransactions();
  const totalRev = filtered.reduce((sum, t) => sum + Number(t.total || 0), 0);
  historyTotalAmountEl.textContent = formatRp(totalRev);

  renderBarberSummary(filtered);

  if (filtered.length === 0) {
    historyListEl.innerHTML = `
      <table class="trx-table">
        <thead>
          <tr>
            <th>Waktu</th>
            <th>Cabang</th>
            <th>Barber</th>
            <th>Item</th>
            <th>Metode</th>
            <th>Total</th>
            <th>Struk</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td colspan="7" class="trx-empty-cell">Belum ada transaksi pada filter yang dipilih.</td>
          </tr>
        </tbody>
      </table>
    `;
    return;
  }

  const rowsHtml = filtered
    .map((trx) => {
      const itemsText = (trx.items || []).map((i) => `${i.name} x${i.qty}`).join(", ");
      return `
        <tr>
          <td>${escapeHtml(`${trx.date || ""} ${trx.time || ""}`)}</td>
          <td><span class="branch-tag">${escapeHtml(trx.branch || "-")}</span></td>
          <td>${escapeHtml(trx.barber || "-")}</td>
          <td>${escapeHtml(itemsText || "-")}</td>
          <td><span class="method-tag">${escapeHtml(trx.paymentMethod || "Tunai")}</span></td>
          <td><strong>${formatRp(trx.total)}</strong></td>
          <td><button type="button" class="btn-print" data-print-id="${escapeHtml(String(trx.id))}">Cetak</button></td>
        </tr>
      `;
    })
    .join("");

  historyListEl.innerHTML = `
    <table class="trx-table">
      <thead>
        <tr>
          <th>Waktu</th>
          <th>Cabang</th>
          <th>Barber</th>
          <th>Item</th>
          <th>Metode</th>
          <th>Total</th>
          <th>Struk</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>
  `;

  historyListEl.querySelectorAll("[data-print-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const found = transactions.find((t) => String(t.id) === btn.dataset.printId);
      if (found) printTransactionReceipt(found);
    });
  });
}

function filterTransactionsAdvanced({ month, startDate, endDate, capster, branch }) {
  if (!currentUser) return [];
  return transactions.filter((trx) => {
    const trxBranch = trx.branch || "Betapane Waiheru";
    if (currentUser.role === "branch" && trxBranch !== currentUser.branchName) {
      return false;
    }
    if (currentUser.role === "owner" && branch && branch !== "ALL" && trxBranch !== branch) {
      return false;
    }

    const trxIso = trx.isoDate || normalizeDateKey(trx.date);
    if (month && month !== "ALL") {
      const trxMonth = trxIso && trxIso.length >= 7 ? trxIso.slice(5, 7) : "";
      if (trxMonth !== month) return false;
    }
    if (startDate && trxIso && trxIso < startDate) return false;
    if (endDate && trxIso && trxIso > endDate) return false;
    if (capster && capster !== "ALL" && (trx.barber || "") !== capster) return false;
    return true;
  });
}

function renderReport() {
  if (!currentUser) return;
  const list = filterTransactionsAdvanced({
    month: reportMonthFilterEl.value,
    startDate: reportStartDateEl.value,
    endDate: reportEndDateEl.value,
    capster: reportCapsterFilterEl.value,
    branch: reportBranchFilterEl.value
  });

  const totalRev = list.reduce((sum, t) => sum + Number(t.total || 0), 0);
  kpiTotalRevenueEl.textContent = formatRp(totalRev);
  kpiTotalCustomersEl.textContent = `${list.length} Pelanggan`;
  kpiRevenueNoteEl.textContent = `${list.length} transaksi tercatat`;
  kpiCustomersNoteEl.textContent =
    currentUser.role === "owner"
      ? "Sesuai filter cabang & tanggal"
      : `Cabang ${currentUser.branchName}`;

  const byDate = new Map();
  list.forEach((trx) => {
    const key = trx.isoDate || normalizeDateKey(trx.date) || "Tanpa Tanggal";
    if (!byDate.has(key)) {
      byDate.set(key, { dateKey: key, revenue: 0, customers: 0 });
    }
    const row = byDate.get(key);
    row.revenue += Number(trx.total || 0);
    row.customers += 1;
  });

  const chartRows = Array.from(byDate.values()).sort((a, b) =>
    a.dateKey.localeCompare(b.dateKey)
  );
  if (chartRows.length === 0) {
    reportChartContainerEl.innerHTML = `<p class="empty-summary">Belum ada data grafik untuk filter ini.</p>`;
  } else {
    const maxRev = Math.max(1, ...chartRows.map((r) => r.revenue));
    const maxCust = Math.max(1, ...chartRows.map((r) => r.customers));
    reportChartContainerEl.innerHTML = chartRows
      .map((r) => {
        const hRev = Math.max(6, Math.round((r.revenue / maxRev) * 115));
        const hCust = Math.max(6, Math.round((r.customers / maxCust) * 115));
        return `
          <div class="chart-col">
            <div class="chart-metrics">
              <span class="chart-rev-text">${formatRp(r.revenue)}</span>
              <span class="chart-cust-text">${r.customers} plg</span>
            </div>
            <div class="chart-bars-pair">
              <div class="bar-omset" style="height: ${hRev}px;"></div>
              <div class="bar-pelanggan" style="height: ${hCust}px;"></div>
            </div>
            <span class="chart-date-label">${escapeHtml(formatIsoToIdDate(r.dateKey))}</span>
          </div>
        `;
      })
      .join("");
  }

  reportHistoryCountEl.textContent = `${list.length} transaksi`;
  if (list.length === 0) {
    reportHistoryListEl.innerHTML = `<p class="empty-summary" style="padding:14px;">Tidak ada transaksi yang cocok dengan filter.</p>`;
    return;
  }

  reportHistoryListEl.innerHTML = `
    <table class="trx-table">
      <thead>
        <tr>
          <th>Tanggal</th>
          <th>Cabang</th>
          <th>Capster</th>
          <th>Item</th>
          <th>Metode</th>
          <th>Total</th>
        </tr>
      </thead>
      <tbody>
        ${list
          .map((trx) => {
            const itemsText = (trx.items || []).map((i) => `${i.name} x${i.qty}`).join(", ");
            return `
              <tr>
                <td>${escapeHtml(`${trx.date || ""} ${trx.time || ""}`)}</td>
                <td><span class="branch-tag">${escapeHtml(trx.branch || "-")}</span></td>
                <td>${escapeHtml(trx.barber || "-")}</td>
                <td>${escapeHtml(itemsText || "-")}</td>
                <td><span class="method-tag">${escapeHtml(trx.paymentMethod || "Tunai")}</span></td>
                <td><strong>${formatRp(trx.total)}</strong></td>
              </tr>
            `;
          })
          .join("")}
      </tbody>
    </table>
  `;
}

function renderPatternBars(containerEl, itemsArray, isDarkFill = false) {
  if (!containerEl) return;
  if (!itemsArray.length) {
    containerEl.innerHTML = `<p class="empty-summary">Belum ada data pada filter ini.</p>`;
    return;
  }
  const maxVal = Math.max(1, ...itemsArray.map((i) => i.count));
  const fillClass = isDarkFill ? "pattern-fill pattern-fill-dark" : "pattern-fill";
  containerEl.innerHTML = itemsArray
    .map((item) => {
      const pct = Math.max(4, Math.round((item.count / maxVal) * 100));
      return `
        <div class="pattern-row">
          <div class="pattern-meta">
            <span>${escapeHtml(item.label)}</span>
            <strong>${item.count}</strong>
          </div>
          <div class="pattern-track">
            <div class="${fillClass}" style="width: ${pct}%;"></div>
          </div>
        </div>
      `;
    })
    .join("");
}

function renderAnalytics() {
  if (!currentUser || currentUser.role !== "owner") return;

  const list = filterTransactionsAdvanced({
    month: analyticsMonthFilterEl.value,
    startDate: analyticsStartDateEl.value,
    endDate: analyticsEndDateEl.value,
    capster: analyticsCapsterFilterEl.value,
    branch: analyticsBranchFilterEl.value
  });

  const totalRev = list.reduce((sum, t) => sum + Number(t.total || 0), 0);
  const customersCount = list.length;
  const bladesUsed = Math.ceil(customersCount / 2);

  analyticsKpiRevenueEl.textContent = formatRp(totalRev);
  analyticsKpiRevenueSubEl.textContent = `${customersCount} transaksi`;
  analyticsKpiCustomersEl.textContent = `${customersCount} Pelanggan`;
  analyticsKpiCustomersSubEl.textContent = "Akumulasi sesuai filter";
  analyticsKpiBladesEl.textContent = `${bladesUsed} Silet`;
  analyticsKpiBladesSubEl.textContent = "Aturan: 1 silet = 2 pelanggan";

  const dayOrder = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];
  const dayCounts = new Map(dayOrder.map((d) => [d, 0]));
  const timeCounts = new Map();
  const serviceCounts = new Map();

  list.forEach((trx) => {
    const trxIso = trx.isoDate || normalizeDateKey(trx.date);
    const dayName = getDayNameFromIso(trxIso);
    if (dayName && dayCounts.has(dayName)) {
      dayCounts.set(dayName, dayCounts.get(dayName) + 1);
    }

    const hour = typeof trx.hour === "number" ? trx.hour : parseHourFromTime(trx.time);
    const slot = getTimeSlotLabel(hour);
    timeCounts.set(slot, (timeCounts.get(slot) || 0) + 1);

    (trx.items || []).forEach((item) => {
      if (!item.isProduct) {
        serviceCounts.set(item.name, (serviceCounts.get(item.name) || 0) + Number(item.qty || 1));
      }
    });
  });

  renderPatternBars(
    patternDayListEl,
    dayOrder.map((d) => ({ label: d, count: dayCounts.get(d) || 0 })),
    false
  );

  renderPatternBars(
    patternTimeListEl,
    Array.from(timeCounts.entries())
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count),
    true
  );

  renderPatternBars(
    topServicesListEl,
    Array.from(serviceCounts.entries())
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count),
    false
  );

  const visibleLogins = loginLogs.slice(0, 8);
  if (visibleLogins.length === 0) {
    loginPatternListEl.innerHTML = `<p class="empty-summary">Belum ada riwayat login tercatat.</p>`;
  } else {
    loginPatternListEl.innerHTML = visibleLogins
      .map(
        (lg) => `
        <div class="login-log-item">
          <div>
            <strong>${escapeHtml(lg.label || lg.userKey)}</strong>
            <span class="branch-tag">${escapeHtml(lg.branch || "-")}</span>
          </div>
          <span>${escapeHtml(`${lg.date || ""} ${lg.time || ""}`)}</span>
        </div>
      `
      )
      .join("");
  }
}

changePinFormEl?.addEventListener("submit", async (e) => {
  e.preventDefault();

  if (!currentUser || currentUser.role !== "owner") {
    showPinManageFeedback("Akses ditolak: hanya Owner yang dapat mengubah PIN.", false);
    return;
  }

  const targetKey = String(pinTargetAccountEl?.value || "").trim();
  const ownerCurrentPin = String(pinOwnerCurrentEl?.value || "").trim();
  const newPin = String(pinNewValueEl?.value || "").trim();
  const confirmPin = String(pinConfirmValueEl?.value || "").trim();

  if (!ACCOUNTS[targetKey]) {
    showPinManageFeedback("Akun target tidak valid.", false);
    return;
  }

  if (!/^\d{4,6}$/.test(ownerCurrentPin)) {
    showPinManageFeedback("Masukkan PIN Owner saat ini (4–6 digit angka).", false);
    pinOwnerCurrentEl?.focus();
    return;
  }

  if (!/^\d{4,6}$/.test(newPin)) {
    showPinManageFeedback("PIN baru harus 4 sampai 6 digit angka.", false);
    pinNewValueEl?.focus();
    return;
  }

  if (newPin !== confirmPin) {
    showPinManageFeedback("Konfirmasi PIN baru tidak cocok.", false);
    pinConfirmValueEl?.focus();
    return;
  }

  if (ownerCurrentPin !== String(ACCOUNTS.owner.pin)) {
    showPinManageFeedback("PIN Owner saat ini tidak cocok.", false);
    pinOwnerCurrentEl?.select();
    return;
  }

  saveAccountPin(targetKey, newPin);

  if (isCloudConfigured()) {
    try {
      setSyncStatus("Menyimpan PIN ke cloud...", "warn");
      const cloudRes = await postToGas({
        action: "updatePin",
        ownerAccountKey: currentUser.key,
        ownerCurrentPin,
        targetAccountKey: targetKey,
        newPin
      });

      if (!cloudRes || !cloudRes.ok) {
        setSyncStatus("Cloud Terhubung", "ok");
        showPinManageFeedback(
          cloudRes?.message || "PIN tersimpan lokal, tetapi gagal sinkron ke Google Sheet.",
          false
        );
        return;
      }

      setSyncStatus("Cloud Terhubung", "ok");
    } catch (err) {
      console.warn("Gagal sinkron PIN ke cloud:", err);
      setSyncStatus("Mode Lokal", "warn");
      showPinManageFeedback(
        "PIN tersimpan di perangkat ini, namun sinkronisasi ke Google Sheet gagal.",
        false
      );
      return;
    }
  }

  changePinFormEl.reset();
  showPinManageFeedback(
    `PIN untuk ${ACCOUNTS[targetKey].label} berhasil diperbarui dan disinkronkan.`,
    true
  );
});

function syncDateFilterUI() {
  const mode = historyDateModeEl.value;
  customDateWrapperEl.hidden = mode !== "CUSTOM";
  if (mode === "CUSTOM" && !historyCustomDateEl.value) {
    historyCustomDateEl.value = getTodayIsoDate();
  }
}

function applyMenuView(viewName) {
  const isOwner = currentUser && currentUser.role === "owner";
  const isOwnerOnlyView = viewName === "analytics";
  const safeView = isOwnerOnlyView && !isOwner ? "pos" : viewName;
  activeMenuView = safeView;

  menuButtons.forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.view === safeView);
  });

  viewPosEl.hidden = safeView !== "pos";
  viewStockEl.hidden = safeView !== "stock";
  viewReportEl.hidden = safeView !== "report";
  viewAnalyticsEl.hidden = safeView !== "analytics";
  viewBarberEl.hidden = safeView !== "barber";
  viewHistoryEl.hidden = safeView !== "history";

  const usesSharedFilter = safeView === "barber" || safeView === "history";
  sharedFilterBarEl.hidden = !usesSharedFilter;

  if (safeView === "stock") {
    renderStockView();
  } else if (safeView === "report") {
    renderReport();
  } else if (safeView === "analytics" && isOwner) {
    renderAnalytics();
  }
}

menuButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    applyMenuView(btn.dataset.view);
    renderHistory();
  });
});

function populateBarberOptions(branchName) {
  const barberList = BARBERS_BY_BRANCH[branchName] || [];
  barberSelectEl.innerHTML = "";

  barberList.forEach((barberName) => {
    const option = document.createElement("option");
    option.value = barberName;
    option.textContent = barberName;
    barberSelectEl.appendChild(option);
  });
}

function populateCapsterSelect(selectEl, branchFilterValue) {
  if (!currentUser || !selectEl) return;
  const prevVal = selectEl.value || "ALL";
  const capsterSet = new Set();

  if (currentUser.role === "branch") {
    (BARBERS_BY_BRANCH[currentUser.branchName] || []).forEach((b) => capsterSet.add(b));
    transactions
      .filter((t) => t.branch === currentUser.branchName)
      .forEach((t) => {
        if (t.barber) capsterSet.add(t.barber);
      });
  } else if (!branchFilterValue || branchFilterValue === "ALL") {
    Object.values(BARBERS_BY_BRANCH).forEach((list) =>
      list.forEach((b) => capsterSet.add(b))
    );
    transactions.forEach((t) => {
      if (t.barber) capsterSet.add(t.barber);
    });
  } else {
    (BARBERS_BY_BRANCH[branchFilterValue] || []).forEach((b) => capsterSet.add(b));
    transactions
      .filter((t) => t.branch === branchFilterValue)
      .forEach((t) => {
        if (t.barber) capsterSet.add(t.barber);
      });
  }

  const sorted = Array.from(capsterSet).sort((a, b) => a.localeCompare(b, "id"));
  selectEl.innerHTML =
    `<option value="ALL">Semua Capster</option>` +
    sorted
      .map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`)
      .join("");

  selectEl.value = sorted.includes(prevVal) ? prevVal : "ALL";
}

function populateAllCapsterFilters() {
  populateCapsterSelect(reportCapsterFilterEl, reportBranchFilterEl.value);
  populateCapsterSelect(analyticsCapsterFilterEl, analyticsBranchFilterEl.value);
}

function renderServices() {
  serviceListEl.innerHTML = "";
  services.forEach((srv) => {
    const isSelected = cart.some((item) => item.id === srv.id);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `service-card${isSelected ? " is-selected" : ""}`;
    btn.innerHTML = `
      <span class="service-name">${escapeHtml(srv.name)}</span>
      <span class="service-price">${formatRp(srv.price)}</span>
    `;
    btn.onclick = () => addToCart(srv);
    serviceListEl.appendChild(btn);
  });
}

function renderPosProducts() {
  const branchName = getActiveTransactionBranch();
  const stockMap = branchStock[branchName] || {};
  const saleProducts = stockCatalog.filter((item) => item.forSale);

  posProductListEl.innerHTML = "";
  saleProducts.forEach((prod) => {
    const prodId = `prod-${prod.id}`;
    const availableStock = roundQty(stockMap[prod.id] ?? 0);
    const inCartQty = cart
      .filter((c) => c.id === prodId)
      .reduce((sum, c) => sum + c.qty, 0);
    const remainingStock = Math.max(0, roundQty(availableStock - inCartQty));
    const isSelected = inCartQty > 0;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.disabled = remainingStock <= 0;
    btn.className = `service-card${isSelected ? " is-selected" : ""}`;
    btn.innerHTML = `
      <span class="service-name">${escapeHtml(prod.name)}</span>
      <span class="service-price">${formatRp(prod.sellPrice)}</span>
      <span class="service-stock-meta">Stok: ${escapeHtml(formatQty(remainingStock, prod.unit))}</span>
    `;
    btn.onclick = () => {
      addToCart({
        id: prodId,
        stockId: prod.id,
        name: prod.name,
        price: prod.sellPrice,
        isProduct: true
      });
    };
    posProductListEl.appendChild(btn);
  });
}

function updateAuthUI() {
  loadAccountPins();
  stockCatalog = loadStockCatalog();
  minThresholds = loadMinThresholds(stockCatalog);
  branchStock = loadStockData(stockCatalog);

  if (!currentUser) {
    loginScreenEl.hidden = false;
    posAppEl.hidden = true;
    loginErrorEl.hidden = true;
    return;
  }

  loginScreenEl.hidden = true;
  posAppEl.hidden = false;

  const isOwner = currentUser.role === "owner";
  const accountCfg = ACCOUNTS[currentUser.key] || {};
  const roleText = accountCfg.roleLabel || (isOwner ? "Owner / Admin" : "Kasir Cabang");

  ownerOnlyMenuEls.forEach((el) => {
    el.hidden = !isOwner;
  });

  activeRoleBadgeEl.textContent = isOwner ? "OWNER / ADMIN" : "KASIR CABANG";
  activeBranchLabelEl.textContent = currentUser.label;

  if (sidebarUserLabelEl) {
    sidebarUserLabelEl.textContent = currentUser.label;
  }
  if (sidebarRoleLabelEl) {
    sidebarRoleLabelEl.textContent = `Role: ${roleText}`;
  }

  ownerBranchWrapperEl.hidden = !isOwner;
  stockOwnerBranchWrapperEl.hidden = !isOwner;
  ownerFilterWrapperEl.hidden = !isOwner;
  reportOwnerBranchWrapperEl.hidden = !isOwner;

  if (!isOwner) {
    stockBranchSelectEl.value = currentUser.branchName;
  }

  reportScopeSubtitleEl.textContent = isOwner
    ? "Pantauan seluruh cabang atau filter cabang tertentu."
    : `Khusus data cabang ${currentUser.branchName}.`;

  historyTitleEl.textContent = isOwner
    ? "Riwayat Transaksi (Semua / Filter Cabang)"
    : `Riwayat Transaksi — ${currentUser.branchName}`;

  populateStockSelects();
  applySideMenuState();
  applyCatalogTab();
  syncPaymentUI();
  syncDateFilterUI();
  populateBarberOptions(getActiveTransactionBranch());
  populateAllCapsterFilters();
  applyMenuView(activeMenuView);
  renderServices();
  renderPosProducts();
  renderCart();
  renderStockView();
  renderHistory();
  renderReport();
  if (isOwner) renderAnalytics();
  fetchCloudTransactions();
}

loginFormEl.addEventListener("submit", async (e) => {
  e.preventDefault();
  loginErrorEl.hidden = true;

  const userKey = String(loginUserEl.value || "").trim();
  const enteredPin = String(loginPinEl?.value || "").trim();
  const account = ACCOUNTS[userKey];

  if (!account) {
    showLoginError("Pilihan cabang/akun tidak valid.");
    return;
  }

  if (!/^\d{4,6}$/.test(enteredPin)) {
    showLoginError("PIN harus berupa 4 sampai 6 digit angka.");
    loginPinEl?.focus();
    return;
  }

  let verifiedAccount = null;

  if (isCloudConfigured()) {
    try {
      setSyncStatus("Memverifikasi PIN...", "warn");
      const result = await postToGas({
        action: "verifyPin",
        accountKey: userKey,
        pin: enteredPin
      });

      if (!result || !result.ok) {
        setSyncStatus("Cloud Terhubung", "ok");
        showLoginError(result?.message || "PIN akses salah.");
        loginPinEl?.select();
        return;
      }

      verifiedAccount = {
        key: userKey,
        role: result.account?.role || account.role,
        branchName: result.account?.branchName || account.branchName,
        label: result.account?.label || account.label
      };
      // Sinkronkan PIN terverifikasi ke cache lokal akun
      saveAccountPin(userKey, enteredPin);
      setSyncStatus("Cloud Terhubung", "ok");
    } catch (err) {
      console.warn("Gagal verifikasi PIN ke cloud, cek lokal:", err);
      setSyncStatus("Mode Lokal", "warn");
    }
  }

  if (!verifiedAccount) {
    if (enteredPin !== String(account.pin)) {
      showLoginError("PIN akses salah. Silakan periksa kembali.");
      loginPinEl?.select();
      return;
    }
    verifiedAccount = {
      key: userKey,
      role: account.role,
      branchName: account.branchName,
      label: account.label
    };
  }

  try {
    currentUser = verifiedAccount;

    if (loginPinEl) {
      loginPinEl.value = "";
    }

    recordUserLogin(userKey, account);
    sessionStorage.setItem("pos_current_user", JSON.stringify(currentUser));
    activeMenuView = "pos";
    activeCatalogTab = "services";
    cart = [];
    cashInputEl.value = "";
    paymentMethodSelectEl.value = "Tunai";
    updateAuthUI();
  } catch (err) {
    console.error("Error saat masuk ke POS:", err);
    showLoginError(`Gagal masuk ke POS: ${err.message}`);
  }
});

loginUserEl.addEventListener("change", () => {
  loginErrorEl.hidden = true;
  if (loginPinEl) {
    loginPinEl.value = "";
    loginPinEl.focus();
  }
});

logoutBtnEl.addEventListener("click", () => {
  currentUser = null;
  activeMenuView = "pos";
  cart = [];
  loginErrorEl.hidden = true;
  if (loginPinEl) {
    loginPinEl.value = "";
  }
  sessionStorage.removeItem("pos_current_user");
  updateAuthUI();
});

posBranchSelectEl.addEventListener("change", () => {
  cart = [];
  populateBarberOptions(getActiveTransactionBranch());
  renderServices();
  renderPosProducts();
  renderCart();
});

historyDateModeEl.addEventListener("change", () => {
  syncDateFilterUI();
  renderHistory();
});

historyCustomDateEl.addEventListener("change", () => {
  renderHistory();
});

refreshCloudBtnEl.addEventListener("click", () => {
  fetchCloudTransactions();
});

historyBranchFilterEl.addEventListener("change", () => {
  renderHistory();
});

reportMonthFilterEl.addEventListener("change", () => renderReport());
reportStartDateEl.addEventListener("change", () => renderReport());
reportEndDateEl.addEventListener("change", () => renderReport());
reportCapsterFilterEl.addEventListener("change", () => renderReport());
reportBranchFilterEl.addEventListener("change", () => {
  populateCapsterSelect(reportCapsterFilterEl, reportBranchFilterEl.value);
  renderReport();
});

resetReportFilterBtnEl.addEventListener("click", () => {
  reportMonthFilterEl.value = "ALL";
  reportStartDateEl.value = "";
  reportEndDateEl.value = "";
  reportBranchFilterEl.value = "ALL";
  populateCapsterSelect(reportCapsterFilterEl, "ALL");
  renderReport();
});

analyticsMonthFilterEl.addEventListener("change", () => renderAnalytics());
analyticsStartDateEl.addEventListener("change", () => renderAnalytics());
analyticsEndDateEl.addEventListener("change", () => renderAnalytics());
analyticsCapsterFilterEl.addEventListener("change", () => renderAnalytics());
analyticsBranchFilterEl.addEventListener("change", () => {
  populateCapsterSelect(analyticsCapsterFilterEl, analyticsBranchFilterEl.value);
  renderAnalytics();
});

resetAnalyticsFilterBtnEl.addEventListener("click", () => {
  analyticsMonthFilterEl.value = "ALL";
  analyticsStartDateEl.value = "";
  analyticsEndDateEl.value = "";
  analyticsBranchFilterEl.value = "ALL";
  populateCapsterSelect(analyticsCapsterFilterEl, "ALL");
  renderAnalytics();
});

// Inisialisasi awal
loadAccountPins();
updateAuthUI();