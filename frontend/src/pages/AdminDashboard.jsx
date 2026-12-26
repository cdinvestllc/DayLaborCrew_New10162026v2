import React, { useState, useEffect, useCallback, useRef } from "react";
import { useAuth } from "../contexts/AuthContext";
import { useTheme } from "../contexts/ThemeContext";
import { useLanguage } from "../contexts/LanguageContext";
import Navbar from "../components/Navbar";
import { toast } from "sonner";
import axios from "axios";
import {
  Users, Briefcase, DollarSign, TrendingUp, Shield, Settings, FileText,
  Trash2, Check, X, Search, ChevronLeft, ChevronRight, Map, Activity,
  Mail, Tag, Crown, Eye, Edit2, Plus, RefreshCw, Download, Upload,
  ToggleLeft, ToggleRight, Globe, Image, BookOpen, Lock, AlertTriangle,
  ChevronDown, Database, Send, Filter, ExternalLink, CheckCircle, XCircle,
  Layers, BarChart2, MessageSquare, Key, Zap
} from "lucide-react";
import SafeImage from "../components/SafeImage";
import { resolveImageUrl } from "../lib/media";

const API = `${import.meta.env.REACT_APP_BACKEND_URL}/api`;

const AdminOverviewCharts = React.lazy(() => import("./admin/AdminOverviewCharts"));
const JobsTab = React.lazy(() => import("./admin/AdminFeatureTabs").then(m => ({ default: m.JobsTab })));
const ServiceCatalogTab = React.lazy(() => import("./admin/AdminFeatureTabs").then(m => ({ default: m.ServiceCatalogTab })));
const CMSTab = React.lazy(() => import("./admin/AdminFeatureTabs").then(m => ({ default: m.CMSTab })));
const AdsTab = React.lazy(() => import("./admin/AdminFeatureTabs").then(m => ({ default: m.AdsTab })));
const BulkEmailTab = React.lazy(() => import("./admin/AdminFeatureTabs").then(m => ({ default: m.BulkEmailTab })));
const ActivityLogTab = React.lazy(() => import("./admin/AdminFeatureTabs").then(m => ({ default: m.ActivityLogTab })));
const ExportTab = React.lazy(() => import("./admin/AdminFeatureTabs").then(m => ({ default: m.ExportTab })));
const CouponsTab = React.lazy(() => import("./admin/AdminFeatureTabs").then(m => ({ default: m.CouponsTab })));
const AdminMessagesTab = React.lazy(() => import("./admin/AdminFeatureTabs").then(m => ({ default: m.AdminMessagesTab })));
const VerifiedContractorsAdminSection = React.lazy(() => import("./admin/AdminFeatureTabs").then(m => ({ default: m.VerifiedContractorsAdminSection })));
const MapTab = React.lazy(() => import("./admin/AdminMapTab"));
const WalletProviderControls = React.lazy(() => import("./admin/WalletProviderControls"));
function AdminTabLoading() {
  return <div className="flex justify-center py-12" role="status" aria-live="polite"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#0000FF]" /><span className="sr-only">Loading admin section...</span></div>;
}

const ADMIN_TABS = [
  { id: "Overview", label: "Overview", icon: BarChart2 },
  { id: "Users", label: "Users", icon: Users },
  { id: "Jobs", label: "Jobs", icon: Briefcase },
  { id: "Payments", label: "Payments", icon: DollarSign },
  { id: "Services", label: "Service Catalog", icon: Tag },
  { id: "CMS", label: "CMS", icon: Globe },
  { id: "Ads", label: "Ads", icon: Layers },
  { id: "Map", label: "Map Monitor", icon: Map },
  { id: "Email", label: "Bulk Email", icon: Mail },
  { id: "Messages", label: "Messages", icon: MessageSquare },
  { id: "Coupons", label: "Coupons", icon: Tag },
  { id: "Activity", label: "Activity Log", icon: Activity },
  { id: "Settings", label: "Settings", icon: Settings },
];

const SUPER_ADMIN_TABS = [
  { id: "Export", label: "Export / Import", icon: Database },
];

