import React, { useState, useEffect, useCallback, useRef } from "react";
import axios from "axios";
import { toast } from "sonner";
import {
  Users, Briefcase, DollarSign, TrendingUp, Shield, Settings, FileText,
  Trash2, Check, X, Search, ChevronLeft, ChevronRight, Map, Activity,
  Mail, Tag, Crown, Eye, Edit2, Plus, RefreshCw, Download, Upload,
  ToggleLeft, ToggleRight, Globe, Image, BookOpen, Lock, AlertTriangle,
  ChevronDown, Database, Send, Filter, ExternalLink, CheckCircle, XCircle,
  Layers, BarChart2, MessageSquare, Key, Zap
} from "lucide-react";
import SafeImage from "../../components/SafeImage";
import { resolveImageUrl } from "../../lib/media";
const API = `${import.meta.env.REACT_APP_BACKEND_URL}/api`;

const STATUS_COLORS = {
  open: "bg-green-100 text-green-700",
  fulfilled: "bg-yellow-100 text-yellow-700",
  in_progress: "bg-blue-100 text-blue-700",
  completed: "bg-slate-100 text-slate-600",
  completed_pending_review: "bg-purple-100 text-purple-700",
  cancelled: "bg-red-100 text-red-600",
};
function StatusBadge({ status }) {
  return <span className={`px-2 py-0.5 rounded-full text-xs font-semibold capitalize ${STATUS_COLORS[status] || "bg-slate-100 text-slate-600"}`}>{status?.replace(/_/g, " ")}</span>;
}

