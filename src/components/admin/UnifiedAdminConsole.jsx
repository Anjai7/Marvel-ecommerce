import { useState, useEffect, useMemo, useRef } from "react";
import {
  LayoutDashboard,
  Users,
  Plus,
  Eye,
  Edit2,
  Trash2,
  Key,
  Filter,
  RefreshCw,
  CheckCircle,
  XCircle,
  AlertTriangle,
  AlertCircle,
  TrendingUp,
  IndianRupee,
  ShoppingBag,
  Package,
  ShieldCheck,
  Crown,
  Store,
  UserCheck,
  User as UserIcon,
  ChevronRight,
  Sparkles,
  Check,
  X,
  Menu,
  ExternalLink,
  MessageCircle,
  Copy,
  Lock,
  ArrowUpRight,
  Activity,
  Calendar,
  Layers,
  BarChart3,
  ClipboardList,
  Repeat,
  ChevronDown,
  Star,
  Wallet,
  Boxes,
  LogOut,
  Settings as SettingsIcon,
  Ticket,
  Download,
  FileSpreadsheet,
  Printer,
  ArrowUpDown,
  RotateCcw,
} from "lucide-react";
import {
  Button,
  Input,
  RequiredMark,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  useToast,
} from "../ui";
import SearchInput from "../ui/SearchInput";
import CategoryPicker from "./CategoryPicker";
import ConsolePagination from "./ConsolePagination";
import {
  apiFetchProducts,
  apiFetchOrders,
  apiFetchAllUsers,
  apiAdminCreateUser,
  apiUpdateUserDetails,
  apiUpdateUserRole,
  apiUpdateUserStatus,
  apiResetUserPassword,
  apiDeleteUser,
  apiCreateProduct,
  apiUpdateProduct,
  apiDeleteProduct,
  apiModerateProduct,
  apiUpdateOrderStatus,
  apiUploadImage,
  apiFetchProductDetails,
  apiUpdateProductStock,
  apiUpdateProductStockBulk,
} from "../../api/backendApi";
import { useAuth } from "../../context/AuthContext";
import {
  lastNDayBuckets,
  salesWindows,
  revenueGrowth,
  summarizeStatuses,
  computeRepeatCustomers,
  aggregateBestSellers,
  summarizeInventory,
  customerStats,
  flexibleOrderBuckets,
  aggregateCategoryShare,
} from "./reportUtils";
import {
  EMPTY,
  ORDER_STATUSES,
  ORDER_STATUS_LABELS,
  ROLE_LABELS,
  displayInitial,
  displayValue,
  formatAdminDate,
  isLowStock,
  LOW_STOCK_THRESHOLD,
} from "./adminConstants";
import { buildAlerts } from "./adminAlerts";
import { AdminNotifications, AdminProfileMenu } from "./AdminTopBar";
import SettingsEditor from "./SettingsEditor";
import RevenueTrendChart from "./charts/RevenueTrendChart";
import OrderStatusChart from "./charts/OrderStatusChart";
import UserRolesChart from "./charts/UserRolesChart";
import BestSellersChart from "./charts/BestSellersChart";
import OrdersPlusRevenueChart from "./charts/OrdersPlusRevenueChart";
import InventoryChart from "./charts/InventoryChart";
import CustomerRepeatChart from "./charts/CustomerRepeatChart";
import CategoryShareChart from "./charts/CategoryShareChart";
import { generateProductCode } from "../../lib/productCode";
import { exportToCsv, exportToExcel, exportToPdf } from "./reportExport";
import MenuTreeEditor from "./MenuTreeEditor";
import HeroSlidesEditor from "./HeroSlidesEditor";
import CategoriesTreeEditor from "./CategoriesTreeEditor";
import BannersEditor from "./BannersEditor";
import FooterEditor from "./FooterEditor";
import InventoryTools from "./InventoryTools";
import AuditLog from "./AuditLog";
import OpsReports from "./OpsReports";
import WhatsAppComposer from "./WhatsAppComposer";
import CouponsManager from "./CouponsManager";
import { CreateUserForm, ViewUserPanel, EditUserForm, ResetPasswordForm } from "./forms";
import AdminConfirmStrip from "./AdminConfirmStrip";
import AdminInlinePanel from "./AdminInlinePanel";
import ProductVariantsEditor from "./ProductVariantsEditor";
import { formatOptionChoices } from "../../lib/productOptions";
import { formatAmount, formatCurrency } from "../../lib/currency";
import useInactivityTimeout from "./useInactivityTimeout";

/* Sidebar icon per order stage, keyed by the `order_status` enum value. */
const ORDER_STATUS_ICONS = {
  pending: Activity,
  processing: RefreshCw,
  shipped: ArrowUpRight,
  delivered: CheckCircle,
  cancelled: XCircle,
};

const ORDER_ROW_LIMIT = 20;

/**
 * A short reference for an order: the last eight characters of its id.
 *
 * The head of a uuid is not a useful reference — ids minted in a batch share a
 * prefix, so showing the head named every one of them identically. The tail
 * carries the part that actually differs.
 */
function orderRef(order) {
  const id = String(order?.id ?? "").trim();
  if (!id) return EMPTY;
  return `#${id.slice(-8)}`;
}

/** A stored amount as rupees, or the neutral dash when the API has no amount. */
function money(value) {
  if (value === null || value === undefined || value === "") return EMPTY;
  return formatCurrency(value);
}

/* ─────────────────────────────────────────────────────────────
   Product options and variants
   ───────────────────────────────────────────────────────────── */

/**
 * A number the admin typed, or `null` when the field was left empty.
 *
 * A blank price or stock means "not stated" — the API takes `null` for that,
 * never `0`, which would claim the variant is free or out of stock.
 */
function optionalNumber(value) {
  const text = String(value ?? "").trim();
  if (text === "") return null;
  const number = Number(text);
  return Number.isFinite(number) ? number : null;
}

/** The option rows as the API takes them: `{ kind, label, value, option_value_id }`. */
function toApiVariants(variants) {
  if (!Array.isArray(variants)) return [];
  return variants.map((variant) => ({
    kind: variant?.kind ?? "",
    label: variant?.label ?? "",
    value: variant?.value ?? "",
    option_value_id: variant?.option_value_id ?? null,
  }));
}

/** The sellable combinations as the API takes them. */
function toApiCombinations(combinations) {
  if (!Array.isArray(combinations)) return [];
  return combinations.map((combination) => ({
    sku: combination?.sku ?? "",
    price: optionalNumber(combination?.price),
    stock: optionalNumber(combination?.stock),
    image_url: combination?.image_url ?? "",
    options: Array.isArray(combination?.options)
      ? combination.options.map((option) => ({
          kind: option?.kind ?? "",
          label: option?.label ?? "",
          value: option?.value ?? "",
        }))
      : [],
  }));
}

/**
 * The customer's choice for one order item, as one line of text:
 * "Colour: Blue · Size: M · SKU: TEE-BLUE-M".
 *
 * The choice itself is read by the shared formatter, so the cart, the
 * order, the customer's order list and the vendor's order list all read
 * the customer's choice the same way.
 */
function orderItemChoice(item, { includeCode = true } = {}) {
  const choice = formatOptionChoices(item?.options);
  const code = includeCode ? String(item?.code || item?.sku || "").trim() : "";
  if (!choice && !code) return "";
  return [choice, code ? `Code: ${code}` : ""].filter(Boolean).join(" · ");
}

/**
 * The items cell of an orders table.
 *
 * An order's items carry what the customer chose — the options and the SKU —
 * so the admin can see it. A line is added only for an item that has options;
 * an order without them reads exactly as it always did.
 */
function orderItemsCell(order, compact = false) {
  const items = Array.isArray(order?.items) ? order.items : [];
  const chosen = items.filter((item) => orderItemChoice(item));
  const preview = compact ? chosen.slice(0, 2) : chosen;
  const remaining = compact ? Math.max(0, chosen.length - preview.length) : 0;
  return (
    <>
      {Array.isArray(order?.items) ? `${order.items.length} items` : EMPTY}
      {preview.map((item, index) => (
        <div key={item?.id ?? `${item?.sku ?? ""}-${index}`} className="order-item-preview-line">
          <strong>{displayValue(item?.title)}</strong>
          <div className="chart-subtitle">{orderItemChoice(item, { includeCode: !compact })}</div>
        </div>
      ))}
      {remaining > 0 && <div className="chart-subtitle order-item-more">+{remaining} more</div>}
    </>
  );
}

/**
 * Which sidebar section owns each tab. Site Content owns its five sub-tabs
 * (menus, hero, categories, banners, footer). Activating a tab opens the
 * section that owns it, so the open section and the active tab agree.
 */
const SECTION_BY_TAB = {
  dashboard: "dashboard",
  orders: "orders",
  products: "products",
  customers: "customers",
  users: "users",
  menus: "siteContent",
  hero: "siteContent",
  categories: "siteContent",
  banners: "siteContent",
  footer: "siteContent",
  settings: "settings",
};