const STATUS_COLORS = {
  open: "bg-green-100 text-green-700",
  fulfilled: "bg-yellow-100 text-yellow-700",
  in_progress: "bg-blue-100 text-blue-700",
  completed: "bg-slate-100 text-slate-600",
  completed_pending_review: "bg-purple-100 text-purple-700",
  cancelled: "bg-red-100 text-red-600",
};

// ─── Reusable Components ──────────────────────────────────────────────────────

function StatCard({ label, value, icon: Icon, color, bg, sublabel }) {
  return (
    <div className="card p-4 hover:shadow-md transition-shadow" data-testid={`stat-card-${label.toLowerCase().replace(/\s/g, '-')}`}>
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">{label}</span>
        <div className="w-9 h-9 rounded-lg flex items-center justify-center" style={{ background: bg }}>
          <Icon className="w-5 h-5" style={{ color }} />
        </div>
      </div>
      <div className="text-2xl font-extrabold text-[#050A30] dark:text-white" style={{ fontFamily: "Manrope, sans-serif" }}>{value ?? "—"}</div>
      {sublabel && <p className="text-xs text-slate-400 mt-1">{sublabel}</p>}
    </div>
  );
}

function StatusBadge({ status }) {
  return (
    <span className={`px-2 py-0.5 rounded-full text-xs font-semibold capitalize ${STATUS_COLORS[status] || "bg-slate-100 text-slate-600"}`}>
      {status?.replace(/_/g, " ")}
    </span>
  );
}