function JobsTab() {
  const [jobs, setJobs] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [tradeFilter, setTradeFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [selectedJob, setSelectedJob] = useState(null);
  const [editJobId, setEditJobId] = useState(null);
  const [editStatus, setEditStatus] = useState("");

  const fetchJobs = useCallback(async (pg = 1, q = "", st = "", tr = "") => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: pg, limit: 15 });
      if (q) params.append("search", q);
      if (st) params.append("status", st);
      if (tr) params.append("trade", tr);
      const res = await axios.get(`${API}/admin/jobs?${params}`);
      setJobs(res.data.jobs || []);
      setTotal(res.data.total || 0);
    } catch { toast.error("Failed to load jobs"); }
    setLoading(false);
  }, []);

  useEffect(() => { fetchJobs(1, search, statusFilter, tradeFilter); }, [fetchJobs, search, statusFilter, tradeFilter]);

  const deleteJob = async (jobId, title) => {
    if (!window.confirm(`Delete job "${title}"?`)) return;
    try {
      await axios.delete(`${API}/admin/jobs/${jobId}`);
      toast.success("Job deleted");
      fetchJobs(page, search, statusFilter, tradeFilter);
    } catch { toast.error("Failed to delete job"); }
  };

  const updateJobStatus = async (jobId) => {
    try {
      await axios.put(`${API}/admin/jobs/${jobId}`, { status: editStatus });
      toast.success("Job status updated");
      setEditJobId(null);
      fetchJobs(page, search, statusFilter, tradeFilter);
    } catch { toast.error("Failed to update job"); }
  };

  const closeJob = async (jobId) => {
    try {
      await axios.post(`${API}/admin/jobs/${jobId}/close`);
      toast.success("Job closed");
      fetchJobs(page, search, statusFilter, tradeFilter);
    } catch { toast.error("Failed to close job"); }
  };

  const applyFilters = (s, st, tr) => { setPage(1); fetchJobs(1, s, st, tr); };

  return (
    <div data-testid="jobs-tab">
      {/* Filters */}
      <div className="flex flex-wrap gap-3 mb-4">
        <div className="relative flex-1 min-w-48">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text" placeholder="Search jobs..."
            value={search}
            onChange={e => { setSearch(e.target.value); applyFilters(e.target.value, statusFilter, tradeFilter); }}
            className="w-full pl-9 pr-3 py-2.5 border border-slate-200 dark:border-slate-700 rounded-lg text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
            data-testid="jobs-search"
          />
        </div>
        <select
          value={statusFilter}
          onChange={e => { setStatusFilter(e.target.value); applyFilters(search, e.target.value, tradeFilter); }}
          className="border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
          data-testid="jobs-status-filter"
        >
          <option value="">All Statuses</option>
          <option value="open">Open</option>
          <option value="fulfilled">Fulfilled</option>
          <option value="in_progress">In Progress</option>
          <option value="completed_pending_review">Pending Review</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <button
          onClick={() => { setSearch(""); setStatusFilter(""); setTradeFilter(""); fetchJobs(1, "", "", ""); }}
          className="px-3 py-2.5 border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Reset
        </button>
      </div>

      {/* Stats row */}
      <div className="flex items-center gap-2 mb-3 text-sm text-slate-500">
        <span>{total} total jobs</span>
        {statusFilter && <span className="bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full text-xs font-semibold">Filter: {statusFilter}</span>}
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="text-left px-4 py-3 font-semibold text-slate-600 dark:text-slate-400">Job</th>
                <th className="text-left px-4 py-3 font-semibold text-slate-600 dark:text-slate-400">Trade</th>
                <th className="text-left px-4 py-3 font-semibold text-slate-600 dark:text-slate-400">Contractor</th>
                <th className="text-left px-4 py-3 font-semibold text-slate-600 dark:text-slate-400">Crew</th>
                <th className="text-left px-4 py-3 font-semibold text-slate-600 dark:text-slate-400">Pay</th>
                <th className="text-left px-4 py-3 font-semibold text-slate-600 dark:text-slate-400">Status</th>
                <th className="text-left px-4 py-3 font-semibold text-slate-600 dark:text-slate-400">Date</th>
                <th className="text-right px-4 py-3 font-semibold text-slate-600 dark:text-slate-400">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr><td colSpan={8} className="px-4 py-10 text-center"><div className="inline-block animate-spin rounded-full h-6 w-6 border-b-2 border-[#0000FF]" /></td></tr>
              ) : jobs.length === 0 ? (
                <tr><td colSpan={8} className="px-4 py-10 text-center text-slate-400">No jobs found</td></tr>
              ) : jobs.map(job => (
                <tr key={job.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50" data-testid={`job-row-${job.id}`}>
                  <td className="px-4 py-3">
                    <div>
                      <p className="font-semibold text-[#050A30] dark:text-white truncate max-w-[180px]">{job.title}</p>
                      {job.is_emergency && <span className="text-xs bg-red-100 text-red-600 px-1.5 py-0.5 rounded font-semibold">URGENT</span>}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-xs bg-slate-100 dark:bg-slate-700 px-2 py-0.5 rounded-full">{job.trade}</span>
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300 text-xs">{job.contractor_name}</td>
                  <td className="px-4 py-3">
                    <span className="text-xs font-semibold">{job.crew_accepted?.length || 0}/{job.crew_needed}</span>
                  </td>
                  <td className="px-4 py-3 font-semibold text-[#050A30] dark:text-white">${job.pay_rate}/hr</td>
                  <td className="px-4 py-3">
                    {editJobId === job.id ? (
                      <div className="flex items-center gap-1">
                        <select
                          value={editStatus}
                          onChange={e => setEditStatus(e.target.value)}
                          className="text-xs border border-slate-300 rounded px-1 py-0.5 dark:bg-slate-700 dark:border-slate-600"
                        >
                          {["open", "fulfilled", "in_progress", "completed", "cancelled"].map(s => (
                            <option key={s} value={s}>{s}</option>
                          ))}
                        </select>
                        <button onClick={() => updateJobStatus(job.id)} className="text-green-600 p-0.5"><Check className="w-3.5 h-3.5" /></button>
                        <button onClick={() => setEditJobId(null)} className="text-red-500 p-0.5"><X className="w-3.5 h-3.5" /></button>
                      </div>
                    ) : <StatusBadge status={job.status} />}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-400">{new Date(job.created_at).toLocaleDateString()}</td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <button onClick={() => setSelectedJob(job)} className="p-1.5 rounded text-blue-500 hover:bg-blue-50" title="View" data-testid={`view-job-${job.id}`}>
                        <Eye className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => { setEditJobId(job.id); setEditStatus(job.status); }}
                        className="p-1.5 rounded text-amber-500 hover:bg-amber-50" title="Edit Status"
                        data-testid={`edit-job-${job.id}`}
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      {job.status !== "cancelled" && (
                        <button onClick={() => closeJob(job.id)} className="p-1.5 rounded text-orange-500 hover:bg-orange-50" title="Close Job">
                          <XCircle className="w-4 h-4" />
                        </button>
                      )}
                      <button onClick={() => deleteJob(job.id, job.title)} className="p-1.5 rounded text-red-500 hover:bg-red-50" title="Delete" data-testid={`delete-job-${job.id}`}>
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 dark:border-slate-800">
          <p className="text-sm text-slate-500">Showing {jobs.length} of {total}</p>
          <div className="flex gap-2">
            <button onClick={() => { const np = Math.max(1, page - 1); setPage(np); fetchJobs(np, search, statusFilter, tradeFilter); }} disabled={page === 1} className="p-1.5 rounded border border-slate-200 disabled:opacity-50">
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-3 py-1 text-sm">{page}</span>
            <button onClick={() => { const np = page + 1; setPage(np); fetchJobs(np, search, statusFilter, tradeFilter); }} disabled={page * 15 >= total} className="p-1.5 rounded border border-slate-200 disabled:opacity-50">
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Job Detail Modal */}
      {selectedJob && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4" onClick={() => setSelectedJob(null)}>
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 w-full max-w-lg shadow-2xl" onClick={e => e.stopPropagation()} data-testid="job-detail-modal">
            <div className="flex justify-between items-start mb-4">
              <h2 className="text-lg font-extrabold text-[#050A30] dark:text-white" style={{ fontFamily: "Manrope, sans-serif" }}>{selectedJob.title}</h2>
              <button onClick={() => setSelectedJob(null)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <div className="space-y-3 text-sm">
              <p className="text-slate-600 dark:text-slate-300">{selectedJob.description}</p>
              <div className="grid grid-cols-2 gap-3">
                {[
                  ["Trade", selectedJob.trade],
                  ["Pay Rate", `$${selectedJob.pay_rate}/hr`],
                  ["Crew Needed", selectedJob.crew_needed],
                  ["Crew Accepted", selectedJob.crew_accepted?.length || 0],
                  ["Contractor", selectedJob.contractor_name],
                  ["Start Time", new Date(selectedJob.start_time).toLocaleString()],
                ].map(([k, v]) => (
                  <div key={k} className="bg-slate-50 dark:bg-slate-800 rounded-lg p-2">
                    <p className="text-xs text-slate-400">{k}</p>
                    <p className="font-semibold text-[#050A30] dark:text-white">{String(v)}</p>
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={selectedJob.status} />
                {selectedJob.is_emergency && <span className="text-xs bg-red-100 text-red-600 px-2 py-0.5 rounded-full font-semibold">EMERGENCY</span>}
              </div>
              {selectedJob.location && (
                <p className="text-xs text-slate-400">Location: {selectedJob.location.address || `${selectedJob.location.lat?.toFixed(4)}, ${selectedJob.location.lng?.toFixed(4)}`}</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ServiceCatalogTab() {
  const emptyDraft = {
    name: "", description: "", category: "General Services", icon: "🛠️",
    icon_image_url: "", slug: "", aliases: "", application_fee: "2.50",
    job_request_fee: "7.50", sort_order: 100,
  };
  const [services, setServices] = useState([]);
  const [draft, setDraft] = useState(emptyDraft);
  const [editingId, setEditingId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const fetchServices = async () => {
    setLoading(true);
    try {
      const response = await axios.get(`${API}/admin/services`);
      setServices(response.data || []);
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Failed to load the Service Catalog");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchServices(); }, []);

  const updateDraft = (field, value) => setDraft(current => ({ ...current, [field]: value }));
  const resetDraft = () => { setDraft(emptyDraft); setEditingId(null); };

  const saveService = async (event) => {
    event.preventDefault();
    if (!draft.name.trim()) return toast.error("Enter a service name.");
    const applicationFee = Number(draft.application_fee);
    const jobRequestFee = Number(draft.job_request_fee);
    if (!Number.isFinite(applicationFee) || applicationFee < 0.01 ||
        !Number.isFinite(jobRequestFee) || jobRequestFee < 0.01) {
      return toast.error("Both wallet fees must be at least $0.01.");
    }
    const payload = {
      name: draft.name.trim(),
      description: draft.description.trim(),
      category: draft.category.trim() || "General Services",
      icon: draft.icon.trim() || "🛠️",
      icon_image_url: draft.icon_image_url.trim() || null,
      slug: draft.slug.trim() || undefined,
      aliases: draft.aliases.split(",").map(item => item.trim()).filter(Boolean),
      application_fee_cents: Math.round(applicationFee * 100),
      job_request_fee_cents: Math.round(jobRequestFee * 100),
      sort_order: Number(draft.sort_order) || 100,
    };
    setSaving(true);
    try {
      if (editingId) {
        await axios.put(`${API}/admin/services/${editingId}`, payload);
        toast.success("Service updated. New fees apply to future requests.");
      } else {
        await axios.post(`${API}/admin/services`, payload);
        toast.success("Service added to the catalog.");
      }
      resetDraft();
      await fetchServices();
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Could not save this service");
    } finally {
      setSaving(false);
    }
  };

  const editService = (service) => {
    setEditingId(service.id);
    setDraft({
      name: service.name || "",
      description: service.description || "",
      category: service.category || "General Services",
      icon: service.icon || "🛠️",
      icon_image_url: service.icon_image_url || "",
      slug: service.slug || "",
      aliases: (service.aliases || []).join(", "),
      application_fee: (Number(service.application_fee_cents ?? 250) / 100).toFixed(2),
      job_request_fee: (Number(service.job_request_fee_cents ?? 750) / 100).toFixed(2),
      sort_order: service.sort_order ?? 100,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const toggleService = async (service) => {
    try {
      await axios.put(`${API}/admin/services/${service.id}`, { is_active: !service.is_active });
      await fetchServices();
      toast.success(service.is_active ? "Service hidden from new selections." : "Service restored to the catalog.");
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Could not update service status");
    }
  };

  const archiveService = async (service) => {
    if (!window.confirm(`Archive "${service.name}"? Existing jobs and profiles will keep their historical references.`)) return;
    try {
      await axios.delete(`${API}/admin/services/${service.id}`);
      await fetchServices();
      toast.success("Service archived. Historical records were preserved.");
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Could not archive this service");
    }
  };

  return (
    <div data-testid="service-catalog-admin">
      <form onSubmit={saveService} className="card p-5 mb-5 space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h3 className="font-bold text-[#050A30] dark:text-white text-lg" style={{ fontFamily: "Manrope, sans-serif" }}>
              {editingId ? "Edit Service" : "Add a Service"}
            </h3>
            <p className="text-xs text-slate-500 mt-1">One catalog drives worker skills, profile services, and client job categories.</p>
          </div>
          {editingId && <button type="button" onClick={resetDraft} className="text-sm font-semibold text-slate-500 hover:text-[#0000FF]">Cancel edit</button>}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Service name *
            <input required maxLength={100} value={draft.name} onChange={e => updateDraft("name", e.target.value)}
              placeholder="e.g. Fence Installation" className="mt-1 w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2.5 text-sm dark:bg-slate-800 dark:text-white" data-testid="service-name-input" />
          </label>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Category / group *
            <input required maxLength={80} value={draft.category} onChange={e => updateDraft("category", e.target.value)}
              placeholder="e.g. Exterior & Property Services" className="mt-1 w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2.5 text-sm dark:bg-slate-800 dark:text-white" data-testid="service-category-input" />
          </label>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 md:col-span-2">
            Description
            <textarea rows={2} maxLength={1200} value={draft.description} onChange={e => updateDraft("description", e.target.value)}
              placeholder="Explain what work is included in this service." className="mt-1 w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2.5 text-sm dark:bg-slate-800 dark:text-white" data-testid="service-description-input" />
          </label>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Icon / emoji
            <input maxLength={50} value={draft.icon} onChange={e => updateDraft("icon", e.target.value)}
              placeholder="🛠️" className="mt-1 w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2.5 text-sm dark:bg-slate-800 dark:text-white" data-testid="service-icon-input" />
          </label>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Icon image URL (optional)
            <input type="url" maxLength={500} value={draft.icon_image_url} onChange={e => updateDraft("icon_image_url", e.target.value)}
              placeholder="https://..." className="mt-1 w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2.5 text-sm dark:bg-slate-800 dark:text-white" data-testid="service-icon-image-input" />
          </label>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Slug (optional; auto-generated from name)
            <input maxLength={100} value={draft.slug} onChange={e => updateDraft("slug", e.target.value)}
              placeholder="fence-installation" className="mt-1 w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2.5 text-sm dark:bg-slate-800 dark:text-white" data-testid="service-slug-input" />
          </label>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Search aliases (comma separated)
            <input maxLength={500} value={draft.aliases} onChange={e => updateDraft("aliases", e.target.value)}
              placeholder="Fence repair, fencing" className="mt-1 w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2.5 text-sm dark:bg-slate-800 dark:text-white" data-testid="service-aliases-input" />
          </label>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Sort order
            <input type="number" min="0" value={draft.sort_order} onChange={e => updateDraft("sort_order", e.target.value)}
              className="mt-1 w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2.5 text-sm dark:bg-slate-800 dark:text-white" data-testid="service-sort-order-input" />
          </label>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-4">
          <h4 className="text-sm font-bold text-[#050A30] dark:text-white mb-1">Wallet fees for this service</h4>
          <p className="text-xs text-slate-500 mb-3">Fees are snapshotted when a job is posted. Changing the catalog affects future jobs only.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Worker application / connection fee ($)
              <input type="number" min="0.01" max="1000" step="0.01" required value={draft.application_fee}
                onChange={e => updateDraft("application_fee", e.target.value)}
                className="mt-1 w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2.5 text-sm dark:bg-slate-800 dark:text-white" data-testid="service-application-fee-input" />
            </label>
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Client job request fee ($)
              <input type="number" min="0.01" max="1000" step="0.01" required value={draft.job_request_fee}
                onChange={e => updateDraft("job_request_fee", e.target.value)}
                className="mt-1 w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2.5 text-sm dark:bg-slate-800 dark:text-white" data-testid="service-job-fee-input" />
            </label>
          </div>
        </div>
        <div className="flex justify-end">
          <button type="submit" disabled={saving} className="bg-[#0000FF] text-white px-5 py-2.5 rounded-lg font-bold disabled:opacity-60" data-testid="save-service-btn">
            {saving ? "Saving..." : editingId ? "Save Service" : "Add to Service Catalog"}
          </button>
        </div>
      </form>

      <div className="card overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-[#050A30] dark:text-white">Service Catalog ({services.length})</h3>
            <p className="text-xs text-slate-500 mt-1">Unique service numbers and codes are permanent; archive rather than delete.</p>
          </div>
          <button type="button" onClick={fetchServices} className="text-sm font-semibold text-[#0000FF] hover:underline">Refresh</button>
        </div>
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">Loading catalog...</div>
        ) : services.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">No services are configured.</div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {services.map(service => (
              <div key={service.id} className="px-4 py-4 flex flex-col lg:flex-row lg:items-center gap-3" data-testid={`catalog-row-${service.id}`}>
                <div className="w-10 h-10 rounded-lg bg-slate-50 dark:bg-slate-800 flex items-center justify-center text-xl flex-shrink-0">
                  {service.icon_image_url ? <img src={service.icon_image_url} alt="" className="w-full h-full object-cover rounded-lg" /> : service.icon || "🛠️"}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm text-[#050A30] dark:text-white">{service.name}</span>
                    <span className="text-[10px] font-mono text-slate-400">{service.service_code || service.service_number}</span>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full ${service.is_active ? "bg-green-100 text-green-700" : "bg-slate-100 text-slate-500"}`}>{service.is_active ? "Active" : "Archived"}</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">{service.category} · {service.slug}</p>
                  {service.description && <p className="text-xs text-slate-500 mt-1">{service.description}</p>}
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                    Worker application: <strong>${(service.application_fee_cents / 100).toFixed(2)}</strong>
                    {" · "}Client job request: <strong>${(service.job_request_fee_cents / 100).toFixed(2)}</strong>
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <button type="button" onClick={() => editService(service)} className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:border-[#0000FF]" data-testid={`edit-service-${service.id}`}>Edit</button>
                  <button type="button" onClick={() => toggleService(service)} className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold" data-testid={`toggle-service-${service.id}`}>{service.is_active ? "Deactivate" : "Activate"}</button>
                  {service.is_active && <button type="button" onClick={() => archiveService(service)} className="px-3 py-1.5 rounded-lg border border-red-200 text-xs font-semibold text-red-600" data-testid={`archive-service-${service.id}`}>Archive</button>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function CMSTab() {
  const [activePage, setActivePage] = useState("terms");
  const [cmsData, setCmsData] = useState({});
  const [content, setContent] = useState("");
  const [title, setTitle] = useState("");
  const [loading, setLoading] = useState(false);
  const [settings, setSettings] = useState({});
  const [editSettings, setEditSettings] = useState({});
  const logoRef = useRef();
  const faviconRef = useRef();

  const CMS_PAGES = [
    { id: "terms", label: "Terms & Conditions", icon: FileText },
    { id: "privacy", label: "Privacy Policy", icon: Lock },
    { id: "guidelines", label: "Community Guidelines", icon: BookOpen },
  ];

  const loadPage = async (page) => {
    setLoading(true);
    try {
      const res = await axios.get(`${API}/admin/cms/${page}`);
      setCmsData(d => ({ ...d, [page]: res.data }));
      setContent(res.data.content || "");
      setTitle(res.data.title || "");
    } catch { toast.error("Failed to load CMS page"); }
    setLoading(false);
  };

  const loadSettings = async () => {
    const res = await axios.get(`${API}/admin/settings`);
    setSettings(res.data);
    setEditSettings(res.data);
  };

  useEffect(() => {
    loadPage("terms");
    loadSettings();
  }, []);

  const handlePageChange = (page) => {
    setActivePage(page);
    if (!cmsData[page]) loadPage(page);
    else { setContent(cmsData[page].content || ""); setTitle(cmsData[page].title || ""); }
  };

  const savePage = async () => {
    try {
      await axios.put(`${API}/admin/cms/${activePage}`, { content, title, published: true });
      toast.success("Content saved and published");
      setCmsData(d => ({ ...d, [activePage]: { ...d[activePage], content, title } }));
    } catch { toast.error("Failed to save"); }
  };

  const openEditorWindow = () => {
    const w = window.open("", "_blank", "width=900,height=700");
    w.document.write(`
      <html><head><title>Edit - ${activePage}</title>
      <style>body{font-family:sans-serif;padding:20px;} textarea{width:100%;height:calc(100vh - 120px);font-size:14px;padding:12px;border:1px solid #ccc;border-radius:8px;} button{background:#0000FF;color:#fff;padding:10px 24px;border:none;border-radius:8px;cursor:pointer;font-weight:bold;}</style>
      </head><body>
      <h2>Editing: ${title}</h2>
      <textarea id="ed">${content}</textarea><br><br>
      <button onclick="window.opener.postMessage({page:'${activePage}',content:document.getElementById('ed').value},'*');window.close()">Save &amp; Close</button>
      </body></html>
    `);
  };

  useEffect(() => {
    const handler = (e) => {
      if (e.data?.page === activePage) {
        setContent(e.data.content);
      }
    };
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, [activePage]);

  const saveSettings = async () => {
    await axios.put(`${API}/admin/settings`, editSettings);
    setSettings(editSettings);
    toast.success("Site settings saved");
  };

  const uploadLogo = async (file, type) => {
    const fd = new FormData();
    fd.append("file", file);
    try {
      const res = await axios.post(`${API}/admin/settings/logo?logo_type=${type}`, fd, {
        headers: { "Content-Type": "multipart/form-data" }
      });
      setSettings(s => ({ ...s, [type === "logo" ? "site_logo" : "site_favicon"]: res.data.url }));
      toast.success(`${type === "logo" ? "Logo" : "Favicon"} updated`);
    } catch { toast.error("Upload failed"); }
  };

  return (
    <div data-testid="cms-tab" className="space-y-5">
      {/* Site Header Settings */}
      <div className="card p-5">
        <div className="flex items-center gap-2 mb-4">
          <Globe className="w-5 h-5 text-[#0000FF]" />
          <h3 className="font-bold text-[#050A30] dark:text-white" style={{ fontFamily: "Manrope, sans-serif" }}>Site Identity</h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase mb-1">Site Name</label>
            <input
              type="text" value={editSettings.site_name || ""}
              onChange={e => setEditSettings(s => ({ ...s, site_name: e.target.value }))}
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
              data-testid="site-name-input"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase mb-1">Tagline</label>
            <input
              type="text" value={editSettings.site_tagline || ""}
              onChange={e => setEditSettings(s => ({ ...s, site_tagline: e.target.value }))}
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
              data-testid="site-tagline-input"
            />
          </div>
        </div>
        <div className="flex items-center gap-4 mb-4">
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase mb-2">Site Logo</p>
            <div className="flex items-center gap-3">
              {settings.site_logo && <SafeImage src={resolveImageUrl(settings.site_logo)} alt="Logo" className="h-10 rounded" />}
              <button onClick={() => logoRef.current?.click()} className="px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg text-sm flex items-center gap-1 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800">
                <Upload className="w-4 h-4" /> Upload Logo
              </button>
              <input ref={logoRef} type="file" accept="image/*" className="hidden" onChange={e => e.target.files[0] && uploadLogo(e.target.files[0], "logo")} />
            </div>
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase mb-2">Favicon</p>
            <div className="flex items-center gap-3">
              {settings.site_favicon && <SafeImage src={resolveImageUrl(settings.site_favicon)} alt="Favicon" className="h-8 w-8 rounded" />}
              <button onClick={() => faviconRef.current?.click()} className="px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg text-sm flex items-center gap-1 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800">
                <Upload className="w-4 h-4" /> Upload Favicon
              </button>
              <input ref={faviconRef} type="file" accept="image/*" className="hidden" onChange={e => e.target.files[0] && uploadLogo(e.target.files[0], "favicon")} />
            </div>
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 mb-4" data-testid="profile-boost-admin-settings">
          <div className="flex items-center gap-2 mb-3">
            <Zap className="w-4 h-4 text-amber-500" />
            <h4 className="font-bold text-sm text-[#050A30] dark:text-white">Pro Profile Boost</h4>
          </div>
          <p className="text-xs text-slate-500 mb-3">Set the wallet price and active period. Boosted Pros rank ahead of other qualified, available Pros in matching searches; they still must meet service and distance filters.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block text-xs font-semibold text-slate-500">
              Price (USD)
              <input type="number" min="1" max="500" step="0.01"
                value={((Number(editSettings.profile_boost_price_cents ?? 999)) / 100).toFixed(2)}
                onChange={e => setEditSettings(current => ({ ...current, profile_boost_price_cents: Math.round(Number(e.target.value || 0) * 100) }))}
                className="mt-1 w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2.5 text-sm text-[#050A30] dark:text-white dark:bg-slate-800"
                data-testid="profile-boost-price-input" />
            </label>
            <label className="block text-xs font-semibold text-slate-500">
              Duration (days)
              <input type="number" min="1" max="30" step="1"
                value={editSettings.profile_boost_duration_days ?? 7}
                onChange={e => setEditSettings(current => ({ ...current, profile_boost_duration_days: Number(e.target.value || 0) }))}
                className="mt-1 w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2.5 text-sm text-[#050A30] dark:text-white dark:bg-slate-800"
                data-testid="profile-boost-duration-input" />
            </label>
          </div>
        </div>
        <button onClick={saveSettings} className="bg-[#0000FF] text-white px-5 py-2.5 rounded-lg font-bold hover:bg-blue-700" data-testid="save-site-settings-btn">
          Save Site Settings
        </button>
      </div>

      {/* CMS Pages */}
      <div className="card overflow-hidden">
        <div className="flex border-b border-slate-200 dark:border-slate-700 overflow-x-auto">
          {CMS_PAGES.map(p => (
            <button
              key={p.id}
              onClick={() => handlePageChange(p.id)}
              className={`flex items-center gap-2 px-5 py-3 text-sm font-semibold whitespace-nowrap transition-colors ${activePage === p.id ? "border-b-2 border-[#0000FF] text-[#0000FF]" : "text-slate-500 hover:text-slate-700"}`}
              data-testid={`cms-tab-${p.id}`}
            >
              <p.icon className="w-4 h-4" /> {p.label}
            </button>
          ))}
        </div>
        <div className="p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <p className="font-bold text-[#050A30] dark:text-white text-sm">{title}</p>
              <p className="text-xs text-slate-400">Version: {cmsData[activePage]?.version || 1}</p>
            </div>
            <button
              onClick={openEditorWindow}
              className="flex items-center gap-1.5 text-sm text-[#0000FF] hover:underline"
              data-testid="open-editor-btn"
            >
              <ExternalLink className="w-4 h-4" /> Open in New Window
            </button>
          </div>
          {loading ? (
            <div className="flex justify-center py-10"><div className="animate-spin rounded-full h-6 w-6 border-b-2 border-[#0000FF]" /></div>
          ) : (
            <textarea
              value={content}
              onChange={e => setContent(e.target.value)}
              className="w-full border border-slate-200 dark:border-slate-600 rounded-xl p-4 text-sm dark:bg-slate-800 dark:text-white min-h-72 focus:outline-none focus:border-[#0000FF] font-mono resize-y"
              placeholder="Enter content..."
              data-testid="cms-editor"
            />
          )}
          <button onClick={savePage} className="mt-3 bg-[#0000FF] text-white px-5 py-2.5 rounded-lg font-bold hover:bg-blue-700" data-testid="save-cms-btn">
            Save & Publish
          </button>
        </div>
      </div>
    </div>
  );
}

function AdsTab() {
  const [ads, setAds] = useState([]);
  const [filter, setFilter] = useState("pending");
  const [loading, setLoading] = useState(true);

  const fetchAds = useCallback(async (status = filter) => {
    setLoading(true);
    try {
      const res = await axios.get(`${API}/advertisers/admin/ads${status ? `?status=${status}` : ""}`);
      setAds(res.data);
    } catch { toast.error("Failed to load ads"); }
    setLoading(false);
  }, [filter]);

  useEffect(() => { fetchAds(filter); }, [fetchAds, filter]);

  const approve = async (id) => {
    await axios.post(`${API}/advertisers/admin/ads/${id}/approve`);
    toast.success("Ad approved");
    fetchAds(filter);
  };

  const reject = async (id) => {
    await axios.post(`${API}/advertisers/admin/ads/${id}/reject`);
    toast.success("Ad rejected");
    fetchAds(filter);
  };

  const deleteAd = async (id) => {
    if (!window.confirm("Delete this ad?")) return;
    await axios.delete(`${API}/advertisers/admin/ads/${id}`);
    toast.success("Ad deleted");
    fetchAds(filter);
  };

  return (
    <div data-testid="ads-tab">
      <div className="flex gap-2 mb-4">
        {["pending", "approved", "rejected", ""].map(s => (
          <button key={s || "all"} onClick={() => setFilter(s)}
            className={`px-3 py-1.5 rounded-lg text-sm font-semibold border transition-colors ${filter === s ? "bg-[#050A30] text-white border-[#050A30]" : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500"}`}>
            {s || "All"}
          </button>
        ))}
      </div>
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="text-left px-4 py-3 font-semibold text-slate-600 dark:text-slate-400">Advertiser</th>
                <th className="text-left px-4 py-3 font-semibold text-slate-600 dark:text-slate-400">Title</th>
                <th className="text-left px-4 py-3 font-semibold text-slate-600 dark:text-slate-400">Placement</th>
                <th className="text-left px-4 py-3 font-semibold text-slate-600 dark:text-slate-400">Status</th>
                <th className="text-left px-4 py-3 font-semibold text-slate-600 dark:text-slate-400">Submitted</th>
                <th className="text-right px-4 py-3 font-semibold text-slate-600 dark:text-slate-400">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr><td colSpan={6} className="py-10 text-center"><div className="inline-block animate-spin rounded-full h-6 w-6 border-b-2 border-[#0000FF]" /></td></tr>
              ) : ads.length === 0 ? (
                <tr><td colSpan={6} className="py-10 text-center text-slate-400">No ads found</td></tr>
              ) : ads.map(ad => (
                <tr key={ad.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <td className="px-4 py-3 font-semibold text-[#050A30] dark:text-white">{ad.advertiser_name}</td>
                  <td className="px-4 py-3">
                    <div>
                      <p className="font-semibold text-sm">{ad.title}</p>
                      <p className="text-xs text-slate-400 truncate max-w-xs">{ad.body}</p>
                    </div>
                  </td>
                  <td className="px-4 py-3"><span className="capitalize text-xs bg-slate-100 dark:bg-slate-700 px-2 py-0.5 rounded-full">{ad.placement}</span></td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-semibold capitalize ${ad.status === "approved" ? "bg-green-100 text-green-700" : ad.status === "rejected" ? "bg-red-100 text-red-600" : "bg-yellow-100 text-yellow-700"}`}>
                      {ad.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-400">{new Date(ad.created_at).toLocaleDateString()}</td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex items-center justify-end gap-1">
                      {ad.status === "pending" && (
                        <>
                          <button onClick={() => approve(ad.id)} className="p-1.5 rounded text-green-500 hover:bg-green-50" title="Approve" data-testid={`approve-ad-${ad.id}`}><Check className="w-4 h-4" /></button>
                          <button onClick={() => reject(ad.id)} className="p-1.5 rounded text-red-500 hover:bg-red-50" title="Reject"><X className="w-4 h-4" /></button>
                        </>
                      )}
                      <button onClick={() => deleteAd(ad.id)} className="p-1.5 rounded text-slate-400 hover:bg-slate-100" title="Delete"><Trash2 className="w-4 h-4" /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function BulkEmailTab() {
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [target, setTarget] = useState("all");
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState(null);

  const send = async () => {
    if (!subject.trim() || !body.trim()) return toast.error("Fill in all fields");
    if (!window.confirm(`Send email to all ${target === "all" ? "users" : target}?`)) return;
    setSending(true);
    try {
      const res = await axios.post(`${API}/admin/bulk-email`, { subject, body, target });
      setResult(res.data);
      toast.success(`Email sent to ${res.data.total} users`);
    } catch { toast.error("Failed to send emails"); }
    setSending(false);
  };

  return (
    <div className="max-w-2xl" data-testid="email-tab">
      <div className="card p-6 space-y-4">
        <div className="flex items-center gap-2 mb-2">
          <Mail className="w-5 h-5 text-[#0000FF]" />
          <h3 className="font-bold text-[#050A30] dark:text-white text-lg" style={{ fontFamily: "Manrope, sans-serif" }}>Bulk Email</h3>
        </div>

        <div>
          <label className="block text-sm font-semibold text-[#050A30] dark:text-white mb-1.5">Send To</label>
          <select value={target} onChange={e => setTarget(e.target.value)}
            className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
            data-testid="email-target-select">
            <option value="all">All Users (Crew + Contractors)</option>
            <option value="crew">Crew Members Only</option>
            <option value="contractor">Contractors Only</option>
          </select>
        </div>

        <div>
          <label className="block text-sm font-semibold text-[#050A30] dark:text-white mb-1.5">Subject</label>
          <input type="text" value={subject} onChange={e => setSubject(e.target.value)}
            placeholder="Email subject..."
            className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
            data-testid="email-subject" />
        </div>

        <div>
          <label className="block text-sm font-semibold text-[#050A30] dark:text-white mb-1.5">Message Body</label>
          <textarea value={body} onChange={e => setBody(e.target.value)}
            placeholder="Email body..."
            rows={6}
            className="w-full border border-slate-200 dark:border-slate-600 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white resize-y"
            data-testid="email-body" />
        </div>

        <button onClick={send} disabled={sending}
          className="bg-[#0000FF] text-white px-6 py-2.5 rounded-lg font-bold hover:bg-blue-700 disabled:opacity-50 flex items-center gap-2"
          data-testid="send-email-btn">
          {sending ? <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white" /> : <Send className="w-4 h-4" />}
          {sending ? "Sending..." : "Send Email"}
        </button>

        {result && (
          <div className="bg-green-50 border border-green-200 rounded-lg p-4" data-testid="email-result">
            <p className="font-semibold text-green-700">Email Queued</p>
            <p className="text-sm text-green-600">Total: {result.total} | Sent: {result.sent} | Failed: {result.failed}</p>
          </div>
        )}
      </div>
    </div>
  );
}

function ActivityLogTab() {
  const [logs, setLogs] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const fetchLogs = async (pg = 1) => {
    setLoading(true);
    try {
      const res = await axios.get(`${API}/admin/activity-log?page=${pg}&limit=30`);
      setLogs(res.data.logs || []);
      setTotal(res.data.total || 0);
    } catch { toast.error("Failed to load activity log"); }
    setLoading(false);
  };

  useEffect(() => { fetchLogs(1); }, []);

  const ACTION_COLORS = {
    delete: "text-red-600",
    suspend: "text-orange-600",
    activate: "text-green-600",
    update: "text-blue-600",
    create: "text-purple-600",
    import: "text-indigo-600",
    seed: "text-pink-600",
  };

  const getActionColor = (action) => {
    for (const [key, cls] of Object.entries(ACTION_COLORS)) {
      if (action.includes(key)) return cls;
    }
    return "text-slate-600";
  };

  return (
    <div data-testid="activity-tab">
      <div className="flex items-center justify-between mb-3">
        <p className="text-sm text-slate-500">{total} total entries</p>
        <button onClick={() => fetchLogs(page)} className="flex items-center gap-1 text-sm text-[#0000FF] hover:underline">
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="text-left px-4 py-3 font-semibold text-slate-600 dark:text-slate-400">Admin</th>
                <th className="text-left px-4 py-3 font-semibold text-slate-600 dark:text-slate-400">Action</th>
                <th className="text-left px-4 py-3 font-semibold text-slate-600 dark:text-slate-400">Target</th>
                <th className="text-left px-4 py-3 font-semibold text-slate-600 dark:text-slate-400">Details</th>
                <th className="text-left px-4 py-3 font-semibold text-slate-600 dark:text-slate-400">IP</th>
                <th className="text-left px-4 py-3 font-semibold text-slate-600 dark:text-slate-400">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr><td colSpan={6} className="px-4 py-10 text-center"><div className="inline-block animate-spin rounded-full h-6 w-6 border-b-2 border-[#0000FF]" /></td></tr>
              ) : logs.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-400">No activity yet</td></tr>
              ) : logs.map(log => (
                <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <td className="px-4 py-3">
                    <div>
                      <p className="font-semibold text-[#050A30] dark:text-white text-xs">{log.admin_name}</p>
                      <p className="text-xs text-slate-400 capitalize">{log.admin_role}</p>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`font-semibold text-xs ${getActionColor(log.action)}`}>{log.action}</span>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">{log.target_type ? `${log.target_type}` : "—"}</td>
                  <td className="px-4 py-3 text-xs text-slate-400 max-w-[180px] truncate">{log.details || "—"}</td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-400">{log.ip_address || "—"}</td>
                  <td className="px-4 py-3 text-xs text-slate-400">{new Date(log.timestamp).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 dark:border-slate-800">
          <p className="text-sm text-slate-500">Showing {logs.length} of {total}</p>
          <div className="flex gap-2">
            <button onClick={() => { const np = Math.max(1, page - 1); setPage(np); fetchLogs(np); }} disabled={page === 1} className="p-1.5 rounded border border-slate-200 disabled:opacity-50"><ChevronLeft className="w-4 h-4" /></button>
            <span className="px-3 py-1 text-sm">{page}</span>
            <button onClick={() => { const np = page + 1; setPage(np); fetchLogs(np); }} disabled={page * 30 >= total} className="p-1.5 rounded border border-slate-200 disabled:opacity-50"><ChevronRight className="w-4 h-4" /></button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ExportTab() {
  const [seeding, setSeeding] = useState(false);
  const importRef = useRef();

  const exportFile = (type) => {
    const url = `${API}/admin/export/users/${type}`;
    fetch(url, { credentials: "include" })
      .then(r => { if (!r.ok) throw new Error("export failed"); return r.blob(); })
      .then(blob => {
        const u = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = u;
        a.download = `users_export.${type}`;
        a.click();
        URL.revokeObjectURL(u);
        toast.success(`Exported as ${type.toUpperCase()}`);
      })
      .catch(() => toast.error("Export failed"));
  };

  const importCSV = async (file) => {
    const fd = new FormData();
    fd.append("file", file);
    try {
      const res = await axios.post(`${API}/admin/import/users/csv`, fd, {
        headers: { "Content-Type": "multipart/form-data" }
      });
      toast.success(`Imported ${res.data.imported} users`);
    } catch { toast.error("Import failed"); }
  };

  const seedData = async () => {
    if (!window.confirm("Seed test data? This will create sample users and jobs.")) return;
    setSeeding(true);
    try {
      const res = await axios.post(`${API}/admin/seed`);
      toast.success(`Seeded: ${res.data.users_created} users, ${res.data.jobs_created} jobs`);
    } catch (e) { toast.error(e.response?.data?.detail || "Seed failed"); }
    setSeeding(false);
  };

  return (
    <div className="max-w-2xl space-y-5" data-testid="export-tab">
      <div className="card p-5">
        <div className="flex items-center gap-2 mb-4">
          <Download className="w-5 h-5 text-[#0000FF]" />
          <h3 className="font-bold text-[#050A30] dark:text-white" style={{ fontFamily: "Manrope, sans-serif" }}>Export Users</h3>
        </div>
        <div className="flex gap-3">
          <button onClick={() => exportFile("csv")} className="flex items-center gap-2 bg-[#0000FF] text-white px-5 py-2.5 rounded-lg font-bold hover:bg-blue-700" data-testid="export-csv-btn">
            <Download className="w-4 h-4" /> Export CSV
          </button>
          <button onClick={() => exportFile("json")} className="flex items-center gap-2 bg-[#050A30] text-white px-5 py-2.5 rounded-lg font-bold hover:bg-slate-800" data-testid="export-json-btn">
            <Download className="w-4 h-4" /> Export JSON
          </button>
        </div>
      </div>

      <div className="card p-5">
        <div className="flex items-center gap-2 mb-4">
          <Upload className="w-5 h-5 text-green-600" />
          <h3 className="font-bold text-[#050A30] dark:text-white" style={{ fontFamily: "Manrope, sans-serif" }}>Import Users (CSV)</h3>
        </div>
        <p className="text-sm text-slate-500 mb-3">CSV columns: email, name, role, phone, trade, company_name, password</p>
        <button onClick={() => importRef.current?.click()} className="flex items-center gap-2 border-2 border-dashed border-slate-300 text-slate-500 px-5 py-3 rounded-lg hover:border-[#0000FF] hover:text-[#0000FF] font-semibold" data-testid="import-csv-btn">
          <Upload className="w-4 h-4" /> Choose CSV File
        </button>
        <input ref={importRef} type="file" accept=".csv" className="hidden" onChange={e => e.target.files[0] && importCSV(e.target.files[0])} />
      </div>

      <div className="card p-5">
        <div className="flex items-center gap-2 mb-4">
          <Database className="w-5 h-5 text-purple-600" />
          <h3 className="font-bold text-[#050A30] dark:text-white" style={{ fontFamily: "Manrope, sans-serif" }}>Seed Test Data</h3>
        </div>
        <p className="text-sm text-slate-500 mb-3">Creates sample crew, contractor accounts, and jobs for testing.</p>
        <button onClick={seedData} disabled={seeding} className="flex items-center gap-2 bg-purple-600 text-white px-5 py-2.5 rounded-lg font-bold hover:bg-purple-700 disabled:opacity-50" data-testid="seed-data-btn">
          {seeding ? <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white" /> : <Database className="w-4 h-4" />}
          {seeding ? "Seeding..." : "Seed Data"}
        </button>
      </div>
    </div>
  );
}

function CouponsTab() {
  const [coupons, setCoupons] = useState([]);
  const [form, setForm] = useState({ code: "", discount_percent: 10, usage_limit: 100, expires_at: "", plan_restriction: "" });
  const [creating, setCreating] = useState(false);
  const [testCode, setTestCode] = useState("");
  const [testPlan, setTestPlan] = useState("monthly");
  const [testResult, setTestResult] = useState(null);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    axios.get(`${API}/admin/coupons`).then(r => setCoupons(r.data)).catch(() => {});
  }, []);

  const createCoupon = async (e) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await axios.post(`${API}/admin/coupons`, {
        ...form,
        discount_percent: parseFloat(form.discount_percent),
        usage_limit: parseInt(form.usage_limit),
        expires_at: form.expires_at || null,
        plan_restriction: form.plan_restriction || null
      });
      setCoupons(c => [res.data, ...c]);
      setForm({ code: "", discount_percent: 10, usage_limit: 100, expires_at: "", plan_restriction: "" });
      toast.success("Coupon created!");
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Failed");
    }
    setCreating(false);
  };

  const deleteCoupon = async (id) => {
    if (!window.confirm("Delete this coupon?")) return;
    try {
      await axios.delete(`${API}/admin/coupons/${id}`);
      setCoupons(c => c.filter(x => x.id !== id));
      toast.success("Deleted");
    } catch { toast.error("Failed"); }
  };

  const testCoupon = async () => {
    if (!testCode.trim()) return toast.error("Enter a coupon code to test");
    setTesting(true);
    setTestResult(null);
    try {
      const res = await axios.get(`${API}/payments/coupon/${testCode.toUpperCase()}?plan=${testPlan}`);
      setTestResult({ success: true, ...res.data });
    } catch (e) {
      setTestResult({ success: false, error: e?.response?.data?.detail || "Invalid or expired coupon" });
    }
    setTesting(false);
  };

  return (
    <div className="space-y-6" data-testid="coupons-tab">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Create Coupon */}
        <div className="card p-5">
          <h3 className="font-bold text-[#050A30] dark:text-white text-lg mb-4" style={{ fontFamily: "Manrope, sans-serif" }}>Create Coupon</h3>
          <form onSubmit={createCoupon} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">Code *</label>
                <input required type="text" value={form.code} onChange={e => setForm(f => ({ ...f, code: e.target.value.toUpperCase() }))}
                  className="w-full border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2 text-sm uppercase focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
                  placeholder="SUMMER20" data-testid="coupon-code-input" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">Discount % *</label>
                <input required type="number" min="1" max="100" value={form.discount_percent} onChange={e => setForm(f => ({ ...f, discount_percent: e.target.value }))}
                  className="w-full border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
                  data-testid="coupon-discount-input" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">Usage Limit</label>
                <input type="number" min="1" value={form.usage_limit} onChange={e => setForm(f => ({ ...f, usage_limit: e.target.value }))}
                  className="w-full border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
                  data-testid="coupon-limit-input" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">Plan (optional)</label>
                <select value={form.plan_restriction} onChange={e => setForm(f => ({ ...f, plan_restriction: e.target.value }))}
                  className="w-full border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
                  data-testid="coupon-plan-select">
                  <option value="">All plans</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">Expires At (optional)</label>
              <input type="date" value={form.expires_at} onChange={e => setForm(f => ({ ...f, expires_at: e.target.value }))}
                className="w-full border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
                data-testid="coupon-expires-input" />
            </div>
            <button type="submit" disabled={creating}
              className="w-full bg-[#0000FF] text-white py-2.5 rounded-lg font-bold hover:bg-blue-700 disabled:opacity-60"
              data-testid="create-coupon-btn">
              {creating ? "Creating..." : "Create Coupon"}
            </button>
          </form>
        </div>

        {/* Test Coupon */}
        <div className="card p-5">
          <h3 className="font-bold text-[#050A30] dark:text-white text-lg mb-4" style={{ fontFamily: "Manrope, sans-serif" }}>Test a Coupon</h3>
          <p className="text-slate-500 text-xs mb-4">Preview what a coupon does before sharing it with users.</p>
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">Coupon Code</label>
              <input type="text" value={testCode} onChange={e => setTestCode(e.target.value.toUpperCase())}
                className="w-full border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2 text-sm uppercase focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
                placeholder="Enter code to test..." data-testid="test-coupon-code-input" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">Test Against Plan</label>
              <select value={testPlan} onChange={e => setTestPlan(e.target.value)}
                className="w-full border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
                data-testid="test-coupon-plan-select">
                <option value="daily">Daily ($4.99)</option>
                <option value="weekly">Weekly ($24.99)</option>
                <option value="monthly">Monthly ($79.99)</option>
              </select>
            </div>
            <button onClick={testCoupon} disabled={testing}
              className="w-full border-2 border-[#0000FF] text-[#0000FF] py-2.5 rounded-lg font-bold hover:bg-blue-50 dark:hover:bg-blue-950 disabled:opacity-60"
              data-testid="test-coupon-btn">
              {testing ? "Testing..." : "Test Coupon"}
            </button>
            {testResult && (
              <div className={`rounded-xl p-4 ${testResult.success ? "bg-green-50 dark:bg-green-950 border border-green-200 dark:border-green-700" : "bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-700"}`}
                data-testid="test-coupon-result">
                {testResult.success ? (
                  <div className="space-y-1">
                    <p className="font-bold text-green-700 dark:text-green-300 text-sm">Valid Coupon</p>
                    <p className="text-green-600 dark:text-green-400 text-xs">Code: <strong>{testResult.code}</strong> — {testResult.discount_percent}% off</p>
                    <p className="text-green-600 dark:text-green-400 text-xs">Original: <strong>${testResult.original_price}</strong> → After coupon: <strong>${testResult.final_price}</strong></p>
                    <p className="text-green-500 dark:text-green-500 text-xs">{testResult.uses_remaining} uses remaining</p>
                  </div>
                ) : (
                  <p className="font-semibold text-red-700 dark:text-red-300 text-sm">{testResult.error}</p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="p-4 border-b border-slate-100 dark:border-slate-700">
          <h3 className="font-bold text-[#050A30] dark:text-white" style={{ fontFamily: "Manrope, sans-serif" }}>All Coupons ({coupons.length})</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800 text-xs">
              <tr>
                {["Code", "Discount", "Used", "Limit", "Plan", "Expires", "Actions"].map(h => (
                  <th key={h} className="text-left px-4 py-3 font-semibold text-slate-600 dark:text-slate-400">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {coupons.length === 0 ? (
                <tr><td colSpan={7} className="px-4 py-6 text-center text-slate-400">No coupons yet</td></tr>
              ) : coupons.map(c => (
                <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800">
                  <td className="px-4 py-3">
                    <span className="font-mono font-bold text-[#0000FF]">{c.code}</span>
                    <button onClick={() => { setTestCode(c.code); toast.success(`${c.code} loaded for testing`); }}
                      className="ml-2 text-xs text-slate-400 hover:text-[#0000FF]" title="Load for testing"
                      data-testid={`load-test-${c.id}`}>Test</button>
                  </td>
                  <td className="px-4 py-3 font-semibold text-emerald-600">{c.discount_percent}%</td>
                  <td className="px-4 py-3">{c.usage_count || 0}</td>
                  <td className="px-4 py-3">{c.usage_limit}</td>
                  <td className="px-4 py-3 capitalize">{c.plan_restriction || "All"}</td>
                  <td className="px-4 py-3 text-slate-500 text-xs">{c.expires_at ? new Date(c.expires_at).toLocaleDateString() : "Never"}</td>
                  <td className="px-4 py-3">
                    <button onClick={() => deleteCoupon(c.id)}
                      className="text-red-400 hover:text-red-600"
                      data-testid={`delete-coupon-${c.id}`}>
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function AdminMessagesTab() {
  const [threads, setThreads] = useState([]);
  const [archivedThreads, setArchivedThreads] = useState([]);
  const [activeThread, setActiveThread] = useState(null);
  const [replyText, setReplyText] = useState("");
  const [sending, setSending] = useState(false);
  const [showCompose, setShowCompose] = useState(false);
  const [compose, setCompose] = useState({ recipient_id: "", subject: "", body: "" });
  const [users, setUsers] = useState([]);
  const [showArchived, setShowArchived] = useState(false);
  const [audienceMode, setAudienceMode] = useState("single");
  const [userSearch, setUserSearch] = useState("");
  const [selectedRecipients, setSelectedRecipients] = useState([]);
  const [audienceConfirm, setAudienceConfirm] = useState(false);
  const [allRecipientCount, setAllRecipientCount] = useState(null);
  const [audienceSending, setAudienceSending] = useState(false);

  const loadThreads = () => {
    axios.get(`${API}/admin/messages`).then(r => setThreads(r.data)).catch(() => {});
    axios.get(`${API}/admin/messages/archived`).then(r => setArchivedThreads(r.data)).catch(() => {});
  };

  useEffect(() => {
    loadThreads();
    axios.get(`${API}/admin/users?status=active&limit=100`).then(r => setUsers(r.data.users || [])).catch(() => {});
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      axios.get(`${API}/admin/users?status=active&limit=100&search=${encodeURIComponent(userSearch)}`)
        .then(r => setUsers(r.data.users || [])).catch(() => {});
    }, 250);
    return () => clearTimeout(timer);
  }, [userSearch]);

  const toggleRecipient = (id) => setSelectedRecipients(current =>
    current.includes(id) ? current.filter(x => x !== id) : [...current, id]
  );

  const sendAudienceMessage = async () => {
    if (!compose.subject.trim() || !compose.body.trim()) return toast.error("Subject and message are required");
    if (audienceMode === "selected" && selectedRecipients.length === 0) return toast.error("Select at least one recipient");
    let count = selectedRecipients.length;
    if (audienceMode === "all") {
      if (allRecipientCount === null) {
        try {
          const audience = await axios.get(`${API}/admin/messages/audience-count`);
          count = audience.data.recipient_count || 0;
          setAllRecipientCount(count);
        } catch { return toast.error("Could not count eligible recipients"); }
      } else count = allRecipientCount;
    }
    if (!audienceConfirm) { setAudienceConfirm(true); return; }
    setAudienceSending(true);
    try {
      const payload = { mode: audienceMode === "all" ? "all" : "selected",
        recipient_ids: audienceMode === "all" ? [] : selectedRecipients,
        confirmed_recipient_count: count, subject: compose.subject, body: compose.body };
      const result = await axios.post(`${API}/admin/messages/send-audience`, payload);
      toast.success(`Message sent to ${result.data.recipient_count} users`);
      setShowCompose(false); setAudienceConfirm(false); setSelectedRecipients([]); setAllRecipientCount(null);
      setCompose({ recipient_id: "", subject: "", body: "" }); loadThreads();
    } catch (e) { toast.error(e?.response?.data?.detail || "Failed to send audience message"); }
    finally { setAudienceSending(false); }
  };

  const sendMessage = async () => {
    if (!compose.recipient_id || !compose.subject || !compose.body) return toast.error("All fields required");
    setSending(true);
    try {
      await axios.post(`${API}/admin/messages/send`, compose);
      toast.success("Message sent!");
      setShowCompose(false);
      setCompose({ recipient_id: "", subject: "", body: "" });
      loadThreads();
    } catch { toast.error("Failed to send"); }
    setSending(false);
  };

  const openThread = async (t) => {
    if (showArchived) { setActiveThread(t); return; }
    const r = await axios.get(`${API}/admin/messages/${t.thread_id}`);
    setActiveThread(r.data);
  };

  const sendReply = async () => {
    if (!replyText.trim()) return;
    setSending(true);
    try {
      await axios.post(`${API}/admin/messages/${activeThread.thread_id}/reply`, { body: replyText });
      setReplyText("");
      const r = await axios.get(`${API}/admin/messages/${activeThread.thread_id}`);
      setActiveThread(r.data);
      toast.success("Reply sent!");
    } catch { toast.error("Failed"); }
    setSending(false);
  };

  const archiveThread = async (threadId) => {
    try {
      await axios.post(`${API}/admin/messages/${threadId}/archive`);
      toast.success("Thread archived");
      setActiveThread(null);
      loadThreads();
    } catch (e) { toast.error(e?.response?.data?.detail || "Failed to archive"); }
  };

  const unarchiveThread = async (threadId) => {
    try {
      await axios.post(`${API}/admin/messages/${threadId}/unarchive`);
      toast.success("Thread restored");
      setActiveThread(null);
      loadThreads();
    } catch (e) { toast.error(e?.response?.data?.detail || "Failed to restore"); }
  };

  const deleteThread = async (threadId) => {
    if (!window.confirm("Permanently delete this thread?")) return;
    try {
      await axios.delete(`${API}/admin/messages/${threadId}`);
      toast.success("Thread deleted");
      setActiveThread(null);
      loadThreads();
    } catch (e) { toast.error(e?.response?.data?.detail || "Failed"); }
  };

  const resetPassword = async (userId, name) => {
    if (!window.confirm(`Reset password for ${name}?`)) return;
    try {
      const r = await axios.post(`${API}/admin/users/${userId}/reset-password`);
      toast.success(`Temporary password: ${r.data.temp_password}`, { duration: 10000 });
    } catch (e) { toast.error(e?.response?.data?.detail || "Failed"); }
  };

  const displayThreads = showArchived ? archivedThreads : threads;

  return (
    <div className="space-y-4" data-testid="messages-tab">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h3 className="font-bold text-[#050A30] dark:text-white text-lg" style={{ fontFamily: "Manrope, sans-serif" }}>Admin Messaging</h3>
        <div className="flex items-center gap-2">
          <button onClick={() => { setShowArchived(!showArchived); setActiveThread(null); }}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold border-2 transition-colors ${showArchived ? "bg-slate-600 text-white border-slate-600" : "border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"}`}
            data-testid="toggle-archived-btn">
            <Filter className="w-4 h-4" /> {showArchived ? "Active" : `Archived (${archivedThreads.length})`}
          </button>
          {!showArchived && (
            <button onClick={() => setShowCompose(!showCompose)}
              className="flex items-center gap-2 bg-[#0000FF] text-white px-4 py-2.5 rounded-xl font-bold hover:bg-blue-700"
              data-testid="compose-message-btn">
              <Plus className="w-4 h-4" /> Compose
            </button>
          )}
        </div>
      </div>

      {showCompose && (
        <div className="card p-5 border-2 border-[#0000FF]">
          <h4 className="font-bold text-[#050A30] dark:text-white mb-4">New Message</h4>
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {["single", "selected", "all"].map(mode => (
                <button key={mode} type="button" onClick={() => { setAudienceMode(mode); setAudienceConfirm(false); setAllRecipientCount(null); }}
                  className={`px-3 py-2 rounded-lg text-sm font-semibold border ${audienceMode === mode ? "bg-[#0000FF] text-white border-[#0000FF]" : "border-slate-300 dark:border-slate-600"}`}>
                  {mode === "single" ? "One user" : mode === "selected" ? "Selected group" : "All users"}
                </button>
              ))}
            </div>
            {audienceMode === "single" && <select value={compose.recipient_id} onChange={e => setCompose(c => ({ ...c, recipient_id: e.target.value }))}
              className="w-full border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
              data-testid="compose-recipient">
              <option value="">Select recipient...</option>
              {users.filter(u => !["admin", "super_admin"].includes(u.role)).map(u => (
                <option key={u.id} value={u.id}>{u.display_name || u.username || u.name} ({u.role})</option>
              ))}
            </select>}
            {audienceMode === "selected" && <div className="space-y-2 border border-slate-200 dark:border-slate-700 rounded-lg p-3">
              <input value={userSearch} onChange={e => setUserSearch(e.target.value)} placeholder="Search name, username, email, or phone"
                className="w-full border rounded-lg px-3 py-2 text-sm dark:bg-slate-800 dark:border-slate-600" />
              <div className="max-h-48 overflow-y-auto space-y-1">
                {users.filter(u => !["admin", "super_admin"].includes(u.role)).map(u => (
                  <label key={u.id} className="flex items-center gap-2 text-sm p-2 rounded hover:bg-slate-50 dark:hover:bg-slate-800">
                    <input type="checkbox" checked={selectedRecipients.includes(u.id)} onChange={() => toggleRecipient(u.id)} />
                    <span className="min-w-0 flex-1 truncate">{u.display_name || u.username || u.name} · {u.role}</span>
                    <span className="text-xs text-slate-400">{u.email || ""}</span>
                  </label>
                ))}
              </div>
              <p className="text-xs text-slate-500">{selectedRecipients.length} selected</p>
            </div>}
            {audienceMode === "all" && <p className="text-sm text-amber-700 dark:text-amber-300">This sends to every active worker and client account. Confirm the final recipient count before sending.</p>}
            <input type="text" placeholder="Subject" value={compose.subject} onChange={e => setCompose(c => ({ ...c, subject: e.target.value }))}
              className="w-full border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
              data-testid="compose-subject" />
            <textarea rows={4} placeholder="Message body..." value={compose.body} onChange={e => setCompose(c => ({ ...c, body: e.target.value }))}
              className="w-full border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
              data-testid="compose-body" />
            {audienceMode !== "single" && audienceConfirm && <p className="text-sm font-semibold text-amber-700 dark:text-amber-300">Confirm delivery to {audienceMode === "all" ? `all currently eligible active users (${allRecipientCount ?? "counting…"})` : `${selectedRecipients.length} selected users`}.</p>}
            <div className="flex gap-2">
              <button onClick={audienceMode === "single" ? sendMessage : sendAudienceMessage} disabled={sending || audienceSending}
                className="flex items-center gap-2 bg-[#0000FF] text-white px-5 py-2.5 rounded-lg font-bold hover:bg-blue-700 disabled:opacity-60"
                data-testid="send-message-btn">
                {(sending || audienceSending) ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <Send className="w-4 h-4" />}
                {audienceMode === "single" ? "Send" : audienceConfirm ? "Confirm & Send" : "Review & Send"}
              </button>
              <button onClick={() => setShowCompose(false)} className="px-5 py-2.5 border border-slate-200 dark:border-slate-700 rounded-lg font-semibold text-slate-500">
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Thread list */}
        <div className="card overflow-hidden">
          <div className="p-4 border-b border-slate-100 dark:border-slate-700 flex items-center justify-between">
            <h4 className="font-semibold text-[#050A30] dark:text-white">
              {showArchived ? `Archived (${archivedThreads.length})` : `All Threads (${threads.length})`}
            </h4>
          </div>
          <div className="max-h-96 overflow-y-auto">
            {displayThreads.length === 0 ? (
              <div className="p-6 text-center text-slate-400 text-sm">
                {showArchived ? "No archived messages" : "No messages yet"}
              </div>
            ) : displayThreads.map(t => (
              <button key={t.id} onClick={() => openThread(t)}
                className={`w-full text-left p-4 border-b border-slate-50 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors ${activeThread?.thread_id === t.thread_id ? "bg-blue-50 dark:bg-blue-950" : ""}`}
                data-testid={`message-thread-${t.id}`}>
                <div className="flex justify-between items-start mb-1">
                  <p className="font-semibold text-sm text-[#050A30] dark:text-white truncate">{t.subject}</p>
                  {!t.read && !showArchived && <span className="w-2 h-2 rounded-full bg-[#0000FF] ml-2 flex-shrink-0 mt-1" />}
                  {showArchived && <span className="text-xs text-slate-400 flex-shrink-0 ml-2">archived</span>}
                </div>
                <p className="text-xs text-slate-500 mb-1">To: {t.recipient_name}</p>
                <p className="text-xs text-slate-400 truncate">{t.body}</p>
                <div className="flex items-center justify-between mt-2">
                  <p className="text-xs text-slate-400">{new Date(t.created_at).toLocaleDateString()}</p>
                  <div className="flex gap-2" onClick={e => e.stopPropagation()}>
                    {!showArchived ? (
                      <>
                        <button onClick={() => archiveThread(t.thread_id)}
                          className="flex items-center gap-1 text-xs text-slate-500 hover:text-amber-600"
                          data-testid={`archive-thread-${t.thread_id}`} title="Archive">
                          <Filter className="w-3 h-3" /> Archive
                        </button>
                        <button onClick={() => resetPassword(t.recipient_id, t.recipient_name)}
                          className="flex items-center gap-1 text-xs text-amber-600 hover:text-amber-800"
                          data-testid={`reset-password-${t.recipient_id}`}>
                          <Key className="w-3 h-3" /> Reset Pwd
                        </button>
                      </>
                    ) : (
                      <>
                        <button onClick={() => unarchiveThread(t.thread_id)}
                          className="flex items-center gap-1 text-xs text-[#0000FF] hover:text-blue-800"
                          data-testid={`unarchive-thread-${t.thread_id}`}>
                          <RefreshCw className="w-3 h-3" /> Restore
                        </button>
                        <button onClick={() => deleteThread(t.thread_id)}
                          className="flex items-center gap-1 text-xs text-red-500 hover:text-red-700"
                          data-testid={`delete-thread-${t.thread_id}`}>
                          <Trash2 className="w-3 h-3" /> Delete
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Thread view */}
        <div className="card overflow-hidden">
          <div className="p-4 border-b border-slate-100 dark:border-slate-700 flex items-center justify-between">
            <h4 className="font-semibold text-[#050A30] dark:text-white">{activeThread ? activeThread.subject : "Select a thread"}</h4>
            {activeThread && !showArchived && (
              <button onClick={() => archiveThread(activeThread.thread_id)}
                className="flex items-center gap-1 text-xs text-slate-400 hover:text-amber-600 border border-slate-200 dark:border-slate-700 px-2 py-1 rounded-lg"
                data-testid="archive-active-thread-btn">
                <Filter className="w-3 h-3" /> Archive
              </button>
            )}
          </div>
          {!activeThread ? (
            <div className="p-10 text-center text-slate-400 text-sm">Click a thread to view it</div>
          ) : (
            <div className="flex flex-col h-80">
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                <div className="p-3 bg-blue-50 dark:bg-blue-950 rounded-xl">
                  <p className="text-xs text-slate-500 mb-1 font-semibold">Admin — {new Date(activeThread.created_at).toLocaleString()}</p>
                  <p className="text-sm text-slate-700 dark:text-slate-300">{activeThread.body}</p>
                </div>
                {(activeThread.replies || []).map(r => (
                  <div key={r.id} className={`p-3 rounded-xl ${r.sender_role === "admin" || r.sender_role === "super_admin" ? "bg-blue-50 dark:bg-blue-950" : "bg-slate-100 dark:bg-slate-800 ml-4"}`}>
                    <p className="text-xs text-slate-500 mb-1 font-semibold">{r.sender_name} — {new Date(r.created_at).toLocaleString()}</p>
                    <p className="text-sm text-slate-700 dark:text-slate-300">{r.body}</p>
                  </div>
                ))}
              </div>
              <div className="p-3 border-t border-slate-100 dark:border-slate-700 flex gap-2">
                <input type="text" value={replyText} onChange={e => setReplyText(e.target.value)}
                  placeholder="Type reply..." onKeyDown={e => e.key === "Enter" && sendReply()}
                  className="flex-1 border border-slate-200 dark:border-slate-600 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
                  data-testid="admin-reply-input" />
                <button onClick={sendReply} disabled={sending}
                  className="bg-[#0000FF] text-white px-4 py-2 rounded-lg text-sm font-semibold disabled:opacity-60"
                  data-testid="admin-reply-send">
                  Send
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Reset password section */}
      <div className="card p-5">
        <h4 className="font-bold text-[#050A30] dark:text-white mb-3 flex items-center gap-2">
          <Key className="w-4 h-4 text-amber-500" /> Reset User Password
        </h4>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800">
              <tr>
                <th className="text-left px-3 py-2 font-semibold text-slate-600 dark:text-slate-400">Name</th>
                <th className="text-left px-3 py-2 font-semibold text-slate-600 dark:text-slate-400">Email</th>
                <th className="text-left px-3 py-2 font-semibold text-slate-600 dark:text-slate-400">Role</th>
                <th className="text-right px-3 py-2 font-semibold text-slate-600 dark:text-slate-400">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {users.filter(u => !["admin", "super_admin"].includes(u.role)).slice(0, 10).map(u => (
                <tr key={u.id}>
                  <td className="px-3 py-2 font-semibold text-[#050A30] dark:text-white">{u.name}</td>
                  <td className="px-3 py-2 text-slate-500">{u.email}</td>
                  <td className="px-3 py-2 capitalize text-slate-500">{u.role}</td>
                  <td className="px-3 py-2 text-right">
                    <button onClick={() => resetPassword(u.id, u.name)}
                      className="flex items-center gap-1 text-xs text-amber-600 hover:text-amber-800 font-semibold ml-auto"
                      data-testid={`reset-pwd-user-${u.id}`}>
                      <Key className="w-3 h-3" /> Reset
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function VerifiedContractorsAdminSection() {
  const [contractors, setContractors] = useState([]);
  const [allContractors, setAllContractors] = useState([]);
  const [workerApplications, setWorkerApplications] = useState([]);
  const [workerRefunds, setWorkerRefunds] = useState([]);
  const [feeSettings, setFeeSettings] = useState({ verified_contractor_fee: 39.99, verified_worker_fee: 19.99, verified_page_header: "FIND VERIFIED CONTRACTORS", verified_page_tagline: "For property owners, apartments and home owners." });
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [revokeTarget, setRevokeTarget] = useState(null);
  const [revokeNote, setRevokeNote] = useState("");
  const [revoking, setRevoking] = useState(false);

  const loadData = () => {
    Promise.all([
      axios.get(`${API}/admin/verified-contractors`).then(r => { setContractors(r.data); setAllContractors(r.data); }).catch(() => {}),
      axios.get(`${API}/admin/verified-workers?status=pending_review`).then(r => setWorkerApplications(r.data)).catch(() => {}),
      axios.get(`${API}/admin/verified-workers?status=rejected`).then(r => setWorkerRefunds(r.data)).catch(() => {}),
      axios.get(`${API}/admin/settings/verified-contractor-fee`).then(r => setFeeSettings(r.data)).catch(() => {})
    ]).finally(() => setLoading(false));
  };

  useEffect(() => { loadData(); }, []);

  const saveFeeSettings = async () => {
    setSaving(true);
    try {
      await axios.put(`${API}/admin/settings/verified-contractor-fee`, { fee: feeSettings.verified_contractor_fee, worker_fee: feeSettings.verified_worker_fee, header: feeSettings.verified_page_header, tagline: feeSettings.verified_page_tagline });
      toast.success("Verified contractor settings saved!");
    } catch { toast.error("Failed to save"); }
    setSaving(false);
  };

  const grantVerified = async (userId) => {
    const target = contractors.find(c => c.id === userId);
    const isApplication = target?.verification_application_status === "pending_review";
    if (isApplication && !window.confirm("Confirm that you reviewed the applicant account, contact details, profile completeness and work evidence. Payment alone is not a qualification. Do not claim identity verification until the approved identity process is enabled.")) return;
    try {
      await axios.put(`${API}/admin/verified-contractors/${userId}`, { is_verified_contractor: true, review_attestation: isApplication });
      setContractors(cs => cs.map(c => c.id === userId ? { ...c, is_verified_contractor: true, verification_application_status: isApplication ? "approved" : c.verification_application_status } : c));
      toast.success("Verified status granted!");
    } catch (e) { toast.error(e?.response?.data?.detail || "Failed"); }
  };

  const reviewWorker = async (worker, approve) => {
    const note = approve ? "Identity/contact and profile review completed by admin." : window.prompt("Reason for rejection (a refund is required):", "") || "";
    if (approve && !window.confirm("Confirm that you reviewed the applicant's account, reachable contact details, profile completeness and work examples, and checked for policy or safety concerns. Do not claim government-ID identity verification until the approved identity provider is enabled. Payment alone is not a qualification.")) return;
    if (!approve && !window.confirm("Reject this application? A refund must be processed separately through the payment provider.")) return;
    try {
      await axios.put(`${API}/admin/verified-workers/${worker.id}`, { is_verified_worker: approve, review_note: note, review_attestation: approve });
      setWorkerApplications(items => items.filter(item => item.id !== worker.id));
      if (!approve) setWorkerRefunds(items => [...items, { ...worker, verification_refund_required: true }]);
      toast.success(approve ? "Worker Verified Badge approved." : "Application rejected. Process the provider refund and record its reference.");
    } catch (e) { toast.error(e?.response?.data?.detail || "Could not update verification"); }
  };

  const recordWorkerRefund = async (worker) => {
    const reference = window.prompt("Enter the refund reference from the payment provider:");
    if (!reference?.trim()) return;
    try {
      await axios.put(`${API}/admin/verified-workers/${worker.id}/refund`, { refund_reference: reference.trim() });
      setWorkerRefunds(items => items.filter(item => item.id !== worker.id));
      toast.success("Refund reference recorded.");
    } catch (e) { toast.error(e?.response?.data?.detail || "Could not record refund"); }
  };

  const openRevokeModal = (contractor) => {
    setRevokeTarget(contractor);
    setRevokeNote("");
  };

  const confirmRevoke = async () => {
    if (!revokeTarget) return;
    setRevoking(true);
    try {
      await axios.put(`${API}/admin/verified-contractors/${revokeTarget.id}`, {
        is_verified_contractor: false,
        revoke_note: revokeNote.trim()
      });
      setContractors(cs => cs.map(c => c.id === revokeTarget.id ? { ...c, is_verified_contractor: false } : c));
      toast.success(`Verified status revoked for ${revokeTarget.company_name || revokeTarget.name}. Revocation email sent.`);
      setRevokeTarget(null);
      setRevokeNote("");
    } catch (e) { toast.error(e?.response?.data?.detail || "Failed to revoke"); }
    setRevoking(false);
  };

  return (
    <div className="mt-6 space-y-6" data-testid="verified-contractors-admin">
      {/* Revoke Modal */}
      {revokeTarget && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl max-w-md w-full p-6" data-testid="revoke-modal">
            <h3 className="font-extrabold text-[#050A30] dark:text-white text-lg mb-2" style={{ fontFamily: "Manrope, sans-serif" }}>
              Revoke Verified Status
            </h3>
            <p className="text-slate-500 text-sm mb-4">
              Revoking verification for <strong className="text-[#050A30] dark:text-white">{revokeTarget.company_name || revokeTarget.name}</strong>. A revocation email will be sent to the contractor.
            </p>
            <div className="mb-4">
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">Reason / Note <span className="text-slate-400">(optional — included in email)</span></label>
              <textarea
                value={revokeNote}
                onChange={e => setRevokeNote(e.target.value)}
                rows={3}
                placeholder="e.g. Account flagged for policy violation..."
                className="w-full border border-slate-300 dark:border-slate-600 rounded-xl px-3 py-2.5 text-sm resize-none focus:outline-none focus:border-red-400 dark:bg-slate-800 dark:text-white"
                data-testid="revoke-note-input"
              />
            </div>
            <div className="flex gap-3">
              <button onClick={() => { setRevokeTarget(null); setRevokeNote(""); }}
                className="flex-1 border border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 py-2.5 rounded-xl font-bold hover:bg-slate-50 dark:hover:bg-slate-800"
                data-testid="cancel-revoke-btn">
                Cancel
              </button>
              <button onClick={confirmRevoke} disabled={revoking}
                className="flex-1 bg-red-500 text-white py-2.5 rounded-xl font-bold hover:bg-red-600 disabled:opacity-60"
                data-testid="confirm-revoke-btn">
                {revoking ? "Revoking..." : "Revoke Verified"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CMS Settings */}
      <div className="card p-6 max-w-xl">
        <h3 className="font-bold text-[#050A30] dark:text-white text-lg mb-4" style={{ fontFamily: "Manrope, sans-serif" }}>Verified Contractors Page</h3>
        <div className={`rounded-lg p-3 mb-4 text-xs font-semibold ${feeSettings.sales_enabled && feeSettings.identity_review_enabled ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`} data-testid="verified-badge-release-gates">
          {feeSettings.sales_enabled && feeSettings.identity_review_enabled ? "Verified Badge sales and identity-review gates are enabled." : "Verified Badge sales are locked. Complete identity-provider, review, refund, and release checks before enabling sales."}
        </div>
        <div className="space-y-3 mb-4">
          <div>
            <label className="block text-sm font-semibold text-[#050A30] dark:text-white mb-1">Page Header</label>
            <input type="text" value={feeSettings.verified_page_header} onChange={e => setFeeSettings(s => ({ ...s, verified_page_header: e.target.value }))}
              className="w-full border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
              data-testid="verified-page-header-input" />
          </div>
          <div>
            <label className="block text-sm font-semibold text-[#050A30] dark:text-white mb-1">Page Tagline</label>
            <input type="text" value={feeSettings.verified_page_tagline} onChange={e => setFeeSettings(s => ({ ...s, verified_page_tagline: e.target.value }))}
              className="w-full border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
              data-testid="verified-page-tagline-input" />
          </div>
          <div>
            <label className="block text-sm font-semibold text-[#050A30] dark:text-white mb-1">Worker / Subcontractor Verified Badge Fee ($ per year)</label>
            <input type="number" min="1" max="500" step="0.01" value={feeSettings.verified_worker_fee ?? 19.99} onChange={e => setFeeSettings(s => ({ ...s, verified_worker_fee: parseFloat(e.target.value) }))}
              className="w-full border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
              data-testid="verified-worker-fee-input" />
            <p className="text-xs text-slate-400 mt-1">Recommended introductory annual price for subcontractors and workers.</p>
          </div>
          <div>
            <label className="block text-sm font-semibold text-[#050A30] dark:text-white mb-1">Verification Fee ($)</label>
            <input type="number" step="0.01" value={feeSettings.verified_contractor_fee} onChange={e => setFeeSettings(s => ({ ...s, verified_contractor_fee: parseFloat(e.target.value) }))}
              className="w-full border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
              data-testid="verified-fee-input" />
            <p className="text-xs text-slate-400 mt-1">Annual fee for a contractor Verified Badge, subject to review</p>
          </div>
        </div>
        <button onClick={saveFeeSettings} disabled={saving}
          className="bg-[#0000FF] text-white px-5 py-2.5 rounded-lg font-bold hover:bg-blue-700 disabled:opacity-60"
          data-testid="save-verified-settings-btn">
          {saving ? "Saving..." : "Save Verified Settings"}
        </button>
      </div>

      {/* Rejected worker applications awaiting manual refunds */}
      {workerRefunds.length > 0 && (
        <div className="card p-6 border border-red-200 dark:border-red-900" data-testid="verified-worker-refunds">
          <h3 className="font-bold text-red-700 dark:text-red-300 text-lg mb-3">Refund follow-up required ({workerRefunds.length})</h3>
          <p className="text-xs text-slate-500 mb-3">Process the refund in the original payment provider first, then record its reference here.</p>
          {workerRefunds.map(worker => (
            <div key={worker.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 py-3">
              <span className="text-sm font-semibold text-[#050A30] dark:text-white">{worker.name || worker.email || worker.id}</span>
              <button onClick={() => recordWorkerRefund(worker)} className="px-3 py-2 rounded-lg text-xs font-bold bg-red-50 text-red-600 border border-red-200">Record completed refund</button>
            </div>
          ))}
        </div>
      )}
      {/* Paid worker badge applications */}
      <div className="card p-6" data-testid="verified-worker-applications">
        <div className="flex items-center justify-between gap-3 mb-4">
          <h3 className="font-bold text-[#050A30] dark:text-white text-lg">Worker / Subcontractor Badge Applications ({workerApplications.length})</h3>
          <button onClick={loadData} className="text-xs font-semibold text-[#0000FF] hover:underline">Refresh</button>
        </div>
        <p className="text-xs text-slate-500 mb-4">Review account and profile evidence before approval. Payment alone never grants a badge. Rejected paid applications require a separate provider refund.</p>
        {workerApplications.length === 0 ? (
          <p className="text-sm text-slate-400">No paid worker applications awaiting review.</p>
        ) : (
          <div className="space-y-3">
            {workerApplications.map(worker => (
              <div key={worker.id} className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 flex flex-col md:flex-row md:items-center gap-3">
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-[#050A30] dark:text-white">{worker.name || "Unnamed worker"}</p>
                  <p className="text-xs text-slate-500">{worker.email || "No email"} · {worker.phone || "No phone"}</p>
                  <p className="text-xs text-slate-500 mt-1">{worker.trade || "No primary trade"} · {worker.location?.city || "Location not set"} {worker.location?.state || ""}</p>
                  <p className="text-xs text-slate-500 mt-1">Identity provider: {worker.identity_verification_status || "Not completed"} · Profile photo: {worker.profile_photo ? "Provided" : "Missing"} · Skills: {(worker.skills || []).length} · Portfolio: {(worker.portfolio || []).length} items</p>
                  
                  <p className="text-xs text-amber-700 dark:text-amber-300 mt-1">Paid application — awaiting human review</p>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => reviewWorker(worker, true)} className="px-3 py-2 rounded-lg text-xs font-bold bg-green-50 text-green-700 border border-green-200 hover:bg-green-100" data-testid={`approve-worker-verification-${worker.id}`}>Approve badge</button>
                  <button onClick={() => reviewWorker(worker, false)} className="px-3 py-2 rounded-lg text-xs font-bold bg-red-50 text-red-600 border border-red-200 hover:bg-red-100" data-testid={`reject-worker-verification-${worker.id}`}>Reject / refund</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Verified Contractors List */}
      <div className="card p-6">
        <h3 className="font-bold text-[#050A30] dark:text-white text-lg mb-4" style={{ fontFamily: "Manrope, sans-serif" }}>
          Verified Contractors ({contractors.filter(c => c.is_verified_contractor).length} of {contractors.length})
        </h3>
        {loading ? (
          <div className="flex justify-center py-8"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#0000FF]" /></div>
        ) : contractors.length === 0 ? (
          <p className="text-slate-400 text-sm">No contractors yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-slate-200 dark:border-slate-700">
                <th className="text-left py-2 text-xs font-semibold text-slate-500 uppercase">Name</th>
                <th className="text-left py-2 text-xs font-semibold text-slate-500 uppercase">Trade</th>
                <th className="text-left py-2 text-xs font-semibold text-slate-500 uppercase">Location</th>
                <th className="text-left py-2 text-xs font-semibold text-slate-500 uppercase">Status</th>
                <th className="text-left py-2 text-xs font-semibold text-slate-500 uppercase">Actions</th>
              </tr></thead>
              <tbody>
                {contractors.map(c => (
                  <tr key={c.id} className="border-b border-slate-100 dark:border-slate-800">
                    <td className="py-2.5 font-medium text-[#050A30] dark:text-white">{c.company_name || c.name}</td>
                    <td className="py-2.5 text-slate-500">{c.trade || "—"}</td>
                    <td className="py-2.5 text-slate-500">{c.location?.city ? `${c.location.city}, ${c.location.state}` : "—"}</td>
                    <td className="py-2.5">
                      <span className={`px-2 py-1 rounded-full text-xs font-bold ${c.is_verified_contractor ? "bg-green-100 text-green-700" : "bg-slate-100 text-slate-500"}`}>
                        {c.is_verified_contractor ? "Verified" : c.verification_application_status === "pending_review" ? "Pending Review" : "Not Verified"}
                      </span>
                      {c.verified_revoke_note && (
                        <p className="text-xs text-red-400 mt-0.5 max-w-[180px] truncate" title={c.verified_revoke_note}>
                          Note: {c.verified_revoke_note}
                        </p>
                      )}
                    </td>
                    <td className="py-2.5">
                      {c.is_verified_contractor ? (
                        <button onClick={() => openRevokeModal(c)}
                          className="px-3 py-1 rounded-lg text-xs font-bold bg-red-50 text-red-600 hover:bg-red-100 border border-red-200 transition-colors"
                          data-testid={`revoke-verified-${c.id}`}>
                          Revoke
                        </button>
                      ) : (
                        <button onClick={() => grantVerified(c.id)}
                          className="px-3 py-1 rounded-lg text-xs font-bold bg-green-50 text-green-700 hover:bg-green-100 border border-green-200 transition-colors"
                          data-testid={`grant-verified-${c.id}`}>
                          Grant
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export { JobsTab, ServiceCatalogTab, CMSTab, AdsTab, BulkEmailTab, ActivityLogTab, ExportTab, CouponsTab, AdminMessagesTab, VerifiedContractorsAdminSection };
