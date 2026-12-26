import React, { useState, useEffect, useCallback, useRef } from "react";
import { useAuth } from "../contexts/AuthContext";
import { useLanguage } from "../contexts/LanguageContext";
import { useWebSocket } from "../contexts/WebSocketContext";
import { useSearchParams } from "react-router-dom";
import Navbar from "../components/Navbar";
import MapComponent from "../components/MapComponent";
import JobCard from "../components/JobCard";
import { toast } from "sonner";
import axios from "axios";
import {
  Search, Plus, Zap, Users, Briefcase, Star, X,
  AlertTriangle, PauseCircle, XCircle, PlayCircle,
  Navigation, Send, CheckCircle, Shield, ShieldCheck, Loader2
} from "lucide-react";
import BoostJobModal from "../components/BoostJobModal";
import OfferCrewModal from "../components/OfferCrewModal";
import AddressAutocomplete from "../components/AddressAutocomplete";
import JobMediaInputs from "../components/JobMediaInputs";
import ServiceCatalogPicker from "../components/ServiceCatalogPicker";
import { US_STATES } from "../lib/usStates";
import SafeImage from "../components/SafeImage";
import { resolveImageUrl } from "../lib/media";

const API = `${import.meta.env.REACT_APP_BACKEND_URL}/api`;

function RatingModal({ job, onClose, onSubmit }) {
  const [ratings, setRatings] = useState({});
  const [reviews, setReviews] = useState({});
  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className="card max-w-md w-full p-6 relative">
        <button onClick={onClose} className="absolute top-4 right-4 text-slate-400"><X className="w-5 h-5" /></button>
        <h2 className="font-extrabold text-[#050A30] dark:text-white text-xl mb-4" style={{ fontFamily: "Manrope, sans-serif" }}>{t("Rate Workers" )}</h2>
        {job.crew_accepted?.map(crewId => (
          <div key={crewId} className="mb-4 p-3 bg-slate-50 dark:bg-slate-800 rounded-lg">
            <p className="text-sm font-semibold mb-2">Worker ID: {crewId.slice(0, 8)}...</p>
            <div className="flex gap-1 mb-2">
              {[1,2,3,4,5].map(s => (
                <button key={s} onClick={() => setRatings(r => ({ ...r, [crewId]: s }))}
                  className={`text-2xl transition-colors ${(ratings[crewId] || 0) >= s ? "text-amber-400" : "text-slate-300"}`}>★</button>
              ))}
            </div>
            <textarea placeholder="Write a review..." value={reviews[crewId] || ""}
              onChange={e => setReviews(r => ({ ...r, [crewId]: e.target.value }))}
              className="w-full border border-slate-200 dark:border-slate-600 rounded-lg p-2 text-sm dark:bg-slate-700 dark:text-white" rows={2} />
          </div>
        ))}
        <button onClick={() => onSubmit(job, ratings, reviews)}
          className="w-full bg-[#0000FF] text-white py-3 rounded-xl font-bold hover:bg-blue-700" data-testid="submit-ratings-btn">
          Submit Ratings
        </button>
      </div>
    </div>
  );
}