export default function UnifiedAdminConsole({ onNavigateHome, customRole = "admin" }) {
  const { user: currentUser, logout, role: currentRole } = useAuth();
  const isSuperAdmin = currentRole === "super_admin" || customRole === "super_admin";
  // Site Content (menus, hero, categories, banners, footer) is
  // admin-gated.
  const canManageSiteContent = isSuperAdmin || currentRole === "admin" || customRole === "admin";

  // Active Tab State (Dashboard, Products, Orders, Customers, Users)
  const [activeTab, setActiveTabState] = useState("dashboard"); // "dashboard" | "products" | "orders" | "customers" | "users"

  // 5-minute inactivity session timeout for admin portal
  useInactivityTimeout();

  // Global Loading and Sync States
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  // Set when the API could not be reached. There is no cached copy of the
  // records, so the console shows an explicit error state instead of zeros.
  const [syncError, setSyncError] = useState(null);
  const { addToast } = useToast();

  // Live Database States
  const [users, setUsers] = useState([]);
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);

  // Time Range for Dashboard Charts
  const [timeRange, setTimeRange] = useState("7d"); // "7d" | "30d"
  const [salesTimeRange, setSalesTimeRange] = useState("all"); // "7d" | "30d" | "all"

  // Mobile drawer state
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Sidebar submenu expansion + per-tab sub-views. The sidebar is an accordion:
  // at most one section is open, and the open section follows the active tab.
  const [expandedMenus, setExpandedMenus] = useState({ dashboard: true });
  const [dashboardView, setDashboardView] = useState("overview"); // "overview" | "sales"
  const [lowStockExpanded, setLowStockExpanded] = useState(false);
  const [whatsappMessage, setWhatsappMessage] = useState(null);
  const [overviewDetail, setOverviewDetail] = useState(null);
  const [productsView, setProductsView] = useState("list"); // "list" | "add" | "inventory"
  const [ordersView, setOrdersView] = useState("all"); // "all" | order status
  const [orderSearch, setOrderSearch] = useState("");
  const [orderPage, setOrderPage] = useState(1);
  const orderPageSize = 25;
  const [customersView, setCustomersView] = useState("all"); // "all" | "repeat"
  const [customerSearch, setCustomerSearch] = useState("");
  const [customerPage, setCustomerPage] = useState(1);
  const customerPageSize = 25;
  // Settings is a section with its own sub-view: "overview" shows the audit
  // trail, the coupons and the store settings in order; "coupons" puts the
  // coupon generator on its own screen, one click from the sidebar.
  const [settingsView, setSettingsView] = useState("overview"); // "overview" | "coupons"

  // Products management states
  const [editingProduct, setEditingProduct] = useState(null);
  const [productSaving, setProductSaving] = useState(false);
  const [productSearch, setProductSearch] = useState("");
  const [productPage, setProductPage] = useState(1);
  const [productPageSize, setProductPageSize] = useState(25);
  const [productStockFilter, setProductStockFilter] = useState("all"); // "all" | "healthy" | "low" | "out" | "featured"
  const [productCategoryFilter, setProductCategoryFilter] = useState("all");
  const [productSortOrder, setProductSortOrder] = useState("newest"); // "newest" | "stock_asc" | "stock_desc" | "price_asc" | "price_desc" | "title_asc" | "title_desc"
  const [inventoryThreshold, setInventoryThreshold] = useState(LOW_STOCK_THRESHOLD); // low-stock cutoff the Inventory sub-tab works from
  const [orderSortOrder, setOrderSortOrder] = useState("newest"); // "newest" | "oldest" | "amount_desc" | "amount_asc" | "items_desc"
  const [customerSortOrder, setCustomerSortOrder] = useState("orders_desc"); // "orders_desc" | "spent_desc" | "name_asc" | "recent"
  const [userSortOrder, setUserSortOrder] = useState("name_asc"); // "name_asc" | "name_desc" | "role" | "newest"
  const [productErrors, setProductErrors] = useState({});
  const [productForm, setProductForm] = useState({
    title: "",
    sku: "",
    code: "",
    price: "",
    original_price: "",
    category: "",
    category_id: null,
    stock: "",
    image_url: "",
    description: "",
    // The product's option values and its sellable combinations. Empty until
    // the admin adds some — a product may have neither.
    variants: [],
    combinations: [],
  });

  // The product whose options are being read. A read that lands after the
  // admin moved on to another product is dropped, so the form never shows
  // another product's rows.
  const variantsRequestRef = useRef(null);

  // Users Tab Filter States
  const [searchUser, setSearchUser] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [userPage, setUserPage] = useState(1);
  const usersPerPage = 25;

  // Modals States
  const [showAddUserModal, setShowAddUserModal] = useState(false);
  const [addUserErrors, setAddUserErrors] = useState({});
  // Plan and billing are derived by the server from the role
  // (server/routes/users.js → formatUserProfile), so the form never invents one
  // and never sends an override.
  const [addUserForm, setAddUserForm] = useState({
    fullName: "",
    email: "",
    password: "",
    role: "user",
    storeName: "",
    plan: "",
    billing: "",
  });
  const [addUserLoading, setAddUserLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // View User Modal
  const [viewingUser, setViewingUser] = useState(null);

  // Edit User Modal
  const [editingUser, setEditingUser] = useState(null);
  const [editUserForm, setEditUserForm] = useState({
    full_name: "",
    email: "",
    role: "user",
    status: "active",
    store_name: "",
    // Read-only mirrors of what the server returned — see handleOpenEditUser.
    plan: "",
    billing: "",
  });
  const [editUserLoading, setEditUserLoading] = useState(false);

  // Reset Password Modal
  const [resetTargetUser, setResetTargetUser] = useState(null);
  const [resetNewPassword, setResetNewPassword] = useState("");
  const [resetPasswordLoading, setResetPasswordLoading] = useState(false);

  // Delete User Confirmation Modal
  const [deletingUser, setDeletingUser] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // Load All Live Data directly from Backend & DB
  const loadDashboardData = async () => {
    setRefreshing(true);
    try {
      const [usersData, productsData, ordersData] = await Promise.all([
        apiFetchAllUsers(),
        apiFetchProducts(),
        apiFetchOrders({ role: isSuperAdmin ? "super_admin" : "admin" }),
      ]);

      setUsers(Array.isArray(usersData) ? usersData : []);
      setProducts(Array.isArray(productsData) ? productsData : []);
      setOrders(Array.isArray(ordersData) ? ordersData : []);
      setSyncError(null);
    } catch (err) {
      console.error("Admin Console Sync Error:", err);
      setSyncError(err?.message || "The admin API did not respond.");
      addToast({
        title: "Sync Failed",
        message:
          "Could not load records from the API. Nothing is cached, so the figures are unavailable — not zero.",
        type: "error",
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadDashboardData();
  }, [isSuperAdmin]);

  // Handle Sign Out
  const handleSignOut = () => {
    try {
      localStorage.removeItem("marvel_admin_last_activity");
    } catch {}
    logout();
    addToast({
      title: "Signed Out",
      message: "You have been successfully signed out from the console.",
      type: "info",
    });
    if (onNavigateHome) {
      onNavigateHome();
    } else {
      if (typeof window !== "undefined") {
        try {
          if (window.history && window.history.pushState) {
            window.history.pushState(null, "", "/login");
            if (window.location.hash) {
              window.history.replaceState(null, "", "/login");
            }
            window.dispatchEvent(new PopStateEvent("popstate"));
            return;
          }
        } catch {}
        window.location.pathname = "/login";
      }
    }
  };

  // Sidebar submenu expand/collapse — one section at a time (accordion).
  // Opening a section closes every other one; clicking the open section closes
  // it, so the admin can collapse everything.
  const toggleMenu = (key) => {
    setExpandedMenus((prev) => (prev[key] ? {} : { [key]: true }));
  };

  /**
   * Activates a tab and opens the sidebar section that owns it. Sub-items
   * (Overview, Pending, Add User, Hero, …) and the alert banner go through the
   * same door, so a sub-view can never leave a different section expanded.
   */
  const setActiveTab = (tab) => {
    setActiveTabState(tab);
    const section = SECTION_BY_TAB[tab];
    // Tabs outside the sidebar (Settings) leave nothing open, so the sidebar
    // never points at a section the admin is not looking at.
    setExpandedMenus(section ? { [section]: true } : {});
  };

  /**
   * A parent section button: opens its first tab and its submenu, or collapses
   * the section when it is already open.
   */
  const handleSectionClick = (key, tab, onOpen) => {
    if (expandedMenus[key]) {
      toggleMenu(key);
      return;
    }
    if (onOpen) onOpen();
    setActiveTab(tab);
  };

  /**
   * Closes the mobile navigation drawer whenever an action or navigation
   * item is selected on mobile screens.
   */
  const handleNavSelect = (action) => {
    action?.();
    setMobileNavOpen(false);
  };

  // Mobile drawer keyboard dismiss (Escape) & background scroll lock
  useEffect(() => {
    if (!mobileNavOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setMobileNavOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileNavOpen]);

  useEffect(() => {
    if (mobileNavOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [mobileNavOpen]);

  // ----------------------------------------------------
  // PRODUCTS MANAGEMENT HANDLERS (Admin Catalog)
  // ----------------------------------------------------
  const clearProductError = (field) => {
    setProductErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const handleOpenAddProduct = () => {
    setActiveTab("products");
    setEditingProduct(null);
    setProductErrors({});
    variantsRequestRef.current = null;
    setProductForm({
      title: "",
      price: "",
      original_price: "",
      category: "",
      category_id: null,
      stock: "",
      image_url: "",
      description: "",
      // A new product starts with no options and no combinations.
      variants: [],
      combinations: [],
    });
    setProductsView("add");
  };

  const handleProductImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const data = await apiUploadImage(file, "marvel_products");
      setProductForm((prev) => ({ ...prev, image_url: data.url || "" }));
      clearProductError("image_url");
    } catch (err) {
      addToast({ title: "Image Upload Failed", message: err.message, type: "error" });
    }
  };

  /**
   * Reads the options and combinations a product already has.
   *
   * The read runs beside the panel, never in front of it: the form opens
   * straight away and the stored rows land when they arrive. A failed read
   * leaves the section empty — the admin fills it in by hand.
   */
  const loadProductVariants = async (productId) => {
    variantsRequestRef.current = productId;
    try {
      const payload = await apiFetchProductDetails(productId);
      // Another product was opened while this read was in flight — its rows
      // are the ones that belong on screen.
      if (variantsRequestRef.current !== productId) return;
      const options = Array.isArray(payload?.variants?.options) ? payload.variants.options : [];
      const combinations = Array.isArray(payload?.combinations) ? payload.combinations : [];
      setProductForm((prev) => ({
        ...prev,
        variants: options.map((option) => ({
          kind: option?.kind ?? "",
          label: option?.label ?? "",
          value: option?.value ?? "",
          option_value_id: option?.option_value_id ?? null,
        })),
        combinations: combinations.map((combination) => ({
          sku: combination?.sku ?? "",
          price: combination?.price ?? null,
          stock: combination?.stock ?? null,
          image_url: combination?.image_url ?? "",
          options: Array.isArray(combination?.options)
            ? combination.options.map((option) => ({
                kind: option?.kind ?? "",
                label: option?.label ?? "",
                value: option?.value ?? "",
              }))
            : [],
        })),
      }));
    } catch {
      // The product's options could not be read. The section stays empty and
      // the admin fills it in — a failed read never blocks the form.
    }
  };

  const handleOpenEditProduct = (prod) => {
    setEditingProduct(prod);
    setProductErrors({});
    setProductForm({
      title: prod.title || "",
      sku: prod.sku || generateProductCode(prod.title, prod.category, prod.id),
      code: prod.code || generateProductCode(prod.title, prod.category, prod.id),
      price: prod.price !== undefined && prod.price !== null ? String(prod.price) : "",
      original_price:
        prod.original_price !== undefined && prod.original_price !== null
          ? String(prod.original_price)
          : "",
      category: prod.category || "",
      category_id: prod.category_id ?? null,
      stock: prod.stock !== undefined && prod.stock !== null ? String(prod.stock) : "",
      image_url: prod.image_url || prod.image || "",
      description: prod.description || "",
      // The stored options and combinations arrive with the read below.
      variants: [],
      combinations: [],
    });
    setProductsView("add");
    loadProductVariants(prod.id);
  };

  const handleSaveProduct = async (e) => {
    e.preventDefault();
    const errors = {};
    if (!productForm.title || !productForm.title.trim()) {
      errors.title = "Product title is required.";
    }
    if (
      productForm.price === "" ||
      productForm.price === null ||
      productForm.price === undefined ||
      isNaN(parseFloat(productForm.price)) ||
      parseFloat(productForm.price) < 0
    ) {
      errors.price = "Valid product price is required.";
    }
    if (!productForm.description || !productForm.description.trim()) {
      errors.description = "Product description is required.";
    }
    if (!productForm.image_url || !productForm.image_url.trim()) {
      errors.image_url = "Product image is required.";
    }

    if (Object.keys(errors).length > 0) {
      setProductErrors(errors);
      addToast({
        title: "Missing Information",
        message: "Please fill in all mandatory fields highlighted in red.",
        type: "error",
      });
      const firstField = Object.keys(errors)[0];
      const el = document.getElementById(`product-form-${firstField}`);
      if (el) {
        el.focus();
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      return;
    }

    setProductSaving(true);
    try {
      const payload = {
        title: productForm.title.trim(),
        sku:
          (productForm.sku && productForm.sku.trim()) ||
          generateProductCode(productForm.title, productForm.category),
        code:
          (productForm.code && productForm.code.trim()) ||
          generateProductCode(productForm.title, productForm.category),
        price: parseFloat(productForm.price),
        original_price: productForm.original_price
          ? parseFloat(productForm.original_price)
          : undefined,
        category: productForm.category,
        category_id: productForm.category_id ?? null,
        // A blank stock field means "not stated" — leave the stored value to the
        // server instead of claiming the product is out of stock.
        stock:
          String(productForm.stock).trim() === ""
            ? undefined
            : parseInt(productForm.stock, 10) || 0,
        image_url: productForm.image_url.trim(),
        description: productForm.description.trim(),
        // The options and the sellable combinations go with every save, on a
        // create and on an update alike. The server replaces the product's
        // rows when the fields are present, so a product the admin emptied
        // really does lose its options. A blank price or stock is sent as
        // `null` — "not stated", never `0`.
        variants: toApiVariants(productForm.variants),
        combinations: toApiCombinations(productForm.combinations),
      };
      if (editingProduct) {
        const updated = await apiUpdateProduct(editingProduct.id, payload);
        setProducts((prev) =>
          prev.map((p) => (p.id === editingProduct.id ? { ...p, ...updated } : p))
        );
        addToast({
          title: "Product Updated",
          message: `'${payload.title}' saved. Live on the storefront.`,
          type: "success",
        });
      } else {
        const created = await apiCreateProduct(payload);
        setProducts((prev) => [created, ...prev]);
        addToast({
          title: "Product Published",
          message: `'${payload.title}' is now live on the storefront.`,
          type: "success",
        });
      }
      setEditingProduct(null);
      setProductsView("list");
    } catch (err) {
      addToast({
        title: "Save Failed",
        message: err.message || "Failed to save product.",
        type: "error",
      });
    } finally {
      setProductSaving(false);
    }
  };

  const handleDeleteProduct = async (id, title) => {
    if (
      !window.confirm(`Remove '${title}' from the catalog? It will disappear from the storefront.`)
    )
      return;
    try {
      await apiDeleteProduct(id);
      setProducts((prev) => prev.filter((p) => p.id !== id));
      addToast({
        title: "Product Deleted",
        message: `Removed '${title}' from the catalog.`,
        type: "info",
      });
    } catch (err) {
      addToast({ title: "Delete Failed", message: err.message, type: "error" });
    }
  };

  const handleToggleFeatured = async (prod) => {
    try {
      const updated = await apiModerateProduct(prod.id, { is_featured: !prod.is_featured });
      setProducts((prev) => prev.map((p) => (p.id === prod.id ? { ...p, ...updated } : p)));
      addToast({
        title: updated.is_featured ? "Marked Featured" : "Unmarked Featured",
        message: `'${prod.title}' updated.`,
        type: "success",
      });
    } catch (err) {
      addToast({ title: "Update Failed", message: err.message, type: "error" });
    }
  };

  // ----------------------------------------------------
  // INVENTORY ADJUSTMENTS (Admin)
  // ----------------------------------------------------
  const handleAdjustStock = async (id, { stock, reason } = {}) => {
    const updated = await apiUpdateProductStock(id, { stock, reason });
    setProducts((prev) => prev.map((p) => (p.id === id ? { ...p, ...updated } : p)));
    addToast({
      title: "Stock Updated",
      message: `Stock set to ${stock} units${reason ? ` — ${reason}` : ""}.`,
      type: "success",
    });
    return updated;
  };

  const handleBulkAdjustStock = async (adjustments) => {
    const result = await apiUpdateProductStockBulk(adjustments);
    const updates = new Map((result?.results ?? []).map((row) => [row.id, row.new_stock]));
    setProducts((prev) =>
      prev.map((p) => (updates.has(p.id) ? { ...p, stock: updates.get(p.id) } : p))
    );
    addToast({
      title: "Stock Adjusted",
      message: `${adjustments.length} product${adjustments.length === 1 ? "" : "s"} updated.`,
      type: "success",
    });
  };

  // ----------------------------------------------------
  // ORDERS FULFILLMENT (Admin)
  // ----------------------------------------------------
  const handleAdvanceOrder = async (order) => {
    const next =
      order.status === "processing" ? "shipped" : order.status === "shipped" ? "delivered" : null;
    if (!next) return;
    try {
      const updated = await apiUpdateOrderStatus(order.id, { status: next });
      setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, ...updated } : o)));
      addToast({
        title: "Order Updated",
        message: `Order marked as ${next.toUpperCase()}.`,
        type: "success",
      });
    } catch (err) {
      addToast({ title: "Update Failed", message: err.message, type: "error" });
    }
  };

  // ----------------------------------------------------
  // DYNAMIC METRICS & CALCULATIONS (Live from DB)
  // ----------------------------------------------------
  const metrics = useMemo(() => {
    // 1. Total Revenue from Real Orders
    const totalRevenue = orders.reduce((sum, order) => {
      const amt =
        typeof order.total_amount === "number"
          ? order.total_amount
          : parseFloat(order.total_amount) || 0;
      return sum + amt;
    }, 0);

    // 2. Orders breakdown — the `order_status` enum has no "completed" value.
    const completedOrders = orders.filter((o) => o.status === "delivered").length;
    const processingOrders = orders.filter(
      (o) => o.status === "processing" || o.status === "shipped"
    ).length;
    const pendingOrders = orders.filter((o) => o.status === "pending").length;

    // 3. Users breakdown
    const superAdminsCount = users.filter((u) => u.role === "super_admin").length;
    const adminsCount = users.filter((u) => u.role === "admin").length;
    const vendorsCount = users.filter((u) => u.role === "vendor").length;
    const customersCount = users.filter((u) => u.role === "user" || !u.role).length;
    const activeUsersCount = users.filter(
      (u) => String(u.status || "").toLowerCase() === "active"
    ).length;

    // 4. Products breakdown
    const inStockProducts = products.filter((p) => (parseInt(p.stock, 10) || 0) > 0).length;
    const lowStockProducts = products.filter((p) => isLowStock(p.stock)).length;

    // 5. Average Order Value (AOV)
    const aov = orders.length > 0 ? (totalRevenue / orders.length).toFixed(2) : "0.00";

    return {
      totalRevenue: totalRevenue.toFixed(2),
      totalOrders: orders.length,
      completedOrders,
      processingOrders,
      pendingOrders,
      totalUsers: users.length,
      superAdminsCount,
      adminsCount,
      vendorsCount,
      customersCount,
      activeUsersCount,
      totalProducts: products.length,
      inStockProducts,
      lowStockProducts,
      aov,
    };
  }, [orders, users, products]);

  // Dynamic Chart Data points generated from DB orders timestamps & counts
  const chartData = useMemo(() => {
    const points = flexibleOrderBuckets(orders, timeRange);

    const maxRev = Math.max(...points.map((r) => r.revenue), 100);
    return { points, maxRevenue: maxRev };
  }, [orders, timeRange]);

  const salesChartData = useMemo(() => {
    return flexibleOrderBuckets(orders, salesTimeRange);
  }, [orders, salesTimeRange]);

  // ----------------------------------------------------
  // SALES / CUSTOMER / INVENTORY REPORTS (real DB data)
  // ----------------------------------------------------
  const salesReport = useMemo(() => {
    const windows = salesWindows(orders);
    const growth = revenueGrowth(orders);
    const statuses = summarizeStatuses(orders);
    const repeat = computeRepeatCustomers(orders);
    const sellers = aggregateBestSellers(orders, 5);
    const inventory = summarizeInventory(products);
    const categoryShare = aggregateCategoryShare(orders, products);
    return {
      windows,
      growth,
      statuses,
      repeat,
      sellers,
      inventory,
      categoryShare,
      deliveredRate: statuses.total > 0 ? (statuses.delivered / statuses.total) * 100 : null,
    };
  }, [orders, products]);

  const productCounts = useMemo(() => {
    let healthy = 0;
    let low = 0;
    let out = 0;
    let featured = 0;
    for (const p of products) {
      const stock = Number(p.stock ?? 0);
      if (stock === 0) {
        out += 1;
      } else if (stock <= LOW_STOCK_THRESHOLD) {
        low += 1;
      } else {
        healthy += 1;
      }
      if (p.is_featured) {
        featured += 1;
      }
    }
    return {
      total: products.length,
      healthy,
      low,
      out,
      featured,
    };
  }, [products]);

  const outOfStockCount = useMemo(
    () => products.filter((p) => Number(p.stock ?? 0) === 0).length,
    [products]
  );

  const lowStockItems = useMemo(
    () =>
      products
        .filter((p) => isLowStock(p.stock) || Number(p.stock ?? 0) === 0)
        .slice()
        .sort((a, b) => Number(a.stock ?? 0) - Number(b.stock ?? 0)),
    [products]
  );

  const uniqueCategories = useMemo(() => {
    const counts = new Map();
    for (const p of products) {
      const cat = (p.category || "").trim();
      if (cat) {
        counts.set(cat, (counts.get(cat) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    let result = products;

    if (productStockFilter === "healthy") {
      result = result.filter((p) => Number(p.stock ?? 0) > LOW_STOCK_THRESHOLD);
    } else if (productStockFilter === "low") {
      result = result.filter((p) => {
        const s = Number(p.stock ?? 0);
        return s > 0 && s <= LOW_STOCK_THRESHOLD;
      });
    } else if (productStockFilter === "out") {
      result = result.filter((p) => Number(p.stock ?? 0) === 0);
    } else if (productStockFilter === "featured") {
      result = result.filter((p) => Boolean(p.is_featured));
    }

    if (productCategoryFilter !== "all") {
      result = result.filter((p) => (p.category || "").trim() === productCategoryFilter);
    }

    if (q) {
      result = result.filter((p) => {
        const title = (p.title || "").toLowerCase();
        const category = (p.category || "").toLowerCase();
        const sku = (p.sku || "").toLowerCase();
        const code = (p.code || generateProductCode(p)).toLowerCase();
        return title.includes(q) || category.includes(q) || sku.includes(q) || code.includes(q);
      });
    }

    return [...result].sort((a, b) => {
      switch (productSortOrder) {
        case "stock_asc":
          return Number(a.stock ?? 0) - Number(b.stock ?? 0);
        case "stock_desc":
          return Number(b.stock ?? 0) - Number(a.stock ?? 0);
        case "price_asc":
          return Number(a.price ?? 0) - Number(b.price ?? 0);
        case "price_desc":
          return Number(b.price ?? 0) - Number(a.price ?? 0);
        case "title_asc":
          return (a.title || "").localeCompare(b.title || "");
        case "title_desc":
          return (b.title || "").localeCompare(a.title || "");
        case "newest":
        default:
          return new Date(b.created_at || 0) - new Date(a.created_at || 0);
      }
    });
  }, [products, productSearch, productStockFilter, productCategoryFilter, productSortOrder]);

  const totalProductPages = Math.max(1, Math.ceil(filteredProducts.length / productPageSize));
  const validProductPage = Math.min(Math.max(1, productPage), totalProductPages);
  const productStartIndex = (validProductPage - 1) * productPageSize;
  const paginatedProducts = filteredProducts.slice(
    productStartIndex,
    productStartIndex + productPageSize
  );

  const filteredOrders = useMemo(() => {
    if (ordersView === "all") return orders;
    return orders.filter((o) => String(o.status || "").toLowerCase() === ordersView);
  }, [orders, ordersView]);

  // The search filters whichever stage the pills currently show. A pasted
  // reference ("#555555aa") is matched too, so the short form on screen finds
  // the order.
  const visibleOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase().replace(/^#/, "");
    if (!q) return filteredOrders;
    return filteredOrders.filter((order) => {
      const haystack = [
        order?.id,
        order?.customer_name,
        order?.customer_email,
        order?.status,
        ...(Array.isArray(order?.items) ? order.items.map((item) => item?.title) : []),
      ];
      return haystack.some((value) =>
        String(value ?? "")
          .toLowerCase()
          .includes(q)
      );
    });
  }, [filteredOrders, orderSearch]);

  const sortedOrders = useMemo(() => {
    return [...visibleOrders].sort((a, b) => {
      switch (orderSortOrder) {
        case "oldest":
          return new Date(a.created_at || 0) - new Date(b.created_at || 0);
        case "amount_desc":
          return Number(b.total_amount || 0) - Number(a.total_amount || 0);
        case "amount_asc":
          return Number(a.total_amount || 0) - Number(b.total_amount || 0);
        case "items_desc": {
          const aCount = Array.isArray(a.items) ? a.items.length : 0;
          const bCount = Array.isArray(b.items) ? b.items.length : 0;
          return bCount - aCount;
        }
        case "id_asc":
          return String(a.id ?? "").localeCompare(String(b.id ?? ""));
        case "id_desc":
          return String(b.id ?? "").localeCompare(String(a.id ?? ""));
        case "status_asc":
          return String(a.status ?? "").localeCompare(String(b.status ?? ""));
        case "status_desc":
          return String(b.status ?? "").localeCompare(String(a.status ?? ""));
        case "newest":
        default:
          return new Date(b.created_at || 0) - new Date(a.created_at || 0);
      }
    });
  }, [visibleOrders, orderSortOrder]);

  const orderSortPairs = {
    id: ["id_desc", "id_asc"],
    amount: ["amount_desc", "amount_asc"],
    status: ["status_desc", "status_asc"],
    date: ["newest", "oldest"],
  };
  const toggleOrderSort = (key) => {
    const [desc, asc] = orderSortPairs[key] || orderSortPairs.date;
    setOrderSortOrder((prev) => (prev === desc ? asc : desc));
    setOrderPage(1);
  };
  const orderSortIndicator = (key) => {
    const [desc, asc] = orderSortPairs[key] || orderSortPairs.date;
    if (orderSortOrder === desc) return <span className="sort-indicator">↓</span>;
    if (orderSortOrder === asc) return <span className="sort-indicator">↑</span>;
    return <ArrowUpDown size={12} className="sort-indicator-muted" aria-hidden="true" />;
  };

  const customerRows = useMemo(() => customerStats(users, orders), [users, orders]);

  // Registered customers carry a store name on the account (not on the order
  // rollup), so look it up by id instead of widening the report helper.
  const storeNameByUserId = useMemo(() => {
    const map = new Map();
    for (const u of users) {
      if (u?.id) map.set(String(u.id), u.store_name || "");
    }
    return map;
  }, [users]);

  // The search filters whichever dataset the pills currently show.
  const customerSegment = useMemo(
    () => (customersView === "repeat" ? customerRows.filter((c) => c.repeat) : customerRows),
    [customerRows, customersView]
  );

  const visibleCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customerSegment;
    return customerSegment.filter(
      (c) =>
        String(c.name || "")
          .toLowerCase()
          .includes(q) ||
        String(c.email || "")
          .toLowerCase()
          .includes(q) ||
        String(storeNameByUserId.get(String(c.id)) || "")
          .toLowerCase()
          .includes(q)
    );
  }, [customerSegment, customerSearch, storeNameByUserId]);

  const sortedCustomers = useMemo(() => {
    return [...visibleCustomers].sort((a, b) => {
      switch (customerSortOrder) {
        case "spent_desc":
          return Number(b.spent || 0) - Number(a.spent || 0);
        case "name_asc":
          return (a.name || a.email || "").localeCompare(b.name || b.email || "");
        case "recent":
          return new Date(b.lastOrderAt || 0) - new Date(a.lastOrderAt || 0);
        case "orders_desc":
        default:
          return (b.orders || 0) - (a.orders || 0);
      }
    });
  }, [visibleCustomers, customerSortOrder]);

  const totalOrderPages = Math.max(1, Math.ceil(sortedOrders.length / orderPageSize));
  const validOrderPage = Math.min(Math.max(1, orderPage), totalOrderPages);
  const orderStartIndex = (validOrderPage - 1) * orderPageSize;
  const paginatedOrders = sortedOrders.slice(orderStartIndex, orderStartIndex + orderPageSize);

  const totalCustomerPages = Math.max(1, Math.ceil(sortedCustomers.length / customerPageSize));
  const validCustomerPage = Math.min(Math.max(1, customerPage), totalCustomerPages);
  const customerStartIndex = (validCustomerPage - 1) * customerPageSize;
  const paginatedCustomers = sortedCustomers.slice(
    customerStartIndex,
    customerStartIndex + customerPageSize
  );

  // ----------------------------------------------------
  // USER MANAGEMENT HANDLERS
  // ----------------------------------------------------
  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      const matchesSearch =
        u.full_name?.toLowerCase().includes(searchUser.toLowerCase()) ||
        u.email?.toLowerCase().includes(searchUser.toLowerCase()) ||
        u.role?.toLowerCase().includes(searchUser.toLowerCase()) ||
        u.store_name?.toLowerCase().includes(searchUser.toLowerCase());

      const matchesRole = roleFilter === "all" || u.role === roleFilter;
      const matchesStatus =
        statusFilter === "all" || (u.status || "").toLowerCase() === statusFilter.toLowerCase();

      return matchesSearch && matchesRole && matchesStatus;
    });
  }, [users, searchUser, roleFilter, statusFilter]);

  const sortedUsers = useMemo(() => {
    return [...filteredUsers].sort((a, b) => {
      switch (userSortOrder) {
        case "name_desc":
          return (b.full_name || "").localeCompare(a.full_name || "");
        case "role":
          return (a.role || "").localeCompare(b.role || "");
        case "newest":
          return new Date(b.created_at || 0) - new Date(a.created_at || 0);
        case "name_asc":
        default:
          return (a.full_name || "").localeCompare(b.full_name || "");
      }
    });
  }, [filteredUsers, userSortOrder]);

  const totalUserPages = Math.ceil(sortedUsers.length / usersPerPage) || 1;
  const paginatedUsers = useMemo(() => {
    const start = (userPage - 1) * usersPerPage;
    return sortedUsers.slice(start, start + usersPerPage);
  }, [sortedUsers, userPage]);

  // Create User Account Handler
  const handleCreateUser = async (e) => {
    e.preventDefault();
    const errors = {};
    if (!addUserForm.fullName.trim()) {
      errors.fullName = "Full name is required.";
    }
    if (!addUserForm.email.trim()) {
      errors.email = "Email address is required.";
    }
    if (!addUserForm.password.trim()) {
      errors.password = "Temporary password is required.";
    } else if (addUserForm.password.length < 6) {
      errors.password = "Password must be at least 6 characters long.";
    }
    if (addUserForm.role === "vendor" && !addUserForm.storeName.trim()) {
      errors.storeName = "Store / Business name is required for vendor accounts.";
    }

    if (Object.keys(errors).length > 0) {
      setAddUserErrors(errors);
      addToast({
        title: "Missing Information",
        message: "Please fill in all mandatory fields highlighted in red.",
        type: "error",
      });
      const firstField = Object.keys(errors)[0];
      const el = document.getElementById(`user-create-${firstField.toLowerCase()}`);
      if (el) el.focus();
      return;
    }

    setAddUserLoading(true);
    try {
      // Plan and billing are derived from the role by the server, so an empty
      // value is left out of the payload rather than overriding that derivation.
      const { plan, billing, ...account } = addUserForm;
      const payload = { ...account };
      if (plan) payload.plan = plan;
      if (billing) payload.billing = billing;

      const created = await apiAdminCreateUser(payload);
      setUsers((prev) => [created, ...prev]);
      setShowAddUserModal(false);
      setAddUserErrors({});
      setAddUserForm({
        fullName: "",
        email: "",
        password: "",
        role: "user",
        storeName: "",
        plan: "",
        billing: "",
      });
      addToast({
        title: "User Created Successfully",
        message: `Account for ${displayValue(created.full_name)} (${created.role ? created.role.toUpperCase() : EMPTY}) is active.`,
        type: "success",
      });
    } catch (err) {
      addToast({
        title: "Creation Failed",
        message: err.message || "Failed to create user account.",
        type: "error",
      });
    } finally {
      setAddUserLoading(false);
    }
  };

  // Open Edit User Modal
  const handleOpenEditUser = (user) => {
    setEditingUser(user);
    setEditUserForm({
      full_name: user.full_name || "",
      email: user.email || "",
      role: user.role || "user",
      status: user.status || "",
      store_name: user.store_name || "",
      // Exactly what the server returned — the form only displays these.
      plan: user.plan || "",
      billing: user.billing || "",
    });
  };

  // Submit Edit User Form
  const handleSaveEditUser = async (e) => {
    e.preventDefault();
    if (!editingUser) return;

    setEditUserLoading(true);
    try {
      // The server derives plan and billing from the role and ignores these on
      // update, so they are never sent.
      const { full_name, email, role, status, store_name } = editUserForm;
      const updatedUser = await apiUpdateUserDetails(editingUser.id, {
        full_name,
        email,
        role,
        status,
        store_name,
      });
      setUsers((prev) => prev.map((u) => (u.id === editingUser.id ? { ...u, ...updatedUser } : u)));

      if (viewingUser && viewingUser.id === editingUser.id) {
        setViewingUser({ ...viewingUser, ...updatedUser });
      }

      setEditingUser(null);
      addToast({
        title: "User Updated",
        message: `Successfully saved changes for ${displayValue(updatedUser.full_name || updatedUser.email)}.`,
        type: "success",
      });
    } catch (err) {
      addToast({
        title: "Update Failed",
        message: err.message || "Failed to update user profile.",
        type: "error",
      });
    } finally {
      setEditUserLoading(false);
    }
  };

  // Handle Quick Role Promotion
  const handleQuickRoleChange = async (userId, newRole, userName) => {
    try {
      const updatedList = await apiUpdateUserRole(userId, newRole);
      setUsers(
        Array.isArray(updatedList)
          ? updatedList
          : (prev) => prev.map((u) => (u.id === userId ? { ...u, role: newRole } : u))
      );
      if (viewingUser && viewingUser.id === userId) {
        setViewingUser((prev) => ({ ...prev, role: newRole }));
      }
      addToast({
        title: "Role Updated",
        message: `${userName}'s role elevated to ${newRole.toUpperCase()}.`,
        type: "success",
      });
    } catch (err) {
      addToast({ title: "Role Update Failed", message: err.message, type: "error" });
    }
  };

  // Handle Quick Status Toggle
  const handleToggleStatus = async (userId, currentStatus, userName) => {
    const nextStatus = currentStatus === "active" ? "inactive" : "active";
    try {
      await apiUpdateUserStatus(userId, nextStatus);
      setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, status: nextStatus } : u)));
      if (viewingUser && viewingUser.id === userId) {
        setViewingUser((prev) => ({ ...prev, status: nextStatus }));
      }
      addToast({
        title: "Status Changed",
        message: `${userName} is now ${nextStatus.toUpperCase()}.`,
        type: "info",
      });
    } catch (err) {
      addToast({ title: "Status Update Failed", message: err.message, type: "error" });
    }
  };

  // Handle Password Reset
  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (!resetTargetUser || !resetNewPassword || resetNewPassword.length < 6) {
      addToast({
        title: "Invalid Password",
        message: "Password must be at least 6 characters.",
        type: "error",
      });
      return;
    }

    setResetPasswordLoading(true);
    try {
      await apiResetUserPassword(resetTargetUser.id, resetNewPassword);
      setShowPassword(false);
      setResetTargetUser(null);
      setResetNewPassword("");
      addToast({
        title: "Password Reset Successful",
        message: `New credentials set for ${resetTargetUser.email}.`,
        type: "success",
      });
    } catch (err) {
      addToast({ title: "Password Reset Failed", message: err.message, type: "error" });
    } finally {
      setResetPasswordLoading(false);
    }
  };

  // Handle Delete User
  const handleDeleteUser = async () => {
    if (!deletingUser) return;
    setDeleteLoading(true);
    try {
      await apiDeleteUser(deletingUser.id);
      setUsers((prev) => prev.filter((u) => u.id !== deletingUser.id));
      if (viewingUser && viewingUser.id === deletingUser.id) {
        setViewingUser(null);
      }
      setDeletingUser(null);
      addToast({
        title: "User Deleted",
        message: `Removed ${deletingUser.full_name || deletingUser.email} from the database.`,
        type: "info",
      });
    } catch (err) {
      addToast({ title: "Delete Failed", message: err.message, type: "error" });
    } finally {
      setDeleteLoading(false);
    }
  };

  // Generate random strong password helper
  const generateRandomPassword = () => {
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*";
    let pass = "";
    for (let i = 0; i < 10; i++) {
      pass += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setAddUserForm((prev) => ({ ...prev, password: pass }));
    setShowPassword(true);
  };

  // Helper for Role Badges. An absent role renders the neutral dash, never a
  // role the API did not report.
  const renderRoleBadge = (role) => {
    switch (role) {
      case "super_admin":
        return (
          <span className="role-pill super-admin">
            <Crown size={12} className="role-icon" />
            {ROLE_LABELS.super_admin}
          </span>
        );
      case "admin":
        return (
          <span className="role-pill admin">
            <ShieldCheck size={12} className="role-icon" />
            {ROLE_LABELS.admin}
          </span>
        );
      case "vendor":
        return (
          <span className="role-pill vendor">
            <Store size={12} className="role-icon" />
            {ROLE_LABELS.vendor}
          </span>
        );
      case "user":
        return (
          <span className="role-pill user">
            <UserIcon size={12} className="role-icon" />
            {ROLE_LABELS.user}
          </span>
        );
      default:
        return (
          <span className="role-pill user">
            <UserIcon size={12} className="role-icon" />
            {displayValue(role)}
          </span>
        );
    }
  };

  // Helper for Status Badges. The label is the API's status, capitalised; an
  // absent status renders the neutral dash.
  const renderStatusBadge = (status) => {
    const s = String(status || "")
      .trim()
      .toLowerCase();
    if (!s) {
      return (
        <span className="status-pill unknown">
          <span className="status-dot"></span>
          {EMPTY}
        </span>
      );
    }
    return (
      <span className={`status-pill ${s}`}>
        <span className="status-dot"></span>
        {s.charAt(0).toUpperCase() + s.slice(1)}
      </span>
    );
  };

  const TAB_LABELS = {
    dashboard: dashboardView === "sales" ? "Sales Report" : "Platform Dashboard",
    products: "Product Catalog",
    orders: "Orders Pipeline",
    customers: "Customer Insights",
    users: "User Management Directory",
    menus: "Site Content — Menus",
    hero: "Site Content — Hero",
    categories: "Site Content — Categories",
    banners: "Site Content — Banners",
    footer: "Site Content — Footer",
    settings: settingsView === "coupons" ? "Settings — Coupons" : "Settings",
    coupons: "Coupons",
  };

  // Nothing loaded and no cached copy exists, so the console has no business
  // data to render: show the failure explicitly instead of an empty dashboard.
  const dataUnavailable =
    Boolean(syncError) && users.length === 0 && products.length === 0 && orders.length === 0;

  // The bell counts what needs attention, derived from the same live rows the
  // rest of the console reads — never a stored counter that could disagree.
  const alerts = useMemo(() => buildAlerts({ orders, products, users }), [orders, products, users]);

  /** An alert takes the admin to the tab that can act on it. */
  const handleOpenAlertTab = (tab) => {
    if (tab === "orders") setOrdersView("all");
    if (tab === "products") setProductsView("list");
    if (tab === "customers") setCustomersView("all");
    setActiveTab(tab);
  };

  const handleExportReport = (format) => {
    const summaryCards = [
      { label: "Total Platform Revenue", value: `₹${formatAmount(metrics.totalRevenue)}` },
      { label: "Total Orders Placed", value: String(metrics.totalOrders) },
      { label: "Registered Users", value: String(metrics.totalUsers) },
      { label: "Active Products", value: String(metrics.totalProducts) },
    ];

    const columns = [
      { label: "Order Reference", key: "ref" },
      { label: "Customer Name", key: "customer" },
      { label: "Customer Email", key: "email" },
      { label: "Items Count", key: "itemsCount" },
      { label: "Total Amount", key: "totalFormatted" },
      { label: "Order Status", key: "status" },
      { label: "Date", key: "date" },
    ];

    const rows = orders.map((o) => ({
      ref: orderRef(o),
      customer: o.customer_name || o.customerName || "Customer",
      email: o.customer_email || o.customerEmail || "",
      itemsCount: Array.isArray(o.items) ? o.items.length : 1,
      totalFormatted: formatCurrency(o.total_amount ?? o.total ?? 0),
      status: ORDER_STATUS_LABELS[o.status] || o.status || "Pending",
      date: formatAdminDate(o.created_at),
    }));

    const dateSlug = new Date().toISOString().split("T")[0];
    const filename = `marvel-sales-report-${dateSlug}`;

    if (format === "csv") {
      exportToCsv(filename, columns, rows);
      addToast({
        title: "CSV Downloaded",
        message: "Sales report exported as CSV.",
        type: "success",
      });
    } else if (format === "excel") {
      exportToExcel(filename, "Sales Report", columns, rows);
      addToast({
        title: "Excel Downloaded",
        message: "Sales report exported as Excel spreadsheet (.xlsx compatible).",
        type: "success",
      });
    } else if (format === "pdf") {
      exportToPdf("Marvel Marketplace — Sales & Operations Report", summaryCards, columns, rows);
    }
  };

  /** The profile menu's Settings entry. */
  const handleOpenSettings = () => {
    setSettingsView("overview");
    setActiveTab("settings");
  };

  return (
    <div className="admin-app-layout">
      {/* Mobile Drawer Backdrop */}
      {mobileNavOpen && (
        <div
          className="admin-sidebar-backdrop"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* ==================================================== */}
      {/* 1. LEFT SIDEBAR                                      */}
      {/* ==================================================== */}
      <aside
        id="admin-sidebar"
        className={`admin-sidebar ${mobileNavOpen ? "mobile-open" : ""}`}
        aria-label="Admin Navigation"
      >
        {/* LOGO ON LEFT TOP */}
        <div className="sidebar-brand-header">
          <div className="brand-logo-wrapper">
            <div className="brand-logo-img-box">
              <img src="/logo.png" alt="Marvel Market" className="brand-logo-img" />
            </div>
          </div>
          <button
            type="button"
            className="admin-sidebar-close-btn"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close sidebar"
          >
            <X size={18} />
          </button>
        </div>

        {/* ALL TABS ON LEFT SIDE */}
        <nav className="sidebar-navigation">
          <div className="nav-section-label">DAILY OPERATIONS</div>

          {/* MENU 1: DASHBOARD (with submenu) */}
          <button
            id="admin-tab-dashboard"
            onClick={() =>
              handleSectionClick("dashboard", "dashboard", () => setDashboardView("overview"))
            }
            className={`sidebar-tab-button ${activeTab === "dashboard" ? "active" : ""}`}
            aria-expanded={!!expandedMenus.dashboard}
          >
            <div className="tab-icon-box">
              <LayoutDashboard size={19} />
            </div>
            <div className="tab-text-box">
              <span className="tab-title">Dashboard</span>
              <span className="tab-description">Live Metrics & Charts</span>
            </div>
            <span className={`sidebar-parent-chevron ${expandedMenus.dashboard ? "open" : ""}`}>
              <ChevronDown size={15} />
            </span>
          </button>
          {expandedMenus.dashboard && (
            <div className="sidebar-submenu">
              <button
                id="admin-tab-dashboard-overview"
                onClick={() =>
                  handleNavSelect(() => {
                    setActiveTab("dashboard");
                    setDashboardView("overview");
                  })
                }
                className={`sidebar-submenu-btn ${activeTab === "dashboard" && dashboardView === "overview" ? "active" : ""}`}
              >
                <BarChart3 size={14} />
                <span>Overview</span>
              </button>
              <button
                id="admin-tab-dashboard-sales"
                onClick={() =>
                  handleNavSelect(() => {
                    setActiveTab("dashboard");
                    setDashboardView("sales");
                  })
                }
                className={`sidebar-submenu-btn ${activeTab === "dashboard" && dashboardView === "sales" ? "active" : ""}`}
              >
                <Wallet size={14} />
                <span>Sales Report</span>
              </button>
            </div>
          )}

          {/* MENU 2: ORDERS (with submenu) */}
          <button
            id="admin-tab-orders"
            onClick={() => handleSectionClick("orders", "orders", () => setOrdersView("all"))}
            className={`sidebar-tab-button ${activeTab === "orders" ? "active" : ""}`}
            aria-expanded={!!expandedMenus.orders}
          >
            <div className="tab-icon-box">
              <ClipboardList size={19} />
            </div>
            <div className="tab-text-box">
              <span className="tab-title">Orders</span>
              <span className="tab-description">Pipeline & Fulfillment</span>
            </div>
            <span className={`sidebar-parent-chevron ${expandedMenus.orders ? "open" : ""}`}>
              <ChevronDown size={15} />
            </span>
          </button>
          {expandedMenus.orders && (
            <div className="sidebar-submenu">
              <button
                id="admin-tab-orders-all"
                onClick={() =>
                  handleNavSelect(() => {
                    setActiveTab("orders");
                    setOrdersView("all");
                  })
                }
                className={`sidebar-submenu-btn ${activeTab === "orders" && ordersView === "all" ? "active" : ""}`}
              >
                <ClipboardList size={14} />
                <span>All Orders</span>
              </button>
              {ORDER_STATUSES.map((status) => {
                const StatusIcon = ORDER_STATUS_ICONS[status];
                return (
                  <button
                    key={status}
                    id={`admin-tab-orders-${status}`}
                    onClick={() =>
                      handleNavSelect(() => {
                        setActiveTab("orders");
                        setOrdersView(status);
                      })
                    }
                    className={`sidebar-submenu-btn ${activeTab === "orders" && ordersView === status ? "active" : ""}`}
                  >
                    <StatusIcon size={14} />
                    <span>{ORDER_STATUS_LABELS[status]}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* MENU 3: PRODUCTS (with submenu) */}
          <button
            id="admin-tab-products"
            onClick={() =>
              handleSectionClick("products", "products", () => setProductsView("list"))
            }
            className={`sidebar-tab-button ${activeTab === "products" ? "active" : ""}`}
            aria-expanded={!!expandedMenus.products}
          >
            <div className="tab-icon-box">
              <Package size={19} />
            </div>
            <div className="tab-text-box">
              <span className="tab-title">Products</span>
              <span className="tab-description">Catalog & Inventory</span>
            </div>
            <span className={`sidebar-parent-chevron ${expandedMenus.products ? "open" : ""}`}>
              <ChevronDown size={15} />
            </span>
          </button>
          {expandedMenus.products && (
            <div className="sidebar-submenu">
              <button
                id="admin-tab-products-list"
                onClick={() =>
                  handleNavSelect(() => {
                    setActiveTab("products");
                    setProductsView("list");
                  })
                }
                className={`sidebar-submenu-btn ${activeTab === "products" && productsView === "list" ? "active" : ""}`}
              >
                <Eye size={14} />
                <span>View Product</span>
              </button>
              <button
                id="admin-tab-products-inventory"
                onClick={() =>
                  handleNavSelect(() => {
                    setActiveTab("products");
                    setProductsView("inventory");
                    setProductPage(1);
                  })
                }
                className={`sidebar-submenu-btn ${activeTab === "products" && productsView === "inventory" ? "active" : ""}`}
              >
                <Boxes size={14} />
                <span>Inventory</span>
              </button>
              <button
                id="admin-tab-products-add"
                onClick={() =>
                  handleNavSelect(() => {
                    handleOpenAddProduct();
                  })
                }
                className={`sidebar-submenu-btn ${activeTab === "products" && productsView === "add" ? "active" : ""}`}
              >
                <Plus size={14} />
                <span>Add Product</span>
              </button>
            </div>
          )}

          {/* Promotions deserve their own screen, not a buried settings tab. */}
          <button
            id="admin-tab-coupons"
            onClick={() => handleNavSelect(() => setActiveTab("coupons"))}
            className={`sidebar-tab-button ${activeTab === "coupons" ? "active" : ""}`}
          >
            <div className="tab-icon-box">
              <Ticket size={19} />
            </div>
            <div className="tab-text-box">
              <span className="tab-title">Coupons</span>
              <span className="tab-description">Generate &amp; Manage</span>
            </div>
          </button>

          {/* MENU 4: CUSTOMERS (with submenu) */}
          <button
            id="admin-tab-customers"
            onClick={() =>
              handleSectionClick("customers", "customers", () => setCustomersView("all"))
            }
            className={`sidebar-tab-button ${activeTab === "customers" ? "active" : ""}`}
            aria-expanded={!!expandedMenus.customers}
          >
            <div className="tab-icon-box">
              <Users size={19} />
            </div>
            <div className="tab-text-box">
              <span className="tab-title">Customers</span>
              <span className="tab-description">Insights & Repeat</span>
            </div>
            <span className={`sidebar-parent-chevron ${expandedMenus.customers ? "open" : ""}`}>
              <ChevronDown size={15} />
            </span>
          </button>
          {expandedMenus.customers && (
            <div className="sidebar-submenu">
              <button
                id="admin-tab-customers-all"
                onClick={() =>
                  handleNavSelect(() => {
                    setActiveTab("customers");
                    setCustomersView("all");
                  })
                }
                className={`sidebar-submenu-btn ${activeTab === "customers" && customersView === "all" ? "active" : ""}`}
              >
                <Users size={14} />
                <span>All Customers</span>
              </button>
              <button
                id="admin-tab-customers-repeat"
                onClick={() =>
                  handleNavSelect(() => {
                    setActiveTab("customers");
                    setCustomersView("repeat");
                  })
                }
                className={`sidebar-submenu-btn ${activeTab === "customers" && customersView === "repeat" ? "active" : ""}`}
              >
                <Repeat size={14} />
                <span>Repeat Buyers</span>
              </button>
            </div>
          )}

          {/* MENU 5: USERS (with submenu: View Users / Add User) */}
          <button
            id="admin-tab-users"
            onClick={() => handleSectionClick("users", "users", () => setShowAddUserModal(false))}
            className={`sidebar-tab-button ${activeTab === "users" ? "active" : ""}`}
            aria-expanded={!!expandedMenus.users}
          >
            <div className="tab-icon-box">
              <Users size={19} />
            </div>
            <div className="tab-text-box">
              <span className="tab-title">Users</span>
              <span className="tab-description">Accounts & Roles</span>
            </div>
            <span className={`sidebar-parent-chevron ${expandedMenus.users ? "open" : ""}`}>
              <ChevronDown size={15} />
            </span>
          </button>
          {expandedMenus.users && (
            <div className="sidebar-submenu">
              <button
                id="admin-tab-users-list"
                onClick={() =>
                  handleNavSelect(() => {
                    setActiveTab("users");
                    setShowAddUserModal(false);
                  })
                }
                className={`sidebar-submenu-btn ${activeTab === "users" && !showAddUserModal ? "active" : ""}`}
              >
                <Eye size={14} />
                <span>View Users</span>
              </button>
              <button
                id="admin-tab-users-add"
                onClick={() =>
                  handleNavSelect(() => {
                    setActiveTab("users");
                    setShowAddUserModal(true);
                  })
                }
                className={`sidebar-submenu-btn ${activeTab === "users" && showAddUserModal ? "active" : ""}`}
              >
                <Plus size={14} />
                <span>Add User</span>
              </button>
            </div>
          )}

          {/* ===== ONLINE STORE (CMS) ===== */}
          {canManageSiteContent && <div className="nav-section-label">ONLINE STORE (CMS)</div>}
          {canManageSiteContent && (
            <button
              id="admin-tab-site-content"
              onClick={() => handleSectionClick("siteContent", "menus")}
              className={`sidebar-tab-button ${["menus", "hero", "categories", "banners", "footer"].includes(activeTab) ? "active" : ""}`}
              aria-expanded={!!expandedMenus.siteContent}
            >
              <div className="tab-icon-box">
                <Layers size={19} />
              </div>
              <div className="tab-text-box">
                <span className="tab-title">Site Content</span>
                <span className="tab-description">Menus & Banners</span>
              </div>
              <span className={`sidebar-parent-chevron ${expandedMenus.siteContent ? "open" : ""}`}>
                <ChevronDown size={15} />
              </span>
            </button>
          )}
          {canManageSiteContent && expandedMenus.siteContent && (
            <div className="sidebar-submenu">
              <button
                id="admin-tab-site-content-menus"
                onClick={() => handleNavSelect(() => setActiveTab("menus"))}
                className={`sidebar-submenu-btn ${activeTab === "menus" ? "active" : ""}`}
              >
                <Layers size={14} />
                <span>Menus</span>
              </button>
              <button
                id="admin-tab-site-content-hero"
                onClick={() => handleNavSelect(() => setActiveTab("hero"))}
                className={`sidebar-submenu-btn ${activeTab === "hero" ? "active" : ""}`}
              >
                <Sparkles size={14} />
                <span>Hero</span>
              </button>
              <button
                id="admin-tab-site-content-categories"
                onClick={() => handleNavSelect(() => setActiveTab("categories"))}
                className={`sidebar-submenu-btn ${activeTab === "categories" ? "active" : ""}`}
              >
                <Star size={14} />
                <span>Categories &amp; Subcategories</span>
              </button>
              <button
                id="admin-tab-site-content-banners"
                onClick={() => handleNavSelect(() => setActiveTab("banners"))}
                className={`sidebar-submenu-btn ${activeTab === "banners" ? "active" : ""}`}
              >
                <Boxes size={14} />
                <span>Banners</span>
              </button>
              <button
                id="admin-tab-site-content-footer"
                onClick={() => handleNavSelect(() => setActiveTab("footer"))}
                className={`sidebar-submenu-btn ${activeTab === "footer" ? "active" : ""}`}
              >
                <ClipboardList size={14} />
                <span>Footer</span>
              </button>
            </div>
          )}

          {/* ===== CONFIGURATION ===== */}
          <div className="nav-section-label">CONFIGURATION</div>
          <button
            id="admin-tab-settings"
            onClick={() =>
              handleNavSelect(() =>
                handleSectionClick("settings", "settings", () => setSettingsView("overview"))
              )
            }
            className={`sidebar-tab-button ${activeTab === "settings" ? "active" : ""}`}
            aria-expanded={!!expandedMenus.settings}
          >
            <div className="tab-icon-box">
              <SettingsIcon size={19} />
            </div>
            <div className="tab-text-box">
              <span className="tab-title">Settings</span>
              <span className="tab-description">Store &amp; Preferences</span>
            </div>
            <span className={`sidebar-parent-chevron ${expandedMenus.settings ? "open" : ""}`}>
              <ChevronDown size={15} />
            </span>
          </button>
          {expandedMenus.settings && (
            <div className="sidebar-submenu">
              <button
                id="admin-tab-settings-overview"
                onClick={() =>
                  handleNavSelect(() => {
                    setSettingsView("overview");
                    setActiveTab("settings");
                  })
                }
                className={`sidebar-submenu-btn ${activeTab === "settings" && settingsView === "overview" ? "active" : ""}`}
              >
                <ClipboardList size={14} />
                <span>Store Settings</span>
              </button>
              {/* The coupon generator is otherwise buried under the settings
                  editor, and this is the entry the admin looks for. */}
              <button
                id="admin-tab-settings-coupons"
                onClick={() =>
                  handleNavSelect(() => {
                    setSettingsView("coupons");
                    setActiveTab("settings");
                  })
                }
                className={`sidebar-submenu-btn ${activeTab === "settings" && settingsView === "coupons" ? "active" : ""}`}
              >
                <Ticket size={14} />
                <span>Coupons</span>
              </button>
            </div>
          )}
        </nav>

        {/* PINNED BOTTOM ACTION: LOGOUT */}
        <div className="sidebar-pinned-footer">
          <button
            id="sidebar-logout-btn"
            onClick={() => {
              setMobileNavOpen(false);
              handleSignOut();
            }}
            className="sidebar-logout-pinned-btn"
            title="Sign out of admin console"
          >
            <LogOut size={16} />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* ==================================================== */}
      {/* 2. MAIN CONTENT AREA                                 */}
      {/* ==================================================== */}
      <main className="admin-main-viewport">
        {/* TOP STATUS & ACTION BAR */}
        <header className="main-top-navbar">
          <div className="navbar-title-block">
            <button
              type="button"
              className="admin-mobile-menu-toggle"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-label={mobileNavOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileNavOpen}
              aria-controls="admin-sidebar"
            >
              <Menu size={20} />
            </button>
            <div className="navbar-breadcrumb">
              <span>Marvel</span>
              <ChevronRight size={14} />
              <span>{isSuperAdmin ? "Super Admin" : "Admin"}</span>
              <ChevronRight size={14} />
              <span className="current-page-label">
                {TAB_LABELS[activeTab] || TAB_LABELS.dashboard}
              </span>
            </div>
          </div>

          <div className="navbar-actions-block">
            <a
              href="/"
              target="_blank"
              rel="noopener noreferrer"
              className="navbar-live-store-btn"
              title="Open customer storefront in a new tab"
            >
              <ExternalLink size={15} />
              <span>Live Store</span>
            </a>
            <AdminNotifications alerts={alerts} onOpenTab={handleOpenAlertTab} />
            <AdminProfileMenu
              user={currentUser}
              role={currentRole}
              isSuperAdmin={isSuperAdmin}
              onOpenSettings={handleOpenSettings}
              onSignOut={handleSignOut}
            />
          </div>
        </header>

        {/* FAILURE STATE — the API returned nothing and no cached copy exists.
            The dashboard is suppressed instead of rendering plausible zeros. */}
        {syncError && (
          <div className="admin-sync-error" role="alert">
            <AlertTriangle size={22} className="admin-sync-error-icon" />
            <div className="admin-sync-error-body">
              <h2 className="admin-sync-error-title">
                {dataUnavailable ? "Live data unavailable" : "Last refresh failed"}
              </h2>
              <p className="admin-sync-error-message">
                {dataUnavailable
                  ? "No records could be loaded from the API. Nothing is cached, so no totals or tables are shown — the figures are unknown, not zero."
                  : "This view still shows the records from the last successful sync. Refresh to update it."}
              </p>
              <p className="admin-sync-error-detail">{syncError}</p>
            </div>
            <Button variant="outline" onClick={loadDashboardData} disabled={refreshing}>
              {refreshing ? "Retrying..." : "Retry"}
            </Button>
          </div>
        )}

        {/* ================================================== */}
        {/* TAB 1: DYNAMIC DASHBOARD (Charts & Live DB Data)   */}
        {/* ================================================== */}
        {!dataUnavailable && activeTab === "dashboard" && dashboardView === "overview" && (
          <div className="dashboard-tab-view animate-fade-in">
            {/* OVERVIEW HEADER — one clear verdict + one primary action */}
            <header className="overview-header">
              <div>
                <span className="overview-eyebrow">STORE COMMAND CENTER</span>
                <h1 className="overview-title">Overview</h1>
                <p className="overview-subtitle">
                  Live snapshot of revenue, orders, customers and inventory. Select a metric to
                  investigate.
                </p>
              </div>
              <div className="overview-header-actions">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={loadDashboardData}
                  disabled={refreshing}
                  leftIcon={<RefreshCw size={14} className={refreshing ? "spin-icon" : ""} />}
                >
                  {refreshing ? "Refreshing…" : "Refresh"}
                </Button>
                <Button
                  variant="accent"
                  size="sm"
                  onClick={() => setDashboardView("sales")}
                  leftIcon={<BarChart3 size={14} />}
                >
                  Sales report
                </Button>
              </div>
            </header>

            {/* LAYER 1 — STATUS: four contextual KPIs, each opens its own view */}
            <section className="overview-kpi-ribbon" aria-label="Key metrics">
              <button
                type="button"
                className="kpi-metric-card revenue-card"
                onClick={() => setDashboardView("sales")}
                aria-label="View sales report"
              >
                <div className="kpi-card-header">
                  <div>
                    <span className="kpi-label">Total Platform Revenue</span>
                    <span className="kpi-period">All time</span>
                  </div>
                  <div className="kpi-icon-bubble emerald">
                    <IndianRupee size={20} />
                  </div>
                </div>
                <div className="kpi-value-row">
                  <span className="kpi-currency">₹</span>
                  <span className="kpi-number">{formatAmount(metrics.totalRevenue)}</span>
                </div>
                <div className="kpi-footer-row">
                  {salesReport.growth.percent === null ? (
                    <span className="kpi-subtext">First week of sales data</span>
                  ) : (
                    <span
                      className={`kpi-growth-badge ${salesReport.growth.percent >= 0 ? "positive" : "negative"}`}
                    >
                      <TrendingUp size={13} />
                      {salesReport.growth.percent >= 0 ? "+" : ""}
                      {salesReport.growth.percent.toFixed(1)}% vs prior period
                    </span>
                  )}
                  <span className="kpi-subtext">Avg order {formatCurrency(metrics.aov)}</span>
                </div>
              </button>

              <button
                type="button"
                className="kpi-metric-card orders-card"
                onClick={() => setOverviewDetail("orders")}
                aria-label="View order attention details"
              >
                <div className="kpi-card-header">
                  <div>
                    <span className="kpi-label">Total Orders Placed</span>
                    <span className="kpi-period">All time</span>
                  </div>
                  <div className="kpi-icon-bubble blue">
                    <ShoppingBag size={20} />
                  </div>
                </div>
                <div className="kpi-value-row">
                  <span className="kpi-number">{metrics.totalOrders}</span>
                </div>
                <div className="kpi-split-bar" aria-hidden="true">
                  <span className="kpi-split delivered" />
                  <span className="kpi-split in-flight" />
                </div>
                <div className="kpi-footer-row">
                  <span className="kpi-status-tag completed">
                    {metrics.completedOrders} delivered
                  </span>
                  <span className="kpi-status-tag processing">
                    {metrics.processingOrders} in flight
                  </span>
                </div>
              </button>

              <button
                type="button"
                className="kpi-metric-card users-card"
                onClick={() => setActiveTab("users")}
                aria-label="View users"
              >
                <div className="kpi-card-header">
                  <div>
                    <span className="kpi-label">Registered Users</span>
                    <span className="kpi-period">Database</span>
                  </div>
                  <div className="kpi-icon-bubble purple">
                    <Users size={20} />
                  </div>
                </div>
                <div className="kpi-value-row">
                  <span className="kpi-number">{metrics.totalUsers}</span>
                </div>
                <div className="kpi-footer-row">
                  <span className="kpi-subtext">
                    {metrics.vendorsCount} vendors • {metrics.customersCount} customers
                  </span>
                </div>
              </button>

              <button
                type="button"
                className="kpi-metric-card products-card"
                onClick={() => setOverviewDetail("stock")}
                aria-label="View inventory attention details"
              >
                <div className="kpi-card-header">
                  <div>
                    <span className="kpi-label">Active Catalog Items</span>
                    <span className="kpi-period">Live catalog</span>
                  </div>
                  <div className="kpi-icon-bubble amber">
                    <Package size={20} />
                  </div>
                </div>
                <div className="kpi-value-row">
                  <span className="kpi-number">{metrics.totalProducts}</span>
                </div>
                <div className="kpi-footer-row">
                  <span className="kpi-subtext">
                    {metrics.inStockProducts} in stock •{" "}
                    <strong className="kpi-low-stock">{metrics.lowStockProducts} low</strong>
                  </span>
                </div>
              </button>
            </section>

            {/* LAYER 2 — ACTION: what needs attention right now */}
            <section className="overview-attention" aria-label="Needs attention">
              <div className="overview-attention-main">
                {/* LOW-STOCK INTELLIGENCE */}
                <div className="inventory-attention-card">
                  <div className="inventory-attention-header">
                    <div>
                      <h3 className="chart-title">Inventory attention</h3>
                      <p className="chart-subtitle">
                        Products needing restock (threshold: {LOW_STOCK_THRESHOLD})
                      </p>
                    </div>
                    <div className="inventory-attention-counts">
                      <span className="inventory-attention-count low">
                        <span className="inventory-attention-pulse">
                          {metrics.lowStockProducts}
                        </span>{" "}
                        low stock
                      </span>
                      <span className="inventory-attention-count out">
                        {outOfStockCount} out of stock
                      </span>
                      <button
                        type="button"
                        className="overview-whatsapp-btn"
                        onClick={() =>
                          setWhatsappMessage(
                            `Marvel Market stock alert: ${metrics.lowStockProducts} products are low in stock and ${outOfStockCount} are out of stock. Please review the inventory.`
                          )
                        }
                      >
                        <MessageCircle size={14} /> WhatsApp
                      </button>
                    </div>
                  </div>
                  {lowStockItems.length === 0 ? (
                    <p className="inventory-attention-empty">All products are well stocked.</p>
                  ) : (
                    <>
                      <div className="inventory-attention-summary">
                        <span className="inventory-attention-number">{lowStockItems.length}</span>
                        <span>products need attention</span>
                        <button
                          type="button"
                          className="inventory-attention-toggle"
                          onClick={() => setLowStockExpanded((v) => !v)}
                        >
                          {lowStockExpanded ? "Hide details" : "View details"}
                        </button>
                      </div>
                      {lowStockExpanded && (
                        <ul className="inventory-attention-list">
                          {lowStockItems.map((product) => (
                            <li key={product.id} className="inventory-attention-item">
                              <div className="inventory-attention-item-info">
                                <span className="inventory-attention-item-name">
                                  {displayValue(product.title)}
                                </span>
                                <span className="inventory-attention-item-meta">
                                  {product.sku || "—"} • {product.category || "Uncategorized"}
                                </span>
                              </div>
                              <span
                                className={`inventory-attention-stock ${Number(product.stock ?? 0) === 0 ? "out" : "low"}`}
                              >
                                {Number(product.stock ?? 0)} left
                              </span>
                              <button
                                type="button"
                                className="action-btn view-btn"
                                onClick={() => {
                                  handleOpenEditProduct(product);
                                  setActiveTab("products");
                                }}
                                aria-label={`Edit ${displayValue(product.title)}`}
                              >
                                <Edit2 size={14} />
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                      <div className="inventory-attention-actions">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setActiveTab("products");
                            setProductsView("inventory");
                            setProductPage(1);
                          }}
                        >
                          Go to Full Page
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              </div>
              <aside className="overview-attention-side">
                <div className="overview-queue-card">
                  <div className="chart-card-header">
                    <div>
                      <h3 className="chart-title">Fulfillment queue</h3>
                      <p className="chart-subtitle">Orders waiting for action</p>
                    </div>
                    <ClipboardList size={18} className="text-muted" />
                  </div>
                  <div className="overview-queue-list">
                    {[
                      ["pending", "Pending", salesReport.statuses.pending],
                      ["processing", "Processing", salesReport.statuses.processing],
                      ["shipped", "Shipped", salesReport.statuses.shipped],
                    ]
                      .filter(([, , count]) => Number(count) > 0)
                      .map(([status, label, count]) => (
                        <button
                          key={status}
                          type="button"
                          className="overview-queue-row"
                          onClick={() => {
                            setActiveTab("orders");
                            setOrdersView(status);
                            setOrderPage(1);
                          }}
                        >
                          <span className={`status-pill ${status}`}>
                            <span className="status-dot" />
                            {label}
                          </span>
                          <span className="overview-queue-count">
                            <span className={Number(count) > 0 ? "overview-pulse" : ""}>
                              {count || 0}
                            </span>
                          </span>
                          <ChevronRight size={14} aria-hidden="true" />
                        </button>
                      ))}
                    {[
                      salesReport.statuses.pending,
                      salesReport.statuses.processing,
                      salesReport.statuses.shipped,
                    ].every((count) => Number(count) === 0) && (
                      <p className="overview-queue-empty">No orders waiting in the queue.</p>
                    )}
                  </div>
                  <div className="overview-queue-actions">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setWhatsappMessage(
                          `Marvel Market order alert: ${salesReport.statuses.pending || 0} pending and ${salesReport.statuses.processing || 0} processing orders need attention.`
                        )
                      }
                      leftIcon={<MessageCircle size={14} />}
                    >
                      WhatsApp
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="overview-queue-action"
                      onClick={() => {
                        setActiveTab("orders");
                        setOrdersView("all");
                      }}
                      rightIcon={<ArrowUpRight size={14} />}
                    >
                      Go to Full Page
                    </Button>
                  </div>
                </div>
              </aside>
            </section>

            <Dialog
              open={Boolean(overviewDetail)}
              onOpenChange={(next) => !next && setOverviewDetail(null)}
            >
              <DialogContent className="overview-detail-drawer">
                <DialogTitle>
                  {overviewDetail === "stock" ? "Inventory attention" : "Orders needing action"}
                </DialogTitle>
                <DialogDescription>
                  {overviewDetail === "stock"
                    ? "Products currently low or out of stock. Open the full inventory page to adjust stock."
                    : "Orders waiting in pending, processing or shipped stages."}
                </DialogDescription>
                <ul className="overview-detail-list">
                  {overviewDetail === "stock"
                    ? lowStockItems.slice(0, 8).map((product) => (
                        <li key={product.id}>
                          <span>{displayValue(product.title)}</span>
                          <span className="overview-detail-meta">
                            {product.sku || "—"} • {Number(product.stock ?? 0)} left
                          </span>
                        </li>
                      ))
                    : orders
                        .filter((order) =>
                          ["pending", "processing", "shipped"].includes(
                            String(order.status || "").toLowerCase()
                          )
                        )
                        .slice(0, 8)
                        .map((order) => (
                          <li key={order.id}>
                            <span>
                              {orderRef(order)} · {displayValue(order.customer_name)}
                            </span>
                            <span className="overview-detail-meta">
                              {displayValue(order.status)} · {money(order.total_amount)}
                            </span>
                          </li>
                        ))}
                </ul>
                <div className="overview-detail-actions">
                  <Button
                    variant="outline"
                    size="sm"
                    leftIcon={<MessageCircle size={14} />}
                    onClick={() =>
                      setWhatsappMessage(
                        overviewDetail === "stock"
                          ? `Marvel Market stock alert: ${metrics.lowStockProducts} low-stock and ${outOfStockCount} out-of-stock products need attention.`
                          : `Marvel Market order alert: ${salesReport.statuses.pending || 0} pending and ${salesReport.statuses.processing || 0} processing orders need attention.`
                      )
                    }
                  >
                    WhatsApp
                  </Button>
                  <Button
                    variant="accent"
                    size="sm"
                    rightIcon={<ArrowUpRight size={14} />}
                    onClick={() => {
                      setOverviewDetail(null);
                      if (overviewDetail === "stock") {
                        setActiveTab("products");
                        setProductsView("inventory");
                      } else {
                        setActiveTab("orders");
                        setOrdersView("all");
                      }
                    }}
                  >
                    Go to Full Page
                  </Button>
                </div>
              </DialogContent>
            </Dialog>

            <WhatsAppComposer
              open={Boolean(whatsappMessage)}
              onClose={() => setWhatsappMessage(null)}
              title="Message contact on WhatsApp"
              defaultMessage={whatsappMessage || ""}
            />

            {/* SCANNAABLE BREAKDOWNS */}
            <div className="overview-section-label">
              <span>Store breakdown</span>
              <span className="overview-section-hint">Derived from the records already loaded</span>
            </div>
            <OpsReports orders={orders} products={products} users={users} />

            {/* PERFORMANCE TRENDS */}
            <div className="overview-section-label">
              <span>Performance</span>
              <span className="overview-section-hint">Trends and customer mix</span>
            </div>
            <div className="dashboard-charts-grid">
              {/* CHART 1: REVENUE & SALES TRENDS (RECHART AREA CHART) */}
              <div className="dashboard-chart-card revenue-chart-span">
                <div className="chart-card-header">
                  <div>
                    <h3 className="chart-title">Revenue & Sales Trends</h3>
                    <p className="chart-subtitle">
                      Real-time dynamic aggregation from Supabase database
                    </p>
                  </div>
                  <div className="chart-controls-group">
                    <button
                      onClick={() => setTimeRange("7d")}
                      className={`chart-pill-btn ${timeRange === "7d" ? "active" : ""}`}
                    >
                      Last 7 Days
                    </button>
                    <button
                      onClick={() => setTimeRange("30d")}
                      className={`chart-pill-btn ${timeRange === "30d" ? "active" : ""}`}
                    >
                      30 Days
                    </button>
                  </div>
                </div>
                <RevenueTrendChart data={chartData.points} />
              </div>

              {/* CHART 2: USER ROLE & DEMOGRAPHICS DISTRIBUTION */}
              <div className="dashboard-chart-card user-demographics-card">
                <div className="chart-card-header">
                  <div>
                    <h3 className="chart-title">User Distribution</h3>
                    <p className="chart-subtitle">Breakdown by assigned account roles</p>
                  </div>
                  <Users size={18} className="text-muted" />
                </div>

                <div className="role-distribution-layout">
                  <UserRolesChart
                    data={[
                      { name: "super_admin", value: metrics.superAdminsCount },
                      { name: "admin", value: metrics.adminsCount },
                      { name: "vendor", value: metrics.vendorsCount },
                      { name: "user", value: metrics.customersCount },
                    ]}
                  />
                  <div className="role-distribution-legend">
                    <div className="role-legend-item">
                      <span className="role-dot dot-superadmin" />
                      <span className="role-name">Super Admins</span>
                      <span className="role-count">{metrics.superAdminsCount}</span>
                    </div>
                    <div className="role-legend-item">
                      <span className="role-dot dot-admin" />
                      <span className="role-name">Admins</span>
                      <span className="role-count">{metrics.adminsCount}</span>
                    </div>
                    <div className="role-legend-item">
                      <span className="role-dot dot-vendor" />
                      <span className="role-name">Vendors</span>
                      <span className="role-count">{metrics.vendorsCount}</span>
                    </div>
                    <div className="role-legend-item">
                      <span className="role-dot dot-customer" />
                      <span className="role-name">Customers</span>
                      <span className="role-count">{metrics.customersCount}</span>
                    </div>
                  </div>
                </div>

                <div className="chart-card-footer-action">
                  <Button
                    variant="outline"
                    className="full-width-btn"
                    onClick={() => setActiveTab("users")}
                  >
                    Manage User Accounts Directory <ChevronRight size={14} />
                  </Button>
                </div>
              </div>
            </div>

            {/* RECENT ACTIVITY */}
            <div className="overview-section-label">
              <span>Recent activity</span>
              <span className="overview-section-hint">Latest five orders</span>
            </div>
            <div className="recent-orders-card">
              <div className="chart-card-header">
                <div>
                  <h3 className="chart-title">Recent Platform Transactions</h3>
                  <p className="chart-subtitle">Latest order records fetched live from database</p>
                </div>
                <div className="recent-orders-actions">
                  <span className="orders-counter-badge">{orders.length} Records</span>
                  <button
                    type="button"
                    className="inline-link-btn"
                    onClick={() => {
                      setActiveTab("orders");
                      setOrdersView("all");
                      setOrderSearch("");
                    }}
                  >
                    View all <ArrowUpRight size={14} />
                  </button>
                </div>
              </div>

              <div className="table-responsive-wrapper">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead scope="col">Sl. No.</TableHead>
                      <TableHead scope="col">ORDER ID</TableHead>
                      <TableHead scope="col">CUSTOMER</TableHead>
                      <TableHead scope="col">ITEMS</TableHead>
                      <TableHead scope="col">TOTAL AMOUNT</TableHead>
                      <TableHead scope="col">STATUS</TableHead>
                      <TableHead scope="col">DATE</TableHead>
                      <TableHead scope="col" className="text-right">
                        ACTION
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {orders.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={8} data-empty className="empty-table-cell">
                          <ShoppingBag size={28} className="empty-icon" />
                          <p>No orders recorded in database yet.</p>
                        </TableCell>
                      </TableRow>
                    ) : (
                      orders.slice(0, 5).map((order, idx) => (
                        <TableRow key={order.id || idx}>
                          <TableCell data-label="Sl. No." className="table-sno">
                            {idx + 1}
                          </TableCell>
                          <TableCell className="font-mono text-primary font-bold">
                            {orderRef(order)}
                          </TableCell>
                          <TableCell>
                            <div className="customer-info-cell">
                              <span className="customer-name">
                                {displayValue(order.customer_name)}
                              </span>
                              <span className="customer-email">
                                {displayValue(order.customer_email)}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell>{orderItemsCell(order)}</TableCell>
                          <TableCell className="font-bold text-emerald">
                            {money(order.total_amount)}
                          </TableCell>
                          <TableCell>
                            <span
                              className={`status-pill ${String(order.status || "").toLowerCase()}`}
                            >
                              <span className="status-dot"></span>
                              {displayValue(order.status)}
                            </span>
                          </TableCell>
                          <TableCell className="text-muted text-sm">
                            {formatAdminDate(order.created_at)}
                          </TableCell>
                          <TableCell className="text-right">
                            <button
                              type="button"
                              className="action-btn view-btn"
                              onClick={() => {
                                setActiveTab("orders");
                                setOrdersView("all");
                                setOrderSearch(orderRef(order));
                                setOrderPage(1);
                              }}
                              aria-label={`View order ${orderRef(order)}`}
                            >
                              <Eye size={14} />
                            </button>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </div>
          </div>
        )}
        {!dataUnavailable && activeTab === "dashboard" && dashboardView === "sales" && (
          <div className="dashboard-tab-view animate-fade-in">
            {/* Report Export Toolbar */}
            <div className="report-export-toolbar">
              <div className="report-export-title-group">
                <h2 className="report-export-heading">Sales &amp; Operations Report</h2>
                <span className="report-export-sub">
                  Download real platform metrics and orders in CSV, Excel, or PDF format
                </span>
              </div>
              <div className="report-export-actions">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="accent"
                      size="sm"
                      leftIcon={<Download size={14} />}
                      rightIcon={<ChevronDown size={14} />}
                      id="admin-export-report-btn"
                    >
                      Download Report
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="admin-export-dropdown">
                    <DropdownMenuItem
                      onClick={() => handleExportReport("csv")}
                      icon={<Download size={14} />}
                    >
                      Download CSV (.csv)
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => handleExportReport("excel")}
                      icon={<FileSpreadsheet size={14} />}
                    >
                      Download Excel (.xlsx)
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => handleExportReport("pdf")}
                      icon={<Printer size={14} />}
                    >
                      Download PDF Document (.pdf)
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>

            {/* Sales window KPI cards */}
            <div className="sales-mini-grid">
              <div className="sales-mini-card teal">
                <span className="sales-mini-label">Today Orders</span>
                <span className="sales-mini-value">
                  {formatCurrency(salesReport.windows.today.revenue)}
                </span>
                <span className="sales-mini-sub">
                  {salesReport.windows.today.orders} orders today
                </span>
              </div>
              <div className="sales-mini-card orange">
                <span className="sales-mini-label">Yesterday Orders</span>
                <span className="sales-mini-value">
                  {formatCurrency(salesReport.windows.yesterday.revenue)}
                </span>
                <span className="sales-mini-sub">
                  {salesReport.windows.yesterday.orders} orders yesterday
                </span>
              </div>
              <div className="sales-mini-card blue">
                <span className="sales-mini-label">This Month</span>
                <span className="sales-mini-value">
                  {formatCurrency(salesReport.windows.thisMonth.revenue)}
                </span>
                <span className="sales-mini-sub">
                  {salesReport.windows.thisMonth.orders} orders this month
                </span>
              </div>
              <div className="sales-mini-card green">
                <span className="sales-mini-label">Last Month</span>
                <span className="sales-mini-value">
                  {formatCurrency(salesReport.windows.lastMonth.revenue)}
                </span>
                <span className="sales-mini-sub">
                  {salesReport.windows.lastMonth.orders} orders last month
                </span>
              </div>
            </div>

            {/* Row 1: Orders & Revenue Trends + Best Selling Products */}
            <div className="reports-grid-2">
              <div className="report-card">
                <div className="chart-card-header">
                  <div>
                    <h3 className="chart-title">Orders &amp; Revenue</h3>
                    <p className="chart-subtitle">
                      Dynamic timeline of orders and platform revenue
                    </p>
                  </div>
                  <div className="chart-controls-group">
                    <button
                      onClick={() => setSalesTimeRange("7d")}
                      className={`chart-pill-btn ${salesTimeRange === "7d" ? "active" : ""}`}
                    >
                      7D
                    </button>
                    <button
                      onClick={() => setSalesTimeRange("30d")}
                      className={`chart-pill-btn ${salesTimeRange === "30d" ? "active" : ""}`}
                    >
                      30D
                    </button>
                    <button
                      onClick={() => setSalesTimeRange("all")}
                      className={`chart-pill-btn ${salesTimeRange === "all" ? "active" : ""}`}
                    >
                      All Time (Monthly)
                    </button>
                  </div>
                </div>
                <OrdersPlusRevenueChart data={salesChartData} />
              </div>
              <div className="report-card">
                <div className="chart-card-header">
                  <div>
                    <h3 className="chart-title">Best Selling Products</h3>
                    <p className="chart-subtitle">Ranked by revenue from order line items</p>
                  </div>
                  <Star size={18} className="text-muted" />
                </div>
                <BestSellersChart data={salesReport.sellers} />
              </div>
            </div>

            {/* Row 2: Customer Retention & Top Buyers + Category Sales Distribution */}
            <div className="reports-grid-2">
              <div className="report-card">
                <div className="chart-card-header">
                  <div>
                    <h3 className="chart-title">Customer Retention &amp; Top Buyers</h3>
                    <p className="chart-subtitle">Shoppers who ordered more than once</p>
                  </div>
                  <Repeat size={18} className="text-muted" />
                </div>
                <p className="console-repeat-summary">
                  <strong>{salesReport.repeat.repeatRate.toFixed(1)}%</strong>
                  {` of ${salesReport.repeat.totalCustomers} customers bought more than once`}
                </p>
                {salesReport.repeat.top.length === 0 ? (
                  <p className="report-empty">No repeat buyers yet.</p>
                ) : (
                  salesReport.repeat.top.map((buyer) => (
                    <div key={buyer.key} className="repeat-row">
                      <div className="repeat-avatar">{displayInitial(buyer.name)}</div>
                      <div className="repeat-info">
                        <div className="repeat-name">{displayValue(buyer.name)}</div>
                        <div className="repeat-meta">
                          {displayValue(buyer.email)} • {buyer.orders} orders
                        </div>
                      </div>
                      <span className="topseller-rev">{formatCurrency(buyer.spent)}</span>
                      <span className="repeat-badge">Repeat</span>
                    </div>
                  ))
                )}
              </div>
              <div className="report-card">
                <div className="chart-card-header">
                  <div>
                    <h3 className="chart-title">Category Revenue Distribution</h3>
                    <p className="chart-subtitle">Sales contribution by merchandise category</p>
                  </div>
                  <Layers size={18} className="text-muted" />
                </div>
                <CategoryShareChart data={salesReport.categoryShare} />
              </div>
            </div>

            {/* Row 3: Inventory Valuation & Order Fulfillment Pipeline */}
            <div className="reports-grid-2">
              <div className="report-card">
                <div className="chart-card-header">
                  <div>
                    <h3 className="chart-title">Inventory Snapshot</h3>
                    <p className="chart-subtitle">Stock availability and catalog asset value</p>
                  </div>
                  <Boxes size={18} className="text-muted" />
                </div>
                <InventoryChart
                  data={salesReport.inventory}
                  onSelectFilter={(stockFilterKey) => {
                    setActiveTab("products");
                    setProductsView("list");
                    setProductStockFilter(stockFilterKey);
                    setProductPage(1);
                  }}
                />
                <div className="chart-card-footer-action">
                  <Button
                    variant="outline"
                    className="full-width-btn"
                    onClick={() => {
                      setActiveTab("products");
                      setProductsView("list");
                      setProductStockFilter("all");
                    }}
                  >
                    Manage Product Catalog <ChevronRight size={14} />
                  </Button>
                </div>
              </div>
              <div className="report-card">
                <div className="chart-card-header">
                  <div>
                    <h3 className="chart-title">Order Fulfillment Pipeline</h3>
                    <p className="chart-subtitle">Dispatch, delivery, and cancellation stages</p>
                  </div>
                  <ClipboardList size={18} className="text-muted" />
                </div>
                <OrderStatusChart
                  data={salesReport.statuses}
                  onSelectStatus={(statusKey) => {
                    setActiveTab("orders");
                    setOrdersView(statusKey);
                    setOrderPage(1);
                  }}
                />
                <div className="chart-card-footer-action">
                  <Button
                    variant="outline"
                    className="full-width-btn"
                    onClick={() => {
                      setActiveTab("orders");
                      setOrdersView("all");
                    }}
                  >
                    Manage Orders Pipeline <ChevronRight size={14} />
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================================================== */}
        {/* TAB 2: USERS MANAGEMENT (Add, View, Edit, Roles)   */}
        {/* ================================================== */}
        {!dataUnavailable && activeTab === "users" && (
          <div className="users-tab-view animate-fade-in">
            {/* SEARCH & FILTERS CONTROL BAR */}
            <div className="users-control-toolbar">
              <SearchInput
                value={searchUser}
                onValueChange={(next) => {
                  setSearchUser(next);
                  setUserPage(1);
                }}
                placeholder="Search by name, email, role, or store..."
                ariaLabel="Search users"
                clearLabel="Clear user search"
              />

              <div className="toolbar-filters-group">
                {/* Role Filter */}
                <div className="filter-select-wrapper">
                  <Filter size={14} className="filter-icon" />
                  <select
                    value={roleFilter}
                    onChange={(e) => {
                      setRoleFilter(e.target.value);
                      setUserPage(1);
                    }}
                    className="filter-dropdown"
                  >
                    <option value="all">All Roles</option>
                    <option value="super_admin">Super Admin</option>
                    <option value="admin">Platform Admin</option>
                    <option value="vendor">Vendor / Seller</option>
                    <option value="user">Customer</option>
                  </select>
                </div>

                {/* Status Filter */}
                <div className="filter-select-wrapper">
                  <select
                    value={statusFilter}
                    onChange={(e) => {
                      setStatusFilter(e.target.value);
                      setUserPage(1);
                    }}
                    className="filter-dropdown"
                  >
                    <option value="all">All Statuses</option>
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                    <option value="pending">Pending</option>
                  </select>
                </div>

                {/* Sort Order */}
                <div className="filter-select-wrapper">
                  <ArrowUpDown size={14} className="filter-icon" />
                  <select
                    id="user-sort-order"
                    aria-label="Sort users"
                    value={userSortOrder}
                    onChange={(e) => {
                      setUserSortOrder(e.target.value);
                      setUserPage(1);
                    }}
                    className="filter-dropdown"
                  >
                    <option value="name_asc">Sort: Name (A to Z)</option>
                    <option value="name_desc">Sort: Name (Z to A)</option>
                    <option value="role">Sort: By Role</option>
                    <option value="newest">Sort: Newest First</option>
                  </select>
                </div>

                {(searchUser ||
                  roleFilter !== "all" ||
                  statusFilter !== "all" ||
                  userSortOrder !== "name_asc") && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchUser("");
                      setRoleFilter("all");
                      setStatusFilter("all");
                      setUserSortOrder("name_asc");
                      setUserPage(1);
                    }}
                    className="reset-filters-btn"
                    title="Reset user filters"
                  >
                    <RotateCcw size={13} />
                    <span>Reset</span>
                  </button>
                )}
              </div>
            </div>

            {/* ============================================ */}
            {/* USER FORMS — inline panels, above the table  */}
            {/* ============================================ */}
            <CreateUserForm
              isOpen={showAddUserModal}
              onClose={() => {
                setShowAddUserModal(false);
                setAddUserErrors({});
              }}
              form={addUserForm}
              setForm={setAddUserForm}
              onSubmit={handleCreateUser}
              loading={addUserLoading}
              isSuperAdmin={isSuperAdmin}
              showPassword={showPassword}
              setShowPassword={setShowPassword}
              onGeneratePassword={generateRandomPassword}
              errors={addUserErrors}
              clearError={(field) => setAddUserErrors((prev) => ({ ...prev, [field]: undefined }))}
            />

            <ViewUserPanel
              user={viewingUser}
              onClose={() => setViewingUser(null)}
              renderRoleBadge={renderRoleBadge}
              renderStatusBadge={renderStatusBadge}
              onEdit={(target) => {
                setViewingUser(null);
                handleOpenEditUser(target);
              }}
              onResetPassword={(target) => {
                setViewingUser(null);
                setResetTargetUser(target);
                setResetNewPassword("");
              }}
              onToggleStatus={(id, status, name) => handleToggleStatus(id, status, name)}
              onCopyId={(id) => {
                navigator.clipboard.writeText(id);
                addToast({
                  title: "Copied",
                  message: "User ID copied to clipboard.",
                  type: "info",
                });
              }}
            />

            <EditUserForm
              user={editingUser}
              onClose={() => setEditingUser(null)}
              form={editUserForm}
              setForm={setEditUserForm}
              onSubmit={handleSaveEditUser}
              loading={editUserLoading}
              isSuperAdmin={isSuperAdmin}
            />

            <ResetPasswordForm
              user={resetTargetUser}
              onClose={() => setResetTargetUser(null)}
              newPassword={resetNewPassword}
              setNewPassword={setResetNewPassword}
              onSubmit={handleResetPassword}
              loading={resetPasswordLoading}
            />

            <AdminConfirmStrip
              open={Boolean(deletingUser)}
              title={`Delete '${deletingUser ? deletingUser.full_name || deletingUser.email : ""}'?`}
              message="The user will immediately lose access to Marvel platform services. This cannot be undone."
              destructive
              pending={deleteLoading}
              onCancel={() => setDeletingUser(null)}
              onConfirm={handleDeleteUser}
              confirmLabel="Permanently Delete"
            />

            {/* USERS DATA TABLE */}
            <div className="users-table-card console-table-card">
              <div className="table-card-top-info">
                <span className="results-count">
                  Showing <strong>{filteredUsers.length}</strong> of <strong>{users.length}</strong>{" "}
                  registered accounts in Supabase DB
                </span>
                <div className="table-actions-right">
                  <button
                    onClick={loadDashboardData}
                    className="refresh-icon-btn"
                    title="Refresh user list from database"
                  >
                    <RefreshCw size={14} className={refreshing ? "spin-animation" : ""} />
                  </button>
                </div>
              </div>

              <div className="table-responsive-wrapper">
                <Table className="users-table ui-table--cards">
                  <TableHeader>
                    <TableRow>
                      <TableHead scope="col">Sl. No.</TableHead>
                      <TableHead scope="col">USER</TableHead>
                      <TableHead scope="col">ROLE</TableHead>
                      <TableHead scope="col">STATUS</TableHead>
                      <TableHead scope="col">STORE / PLAN</TableHead>
                      <TableHead scope="col">JOINED</TableHead>
                      <TableHead scope="col" className="text-right">
                        ACTIONS
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {paginatedUsers.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={7} data-empty className="empty-table-cell">
                          <Users size={32} className="empty-icon" />
                          <p>No user accounts found matching your filters.</p>
                          <Button
                            variant="outline"
                            onClick={() => {
                              setSearchUser("");
                              setRoleFilter("all");
                              setStatusFilter("all");
                            }}
                            className="mt-2"
                          >
                            Reset Filters
                          </Button>
                        </TableCell>
                      </TableRow>
                    ) : (
                      paginatedUsers.map((userItem, index) => (
                        <TableRow key={userItem.id} className="user-table-row">
                          {/* Sl. No. */}
                          <TableCell data-label="Sl. No." className="table-sno">
                            {(userPage - 1) * usersPerPage + index + 1}
                          </TableCell>

                          {/* User Avatar + Name + Email */}
                          <TableCell>
                            <div className="user-profile-cell">
                              <div className={`user-table-avatar ${userItem.role}`}>
                                {displayInitial(userItem.full_name || userItem.email)}
                              </div>
                              <div className="user-meta-column">
                                <span className="user-full-name">
                                  {displayValue(userItem.full_name)}
                                </span>
                                <span className="user-email-text">
                                  {displayValue(userItem.email)}
                                </span>
                              </div>
                            </div>
                          </TableCell>

                          {/* Role Badge */}
                          <TableCell data-label="Role">{renderRoleBadge(userItem.role)}</TableCell>

                          {/* Status Badge */}
                          <TableCell data-label="Status">
                            {renderStatusBadge(userItem.status)}
                          </TableCell>

                          {/* Store / Plan Info */}
                          <TableCell data-label="Store / Plan">
                            <div className="store-plan-info">
                              {userItem.role === "vendor" ? (
                                <span className="store-name-tag">
                                  <Store size={12} />
                                  {displayValue(userItem.store_name)}
                                </span>
                              ) : (
                                <span className="plan-name-tag">{displayValue(userItem.plan)}</span>
                              )}
                            </div>
                          </TableCell>

                          {/* Joined Date */}
                          <TableCell className="text-muted text-sm font-mono" data-label="Joined">
                            {formatAdminDate(userItem.created_at)}
                          </TableCell>

                          {/* ACTION BUTTONS (VIEW, EDIT, ROLE, PASSWORD, DELETE) */}
                          <TableCell className="text-right">
                            <div className="user-actions-row">
                              {/* 1. VIEW USER BUTTON */}
                              <button
                                onClick={() => setViewingUser(userItem)}
                                className="action-btn view-btn"
                                title="View User Details"
                              >
                                <Eye size={15} />
                              </button>

                              {/* 2. EDIT USER BUTTON */}
                              <button
                                onClick={() => handleOpenEditUser(userItem)}
                                className="action-btn edit-btn"
                                title="Edit User Details"
                              >
                                <Edit2 size={15} />
                              </button>

                              {/* 3. RESET PASSWORD BUTTON */}
                              <button
                                onClick={() => {
                                  setResetTargetUser(userItem);
                                  setResetNewPassword("");
                                }}
                                className="action-btn key-btn"
                                title="Reset User Password"
                              >
                                <Key size={15} />
                              </button>

                              {/* 4. DELETE USER BUTTON */}
                              <button
                                onClick={() => setDeletingUser(userItem)}
                                className="action-btn delete-btn"
                                title="Delete User Account"
                                disabled={userItem.id === currentUser?.id}
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>

              {/* TABLE PAGINATION */}
              {totalUserPages > 1 && (
                <div className="table-pagination-footer">
                  <span className="pagination-info">
                    Page {userPage} of {totalUserPages}
                  </span>
                  <div className="pagination-buttons">
                    <Button
                      variant="outline"
                      disabled={userPage === 1}
                      onClick={() => setUserPage((p) => Math.max(1, p - 1))}
                    >
                      Previous
                    </Button>
                    <Button
                      variant="outline"
                      disabled={userPage === totalUserPages}
                      onClick={() => setUserPage((p) => Math.min(totalUserPages, p + 1))}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================================================== */}
        {/* TAB 2.5: PRODUCT INVENTORY (stock watchlist + writes)  */}
        {/* ================================================== */}
        {!dataUnavailable && activeTab === "products" && productsView === "inventory" && (
          <div className="dashboard-tab-view animate-fade-in">
            <InventoryTools
              products={products}
              threshold={inventoryThreshold}
              onThresholdChange={setInventoryThreshold}
              onAdjustStock={handleAdjustStock}
              onBulkAdjustStock={handleBulkAdjustStock}
            />
          </div>
        )}

        {/* ================================================== */}
        {/* TAB 3: PRODUCT CATALOG (list, add, edit, feature)  */}
        {/* ================================================== */}
        {!dataUnavailable && activeTab === "products" && productsView !== "inventory" && (
          <div className="dashboard-tab-view animate-fade-in">
            <div className="report-pills-row">
              <button
                type="button"
                onClick={() => {
                  setProductStockFilter("all");
                  setProductPage(1);
                }}
                className={`chart-pill-btn ${productStockFilter === "all" ? "active" : ""}`}
              >
                All Items <span className="pill-count">{productCounts.total}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setProductStockFilter("healthy");
                  setProductPage(1);
                }}
                className={`chart-pill-btn ${productStockFilter === "healthy" ? "active" : ""}`}
              >
                Healthy Stock <span className="pill-count">{productCounts.healthy}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setProductStockFilter("low");
                  setProductPage(1);
                }}
                className={`chart-pill-btn ${productStockFilter === "low" ? "active" : ""}`}
              >
                Low Stock <span className="pill-count">{productCounts.low}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setProductStockFilter("out");
                  setProductPage(1);
                }}
                className={`chart-pill-btn ${productStockFilter === "out" ? "active" : ""}`}
              >
                Out of Stock <span className="pill-count">{productCounts.out}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setProductStockFilter("featured");
                  setProductPage(1);
                }}
                className={`chart-pill-btn ${productStockFilter === "featured" ? "active" : ""}`}
              >
                Featured <span className="pill-count">{productCounts.featured}</span>
              </button>
            </div>

            <div className="products-toolbar">
              <SearchInput
                value={productSearch}
                onValueChange={(next) => {
                  setProductSearch(next);
                  setProductPage(1);
                }}
                placeholder="Search catalog by title, category, SKU, or code..."
                ariaLabel="Search the product catalog"
                clearLabel="Clear product search"
              />
              <div className="products-toolbar-filters">
                <div className="filter-select-wrapper">
                  <Filter size={14} className="filter-icon" />
                  <select
                    id="product-category-filter"
                    aria-label="Filter by category"
                    value={productCategoryFilter}
                    onChange={(e) => {
                      setProductCategoryFilter(e.target.value);
                      setProductPage(1);
                    }}
                    className="filter-dropdown"
                  >
                    <option value="all">All Categories ({uniqueCategories.length})</option>
                    {uniqueCategories.map((cat) => (
                      <option key={cat.name} value={cat.name}>
                        {cat.name} ({cat.count})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="filter-select-wrapper">
                  <select
                    id="product-stock-dropdown"
                    aria-label="Filter by stock status"
                    value={productStockFilter}
                    onChange={(e) => {
                      setProductStockFilter(e.target.value);
                      setProductPage(1);
                    }}
                    className="filter-dropdown"
                  >
                    <option value="all">All Stock Statuses</option>
                    <option value="healthy">Healthy Stock (&gt;5)</option>
                    <option value="low">Low Stock (1–5)</option>
                    <option value="out">Out of Stock (0)</option>
                    <option value="featured">Featured Only</option>
                  </select>
                </div>

                <div className="filter-select-wrapper">
                  <ArrowUpDown size={14} className="filter-icon" />
                  <select
                    id="product-sort-order"
                    aria-label="Sort products"
                    value={productSortOrder}
                    onChange={(e) => {
                      setProductSortOrder(e.target.value);
                      setProductPage(1);
                    }}
                    className="filter-dropdown"
                  >
                    <option value="newest">Sort: Newest First</option>
                    <option value="stock_asc">Sort: Stock (Low to High)</option>
                    <option value="stock_desc">Sort: Stock (High to Low)</option>
                    <option value="price_asc">Sort: Price (Low to High)</option>
                    <option value="price_desc">Sort: Price (High to Low)</option>
                    <option value="title_asc">Sort: Title (A to Z)</option>
                    <option value="title_desc">Sort: Title (Z to A)</option>
                  </select>
                </div>

                {(productSearch ||
                  productStockFilter !== "all" ||
                  productCategoryFilter !== "all" ||
                  productSortOrder !== "newest") && (
                  <button
                    type="button"
                    onClick={() => {
                      setProductSearch("");
                      setProductStockFilter("all");
                      setProductCategoryFilter("all");
                      setProductSortOrder("newest");
                      setProductPage(1);
                    }}
                    className="reset-filters-btn"
                    title="Reset all filters"
                  >
                    <RotateCcw size={13} />
                    <span>Reset</span>
                  </button>
                )}

                <div className="console-page-size">
                  <label htmlFor="product-page-size" className="text-muted font-medium">
                    Show:
                  </label>
                  <select
                    id="product-page-size"
                    value={productPageSize}
                    onChange={(e) => {
                      setProductPageSize(Number(e.target.value));
                      setProductPage(1);
                    }}
                    className="form-select-field console-page-size-select"
                  >
                    <option value={25}>25</option>
                    <option value={50}>50</option>
                    <option value={100}>100</option>
                    <option value={10}>10</option>
                  </select>
                </div>
              </div>
            </div>

            {productsView === "add" && (
              <AdminInlinePanel
                title={editingProduct ? "Edit Product" : "Add Product"}
                subtitle={
                  editingProduct
                    ? "Updates go live on the storefront immediately."
                    : "New products publish straight to the storefront."
                }
                tone="emerald"
                onClose={() => {
                  setEditingProduct(null);
                  setProductErrors({});
                  setProductsView("list");
                }}
                closeLabel="Close the product form"
              >
                <form
                  onSubmit={handleSaveProduct}
                  className="admin-inline-form console-product-form"
                  noValidate
                >
                  <div className="form-group-row">
                    <div className="form-group">
                      <label
                        className={`form-label console-form-label${
                          productErrors.title ? " console-form-label--error" : ""
                        }`}
                        htmlFor="product-form-title"
                      >
                        Product Title <RequiredMark />
                      </label>
                      <Input
                        id="product-form-title"
                        required
                        type="text"
                        placeholder="e.g. Aurora Wireless Speaker"
                        value={productForm.title}
                        className={productErrors.title ? "console-field-invalid" : undefined}
                        onChange={(e) => {
                          const val = e.target.value;
                          setProductForm((prev) => ({
                            ...prev,
                            title: val,
                            sku: prev.sku ? prev.sku : generateProductCode(val, prev.category),
                            code: prev.code ? prev.code : generateProductCode(val, prev.category),
                          }));
                          clearProductError("title");
                        }}
                      />
                      {productErrors.title && (
                        <span className="field-error-text console-field-error">
                          <AlertCircle size={13} color="#dc2626" />
                          {productErrors.title}
                        </span>
                      )}
                    </div>
                    <div className="form-group">
                      <label className="form-label" htmlFor="product-form-code">
                        Item code
                      </label>
                      <Input
                        id="product-form-code"
                        type="text"
                        placeholder="e.g. FAS379"
                        value={productForm.code}
                        onChange={(e) => {
                          setProductForm((prev) => ({ ...prev, code: e.target.value }));
                        }}
                      />
                      <span className="console-form-hint">
                        Badge shown on the storefront. Stored in the catalogue.
                      </span>
                    </div>
                    <div className="form-group">
                      <label className="form-label" htmlFor="product-form-sku">
                        SKU
                      </label>
                      <Input
                        id="product-form-sku"
                        type="text"
                        placeholder="e.g. MRV-HEADP-ABC123"
                        value={productForm.sku}
                        onChange={(e) => {
                          setProductForm((prev) => ({ ...prev, sku: e.target.value }));
                        }}
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label" htmlFor="product-form-category">
                        Category{" "}
                      </label>
                      <CategoryPicker
                        id="product-form-category"
                        value={productForm.category_id}
                        label={productForm.category}
                        onChange={(id, name) =>
                          setProductForm((prev) => ({
                            ...prev,
                            category_id: id,
                            category: name ?? prev.category,
                            sku: prev.sku
                              ? prev.sku
                              : generateProductCode(prev.title, name ?? prev.category),
                            code: prev.code
                              ? prev.code
                              : generateProductCode(prev.title, name ?? prev.category),
                          }))
                        }
                      />
                    </div>
                  </div>
                  <div className="form-group-row">
                    <div className="form-group">
                      <label
                        className={`form-label console-form-label${
                          productErrors.price ? " console-form-label--error" : ""
                        }`}
                        htmlFor="product-form-price"
                      >
                        Price (₹) <RequiredMark />
                      </label>
                      <Input
                        id="product-form-price"
                        required
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="e.g. 4999"
                        value={productForm.price}
                        className={productErrors.price ? "console-field-invalid" : undefined}
                        onChange={(e) => {
                          setProductForm((prev) => ({ ...prev, price: e.target.value }));
                          clearProductError("price");
                        }}
                      />
                      {productErrors.price && (
                        <span className="field-error-text console-field-error">
                          <AlertCircle size={13} color="#dc2626" />
                          {productErrors.price}
                        </span>
                      )}
                    </div>
                    <div className="form-group">
                      <label className="form-label" htmlFor="product-form-original_price">
                        Original Price (₹){" "}
                      </label>
                      <Input
                        id="product-form-original_price"
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="e.g. 5999"
                        value={productForm.original_price}
                        onChange={(e) =>
                          setProductForm((prev) => ({
                            ...prev,
                            original_price: e.target.value,
                          }))
                        }
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label" htmlFor="product-form-stock">
                        Stock Units{" "}
                      </label>
                      <Input
                        id="product-form-stock"
                        type="number"
                        min="0"
                        step="1"
                        placeholder="e.g. 25"
                        value={productForm.stock}
                        onChange={(e) =>
                          setProductForm((prev) => ({ ...prev, stock: e.target.value }))
                        }
                      />
                    </div>
                  </div>
                  <div className="form-group">
                    <label
                      className={`form-label console-form-label${
                        productErrors.image_url ? " console-form-label--error" : ""
                      }`}
                      htmlFor="product-form-image_url"
                    >
                      Product Image <RequiredMark />
                    </label>
                    <input
                      id="product-form-image_url"
                      type="file"
                      accept="image/*"
                      required
                      onChange={handleProductImageUpload}
                      className={`form-select-field${
                        productErrors.image_url ? " console-field-invalid" : ""
                      }`}
                    />
                    {productErrors.image_url && (
                      <span className="field-error-text console-field-error">
                        <AlertCircle size={13} color="#dc2626" />
                        {productErrors.image_url}
                      </span>
                    )}
                    {productForm.image_url && (
                      <div className="console-image-preview">
                        <img
                          src={productForm.image_url}
                          alt="Product preview"
                          className="console-image-preview-thumb"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setProductForm((prev) => ({ ...prev, image_url: "" }));
                            setProductErrors((prev) => ({
                              ...prev,
                              image_url: "Product image is required.",
                            }));
                          }}
                          className="btn-cancel-red console-remove-image-btn"
                        >
                          Remove Image
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="form-group">
                    <label
                      className={`form-label console-form-label${
                        productErrors.description ? " console-form-label--error" : ""
                      }`}
                      htmlFor="product-form-description"
                    >
                      Description <RequiredMark />
                    </label>
                    <textarea
                      id="product-form-description"
                      rows={3}
                      required
                      className={`form-select-field console-product-description${
                        productErrors.description ? " console-field-invalid" : ""
                      }`}
                      placeholder="Product description is required"
                      value={productForm.description}
                      onChange={(e) => {
                        setProductForm((prev) => ({ ...prev, description: e.target.value }));
                        clearProductError("description");
                      }}
                    />
                    {productErrors.description && (
                      <span className="field-error-text console-field-error">
                        <AlertCircle size={13} color="#dc2626" />
                        {productErrors.description}
                      </span>
                    )}
                  </div>
                  <ProductVariantsEditor
                    value={{
                      variants: productForm.variants,
                      combinations: productForm.combinations,
                    }}
                    onChange={(next) => setProductForm((prev) => ({ ...prev, ...next }))}
                    category={productForm.category}
                    categoryId={productForm.category_id ?? null}
                    productPrice={Number(productForm.price) || 0}
                    productStock={Number(productForm.stock) || 0}
                  />
                  <div className="admin-inline-actions">
                    <Button
                      type="button"
                      variant="outline"
                      className="btn-cancel-red"
                      onClick={() => {
                        setEditingProduct(null);
                        setProductErrors({});
                        setProductsView("list");
                      }}
                    >
                      Cancel
                    </Button>
                    <Button type="submit" disabled={productSaving} className="submit-primary-btn">
                      {productSaving ? (
                        <>
                          <RefreshCw size={15} className="spin-animation" /> Saving...
                        </>
                      ) : (
                        <>
                          <Check size={16} /> {editingProduct ? "Save Changes" : "Publish Product"}
                        </>
                      )}
                    </Button>
                  </div>
                </form>
              </AdminInlinePanel>
            )}

            <div className="users-table-card console-table-card">
              <div className="table-card-top-info">
                <span className="results-count">
                  Showing{" "}
                  <strong>
                    {filteredProducts.length > 0 ? productStartIndex + 1 : 0}–
                    {Math.min(productStartIndex + productPageSize, filteredProducts.length)}
                  </strong>{" "}
                  of <strong>{filteredProducts.length}</strong> catalog items{" "}
                  {filteredProducts.length !== products.length && `(Total: ${products.length})`}
                </span>
                {totalProductPages > 1 && (
                  <span className="text-muted text-sm">
                    Page <strong>{validProductPage}</strong> of <strong>{totalProductPages}</strong>
                  </span>
                )}
              </div>
              <div className="table-responsive-wrapper">
                <Table className="ui-table--cards">
                  <TableHeader>
                    <TableRow>
                      <TableHead scope="col">Sl. No.</TableHead>
                      <TableHead scope="col">PRODUCT</TableHead>
                      <TableHead scope="col">CATEGORY</TableHead>
                      <TableHead scope="col">PRICE</TableHead>
                      <TableHead scope="col">STOCK</TableHead>
                      <TableHead scope="col">FEATURED</TableHead>
                      <TableHead scope="col" className="text-right">
                        ACTIONS
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {paginatedProducts.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={7} data-empty className="empty-table-cell">
                          <Package size={28} className="empty-icon" />
                          <p>
                            {productSearch
                              ? `No products match "${productSearch}".`
                              : "No products found. Add your first product to the catalog."}
                          </p>
                          {productSearch && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setProductSearch("");
                                setProductPage(1);
                              }}
                              className="console-empty-action"
                            >
                              Clear Search
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    ) : (
                      paginatedProducts.map((prod, index) => {
                        const stockCount = parseInt(prod.stock, 10) || 0;
                        return (
                          <TableRow key={prod.id}>
                            <TableCell data-label="Sl. No." className="table-sno">
                              {productStartIndex + index + 1}
                            </TableCell>
                            <TableCell>
                              <div className="product-cell">
                                {prod.image_url || prod.image ? (
                                  <img
                                    src={prod.image_url || prod.image}
                                    alt={prod.title}
                                    className="product-thumb"
                                  />
                                ) : null}
                                <div>
                                  <div className="product-title-text">
                                    {displayValue(prod.title)}
                                  </div>
                                  <div className="product-sku-text">
                                    {prod.sku || prod.code ? (
                                      <span className="product-code-badge">
                                        Code: {displayValue(prod.code || prod.sku)}
                                      </span>
                                    ) : (
                                      displayValue(prod.sku)
                                    )}
                                  </div>
                                </div>
                              </div>
                            </TableCell>
                            <TableCell data-label="Category">
                              {displayValue(prod.category)}
                            </TableCell>
                            <TableCell className="font-bold" data-label="Price">
                              {money(prod.price)}
                              {prod.original_price ? (
                                <span className="text-muted text-sm">
                                  {" "}
                                  <s>{money(prod.original_price)}</s>
                                </span>
                              ) : null}
                            </TableCell>
                            <TableCell data-label="Stock">
                              {prod.stock === null ||
                              prod.stock === undefined ||
                              String(prod.stock).trim() === "" ? (
                                EMPTY
                              ) : (
                                <span
                                  className={`stock-pill ${stockCount <= 0 ? "out" : isLowStock(stockCount) ? "low" : "ok"}`}
                                >
                                  {stockCount} in stock
                                </span>
                              )}
                            </TableCell>
                            <TableCell data-label="Featured">
                              <button
                                className="feature-star-btn"
                                onClick={() => handleToggleFeatured(prod)}
                                title={
                                  prod.is_featured ? "Remove featured flag" : "Mark as featured"
                                }
                                aria-label={
                                  prod.is_featured
                                    ? `Unmark ${prod.title} as featured`
                                    : `Mark ${prod.title} as featured`
                                }
                                aria-pressed={!!prod.is_featured}
                              >
                                <Star
                                  size={17}
                                  color={prod.is_featured ? "#f59e0b" : "#cbd5e1"}
                                  fill={prod.is_featured ? "#f59e0b" : "none"}
                                />
                              </button>
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="user-actions-row">
                                <button
                                  onClick={() => handleOpenEditProduct(prod)}
                                  className="action-btn edit-btn"
                                  title="Edit product"
                                >
                                  <Edit2 size={15} />
                                </button>
                                <button
                                  onClick={() => handleDeleteProduct(prod.id, prod.title)}
                                  className="action-btn delete-btn"
                                  title="Delete product"
                                >
                                  <Trash2 size={15} />
                                </button>
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </div>

              {totalProductPages > 1 && (
                <div className="table-pagination-footer">
                  <div className="text-sm text-muted">
                    Showing{" "}
                    <strong>
                      {productStartIndex + 1}–
                      {Math.min(productStartIndex + productPageSize, filteredProducts.length)}
                    </strong>{" "}
                    of <strong>{filteredProducts.length}</strong> items
                  </div>
                  <ConsolePagination
                    currentPage={validProductPage}
                    totalPages={totalProductPages}
                    onPageChange={setProductPage}
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================================================== */}
        {/* TAB 4: ORDERS PIPELINE (filter + fulfillment)      */}
        {/* ================================================== */}
        {!dataUnavailable && activeTab === "orders" && (
          <div className="dashboard-tab-view animate-fade-in">
            <div className="users-control-toolbar">
              <SearchInput
                value={orderSearch}
                onValueChange={(val) => {
                  setOrderSearch(val);
                  setOrderPage(1);
                }}
                placeholder="Search orders by reference, customer, or item..."
                ariaLabel="Search orders"
                clearLabel="Clear order search"
              />
              <Button
                type="button"
                variant="primary"
                size="sm"
                className="orders-search-btn"
                onClick={() => {
                  setOrderPage(1);
                  document.querySelector('input[aria-label="Search orders"]')?.focus();
                }}
                leftIcon={<Filter size={14} />}
              >
                Search
              </Button>
              <div className="toolbar-filters-group">
                {(orderSearch || ordersView !== "all") && (
                  <button
                    type="button"
                    onClick={() => {
                      setOrderSearch("");
                      setOrdersView("all");
                      setOrderSortOrder("newest");
                      setOrderPage(1);
                    }}
                    className="reset-filters-btn"
                    title="Reset all order filters"
                  >
                    <RotateCcw size={13} />
                    <span>Reset</span>
                  </button>
                )}
              </div>
            </div>
            <div className="users-table-card console-table-card">
              <div className="table-card-top-info">
                <span className="results-count">
                  Showing <strong>{sortedOrders.length}</strong> of <strong>{orders.length}</strong>{" "}
                  order records
                  {ordersView !== "all" && ` (${ORDER_STATUS_LABELS[ordersView] || ordersView})`}
                </span>
              </div>
              <div className="table-responsive-wrapper">
                <Table className="ui-table--cards admin-orders-table">
                  <TableHeader>
                    <TableRow>
                      <TableHead scope="col">Sl. No.</TableHead>
                      <TableHead scope="col">
                        <button
                          type="button"
                          className="table-sort-btn"
                          onClick={() => toggleOrderSort("id")}
                        >
                          ORDER ID {orderSortIndicator("id")}
                        </button>
                      </TableHead>
                      <TableHead scope="col">CUSTOMER</TableHead>
                      <TableHead scope="col">ITEMS</TableHead>
                      <TableHead scope="col">
                        <button
                          type="button"
                          className="table-sort-btn"
                          onClick={() => toggleOrderSort("amount")}
                        >
                          TOTAL AMOUNT {orderSortIndicator("amount")}
                        </button>
                      </TableHead>
                      <TableHead scope="col">
                        <button
                          type="button"
                          className="table-sort-btn"
                          onClick={() => toggleOrderSort("status")}
                        >
                          STATUS {orderSortIndicator("status")}
                        </button>
                      </TableHead>
                      <TableHead scope="col">
                        <button
                          type="button"
                          className="table-sort-btn"
                          onClick={() => toggleOrderSort("date")}
                        >
                          DATE {orderSortIndicator("date")}
                        </button>
                      </TableHead>
                      <TableHead scope="col" className="text-right">
                        ACTION
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {sortedOrders.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={8} data-empty className="empty-table-cell">
                          <ClipboardList size={28} className="empty-icon" />
                          <p>
                            {orderSearch.trim()
                              ? "No orders match your search."
                              : "No orders in this stage yet."}
                          </p>
                        </TableCell>
                      </TableRow>
                    ) : (
                      paginatedOrders.map((order, idx) => (
                        <TableRow key={order.id || idx}>
                          <TableCell data-label="Sl. No." className="table-sno">
                            {orderStartIndex + idx + 1}
                          </TableCell>
                          <TableCell className="font-mono text-primary font-bold">
                            {orderRef(order)}
                          </TableCell>
                          <TableCell data-label="Customer">
                            <div className="customer-info-cell">
                              <span className="customer-name">
                                {displayValue(order.customer_name)}
                              </span>
                              <span className="customer-email">
                                {displayValue(order.customer_email)}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell data-label="Items" className="order-items-cell">
                            {orderItemsCell(order, true)}
                          </TableCell>
                          <TableCell className="font-bold text-emerald" data-label="Total">
                            {money(order.total_amount)}
                          </TableCell>
                          <TableCell data-label="Status">
                            <span
                              className={`status-pill ${String(order.status || "").toLowerCase()}`}
                            >
                              <span className="status-dot"></span>
                              {displayValue(order.status)}
                            </span>
                          </TableCell>
                          <TableCell className="text-muted text-sm" data-label="Date">
                            {formatAdminDate(order.created_at)}
                          </TableCell>
                          <TableCell className="text-right">
                            {order.status === "processing" || order.status === "shipped" ? (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleAdvanceOrder(order)}
                              >
                                Mark {order.status === "processing" ? "Shipped" : "Delivered"}
                              </Button>
                            ) : (
                              <span className="text-muted text-sm">No action</span>
                            )}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>

              <div className="report-pills-row orders-status-filters">
                {[
                  ["all", "All Orders", orders.length],
                  ...ORDER_STATUSES.map((status) => [
                    status,
                    ORDER_STATUS_LABELS[status],
                    salesReport.statuses[status],
                  ]),
                ].map(([value, label, count]) => (
                  <button
                    key={value}
                    onClick={() => {
                      setOrdersView(value);
                      setOrderPage(1);
                    }}
                    className={`chart-pill-btn ${ordersView === value ? "active" : ""}`}
                  >
                    {label} ({count})
                  </button>
                ))}
              </div>
              <div className="table-pagination-footer orders-pagination-footer">
                <div className="text-sm text-muted">
                  Page <strong>{validOrderPage}</strong> of <strong>{totalOrderPages}</strong>
                </div>
                <ConsolePagination
                  currentPage={validOrderPage}
                  totalPages={totalOrderPages}
                  onPageChange={setOrderPage}
                />
              </div>
            </div>
          </div>
        )}

        {/* ================================================== */}
        {/* TAB 5: CUSTOMER INSIGHTS (all + repeat buyers)     */}
        {/* ================================================== */}
        {!dataUnavailable && activeTab === "customers" && (
          <div className="dashboard-tab-view animate-fade-in">
            <div className="report-pills-row">
              <button
                onClick={() => setCustomersView("all")}
                className={`chart-pill-btn ${customersView === "all" ? "active" : ""}`}
              >
                All Customers ({customerRows.length})
              </button>
              <button
                onClick={() => setCustomersView("repeat")}
                className={`chart-pill-btn ${customersView === "repeat" ? "active" : ""}`}
              >
                Repeat Buyers ({salesReport.repeat.repeatCustomers})
              </button>
            </div>
            <div className="users-control-toolbar">
              <SearchInput
                value={customerSearch}
                onValueChange={(val) => {
                  setCustomerSearch(val);
                  setCustomerPage(1);
                }}
                placeholder="Search customers by name, email, or store..."
                ariaLabel="Search customers"
                clearLabel="Clear customer search"
              />
              <div className="toolbar-filters-group">
                <div className="filter-select-wrapper">
                  <ArrowUpDown size={14} className="filter-icon" />
                  <select
                    id="customer-sort-order"
                    aria-label="Sort customers"
                    value={customerSortOrder}
                    onChange={(e) => {
                      setCustomerSortOrder(e.target.value);
                      setCustomerPage(1);
                    }}
                    className="filter-dropdown"
                  >
                    <option value="orders_desc">Sort: Most Orders First</option>
                    <option value="spent_desc">Sort: Highest Spent First</option>
                    <option value="name_asc">Sort: Name (A to Z)</option>
                    <option value="recent">Sort: Most Recent Order</option>
                  </select>
                </div>

                {(customerSearch ||
                  customersView !== "all" ||
                  customerSortOrder !== "orders_desc") && (
                  <button
                    type="button"
                    onClick={() => {
                      setCustomerSearch("");
                      setCustomersView("all");
                      setCustomerSortOrder("orders_desc");
                      setCustomerPage(1);
                    }}
                    className="reset-filters-btn"
                    title="Reset all customer filters"
                  >
                    <RotateCcw size={13} />
                    <span>Reset</span>
                  </button>
                )}
              </div>
            </div>
            <div className="users-table-card console-table-card">
              <div className="table-card-top-info">
                <span className="results-count">
                  Showing <strong>{sortedCustomers.length}</strong> of{" "}
                  <strong>{customerSegment.length}</strong> customers
                </span>
                {totalCustomerPages > 1 && (
                  <span className="text-muted text-sm">
                    Page <strong>{validCustomerPage}</strong> of{" "}
                    <strong>{totalCustomerPages}</strong>
                  </span>
                )}
              </div>
              <div className="table-responsive-wrapper">
                <Table className="ui-table--cards">
                  <TableHeader>
                    <TableRow>
                      <TableHead scope="col">Sl. No.</TableHead>
                      <TableHead scope="col">CUSTOMER</TableHead>
                      <TableHead scope="col">ORDERS</TableHead>
                      <TableHead scope="col">TOTAL SPENT</TableHead>
                      <TableHead scope="col">LAST ORDER</TableHead>
                      <TableHead scope="col">STATUS</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visibleCustomers.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} data-empty className="empty-table-cell">
                          <Users size={28} className="empty-icon" />
                          <p>
                            {customerSearch.trim()
                              ? "No customers match your search."
                              : "No customers in this segment yet."}
                          </p>
                        </TableCell>
                      </TableRow>
                    ) : (
                      paginatedCustomers.map((cust, idx) => (
                        <TableRow key={cust.id || cust.email}>
                          <TableCell data-label="Sl. No." className="table-sno">
                            {(customerPage - 1) * customerPageSize + idx + 1}
                          </TableCell>
                          <TableCell>
                            <div className="user-profile-cell">
                              <div className="user-table-avatar user">
                                {displayInitial(cust.name)}
                              </div>
                              <div className="user-meta-column">
                                <span className="user-full-name">{displayValue(cust.name)}</span>
                                <span className="user-email-text">{displayValue(cust.email)}</span>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="font-bold" data-label="Orders">
                            {cust.orders}
                          </TableCell>
                          <TableCell className="font-bold text-emerald" data-label="Total spent">
                            {formatCurrency(cust.spent)}
                          </TableCell>
                          <TableCell className="text-muted text-sm" data-label="Last order">
                            {formatAdminDate(cust.lastOrderAt)}
                          </TableCell>
                          <TableCell data-label="Status">
                            {cust.repeat ? (
                              <span className="repeat-badge">Repeat Buyer</span>
                            ) : (
                              renderStatusBadge(cust.status)
                            )}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>

              {totalCustomerPages > 1 && (
                <div className="table-pagination-footer">
                  <div className="text-sm text-muted">
                    Page <strong>{validCustomerPage}</strong> of{" "}
                    <strong>{totalCustomerPages}</strong>
                  </div>
                  <ConsolePagination
                    currentPage={validCustomerPage}
                    totalPages={totalCustomerPages}
                    onPageChange={setCustomerPage}
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================================================== */}
        {/* TAB 6: SITE CONTENT > MENUS */}
        {/* ================================================== */}
        {activeTab === "menus" && canManageSiteContent && (
          <MenuTreeEditor role={isSuperAdmin ? "super_admin" : currentRole || "admin"} />
        )}

        {/* TAB 7: SITE CONTENT > HERO (Task 5) */}
        {activeTab === "hero" && canManageSiteContent && <HeroSlidesEditor />}

        {/* TAB 8: SITE CONTENT > CATEGORIES (Task 5) */}
        {activeTab === "categories" && canManageSiteContent && <CategoriesTreeEditor />}

        {/* TAB 9: SITE CONTENT > BANNERS (Task 16) */}
        {activeTab === "banners" && canManageSiteContent && <BannersEditor />}

        {/* TAB 10: SITE CONTENT > FOOTER (Task 16) */}
        {activeTab === "footer" && canManageSiteContent && <FooterEditor />}

        {/* Promotions: a first-class admin page. */}
        {activeTab === "coupons" && <CouponsManager />}

        {/* TAB 12: SETTINGS — the store's own configuration + ops sections */}
        {activeTab === "settings" && (
          <>
            {/* The coupon sub-view: the generator on its own, reached from the
                sidebar's Coupons entry so it is never buried. */}
            {settingsView === "coupons" ? (
              <CouponsManager />
            ) : (
              <>
                {/* The admin writes that matter, newest first. */}
                <AuditLog />
                {/* The coupon catalogue the admin manages; checkout reads via validate/redeem. */}
                <CouponsManager />
                <SettingsEditor />
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