function UserProfileModal({ userId, onClose }) {
  const [profile, setProfile] = useState(null);

  useEffect(() => {
    if (!userId) return;
    axios.get(`${API}/admin/users/${userId}`)
      .then(r => setProfile(r.data))
      .catch(() => toast.error("Failed to load profile"));
  }, [userId]);

  useEffect(() => {
    const handler = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  if (!profile) return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-8 w-full max-w-lg">
        <div className="flex justify-center"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#0000FF]" /></div>
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-2xl" onClick={e => e.stopPropagation()} data-testid="user-profile-modal">
        <div className="flex items-start justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className="w-14 h-14 bg-[#050A30] rounded-full flex items-center justify-center text-white text-2xl font-bold">
              {profile.profile_photo
                ? <SafeImage src={resolveImageUrl(profile.profile_photo)} alt="" className="w-full h-full object-cover rounded-full" />
                : profile.name?.[0]?.toUpperCase()}
            </div>
            <div>
              <h2 className="font-extrabold text-[#050A30] dark:text-white text-lg" style={{ fontFamily: "Manrope, sans-serif" }}>{profile.name}</h2>
              <p className="text-sm text-slate-500">{profile.email}</p>
              <span className={`text-xs px-2 py-0.5 rounded-full font-semibold mt-1 inline-block ${profile.role === "super_admin" ? "bg-purple-100 text-purple-700" : profile.role === "admin" ? "bg-red-100 text-red-700" : "bg-blue-100 text-blue-700"}`}>
                {profile.role}
              </span>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"><X className="w-5 h-5" /></button>
        </div>

        <div className="grid grid-cols-2 gap-3 mb-4">
          {[
            ["Phone", profile.phone || "—"],
            ["Primary service", profile.trade || "—"],
            ["Services", (profile.skills || []).join(", ") || "—"],
            ["Status", profile.is_active ? "Active" : "Suspended"],
            ["Subscription", profile.subscription_status],
            ["Rating", `${profile.rating} (${profile.rating_count} reviews)`],
            ["Jobs Done", profile.jobs_completed],
            ["Points", profile.points],
            ["Joined", new Date(profile.created_at).toLocaleDateString()],
          ].map(([k, v]) => (
            <div key={k} className="bg-slate-50 dark:bg-slate-800 rounded-lg p-3">
              <p className="text-xs text-slate-400 uppercase tracking-wide">{k}</p>
              <p className="font-semibold text-[#050A30] dark:text-white text-sm mt-0.5">{String(v)}</p>
            </div>
          ))}
        </div>

        {profile.bio && (
          <div className="bg-slate-50 dark:bg-slate-800 rounded-lg p-3 mb-3">
            <p className="text-xs text-slate-400 uppercase tracking-wide mb-1">Bio</p>
            <p className="text-sm text-[#050A30] dark:text-slate-300">{profile.bio}</p>
          </div>
        )}

        {profile.recent_jobs?.length > 0 && (
          <div className="mb-3">
            <p className="text-xs text-slate-400 uppercase tracking-wide mb-2">Recent Jobs</p>
            <div className="space-y-1">
              {profile.recent_jobs.slice(0, 3).map(j => (
                <div key={j.id} className="flex items-center justify-between bg-slate-50 dark:bg-slate-800 rounded-lg px-3 py-2">
                  <span className="text-sm text-[#050A30] dark:text-white truncate">{j.title}</span>
                  <StatusBadge status={j.status} />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function AdminDashboard() {
  const { user } = useAuth();
  const { uiStyle, setUiStyle } = useTheme();
  const { t: translate } = useLanguage();
  const isSuperAdmin = user?.role === "super_admin";
  const [tab, setTab] = useState("Overview");
  const [analytics, setAnalytics] = useState(null);
  const [users, setUsers] = useState([]);
  const [userPage, setUserPage] = useState(1);
  const [userTotal, setUserTotal] = useState(0);
  const [userSearch, setUserSearch] = useState("");
  const [userRoleFilter, setUserRoleFilter] = useState("");
  const [userStatusFilter, setUserStatusFilter] = useState("");
  const [payments, setPayments] = useState([]);
  const [settings, setSettings] = useState(null);
  const [editSettings, setEditSettings] = useState({});
  const [loading, setLoading] = useState(true);
  const [viewUserId, setViewUserId] = useState(null);

  const allTabs = isSuperAdmin
    ? [...ADMIN_TABS, ...SUPER_ADMIN_TABS]
    : ADMIN_TABS;

  const fetchAnalytics = useCallback(async () => {
    const res = await axios.get(`${API}/admin/analytics`);
    setAnalytics(res.data);
  }, []);

  const fetchUsers = useCallback(async (pg = 1, search = "", role = "", status = "") => {
    const params = new URLSearchParams({ page: pg, limit: 15 });
    if (search) params.append("search", search);
    if (role) params.append("role", role);
    if (status) params.append("status", status);
    const res = await axios.get(`${API}/admin/users?${params}`);
    setUsers(res.data.users);
    setUserTotal(res.data.total);
  }, []);

  const fetchPayments = useCallback(async () => {
    const res = await axios.get(`${API}/admin/payments`);
    setPayments(res.data.payments || []);
  }, []);

  const fetchSettings = useCallback(async () => {
    const res = await axios.get(`${API}/admin/settings`);
    setSettings(res.data);
    setEditSettings(res.data);
  }, []);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        await fetchAnalytics();
        if (tab === "Users") await fetchUsers(userPage, userSearch, userRoleFilter, userStatusFilter);
        if (tab === "Payments") await fetchPayments();
        if (tab === "Settings") await fetchSettings();
      } catch (e) { console.error(e); }
      setLoading(false);
    };
    load();
  }, [tab, fetchAnalytics, fetchUsers, fetchPayments, fetchSettings, userPage, userSearch, userRoleFilter, userStatusFilter]);

  const suspendUser = async (userId, isActive) => {
    try {
      await axios.post(`${API}/admin/users/${userId}/${isActive ? "suspend" : "activate"}`);
      toast.success(isActive ? "User suspended" : "User activated");
      fetchUsers(userPage, userSearch, userRoleFilter, userStatusFilter);
    } catch (e) { toast.error(e.response?.data?.detail || "Action failed"); }
  };

  const deleteUser = async (userId) => {
    if (!window.confirm("Delete this user permanently?")) return;
    try {
      await axios.delete(`${API}/admin/users/${userId}`);
      toast.success("User deleted");
      fetchUsers(userPage, userSearch, userRoleFilter, userStatusFilter);
    } catch (e) { toast.error(e.response?.data?.detail || "Delete failed"); }
  };

  const saveSettings = async () => {
    await axios.put(`${API}/admin/settings`, editSettings);
    toast.success("Settings saved");
    setSettings(editSettings);
  };

  const statCards = analytics ? [
    { label: "Total Users", value: analytics.total_users, icon: Users, color: "#0000FF", bg: "#EEF2FF" },
    { label: "Active Jobs", value: analytics.active_jobs, icon: Briefcase, color: "#10B981", bg: "#ECFDF5" },
    { label: "Completed Jobs", value: analytics.completed_jobs, icon: TrendingUp, color: "#F59E0B", bg: "#FFFBEB" },
    { label: "Revenue", value: `$${analytics.total_revenue?.toFixed(2)}`, icon: DollarSign, color: "#8B5CF6", bg: "#F5F3FF" },
    { label: "Active Subs", value: analytics.active_subscriptions, icon: CheckCircle, color: "#10B981", bg: "#ECFDF5" },
    { label: "Expired Subs", value: analytics.expired_subscriptions, icon: AlertTriangle, color: "#EF4444", bg: "#FEF2F2" },
    { label: "Suspended", value: analytics.suspended_users, icon: Lock, color: "#F59E0B", bg: "#FFFBEB" },
    { label: "Total Admins", value: analytics.admin_count, icon: Shield, color: "#8B5CF6", bg: "#F5F3FF" },
  ] : [];

  const pieData = analytics ? [
    { name: "Crew", value: analytics.crew_count },
    { name: "Contractors", value: analytics.contractor_count },
    { name: "Active Sub", value: analytics.active_subscriptions },
    { name: "Trial", value: analytics.trial_subscriptions },
    { name: "Expired", value: analytics.expired_subscriptions },
  ] : [];

  return (
    <div className="admin-dashboard min-h-screen bg-slate-50 dark:bg-[#020617]" style={{ fontFamily: "Inter, sans-serif" }}>
      <Navbar />

      {viewUserId && <UserProfileModal userId={viewUserId} onClose={() => setViewUserId(null)} />}

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-extrabold text-[#050A30] dark:text-white" style={{ fontFamily: "Manrope, sans-serif" }}>Admin Dashboard</h1>
            <p className="text-slate-500 text-sm">Platform management &amp; analytics</p>
          </div>
          <div className="flex items-center gap-2">
            {isSuperAdmin ? (
              <div className="flex items-center gap-2 bg-purple-50 dark:bg-purple-900/20 px-3 py-1.5 rounded-lg">
                <Crown className="w-4 h-4 text-purple-600" />
                <span className="text-purple-700 font-semibold text-sm">Super Admin</span>
              </div>
            ) : (
              <div className="flex items-center gap-2 bg-red-50 dark:bg-red-900/20 px-3 py-1.5 rounded-lg">
                <Shield className="w-4 h-4 text-red-500" />
                <span className="text-red-600 font-semibold text-sm">Admin</span>
              </div>
            )}
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-1 mb-6 overflow-x-auto">
          {allTabs.map(t => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg font-semibold text-sm transition-colors whitespace-nowrap ${tab === t.id ? "bg-[#050A30] text-white" : "text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"}`}
              data-testid={`admin-tab-${t.id.toLowerCase()}`}>
              <t.icon className="w-3.5 h-3.5" />
              {translate(t.label)}
            </button>
          ))}
        </div>

        {/* ── Overview ── */}
        {tab === "Overview" && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {statCards.map(card => (
                <StatCard key={card.label} {...card} />
              ))}
            </div>

            <React.Suspense fallback={<AdminTabLoading />}><AdminOverviewCharts pieData={pieData} analytics={analytics} onUserSelect={setViewUserId} /></React.Suspense>
          </div>
        )}

        {/* ── Users ── */}
        {tab === "Users" && (
          <div>
            <div className="flex flex-wrap gap-3 mb-4">
              <div className="relative flex-1 min-w-48">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input type="text" placeholder="Search users..." value={userSearch}
                  onChange={e => { setUserSearch(e.target.value); fetchUsers(1, e.target.value, userRoleFilter, userStatusFilter); }}
                  className="w-full pl-9 pr-3 py-2.5 border border-slate-200 dark:border-slate-700 rounded-lg text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
                  data-testid="admin-user-search" />
              </div>
              <select value={userRoleFilter} onChange={e => { setUserRoleFilter(e.target.value); fetchUsers(1, userSearch, e.target.value, userStatusFilter); }}
                className="border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2.5 text-sm focus:outline-none dark:bg-slate-800 dark:text-white">
                <option value="">All Roles</option>
                <option value="crew">Crew</option>
                <option value="contractor">Contractor</option>
                <option value="admin">Admin</option>
                {isSuperAdmin && <option value="super_admin">Super Admin</option>}
              </select>
              <select value={userStatusFilter} onChange={e => { setUserStatusFilter(e.target.value); fetchUsers(1, userSearch, userRoleFilter, e.target.value); }}
                className="border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2.5 text-sm focus:outline-none dark:bg-slate-800 dark:text-white">
                <option value="">All Status</option>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>

            <div className="card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="text-left px-4 py-3 font-semibold text-slate-600 dark:text-slate-400">User</th>
                      <th className="text-left px-4 py-3 font-semibold text-slate-600 dark:text-slate-400">Role</th>
                      <th className="text-left px-4 py-3 font-semibold text-slate-600 dark:text-slate-400">Status</th>
                      <th className="text-left px-4 py-3 font-semibold text-slate-600 dark:text-slate-400">Subscription</th>
                      <th className="text-left px-4 py-3 font-semibold text-slate-600 dark:text-slate-400">Points</th>
                      <th className="text-right px-4 py-3 font-semibold text-slate-600 dark:text-slate-400">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {users.map(u => (
                      <tr key={u.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50" data-testid={`admin-user-row-${u.id}`}>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold flex-shrink-0 ${u.role === "super_admin" ? "bg-purple-600" : u.role === "admin" ? "bg-red-500" : "bg-[#050A30]"}`}>
                              {u.name?.[0]?.toUpperCase()}
                            </div>
                            <div>
                              <p className="font-semibold text-[#050A30] dark:text-white">{u.name}</p>
                              <p className="text-xs text-slate-500">{u.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`capitalize px-2 py-0.5 rounded-full text-xs font-semibold ${u.role === "super_admin" ? "bg-purple-100 text-purple-700" : u.role === "admin" ? "bg-red-100 text-red-600" : "bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300"}`}>
                            {u.role.replace("_", " ")}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${u.is_active ? "bg-green-100 text-green-700" : "bg-red-100 text-red-600"}`}>
                            {u.is_active ? "Active" : "Suspended"}
                          </span>
                        </td>
                        <td className="px-4 py-3"><span className="text-xs capitalize">{u.subscription_status}</span></td>
                        <td className="px-4 py-3"><span className="text-xs font-semibold">{u.points || 0}</span></td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <button onClick={() => setViewUserId(u.id)} className="p-1.5 rounded text-blue-500 hover:bg-blue-50" title="View Profile" data-testid={`view-user-${u.id}`}>
                              <Eye className="w-4 h-4" />
                            </button>
                            {u.role !== "super_admin" && !(u.role === "admin" && !isSuperAdmin) && (
                              <>
                                <button onClick={() => suspendUser(u.id, u.is_active)}
                                  className={`p-1.5 rounded ${u.is_active ? "text-red-500 hover:bg-red-50" : "text-green-500 hover:bg-green-50"}`}
                                  title={u.is_active ? "Suspend" : "Activate"} data-testid={`admin-${u.is_active ? "suspend" : "activate"}-${u.id}`}>
                                  {u.is_active ? <X className="w-4 h-4" /> : <Check className="w-4 h-4" />}
                                </button>
                                <button onClick={() => deleteUser(u.id)} className="p-1.5 rounded text-red-500 hover:bg-red-50" title="Delete" data-testid={`admin-delete-user-${u.id}`}>
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 dark:border-slate-800">
                <p className="text-sm text-slate-500">Showing {users.length} of {userTotal}</p>
                <div className="flex gap-2">
                  <button onClick={() => { const np = Math.max(1, userPage - 1); setUserPage(np); fetchUsers(np, userSearch, userRoleFilter, userStatusFilter); }} disabled={userPage === 1} className="p-1.5 rounded border border-slate-200 disabled:opacity-50"><ChevronLeft className="w-4 h-4" /></button>
                  <span className="px-3 py-1 text-sm">{userPage}</span>
                  <button onClick={() => { const np = userPage + 1; setUserPage(np); fetchUsers(np, userSearch, userRoleFilter, userStatusFilter); }} disabled={userPage * 15 >= userTotal} className="p-1.5 rounded border border-slate-200 disabled:opacity-50"><ChevronRight className="w-4 h-4" /></button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── Jobs ── */}
        {tab === "Jobs" && <React.Suspense fallback={<AdminTabLoading />}><JobsTab /></React.Suspense>}

        {/* ── Payments ── */}
        {tab === "Payments" && (
          <div className="card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="text-left px-4 py-3 font-semibold text-slate-600 dark:text-slate-400">ID</th>
                    <th className="text-left px-4 py-3 font-semibold text-slate-600 dark:text-slate-400">Amount</th>
                    <th className="text-left px-4 py-3 font-semibold text-slate-600 dark:text-slate-400">Plan</th>
                    <th className="text-left px-4 py-3 font-semibold text-slate-600 dark:text-slate-400">Method</th>
                    <th className="text-left px-4 py-3 font-semibold text-slate-600 dark:text-slate-400">Status</th>
                    <th className="text-left px-4 py-3 font-semibold text-slate-600 dark:text-slate-400">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {payments.map(p => (
                    <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <td className="px-4 py-3 font-mono text-xs">{p.id?.slice(0, 8)}</td>
                      <td className="px-4 py-3 font-bold">${p.amount?.toFixed(2)}</td>
                      <td className="px-4 py-3 capitalize">{p.plan}</td>
                      <td className="px-4 py-3 capitalize">{p.payment_method}</td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${p.payment_status === "paid" ? "bg-green-100 text-green-700" : "bg-yellow-100 text-yellow-700"}`}>
                          {p.payment_status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-500">{new Date(p.created_at).toLocaleDateString()}</td>
                    </tr>
                  ))}
                  {payments.length === 0 && <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-400">No payments yet</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── Canonical Service Catalog ── */}
        {tab === "Services" && <React.Suspense fallback={<AdminTabLoading />}><ServiceCatalogTab /></React.Suspense>}

        {/* ── CMS ── */}
        {tab === "CMS" && <React.Suspense fallback={<AdminTabLoading />}><CMSTab /></React.Suspense>}

        {/* ── Ads ── */}
        {tab === "Ads" && <React.Suspense fallback={<AdminTabLoading />}><AdsTab /></React.Suspense>}

        {/* ── Map ── */}
        {tab === "Map" && <React.Suspense fallback={<AdminTabLoading />}><MapTab /></React.Suspense>}

        {/* ── Email ── */}
        {tab === "Email" && <React.Suspense fallback={<AdminTabLoading />}><BulkEmailTab /></React.Suspense>}

        {/* ── Messages ── */}
        {tab === "Messages" && <React.Suspense fallback={<AdminTabLoading />}><AdminMessagesTab /></React.Suspense>}

        {/* ── Coupons ── */}
        {tab === "Coupons" && <React.Suspense fallback={<AdminTabLoading />}><CouponsTab /></React.Suspense>}

        {/* ── Activity Log ── */}
        {tab === "Activity" && <React.Suspense fallback={<AdminTabLoading />}><ActivityLogTab /></React.Suspense>}

        {/* ── Settings ── */}
        {tab === "Settings" && (
          <div className="card p-6 max-w-xl mb-5" data-testid="admin-ui-style-setting">
            <div className="flex items-start justify-between gap-4 flex-wrap">
              <div>
                <h3 className="font-bold text-[#050A30] dark:text-white text-lg">{translate("Interface appearance")}</h3>
                <p className="text-sm text-slate-500 mt-1">{translate("Switch the visual design for this browser. This does not change account data or application behavior.")}</p>
              </div>
              <div className="inline-flex rounded-full border border-slate-200 dark:border-slate-600 p-1 gap-1">
                <button type="button" onClick={() => setUiStyle("classic")}
                  aria-pressed={uiStyle === "classic"} data-testid="ui-style-classic"
                  className={`px-4 py-2 rounded-full text-sm font-semibold ${uiStyle === "classic" ? "bg-[#0B1D36] text-white" : "text-slate-500"}`}>
                  {translate("Classic UI")}
                </button>
                <button type="button" onClick={() => setUiStyle("modern")}
                  aria-pressed={uiStyle === "modern"} data-testid="ui-style-modern"
                  className={`px-4 py-2 rounded-full text-sm font-semibold ${uiStyle === "modern" ? "bg-[#E9FF00] text-[#0B1D36]" : "text-slate-500"}`}>
                  {translate("New UI")}
                </button>
              </div>
            </div>
            <p className="text-xs text-slate-400 mt-3">{translate("Current selection:")} {uiStyle === "modern" ? translate("DayLaborCrew brand design") : translate("Original interface")}. {translate("Saved locally and reversible at any time.")}</p>
          </div>
        )}

        {tab === "Settings" && settings && (
          <div className="card p-6 max-w-xl">
            <h3 className="font-bold text-[#050A30] dark:text-white text-lg mb-5" style={{ fontFamily: "Manrope, sans-serif" }}>Subscription Pricing</h3>
            <div className="space-y-4 mb-6">
              {[["daily_price", "Daily Pass Price ($)"], ["weekly_price", "Weekly Pass Price ($)"], ["monthly_price", "Monthly Pass Price ($)"]].map(([key, label]) => (
                <div key={key}>
                  <label className="block text-sm font-semibold text-[#050A30] dark:text-white mb-1.5">{label}</label>
                  <input type="number" step="0.01" value={editSettings[key] || ""}
                    onChange={e => setEditSettings(s => ({ ...s, [key]: parseFloat(e.target.value) }))}
                    className="w-full border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
                    data-testid={`settings-${key}`} />
                </div>
              ))}
              {[["trial_days", "Free Trial Duration (days)"], ["job_visibility_hours", "Job Visibility (hours)"]].map(([key, label]) => (
                <div key={key}>
                  <label className="block text-sm font-semibold text-[#050A30] dark:text-white mb-1.5">{label}</label>
                  <input type="number" value={editSettings[key] || ""}
                    onChange={e => setEditSettings(s => ({ ...s, [key]: parseInt(e.target.value) }))}
                    className="w-full border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
                    data-testid={`settings-${key}`} />
                </div>
              ))}

              <div>
                <label className="block text-sm font-semibold text-[#050A30] dark:text-white mb-1.5">Emergency Job Price ($)</label>
                <input type="number" step="0.01" value={editSettings.emergency_job_price || ""}
                  onChange={e => setEditSettings(s => ({ ...s, emergency_job_price: parseFloat(e.target.value) }))}
                  className="w-full border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
                  data-testid="settings-emergency-price" />
                <p className="text-xs text-slate-400 mt-1">One-time fee required for contractors to post emergency jobs</p>
              </div>

              <div>
                <label className="block text-sm font-semibold text-[#050A30] dark:text-white mb-1.5">Login Page Message</label>
                <textarea value={editSettings.login_message || ""}
                  onChange={e => setEditSettings(s => ({ ...s, login_message: e.target.value }))}
                  rows={2}
                  placeholder="Optional message shown on login page..."
                  className="w-full border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
                  data-testid="settings-login-message" />
              </div>

              <div>
                <label className="block text-sm font-semibold text-[#050A30] dark:text-white mb-1.5">Footer Text</label>
                <input type="text" value={editSettings.footer_text || ""}
                  onChange={e => setEditSettings(s => ({ ...s, footer_text: e.target.value }))}
                  placeholder="Footer text..."
                  className="w-full border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
                  data-testid="settings-footer-text" />
              </div>
            </div>
            <button onClick={saveSettings} className="bg-[#0000FF] text-white px-6 py-2.5 rounded-lg font-bold hover:bg-blue-700" data-testid="save-settings-btn">
              Save Settings
            </button>
          </div>
        )}

        {tab === "Settings" && <React.Suspense fallback={<AdminTabLoading />}><WalletProviderControls /></React.Suspense>}

        {/* ── Verified Contractors Admin ── */}
        {tab === "Settings" && <React.Suspense fallback={<AdminTabLoading />}><VerifiedContractorsAdminSection /></React.Suspense>}

        {/* ── Export/Import (Super Admin) ── */}
        {tab === "Export" && <React.Suspense fallback={<AdminTabLoading />}><ExportTab /></React.Suspense>}
      </div>
    </div>
  );
}