export default function ContractorDashboard() {
  const { user, setUser } = useAuth();
  const { t } = useLanguage();
  const { addListener, connected } = useWebSocket();
  const [searchParams, setSearchParams] = useSearchParams();
  const [jobs, setJobs] = useState([]);
  const [crew, setCrew] = useState([]);
  const [serviceCatalog, setServiceCatalog] = useState([]);
  const [crewSearch, setCrewSearch] = useState({ name: "", service_id: "", transportation: "", certification: "", min_rating: "" });
  const [showJobForm, setShowJobForm] = useState(false);
  const [ratingJob, setRatingJob] = useState(null);
  const [offerCrew, setOfferCrew] = useState(null);
  const [loading, setLoading] = useState(true);
  const [userLocation, setUserLocation] = useState(null);
  const [flyToCoords, setFlyToCoords] = useState(null);
  const [selectedState, setSelectedState] = useState("");
  const [boostJob, setBoostJob] = useState(null);
  const [verifiedFee, setVerifiedFee] = useState(39.99);
  const [verifiedSalesEnabled, setVerifiedSalesEnabled] = useState(false);
  const [verifiedLoading, setVerifiedLoading] = useState(false);
  const [pollingVerified, setPollingVerified] = useState(false);
  const [jobForm, setJobForm] = useState({
    title: "", description: "", task_type: "short_shift", service_id: "", crew_needed: 1,
    start_time: "", end_time: "", pay_rate: "", address: "", is_emergency: false, lat: null, lng: null, city: "", state: "", images: []
  });
  const [jobPostRequestKey, setJobPostRequestKey] = useState(() => window.crypto?.randomUUID?.() || String(Date.now()) + "-" + String(Math.random()));

  const fetchJobs = useCallback(async () => {
    try {
      const res = await axios.get(`${API}/jobs/`);
      setJobs(res.data);
    } catch (e) { console.error(e); }
  }, []);

  const fetchCrew = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (crewSearch.name) params.append("name", crewSearch.name);
      if (crewSearch.service_id) params.append("service_id", crewSearch.service_id);
      if (crewSearch.transportation) params.append("transportation", crewSearch.transportation);
      if (crewSearch.certification) params.append("certification", crewSearch.certification);
      if (crewSearch.min_rating) params.append("min_rating", crewSearch.min_rating);
      const origin = userLocation || user?.location || null;
      const lat = origin?.lat ?? user?.lat;
      const lng = origin?.lng ?? user?.lng;
      if (lat !== undefined && lat !== null && lng !== undefined && lng !== null) {
        params.append("lat", String(lat));
        params.append("lng", String(lng));
        params.append("radius", "50");
      }
      const res = await axios.get(`${API}/users/crew?${params}`);
      setCrew(Array.isArray(res.data) ? res.data : []);
    } catch (e) { console.error(e); }
  }, [crewSearch, userLocation?.lat, userLocation?.lng, user?.location?.lat, user?.location?.lng, user?.lat, user?.lng]);

  useEffect(() => {
    const init = async () => {
      setLoading(true);
      await Promise.all([
        fetchJobs(),
        axios.get(`${API}/public/services`)
          .then(response => setServiceCatalog(response.data || []))
          .catch(error => {
            console.error("Service Catalog load failed:", error?.response?.data || error);
            toast.error("Could not load the Service Catalog. Refresh the page to try again.");
          }),
      ]);
      setLoading(false);
    };
    init();
    // Fetch verified contractor fee
    axios.get(`${API}/payments/verified-contractor/fee`).then(r => { setVerifiedFee(r.data.fee); setVerifiedSalesEnabled(Boolean(r.data.sales_enabled)); }).catch(() => {});
  }, [fetchJobs]);

  // Search refreshes only the Pro list; it does not reload the job board or Service Catalog.
  useEffect(() => { fetchCrew(); }, [fetchCrew]);

  // Ask once for foreground location. Profile service-area coordinates remain the fallback.
  useEffect(() => {
    navigator.geolocation?.getCurrentPosition(pos => {
      setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
    }, () => {}, { enableHighAccuracy: false, maximumAge: 300000, timeout: 8000 });
  }, [user?.id]);

  // Poll verified contractor payment status when redirected back
  useEffect(() => {
    const sessionId = searchParams.get("verified_session_id");
    if (!sessionId) return;
    setPollingVerified(true);
    let attempts = 0;
    const poll = async () => {
      try {
        const res = await axios.get(`${API}/payments/verified-contractor/status/${sessionId}`);
        if (res.data.payment_status === "paid") {
          toast.success("Payment received. Your Verified Badge application is awaiting review.");
          if (setUser) setUser(u => ({ ...u, verification_application_status: res.data.verification_status || "pending_review" }));
          setPollingVerified(false);
          setSearchParams({});
          return;
        }
      } catch {}
      attempts++;
      if (attempts < 6) setTimeout(poll, 2000);
      else { setPollingVerified(false); toast.error("Payment status unknown. Refresh and check your profile."); }
    };
    poll();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const remove = addListener(msg => {
      if (msg.type === "job_accepted") {
        toast.success(`Worker accepted your job! (${msg.crew_count}/${msg.crew_needed} filled)`);
        fetchJobs();
      }
      if (msg.type === "job_completed") {
        toast.info(`Job "${msg.job_title}" has been marked complete by crew. Please verify.`);
        fetchJobs();
      }
    });
    return remove;
  }, [addListener, fetchJobs]);

  const startVerifiedCheckout = async () => {
    setVerifiedLoading(true);
    try {
      const res = await axios.post(`${API}/payments/verified-contractor/create-session`, { origin_url: window.location.origin });
      window.location.href = res.data.url;
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Could not start checkout");
      setVerifiedLoading(false);
    }
  };

  const createJob = async (e) => {
    e?.preventDefault();
    if (!window.confirm(`Publish "${jobForm.title}" now? Crew will be notified immediately.`)) return;
    if (jobForm.end_time && jobForm.start_time && new Date(jobForm.end_time) <= new Date(jobForm.start_time)) {
      return toast.error("End time must be after start time");
    }
    try {
      const service = serviceCatalog.find(item => item.id === jobForm.service_id);
      if (!service) return toast.error("Choose an active service from the Service Catalog.");
      await axios.post(`${API}/jobs/`, {
        ...jobForm,
        trade: undefined,
        crew_needed: Number(jobForm.crew_needed),
        pay_rate: Number(jobForm.pay_rate)
      }, { headers: { "Idempotency-Key": jobPostRequestKey } });
      toast.success(`Job posted! ${(service.job_request_fee_cents / 100).toFixed(2)} was deducted from your wallet. Workers will be notified instantly.`);
      setJobPostRequestKey(window.crypto?.randomUUID?.() || String(Date.now()) + "-" + String(Math.random()));
      setShowJobForm(false);
      setJobForm({ title: "", description: "", task_type: "short_shift", service_id: "", crew_needed: 1, start_time: "", end_time: "", pay_rate: "", address: "", is_emergency: false, lat: null, lng: null, city: "", state: "", images: [] });
      fetchJobs();
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Failed to post job");
    }
  };

  const startJob = async (jobId) => {
    try { await axios.post(`${API}/jobs/${jobId}/start`); toast.success("Job started!"); fetchJobs(); }
    catch (e) { toast.error(e?.response?.data?.detail || "Failed"); }
  };

  const verifyJob = async (jobId) => {
    try { await axios.post(`${API}/jobs/${jobId}/verify`); toast.success("Job verified and completed!"); fetchJobs(); }
    catch (e) { toast.error(e?.response?.data?.detail || "Failed"); }
  };

  const cancelJob = async (jobId, title) => {
    const reason = window.prompt(`Reason for cancelling "${title}"? (optional)`);
    if (reason === null) return;
    try {
      const res = await axios.post(`${API}/jobs/${jobId}/cancel`, { reason: reason || "" });
      toast.success(`Job cancelled. ${res.data.crew_notified} crew member(s) notified.`);
      fetchJobs();
    } catch (e) { toast.error(e?.response?.data?.detail || "Failed to cancel job"); }
  };

  const suspendJob = async (jobId) => {
    try {
      const res = await axios.post(`${API}/jobs/${jobId}/suspend`);
      toast.success(`Job paused. ${res.data.crew_notified} crew member(s) notified.`);
      fetchJobs();
    } catch (e) { toast.error(e?.response?.data?.detail || "Failed to suspend job"); }
  };

  const resumeJob = async (jobId) => {
    try { await axios.post(`${API}/jobs/${jobId}/resume`); toast.success("Job resumed!"); fetchJobs(); }
    catch (e) { toast.error(e?.response?.data?.detail || "Failed to resume job"); }
  };

  const submitRatings = async (job, ratings, reviews) => {
    try {
      for (const [crewId, stars] of Object.entries(ratings)) {
        if (stars > 0) {
          await axios.post(`${API}/jobs/${job.id}/rate`, { rated_id: crewId, job_id: job.id, stars, review: reviews[crewId] || "" });
        }
      }
      toast.success("Ratings submitted!"); setRatingJob(null);
    } catch { toast.error("Failed to submit ratings"); }
  };

  const saveFavorite = async (crewId) => {
    try { await axios.post(`${API}/users/favorites/${crewId}`); toast.success("Added to favorites"); }
    catch { toast.error("Failed"); }
  };

  const handleStateChange = (e) => {
    const abbr = e.target.value;
    setSelectedState(abbr);
    if (!abbr) return;
    const st = US_STATES.find(s => s.abbr === abbr);
    if (st) setFlyToCoords([st.lng, st.lat]);
  };

  const updateForm = (k, v) => setJobForm(f => ({ ...f, [k]: v }));

  // Only show contractor's own jobs on map
  const myMapJobs = jobs.filter(j => ["open", "fulfilled", "in_progress"].includes(j.status));

  return (
    <div className="contractor-dashboard min-h-screen bg-slate-50 dark:bg-[#020617]" style={{ fontFamily: "Inter, sans-serif" }}>
      <Navbar />
      {boostJob && <BoostJobModal job={boostJob} onClose={() => setBoostJob(null)} onSuccess={() => { setBoostJob(null); fetchJobs(); }} />}
      {ratingJob && <RatingModal job={ratingJob} onClose={() => setRatingJob(null)} onSubmit={submitRatings} />}
      {offerCrew && <OfferCrewModal crew={offerCrew} jobs={jobs} onClose={() => setOfferCrew(null)} />}

      <div className="contractor-dashboard__content max-w-[1400px] mx-auto px-4 py-4">

        {/* Verified Contractor Banner */}
        {pollingVerified && (
          <div className="mb-4 bg-blue-50 dark:bg-blue-950 border border-[#0000FF]/30 rounded-xl p-4 flex items-center gap-3" data-testid="polling-verified-banner">
            <Loader2 className="w-5 h-5 text-[#0000FF] animate-spin flex-shrink-0" />
            <div>
              <p className="font-bold text-[#050A30] dark:text-white text-sm">{t("Confirming your payment..." )}</p>
              <p className="text-slate-500 text-xs">{t("Please wait while we verify your Verified Contractor payment." )}</p>
            </div>
          </div>
        )}
        {!pollingVerified && user?.is_verified_contractor && (
          <div className="mb-4 bg-green-50 dark:bg-green-950 border border-green-300 dark:border-green-700 rounded-xl p-4 flex items-center gap-3" data-testid="verified-badge-banner">
            <CheckCircle className="w-6 h-6 text-green-500 flex-shrink-0" />
            <div>
              <p className="font-bold text-green-700 dark:text-green-300">{t("You are a Verified Contractor!" )}</p>
              <p className="text-green-600 dark:text-green-400 text-xs">{t("Your profile appears on the Verified Contractors page with a verified badge." )}</p>
            </div>
            <a href="/verified-contractors" target="_blank" rel="noreferrer"
              className="ml-auto text-xs text-[#0000FF] font-bold hover:underline flex-shrink-0"
              data-testid="view-verified-page-link">{t("View Page" )}</a>
          </div>
        )}
        {!pollingVerified && !user?.is_verified_contractor && user?.verification_application_status === "pending_review" && (
          <div className="mb-4 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl p-4 flex items-center gap-3" data-testid="verified-application-pending">
            <Shield className="w-6 h-6 text-amber-600" />
            <div>
              <p className="font-bold text-amber-800 dark:text-amber-200">{t("Your Verified Badge application is under review")}</p>
              <p className="text-xs text-amber-700 dark:text-amber-300">{t("Payment is confirmed. Your badge will appear only after DayLaborCrew completes its review. This is not a background check.")}</p>
            </div>
          </div>
        )}
        {!pollingVerified && !user?.is_verified_contractor && user?.verification_application_status !== "pending_review" && (
          <div className="mb-4 bg-gradient-to-r from-[#050A30] to-[#0000FF] rounded-xl p-4 flex flex-col sm:flex-row items-start sm:items-center gap-4" data-testid="get-verified-banner">
            <div className="flex items-center gap-3 flex-1">
              <Shield className="w-8 h-8 text-white flex-shrink-0" />
              <div>
                <p className="font-extrabold text-white" style={{ fontFamily: "Manrope, sans-serif" }}>{t("Get your Verified Badge")}</p>
                <p className="text-blue-200 text-xs">{t("Apply for a DayLaborCrew Verified Badge. We review your account and profile before the badge appears; payment does not guarantee approval.")}</p>
              </div>
            </div>
            <button onClick={startVerifiedCheckout} disabled={verifiedLoading || !verifiedSalesEnabled}
              className="flex items-center gap-2 bg-white text-[#0000FF] px-5 py-2.5 rounded-xl font-extrabold text-sm hover:bg-blue-50 transition-colors disabled:opacity-70 flex-shrink-0"
              data-testid="get-verified-btn">
              {verifiedLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
              {verifiedLoading ? "Loading..." : verifiedSalesEnabled ? `${t("Apply for Verified Badge")} — ${verifiedFee}` : t("Verified Badge — Opening Soon")}
            </button>
          </div>
        )}

        <div className="contractor-dashboard__header flex items-center justify-between mb-4">
          <div>
            <h1 className="text-2xl font-extrabold text-[#050A30] dark:text-white" style={{ fontFamily: "Manrope, sans-serif" }}>
              {user?.company_name || user?.name}
            </h1>
            <p className="text-sm text-slate-500 flex items-center gap-1">
              <span className={`w-2 h-2 rounded-full ${connected ? "bg-emerald-500" : "bg-red-400"}`} />
              {connected ? "Live updates active" : "Connecting..."}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {/* State selector */}
            <select value={selectedState} onChange={handleStateChange}
              className="border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
              data-testid="contractor-state-select">
              <option value="">All States</option>
              {US_STATES.map(s => <option key={s.abbr} value={s.abbr}>{s.name}</option>)}
            </select>
            <button onClick={() => setShowJobForm(true)}
              className="flex items-center gap-2 bg-[#0000FF] text-white px-4 py-2.5 rounded-xl font-bold hover:bg-blue-700 transition-colors"
              data-testid="post-job-btn">
              <Plus className="w-4 h-4" /> {t("Post Job")}
            </button>
          </div>
        </div>

        <div className="contractor-dashboard__layout grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* LEFT SIDEBAR */}
          <div className="lg:col-span-3 space-y-3">
            <div className="card p-4">
              <h3 className="font-bold text-[#050A30] dark:text-white text-sm mb-3" style={{ fontFamily: "Manrope, sans-serif" }}>{t("Search Crew" )}</h3>
              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input type="text" placeholder="Name..." value={crewSearch.name}
                    onChange={e => setCrewSearch(s => ({ ...s, name: e.target.value }))}
                    className="w-full pl-9 pr-3 py-2 border border-slate-200 dark:border-slate-600 rounded-lg text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
                    data-testid="crew-search-name" />
                </div>
                <select value={crewSearch.service_id} onChange={e => setCrewSearch(s => ({ ...s, service_id: e.target.value }))}
                  className="w-full border border-slate-200 dark:border-slate-600 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
                  data-testid="crew-search-service">
                  <option value="">{t("All Services")}</option>
                  {[...new Set(serviceCatalog.map(item => item.category || "General Services"))].map(category => (
                    <optgroup key={category} label={category}>
                      {serviceCatalog.filter(item => (item.category || "General Services") === category && item.is_active !== false)
                        .map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                    </optgroup>
                  ))}
                </select>
                <input type="text" value={crewSearch.transportation} onChange={e => setCrewSearch(s => ({ ...s, transportation: e.target.value }))}
                  placeholder="Transportation (optional)" aria-label="Filter by transportation"
                  className="w-full border border-slate-200 dark:border-slate-600 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
                  data-testid="crew-search-transportation" />
                <input type="text" value={crewSearch.certification} onChange={e => setCrewSearch(s => ({ ...s, certification: e.target.value }))}
                  placeholder="Certification (optional)" aria-label="Filter by certification"
                  className="w-full border border-slate-200 dark:border-slate-600 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
                  data-testid="crew-search-certification" />
                <select value={crewSearch.min_rating} onChange={e => setCrewSearch(s => ({ ...s, min_rating: e.target.value }))}
                  aria-label="Minimum worker rating"
                  className="w-full border border-slate-200 dark:border-slate-600 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
                  data-testid="crew-search-min-rating">
                  <option value="">Any Rating</option>
                  <option value="3">3+ stars</option>
                  <option value="4">4+ stars</option>
                  <option value="4.5">4.5+ stars</option>
                </select>
              </div>
            </div>

            <div className="card overflow-hidden">
              <div className="p-3 border-b border-slate-100 dark:border-slate-700">
                <h3 className="font-bold text-[#050A30] dark:text-white text-sm" style={{ fontFamily: "Manrope, sans-serif" }}>Best Matches ({crew.length})</h3>
                <p className="text-[10px] text-slate-400 mt-1">Ranked by service fit, availability, profile attributes, rating, and distance. Boosted Pros appear first.</p>
              </div>
              <div className="max-h-96 overflow-y-auto">
                {crew.length === 0 ? (
                  <div className="p-6 text-center">
                    <Users className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    <p className="text-slate-400 text-sm">{t("No crew found" )}</p>
                  </div>
                ) : crew.map(member => (
                  <div key={member.id} className="flex items-center gap-3 p-3 border-b border-slate-50 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800"
                    data-testid={`crew-member-${member.id}`}>
                    <div className="w-9 h-9 rounded-full overflow-hidden bg-[#050A30] flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
                      {member.profile_photo
                        ? <SafeImage src={resolveImageUrl(member.profile_photo)} alt="" className="w-full h-full object-cover" />
                        : member.name?.[0]?.toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1 min-w-0">
                        <p className="text-sm font-semibold text-[#050A30] dark:text-white truncate">{member.name}</p>
                        {member.is_profile_boosted && <span className="inline-flex items-center gap-0.5 text-[9px] font-extrabold text-amber-800 dark:text-amber-200 bg-amber-100 dark:bg-amber-900/40 px-1.5 py-0.5 rounded-full flex-shrink-0"><Zap className="w-3 h-3" /> Boosted</span>}
                        {member.is_verified_worker && <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-blue-700 dark:text-blue-300 flex-shrink-0" title="DayLaborCrew reviewed this account and profile; not a background check"><ShieldCheck className="w-3 h-3" /> Verified</span>}
                      </div>
                      <p className="text-xs text-slate-500 capitalize">{member.trade || "General"}</p>
                      {member.skills?.length > 0 && <p className="text-[10px] text-slate-400 truncate">{member.skills.slice(0, 3).join(" · ")}</p>}
                      <p className="text-[10px] text-[#0000FF] font-semibold">
                        {Math.round((member.match_score || 0) * 100)}% match{member.distance_miles != null ? ` · ${member.distance_miles} mi` : ""}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <div className="flex items-center gap-0.5 text-xs text-amber-500">
                        <Star className="w-3 h-3 fill-current" />
                        <span>{member.rating?.toFixed(1) || "New"}</span>
                      </div>
                      <div className="flex gap-1">
                        <button onClick={() => saveFavorite(member.id)} className="text-slate-400 hover:text-amber-400" title="Favorite">
                          <Star className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => setOfferCrew(member)}
                          className="text-[#0000FF] hover:text-blue-800 text-xs font-bold px-1.5 py-0.5 border border-[#0000FF] rounded"
                          data-testid={`offer-crew-${member.id}`}
                          title="Offer Job">
                          Offer
                        </button>
                        <a href={`/profile/${member.id}`}
                          className="text-slate-500 hover:text-slate-700 text-xs font-semibold underline"
                          data-testid={`view-profile-crew-${member.id}`}
                          title="View Profile">
                          Profile
                        </a>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* CENTER - Map (contractor's jobs only) */}
          <div className="lg:col-span-6">
            <MapComponent
              jobs={myMapJobs}
              crew={crew}
              userLocation={userLocation}
              onCrewOffer={setOfferCrew}
              height="580px"
              flyToCoords={flyToCoords}
            />
          </div>

          {/* RIGHT SIDEBAR - Jobs */}
          <div className="lg:col-span-3 space-y-3">
            <div className="card p-4">
              <h3 className="font-bold text-[#050A30] dark:text-white text-sm mb-3" style={{ fontFamily: "Manrope, sans-serif" }}>My Jobs ({jobs.length})</h3>
              <div className="flex gap-2 mb-3">
                <div className="text-center flex-1 bg-emerald-50 dark:bg-emerald-950 rounded-lg p-2">
                  <div className="font-extrabold text-emerald-600">{jobs.filter(j => j.status === "open").length}</div>
                  <div className="text-xs text-slate-500">{t("Open" )}</div>
                </div>
                <div className="text-center flex-1 bg-blue-50 dark:bg-blue-950 rounded-lg p-2">
                  <div className="font-extrabold text-blue-600">{jobs.filter(j => j.status === "in_progress").length}</div>
                  <div className="text-xs text-slate-500">{t("Active" )}</div>
                </div>
                <div className="text-center flex-1 bg-gray-50 dark:bg-gray-900 rounded-lg p-2">
                  <div className="font-extrabold text-gray-600">{jobs.filter(j => j.status === "completed").length}</div>
                  <div className="text-xs text-slate-500">{t("Done" )}</div>
                </div>
              </div>
            </div>

            <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
              {jobs.length === 0 ? (
                <div className="card p-6 text-center">
                  <Briefcase className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                  <p className="text-slate-500 font-semibold text-sm">{t("No jobs yet" )}</p>
                  <button onClick={() => setShowJobForm(true)} className="mt-3 text-[#0000FF] text-sm font-semibold">{t("Post your first job" )}</button>
                </div>
              ) : jobs.map(job => (
                <div key={job.id}>
                  <JobCard job={job} onStart={startJob} onVerify={verifyJob} onRate={setRatingJob} currentUser={user} />
                  {!["completed", "cancelled", "completed_pending_review"].includes(job.status) && (
                    <div className="flex gap-2 mt-1 px-1 flex-wrap">
                      {!job.is_featured && (
                        <button onClick={() => setBoostJob(job)}
                          className="flex items-center justify-center gap-1 py-1.5 px-3 text-xs font-semibold text-yellow-700 bg-yellow-50 dark:bg-yellow-900/20 rounded-lg border border-yellow-200 hover:bg-yellow-100"
                          data-testid={`boost-job-${job.id}`}>
                          <Zap className="w-3.5 h-3.5" /> Boost
                        </button>
                      )}
                      {job.is_featured && (
                        <span className="flex items-center gap-1 py-1.5 px-3 text-xs font-semibold text-yellow-700 bg-yellow-50 rounded-lg border border-yellow-200">
                          <Zap className="w-3.5 h-3.5" /> Featured
                        </span>
                      )}
                      {job.status !== "suspended" ? (
                        <>
                          <button onClick={() => suspendJob(job.id)} className="flex-1 flex items-center justify-center gap-1 py-1.5 text-xs font-semibold text-amber-600 bg-amber-50 dark:bg-amber-900/20 rounded-lg border border-amber-200 hover:bg-amber-100" data-testid={`suspend-job-${job.id}`}>
                            <PauseCircle className="w-3.5 h-3.5" /> Pause
                          </button>
                          <button onClick={() => cancelJob(job.id, job.title)} className="flex-1 flex items-center justify-center gap-1 py-1.5 text-xs font-semibold text-red-600 bg-red-50 dark:bg-red-900/20 rounded-lg border border-red-200 hover:bg-red-100" data-testid={`cancel-job-${job.id}`}>
                            <XCircle className="w-3.5 h-3.5" /> Cancel
                          </button>
                        </>
                      ) : (
                        <button onClick={() => resumeJob(job.id)} className="flex-1 flex items-center justify-center gap-1 py-1.5 text-xs font-semibold text-green-600 bg-green-50 dark:bg-green-900/20 rounded-lg border border-green-200 hover:bg-green-100" data-testid={`resume-job-${job.id}`}>
                          <PlayCircle className="w-3.5 h-3.5" /> Resume
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Create Job Modal */}
      {showJobForm && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="card max-w-lg w-full p-6 relative my-4">
            <button onClick={() => setShowJobForm(false)} className="absolute top-4 right-4 text-slate-400 hover:text-slate-600"><X className="w-5 h-5" /></button>
            <h2 className="font-extrabold text-[#050A30] dark:text-white text-xl mb-1" style={{ fontFamily: "Manrope, sans-serif" }}>{t("Post a Job" )}</h2>
            <p className="text-slate-500 text-sm mb-2">{t("Workers will be notified in real-time" )}</p>
            <p className="text-sm font-semibold text-amber-700 dark:text-amber-300 mb-5">
              {(() => {
                const selected = serviceCatalog.find(item => item.id === jobForm.service_id);
                const fee = selected ? selected.job_request_fee_cents : 750;
                return `A ${(fee / 100).toFixed(2)} job-posting fee will be deducted from your wallet when you publish.`;
              })()}
            </p>

            <form onSubmit={createJob} className="space-y-4">
              <div className="flex gap-2 mb-2">
                <button type="button" onClick={() => updateForm("is_emergency", false)}
                  className={`flex-1 py-2.5 rounded-lg font-bold text-sm border-2 transition-colors ${!jobForm.is_emergency ? "bg-emerald-600 text-white border-emerald-600" : "bg-white dark:bg-slate-800 text-slate-500 border-slate-200"}`}
                  data-testid="regular-job-btn">{t("Regular Job" )}</button>
                <button type="button" onClick={() => updateForm("is_emergency", true)}
                  className={`flex-1 py-2.5 rounded-lg font-bold text-sm border-2 flex items-center justify-center gap-1 transition-colors ${jobForm.is_emergency ? "bg-yellow-400 text-[#050A30] border-yellow-400" : "bg-white dark:bg-slate-800 text-slate-500 border-slate-200"}`}
                  data-testid="emergency-job-btn">
                  <AlertTriangle className="w-4 h-4" /> Emergency
                </button>
              </div>

              <section className="space-y-2" aria-labelledby="job-type-heading" data-testid="job-type-selector">
                <div>
                  <h3 id="job-type-heading" className="text-sm font-bold text-[#050A30] dark:text-white">{t("What kind of help do you need?")}</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{t("Choose the option that best describes the help. You can add details below.")}</p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    { value: "one_time_task", title: "One-time task", detail: "One specific task, like a garage cleanout, moving furniture, or yard cleanup." },
                    { value: "short_shift", title: "Short shift", detail: "A few hours or a day of help, such as event setup, loading, or cleanup." },
                    { value: "temporary_crew_assistance", title: "Temporary crew assistance", detail: "Extra hands for a work crew, such as carrying materials or holding a ladder." },
                  ].map(option => (
                    <button key={option.value} type="button" onClick={() => updateForm("task_type", option.value)}
                      aria-pressed={jobForm.task_type === option.value}
                      className={`text-left rounded-xl border-2 p-3 transition-colors ${jobForm.task_type === option.value ? "border-[#0000FF] bg-blue-50 dark:bg-blue-950/40" : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"}`}
                      data-testid={`job-type-${option.value}`}>
                      <span className="block text-sm font-bold text-[#050A30] dark:text-white">{t(option.title)}</span>
                      <span className="block text-xs leading-relaxed text-slate-600 dark:text-slate-300 mt-1">{t(option.detail)}</span>
                    </button>
                  ))}
                </div>
              </section>

              <div>
                <label className="block text-sm font-semibold text-[#050A30] dark:text-white mb-1">{t("What do you need help with? *")}</label>
                <input type="text" required value={jobForm.title} onChange={e => updateForm("title", e.target.value)}
                  className="w-full border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
                  placeholder="e.g. Help with a garage cleanout" data-testid="job-title-input" />
              </div>

              <div>
                <label className="block text-sm font-semibold text-[#050A30] dark:text-white mb-1">{t("Tell us what needs to be done *")}</label>
                <textarea required minLength={10} value={jobForm.description} onChange={e => updateForm("description", e.target.value)} rows={3}
                  className="w-full border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
                  placeholder="Describe the task and anything workers should know..." data-testid="job-desc-input" />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-semibold text-[#050A30] dark:text-white mb-1">{t("Category of help *")}</label>
                  <select required value={jobForm.service_id} onChange={e => updateForm("service_id", e.target.value)}
                    className="w-full border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
                    data-testid="job-service-select">
                    <option value="">{t("Choose a service category")}</option>
                    {[...new Set(serviceCatalog.map(item => item.category || "General Services"))].map(category => (
                      <optgroup key={category} label={category}>
                        {serviceCatalog.filter(item => (item.category || "General Services") === category && item.is_active !== false)
                          .map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                      </optgroup>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-[#050A30] dark:text-white mb-1">{t("How many people do you need? *")}</label>
                  <input type="number" min="1" max="50" required value={jobForm.crew_needed} onChange={e => updateForm("crew_needed", e.target.value)}
                    className="w-full border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
                    data-testid="job-crew-needed-input" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-semibold text-[#050A30] dark:text-white mb-1">{t("When do you need help? *")}</label>
                  <input type="datetime-local" required value={jobForm.start_time} onChange={e => updateForm("start_time", e.target.value)}
                    className="w-full border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
                    data-testid="job-start-time-input" />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-[#050A30] dark:text-white mb-1">{t("When should the work end? (optional)")}</label>
                  <input type="datetime-local" value={jobForm.end_time}
                    min={jobForm.start_time}
                    onChange={e => updateForm("end_time", e.target.value)}
                    className="w-full border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
                    data-testid="job-end-time-input" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-semibold text-[#050A30] dark:text-white mb-1">{t("Pay per hour ($) *")}</label>
                  <input type="number" min="1" step="0.50" required value={jobForm.pay_rate} onChange={e => updateForm("pay_rate", e.target.value)}
                    className="w-full border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
                    placeholder="25.00" data-testid="job-pay-rate-input" />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-[#050A30] dark:text-white mb-1">{t("Where is the help needed? *")}</label>
                  <AddressAutocomplete required value={jobForm.address} testId="job-address-input" placeholder="123 Main St, Miami, FL"
                    onChange={v => setJobForm(f => ({ ...f, address: v, lat: null, lng: null }))}
                    onSelect={({ address, lat, lng, city, state }) => setJobForm(f => ({ ...f, address, lat, lng, city, state }))} />
                </div>
              </div>

              <JobMediaInputs
                images={jobForm.images}
                onImages={imgs => updateForm("images", imgs)}
                onTranscript={text => setJobForm(f => ({ ...f, description: f.description ? `${f.description} ${text}` : text }))} />

              <div className="flex gap-3">
                <button type="button" onClick={() => setShowJobForm(false)}
                  className="flex-1 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 py-3 rounded-xl font-bold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  data-testid="cancel-job-btn">
                  Cancel
                </button>
                <button type="submit"
                  className="flex-[2] bg-[#0000FF] text-white py-3 rounded-xl font-bold hover:bg-blue-700 transition-colors"
                  data-testid="submit-job-btn">
                  Post Request
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
