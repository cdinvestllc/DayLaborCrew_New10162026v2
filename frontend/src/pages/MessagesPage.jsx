import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import axios from "axios";
import { ArrowLeft, Send, MessageSquare, UserRound, MapPin, Star, Briefcase, ShieldCheck, Images, RefreshCw, Globe, Users, Clock, Truck, Search, Bell, LockKeyhole } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { useLanguage } from "../contexts/LanguageContext";
import { useWebSocket } from "../contexts/WebSocketContext";
import Navbar from "../components/Navbar";
import SafeImage from "../components/SafeImage";
import { resolveImageUrl } from "../lib/media";

const API = `${import.meta.env.REACT_APP_BACKEND_URL}/api`;

function ProfilePanel({ profile, isSpanish }) {
  if (!profile) return <div className="p-5 text-sm text-slate-500">Select a conversation to view the profile.</div>;
  const name = profile.company_name || profile.name || "Member";
  const photo = profile.profile_photo || profile.logo;
  const website = profile.website && (/^https?:\/\//i.test(profile.website) ? profile.website : `https://${profile.website}`);
  const label = profile.role === "crew" ? (isSpanish ? "Profesional / trabajador" : "Pro / worker") : (isSpanish ? "Cliente / contratista" : "Client / contractor");
  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center gap-3">
        <div className="w-14 h-14 rounded-2xl overflow-hidden bg-slate-200 dark:bg-slate-700 flex items-center justify-center shrink-0">
          {photo ? <SafeImage src={resolveImageUrl(photo)} alt={name} className="w-full h-full object-cover" /> : <UserRound className="w-7 h-7 text-slate-500" />}
        </div>
        <div className="min-w-0">
          <div className="font-bold text-slate-900 dark:text-white break-words">{name}</div>
          <div className="text-xs text-slate-500">{label}</div>
          {profile.is_online != null && <div className={`text-xs mt-1 ${profile.is_online ? "text-emerald-600" : "text-slate-400"}`}>{profile.is_online ? (isSpanish ? "En línea" : "Online now") : (isSpanish ? "Desconectado" : "Offline")}</div>}
        </div>
      </div>
      {profile.trade && <div className="text-sm font-semibold text-sky-700 dark:text-sky-300">{profile.trade}</div>}
      {profile.id && <Link to={"/profile/" + profile.id} className="inline-flex text-xs font-semibold text-sky-600 hover:underline">{isSpanish ? "Ver perfil completo" : "View full profile"}</Link>}
      {profile.transportation && <div className="text-xs text-slate-500"><Truck className="inline w-4 h-4 mr-1" />{profile.transportation.replace("_", " ")}</div>}
      {profile.is_verified_worker && <div className="rounded-lg bg-blue-50 dark:bg-blue-950 p-2 text-xs text-blue-800 dark:text-blue-200"><ShieldCheck className="inline w-4 h-4 mr-1" />DayLaborCrew Verified — account/profile review only, not a background check.</div>}
      {profile.is_verified_contractor && <div className="rounded-lg bg-blue-50 dark:bg-blue-950 p-2 text-xs text-blue-800 dark:text-blue-200"><ShieldCheck className="inline w-4 h-4 mr-1" />DayLaborCrew Verified — account/profile review only, not a background check.</div>}
      <div className="space-y-2 text-sm text-slate-600 dark:text-slate-300">
        {profile.location?.city && <div><MapPin className="inline w-4 h-4 mr-1" />{profile.location.city}{profile.location.state ? `, ${profile.location.state}` : ""}</div>}
        {profile.rating > 0 && <div><Star className="inline w-4 h-4 mr-1 text-amber-500 fill-current" />{Number(profile.rating).toFixed(1)} ({profile.rating_count || 0} {isSpanish ? "reseñas" : "reviews"})</div>}
        {profile.rating_breakdown?.total > 0 && <div className="pt-1 space-y-1">{[5,4,3,2,1].map(star => <div key={star} className="flex items-center gap-2 text-[11px]"><span className="w-7 shrink-0">{star} ★</span><div className="h-1.5 flex-1 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden"><div className="h-full bg-amber-400" style={{ width: (profile.rating_breakdown.percentages[String(star)] || 0) + "%" }} /></div><span className="w-8 text-right">{profile.rating_breakdown.percentages[String(star)] || 0}%</span></div>)}</div>}
        {(profile.jobs_completed ?? 0) > 0 && <div><Briefcase className="inline w-4 h-4 mr-1" />{profile.jobs_completed} {isSpanish ? "trabajos completados" : "jobs completed"}</div>}
        {profile.years_in_business != null && <div><Clock className="inline w-4 h-4 mr-1" />{profile.years_in_business} {isSpanish ? "años en el negocio" : "years in business"}</div>}
        {profile.times_hired != null && <div><Users className="inline w-4 h-4 mr-1" />{profile.times_hired} {isSpanish ? "veces contratado" : "times hired"}</div>}
        {profile.employee_count != null && <div><Users className="inline w-4 h-4 mr-1" />{profile.employee_count} {isSpanish ? "miembros del equipo" : "team members"}</div>}
        {profile.availability != null && <div className={profile.availability ? "text-emerald-600" : "text-slate-400"}>{profile.availability ? (isSpanish ? "Disponible" : "Available") : (isSpanish ? "No disponible" : "Not available")}</div>}
        {website && <a href={website} target="_blank" rel="noreferrer" className="text-sky-600 hover:underline break-all"><Globe className="inline w-4 h-4 mr-1" />{profile.website}</a>}
      </div>
      {profile.bio && <section><h3 className="font-semibold text-sm mb-1">{isSpanish ? "Acerca de" : "About"}</h3><p className="text-sm text-slate-600 dark:text-slate-300 whitespace-pre-wrap">{profile.bio}</p></section>}
      {profile.skills?.length > 0 && <section><h3 className="font-semibold text-sm mb-2">{isSpanish ? "Habilidades" : "Skills"}</h3><div className="flex flex-wrap gap-1.5">{profile.skills.map(s => <span key={s} className="text-xs rounded-full px-2 py-1 bg-slate-100 dark:bg-slate-800">{s}</span>)}</div></section>}
      {profile.certifications?.length > 0 && <section><h3 className="font-semibold text-sm mb-2">{isSpanish ? "Credenciales" : "Credentials"}</h3><div className="space-y-1">{profile.certifications.map((c,i) => <div key={i} className="text-xs text-slate-600 dark:text-slate-300">{c.name}{c.issuer ? ` · ${c.issuer}` : ""}</div>)}</div></section>}
      {profile.pricing_info && <section><h3 className="font-semibold text-sm mb-1">{isSpanish ? "Precios" : "Pricing"}</h3><p className="text-sm text-slate-600 dark:text-slate-300">{profile.pricing_info}</p></section>}
      {profile.service_qa && <section><h3 className="font-semibold text-sm mb-1">{isSpanish ? "Preguntas y respuestas" : "Customer Q&A"}</h3><p className="text-sm text-slate-600 dark:text-slate-300 whitespace-pre-wrap">{profile.service_qa}</p></section>}
      {profile.portfolio?.length > 0 && <section><h3 className="font-semibold text-sm mb-2 flex items-center gap-1"><Images className="w-4 h-4" />{isSpanish ? "Fotos de trabajo" : "Work photos"}</h3><div className="grid grid-cols-2 gap-2">{profile.portfolio.slice(0,8).map((url,i) => <a key={i} href={resolveImageUrl(url)} target="_blank" rel="noreferrer" className="aspect-square rounded-lg overflow-hidden bg-slate-100"><SafeImage src={resolveImageUrl(url)} alt={`Portfolio ${i+1}`} className="w-full h-full object-cover" /></a>)}</div></section>}
      {profile.recent_ratings?.length > 0 && <section><h3 className="font-semibold text-sm mb-2">{isSpanish ? "Reseñas recientes" : "Recent reviews"}</h3><div className="space-y-3">{profile.recent_ratings.map((r,i) => <div key={i} className="border-t border-slate-100 dark:border-slate-800 pt-2"><div className="text-amber-500 text-xs">{"★".repeat(Math.max(0,Math.min(5,Number(r.stars)||0)))}</div>{r.review && <p className="text-xs text-slate-600 dark:text-slate-300">{r.review}</p>}</div>)}</div></section>}
      {profile.reputation?.completed_jobs != null && <div className="text-xs text-slate-500">{isSpanish ? "Trabajos completados verificados por historial" : "Completed jobs from platform history"}: {profile.reputation.completed_jobs}</div>}
    </div>
  );
}

export default function MessagesPage() {
  const { user } = useAuth();
  const { lang } = useLanguage();
  const { addListener } = useWebSocket();
  const isSpanish = lang === "es";
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const recipientId = params.get("to");
  const requestedThreadId = params.get("thread");
  const jobId = params.get("job_id");
  const [threads, setThreads] = useState([]);
  const [activeThread, setActiveThread] = useState(null);
  const [recipient, setRecipient] = useState(null);
  const [eligibleJobs, setEligibleJobs] = useState([]);
  const [selectedJobId, setSelectedJobId] = useState(jobId || "");
  const [loading, setLoading] = useState(true);
  const [loadingThread, setLoadingThread] = useState(false);
  const [subject, setSubject] = useState("");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");
  const [searchTerm, setSearchTerm] = useState("");

  const loadThreads = useCallback(async () => {
    try {
      const r = await axios.get(`${API}/messages/conversations`);
      setThreads(Array.isArray(r.data) ? r.data : []);
    } catch (e) {
      setError(e?.response?.data?.detail || (isSpanish ? "No se pudieron cargar los mensajes." : "Could not load messages."));
    } finally { setLoading(false); }
  }, [isSpanish]);

  useEffect(() => { loadThreads(); }, [loadThreads]);

  useEffect(() => addListener((event) => {
    if (event?.type !== "marketplace_message") return;
    loadThreads();
    if (activeThread?.thread_id && activeThread.thread_id === event.thread_id) {
      axios.get(API + "/messages/conversations/" + event.thread_id).then(r => setActiveThread(r.data)).catch(() => {});
    }
  }), [addListener, loadThreads, activeThread?.thread_id]);

  useEffect(() => {
    if (!recipientId) {
      setRecipient(null);
      setEligibleJobs([]);
      return;
    }
    let active = true;
    setSelectedJobId(jobId || "");
    Promise.all([
      axios.get(`${API}/users/public/${recipientId}`),
      axios.get(`${API}/messages/eligible-jobs/${recipientId}`)
    ]).then(([profileResponse, jobsResponse]) => {
      if (!active) return;
      const jobs = Array.isArray(jobsResponse.data) ? jobsResponse.data : [];
      setRecipient(profileResponse.data);
      setActiveThread(null);
      setSubject(user?.role === "contractor" ? "Work opportunity" : "Question about a job");
      setEligibleJobs(jobs);
      setSelectedJobId(jobId && jobs.some(job => String(job.id) === String(jobId))
        ? String(jobId)
        : (jobs[0]?.id ? String(jobs[0].id) : ""));
      setDraft("");
      setShowProfile(false);
    }).catch(e => {
      if (active) setError(e?.response?.data?.detail || (isSpanish ? "No se pudo cargar este contacto." : "Could not load this contact."));
    });
    return () => { active = false; };
  }, [recipientId, jobId, user?.role, isSpanish]);

  const openThread = async (thread) => {
    setLoadingThread(true);
    setError("");
    try {
      if (thread.locked) {
        setActiveThread({ ...thread, body: "", replies: [] });
        setRecipient(null);
        setEligibleJobs([]);
        setShowProfile(false);
        setDraft("");
        return;
      }
      const r = await axios.get(`${API}/messages/conversations/${thread.thread_id}`);
      setActiveThread(r.data);
      setRecipient(null);
      setEligibleJobs([]);
      setShowProfile(false);
      setDraft("");
      await loadThreads();
    } catch (e) {
      if (e?.response?.status === 402) {
        setActiveThread({ ...thread, locked: true, body: "", replies: [] });
        setRecipient(null);
        setEligibleJobs([]);
        setShowProfile(false);
        setDraft("");
        await loadThreads();
      } else {
        setError(e?.response?.data?.detail || (isSpanish ? "No se pudo abrir la conversación." : "Could not open conversation."));
      }
    } finally { setLoadingThread(false); }
  };

  useEffect(() => {
    if (!requestedThreadId) return;
    let active = true;
    setLoadingThread(true);
    axios.get(API + "/messages/conversations/" + requestedThreadId).then(r => {
      if (active) {
        setActiveThread(r.data);
        setRecipient(null);
        setShowProfile(false);
      }
    }).catch(async (e) => {
      if (!active) return;
      if (e?.response?.status === 402) {
        try {
          const list = await axios.get(API + "/messages/conversations");
          const locked = (Array.isArray(list.data) ? list.data : []).find(item => item.thread_id === requestedThreadId && item.locked);
          if (active && locked) setActiveThread(locked);
          else if (active) setError(isSpanish ? "El acceso a esta conversación está bloqueado." : "Access to this conversation is locked.");
        } catch {
          if (active) setError(isSpanish ? "No se pudo comprobar el acceso a esta conversación." : "Could not check conversation access.");
        }
      } else {
        setError(e?.response?.data?.detail || (isSpanish ? "No se pudo abrir la conversación." : "Could not open conversation."));
      }
    }).finally(() => { if (active) setLoadingThread(false); });
    return () => { active = false; };
  }, [requestedThreadId, isSpanish]);

  const sendNew = async (e) => {
    e.preventDefault();
    if (!recipient || !selectedJobId || !subject.trim() || !draft.trim()) return;
    setSending(true);
    setError("");
    try {
      const r = await axios.post(`${API}/messages/conversations`, {
        recipient_id: recipient.id, subject: subject.trim(), body: draft.trim(), job_id: selectedJobId,
      });
      setDraft("");
      setRecipient(null);
      await loadThreads();
      const thread = await axios.get(`${API}/messages/conversations/${r.data.thread_id}`);
      setActiveThread(thread.data);
      navigate("/messages", { replace: true });
    } catch (e) {
      setError(e?.response?.data?.detail || (isSpanish ? "No se pudo enviar el mensaje." : "Could not send message."));
    } finally { setSending(false); }
  };

  const sendReply = async (e) => {
    e.preventDefault();
    if (!draft.trim() || !activeThread) return;
    setSending(true);
    setError("");
    try {
      await axios.post(`${API}/messages/conversations/${activeThread.thread_id}/reply`, { body: draft.trim() });
      setDraft("");
      const r = await axios.get(`${API}/messages/conversations/${activeThread.thread_id}`);
      setActiveThread(r.data);
      await loadThreads();
    } catch (e) {
      setError(e?.response?.data?.detail || (isSpanish ? "No se pudo enviar la respuesta." : "Could not send reply."));
    } finally { setSending(false); }
  };

  const profile = activeThread?.other_profile || recipient;
  const timeline = useMemo(() => activeThread ? [
    { id: activeThread.id, sender_id: activeThread.sender_id, sender_name: activeThread.sender_name, body: activeThread.body, created_at: activeThread.created_at },
    ...(activeThread.replies || []),
  ] : [], [activeThread]);

  const hasInboundMessage = useCallback((thread) => (
    thread.has_inbound_message ?? (thread.sender_id !== user?.id || (thread.replies || []).some(reply => reply.sender_id !== user?.id))
  ), [user?.id]);
  const contactedCount = useMemo(() => threads.filter(hasInboundMessage).length, [threads, hasInboundMessage]);
  const unreadCount = useMemo(() => threads.filter(thread => thread.unread).length, [threads]);
  const filteredThreads = useMemo(() => {
    const needle = searchTerm.trim().toLowerCase();
    return threads.filter(thread => {
      if (filter === "received" && !hasInboundMessage(thread)) return false;
      if (filter === "unread" && !thread.unread) return false;
      if (!needle) return true;
      const last = thread.replies?.length ? thread.replies[thread.replies.length - 1].body : thread.body;
      const otherName = thread.other_profile?.company_name || thread.other_profile?.name || "";
      return [otherName, thread.subject, last].some(value => String(value || "").toLowerCase().includes(needle));
    });
  }, [threads, filter, searchTerm, hasInboundMessage]);
  const conversationVisible = Boolean(activeThread || recipient);
  const closeMobileConversation = () => {
    setActiveThread(null);
    setRecipient(null);
    setEligibleJobs([]);
    navigate("/messages");
  };

  if (!user || !["crew", "contractor"].includes(user.role)) {
    return <div className="min-h-screen"><Navbar /><div className="p-8 text-center">Messaging is available in the Pro and client apps.</div></div>;
  }

  return (
    <div className="min-h-screen bg-[#F5F7FB] dark:bg-slate-950">
      <Navbar />
      <main className="max-w-[1600px] mx-auto px-3 py-4 sm:px-5 sm:py-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#050A30] dark:text-white" style={{ fontFamily: "Manrope, sans-serif" }}>
                {isSpanish ? "Mensajes" : "Messages"}
              </h1>
              <span className="rounded-full bg-[#EAF0FF] text-[#0000FF] px-2.5 py-1 text-xs font-bold">{threads.length}</span>
            </div>
            <p className="text-sm text-slate-500 mt-1">
              {isSpanish ? "Mantente conectado con clientes y profesionales." : "Keep every job conversation organized in one place."}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link to="/settings/app" className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-semibold text-[#050A30] dark:text-slate-100 hover:border-[#0000FF]">
              <Bell className="w-4 h-4 text-[#0000FF]" /><span>{isSpanish ? "Notificaciones" : "Notification settings"}</span>
            </Link>
            <button onClick={loadThreads} className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 hover:text-[#0000FF]" aria-label={isSpanish ? "Actualizar mensajes" : "Refresh messages"}>
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {error && <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 text-red-700 p-3 text-sm">{error}</div>}

        <div className="grid grid-cols-1 lg:grid-cols-[300px_minmax(0,1fr)_310px] gap-4 items-stretch">
          <aside className={`rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden flex-col min-h-[68vh] ${conversationVisible ? "hidden lg:flex" : "flex"}`}>
            <div className="p-4 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-extrabold text-[#050A30] dark:text-white">{isSpanish ? "Bandeja de entrada" : "Inbox"}</h2>
                <span className="text-xs text-slate-400">{unreadCount} {isSpanish ? "sin leer" : "unread"}</span>
              </div>
              <label className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2.5">
                <Search className="w-4 h-4 text-slate-400" />
                <input value={searchTerm} onChange={e => setSearchTerm(e.target.value)} placeholder={isSpanish ? "Buscar personas o mensajes" : "Search people or messages"} className="w-full min-w-0 bg-transparent outline-none text-sm text-slate-800 dark:text-white placeholder:text-slate-400" />
              </label>
              <div className="grid grid-cols-3 gap-1.5 mt-3 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
                {[
                  { id: "all", label: isSpanish ? "Todos" : "All", count: threads.length },
                  { id: "received", label: isSpanish ? "Te contactaron" : "Contacted you", count: contactedCount },
                  { id: "unread", label: isSpanish ? "Sin leer" : "Unread", count: unreadCount },
                ].map(option => (
                  <button key={option.id} type="button" onClick={() => setFilter(option.id)} className={`min-w-0 rounded-lg px-1.5 py-2 text-[11px] font-bold transition-colors ${filter === option.id ? "bg-white dark:bg-slate-700 text-[#0000FF] shadow-sm" : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"}`}>
                    <span className="block truncate">{option.label}</span><span className="block text-[10px] opacity-70">{option.count}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <p className="p-5 text-sm text-slate-500">{isSpanish ? "Cargando mensajes..." : "Loading messages..."}</p>
              ) : filteredThreads.length === 0 ? (
                <div className="p-6 text-center">
                  <MessageSquare className="w-9 h-9 mx-auto mb-2 text-slate-300" />
                  <p className="font-semibold text-sm text-slate-700 dark:text-slate-200">{filter === "received" ? (isSpanish ? "Nadie te ha contactado todavía." : "No incoming conversations yet.") : (isSpanish ? "No hay conversaciones para mostrar." : "No conversations to show.")}</p>
                  <p className="text-xs text-slate-400 mt-1">{isSpanish ? "Los mensajes y respuestas aparecerán aquí." : "Messages and replies will appear here."}</p>
                </div>
              ) : filteredThreads.map(thread => {
                const latest = thread.replies?.length ? thread.replies[thread.replies.length - 1] : thread;
                const otherName = thread.other_profile?.company_name || thread.other_profile?.name || (isSpanish ? "Miembro" : "Member");
                const photo = thread.other_profile?.profile_photo || thread.other_profile?.logo;
                const selected = activeThread?.thread_id === thread.thread_id;
                const incoming = hasInboundMessage(thread);
                return (
                  <button key={thread.thread_id} type="button" onClick={() => openThread(thread)} className={`w-full text-left p-3.5 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/70 ${selected ? "bg-[#EEF3FF] dark:bg-blue-950/40 border-l-[3px] border-[#0000FF]" : "border-l-[3px] border-transparent"}`}>
                    <div className="flex items-start gap-3">
                      <div className="relative w-11 h-11 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                        {photo ? <SafeImage src={resolveImageUrl(photo)} alt="" className="w-full h-full object-cover" /> : <UserRound className="w-5 h-5 text-slate-400" />}
                        {thread.other_profile?.is_online && <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 border-2 border-white dark:border-slate-900" />}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start gap-2">
                          <span className="font-bold text-sm text-[#050A30] dark:text-white truncate flex-1">{otherName}</span>
                          <time className="text-[10px] text-slate-400 whitespace-nowrap">{latest.created_at ? new Date(latest.created_at).toLocaleDateString(isSpanish ? "es-US" : "en-US", { month: "short", day: "numeric" }) : ""}</time>
                        </div>
                        <p className="text-xs text-slate-500 truncate mt-0.5">{thread.subject}</p>
                        {thread.locked && <span className="inline-flex mt-1 rounded-full bg-amber-100 text-amber-800 px-1.5 py-0.5 text-[9px] font-bold">{isSpanish ? "Bloqueado" : "Locked"}</span>}
                        <div className="flex items-center gap-1.5 mt-1.5">
                          {incoming && <span className="rounded-full bg-[#EAF0FF] text-[#0000FF] px-1.5 py-0.5 text-[9px] font-bold">{isSpanish ? "Te contactó" : "Contacted you"}</span>}
                          {thread.unread && <span className="rounded-full bg-amber-100 text-amber-800 px-1.5 py-0.5 text-[9px] font-bold">{isSpanish ? "Nuevo" : "New"}</span>}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 truncate">{latest.body}</p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="p-3 border-t border-slate-100 dark:border-slate-800 text-[10px] leading-relaxed text-slate-400">
              {isSpanish ? "Los mensajes se muestran después de desbloquear la conexión de trabajo requerida." : "Messaging stays available only for paid, job-specific connections."}
            </div>
          </aside>

          <section className={`rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm min-h-[68vh] flex-col overflow-hidden ${conversationVisible ? "flex" : "hidden lg:flex"}`}>
            {recipient ? (
              <>
                <div className="px-4 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center gap-3">
                  <button className="lg:hidden p-1 text-slate-500" onClick={closeMobileConversation} aria-label={isSpanish ? "Volver a la bandeja" : "Back to inbox"}><ArrowLeft className="w-5 h-5" /></button>
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] uppercase tracking-wider font-bold text-slate-400">{isSpanish ? "Nuevo contacto" : "New contact"}</p>
                    <div className="font-bold text-[#050A30] dark:text-white truncate">{recipient.company_name || recipient.name}</div>
                  </div>
                  <button onClick={() => setShowProfile(v => !v)} className="lg:hidden text-xs font-semibold text-[#0000FF]">{showProfile ? (isSpanish ? "Ocultar perfil" : "Hide profile") : (isSpanish ? "Ver perfil" : "View profile")}</button>
                </div>
                {showProfile && <div className="lg:hidden border-b border-slate-100 dark:border-slate-800 max-h-[42vh] overflow-y-auto"><ProfilePanel profile={profile} isSpanish={isSpanish} /></div>}
                {eligibleJobs.length === 0 ? (
                  <div className="flex-1 flex items-center justify-center p-6 sm:p-10">
                    <div className="max-w-lg rounded-2xl border border-amber-200 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-900 p-6 text-center">
                      <div className="w-12 h-12 mx-auto rounded-2xl bg-white dark:bg-slate-900 flex items-center justify-center mb-4"><LockKeyhole className="w-6 h-6 text-amber-600" /></div>
                      <h2 className="font-extrabold text-lg text-[#050A30] dark:text-white">{isSpanish ? "Esta conversación está bloqueada" : "Messaging is locked for this job"}</h2>
                      <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">{isSpanish ? "Ambas partes deben completar los pagos requeridos desde su billetera para el mismo trabajo antes de enviar mensajes." : "Both people must complete the required wallet payments for the same job before messages can be sent."}</p>
                      <p className="text-xs text-slate-500 mt-3">{isSpanish ? "Puedes revisar el perfil mientras tanto. El acceso se habilitará cuando la conexión de trabajo sea elegible." : "You can review this member’s profile while access is locked. Messaging unlocks when the same-job connection is eligible."}</p>
                      <button type="button" onClick={closeMobileConversation} className="mt-5 rounded-xl bg-[#050A30] text-white px-4 py-2.5 text-sm font-bold hover:bg-[#0000FF]">{isSpanish ? "Volver a mensajes" : "Back to inbox"}</button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={sendNew} className="flex-1 flex flex-col gap-3 p-4">
                    <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      {isSpanish ? "Conexión de trabajo pagada" : "Paid job connection"}
                      <select value={selectedJobId} onChange={e => setSelectedJobId(e.target.value)} required className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm">
                        <option value="">{isSpanish ? "Selecciona un trabajo" : "Select a job"}</option>
                        {eligibleJobs.map(job => <option key={job.id} value={job.id}>{job.title}</option>)}
                      </select>
                    </label>
                    <input value={subject} onChange={e => setSubject(e.target.value)} maxLength={120} minLength={3} required placeholder={isSpanish ? "Asunto" : "Subject"} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm" />
                    <textarea value={draft} onChange={e => setDraft(e.target.value)} maxLength={4000} required rows={7} placeholder={isSpanish ? "Escribe tu mensaje..." : "Write your message..."} className="w-full flex-1 min-h-[180px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-3 text-sm resize-y" />
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs text-slate-400">{isSpanish ? "Los detalles de contacto privados siguen protegidos." : "Private contact details remain protected."}</span>
                      <button disabled={sending || !selectedJobId || !draft.trim() || subject.trim().length < 3} className="inline-flex items-center gap-2 rounded-xl bg-[#0000FF] text-white px-5 py-2.5 text-sm font-bold hover:bg-[#050A30] disabled:opacity-50"><Send className="w-4 h-4" />{sending ? (isSpanish ? "Enviando..." : "Sending...") : (isSpanish ? "Enviar mensaje" : "Send message")}</button>
                    </div>
                  </form>
                )}
              </>
            ) : activeThread ? (
              <>
                {activeThread.locked ? (
                  <>
                    <div className="px-4 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center gap-3">
                      <button className="lg:hidden p-1 text-slate-500" onClick={closeMobileConversation} aria-label={isSpanish ? "Volver a la bandeja" : "Back to inbox"}><ArrowLeft className="w-5 h-5" /></button>
                      <div className="relative w-10 h-10 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                        {(profile?.profile_photo || profile?.logo) ? <SafeImage src={resolveImageUrl(profile.profile_photo || profile.logo)} alt="" className="w-full h-full object-cover" /> : <UserRound className="w-5 h-5 text-slate-400" />}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-[#050A30] dark:text-white truncate">{profile?.company_name || profile?.name}</div>
                        <div className="text-xs text-slate-500 truncate">{activeThread.subject}</div>
                      </div>
                      <button onClick={() => setShowProfile(v => !v)} className="text-xs font-semibold text-[#0000FF]">{showProfile ? (isSpanish ? "Ocultar perfil" : "Hide profile") : (isSpanish ? "Ver perfil" : "View profile")}</button>
                    </div>
                    {showProfile && <div className="lg:hidden border-b border-slate-100 dark:border-slate-800 max-h-[42vh] overflow-y-auto"><ProfilePanel profile={profile} isSpanish={isSpanish} /></div>}
                    <div className="flex-1 flex items-center justify-center p-6 sm:p-10">
                      <div className="max-w-lg rounded-2xl border border-amber-200 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-900 p-6 text-center">
                        <div className="w-12 h-12 mx-auto rounded-2xl bg-white dark:bg-slate-900 flex items-center justify-center mb-4"><LockKeyhole className="w-6 h-6 text-amber-600" /></div>
                        <h2 className="font-extrabold text-lg text-[#050A30] dark:text-white">{isSpanish ? "Esta conversación está bloqueada" : "This conversation is locked"}</h2>
                        <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">{isSpanish ? "El acceso a los mensajes requiere que ambas partes completen los pagos de billetera para el mismo trabajo." : "Message access requires both participants to complete the required wallet payments for the same job. The message history is hidden while access is locked."}</p>
                        <p className="text-xs text-slate-500 mt-3">{isSpanish ? "Puedes revisar el perfil público. Vuelve a comprobar cuando se restablezca el acceso." : "You can still review this member’s public profile. Check again after the job connection is restored."}</p>
                        <div className="flex flex-wrap justify-center gap-2 mt-5">
                          <button type="button" onClick={() => openThread({ ...activeThread, locked: false })} className="rounded-xl bg-[#0000FF] text-white px-4 py-2.5 text-sm font-bold hover:bg-[#050A30]">{isSpanish ? "Comprobar acceso" : "Check access"}</button>
                          <button type="button" onClick={closeMobileConversation} className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200">{isSpanish ? "Volver a mensajes" : "Back to inbox"}</button>
                        </div>
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                <div className="px-4 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center gap-3">
                  <button className="lg:hidden p-1 text-slate-500" onClick={closeMobileConversation} aria-label={isSpanish ? "Volver a la bandeja" : "Back to inbox"}><ArrowLeft className="w-5 h-5" /></button>
                  <div className="relative w-10 h-10 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                    {(profile?.profile_photo || profile?.logo) ? <SafeImage src={resolveImageUrl(profile.profile_photo || profile.logo)} alt="" className="w-full h-full object-cover" /> : <UserRound className="w-5 h-5 text-slate-400" />}
                    {profile?.is_online && <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 border-2 border-white dark:border-slate-900" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-[#050A30] dark:text-white truncate">{profile?.company_name || profile?.name}</div>
                    <div className="text-xs text-slate-500 truncate">{activeThread.subject} · {profile?.is_online ? (isSpanish ? "En línea" : "Online now") : (isSpanish ? "Desconectado" : "Offline")}</div>
                  </div>
                  <button onClick={() => setShowProfile(v => !v)} className="text-xs font-semibold text-[#0000FF]">{showProfile ? (isSpanish ? "Ocultar perfil" : "Hide profile") : (isSpanish ? "Ver perfil" : "View profile")}</button>
                </div>
                {showProfile && <div className="lg:hidden border-b border-slate-100 dark:border-slate-800 max-h-[42vh] overflow-y-auto"><ProfilePanel profile={profile} isSpanish={isSpanish} /></div>}
                <div className="flex-1 min-h-[40vh] max-h-[58vh] overflow-y-auto bg-[#FAFBFE] dark:bg-slate-950/60 p-4 sm:p-6 space-y-4">
                  {timeline.map((message, index) => {
                    const mine = message.sender_id === user.id;
                    return (
                      <div key={message.id || index} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                        <div className={`max-w-[88%] sm:max-w-[78%] rounded-2xl px-4 py-3 shadow-sm ${mine ? "rounded-br-md bg-[#0000FF] text-white" : "rounded-bl-md bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 text-slate-800 dark:text-slate-100"}`}>
                          <div className={`flex items-center gap-2 text-[10px] mb-1.5 ${mine ? "text-blue-100" : "text-slate-400"}`}>
                            <span className="font-semibold">{mine ? (isSpanish ? "Tú" : "You") : message.sender_name}</span>
                            <time>{message.created_at ? new Date(message.created_at).toLocaleString(isSpanish ? "es-US" : "en-US", { dateStyle: "medium", timeStyle: "short" }) : ""}</time>
                          </div>
                          <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">{message.body}</p>
                        </div>
                      </div>
                    );
                  })}
                  {loadingThread && <div className="text-xs text-slate-500 text-center" role="status">{isSpanish ? "Cargando conversación..." : "Loading conversation..."}</div>}
                </div>
                <form onSubmit={sendReply} className="p-3 sm:p-4 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-end gap-2">
                  <textarea value={draft} onChange={e => setDraft(e.target.value)} rows={2} maxLength={4000} placeholder={isSpanish ? "Escribe una respuesta..." : "Type a reply..."} aria-label={isSpanish ? "Mensaje de respuesta" : "Reply message"} className="flex-1 min-w-0 resize-y rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#7EC8E3]" />
                  <button disabled={sending || !draft.trim()} className="rounded-xl bg-[#0000FF] text-white p-3 hover:bg-[#050A30] disabled:opacity-50" aria-label={isSpanish ? "Enviar respuesta" : "Send reply"}><Send className="w-5 h-5" /></button>
                </form>
                  </>
                )}
              </>            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-500">
                <div className="w-16 h-16 rounded-2xl bg-[#EEF3FF] dark:bg-blue-950 flex items-center justify-center mb-4"><MessageSquare className="w-8 h-8 text-[#0000FF]" /></div>
                <p className="font-bold text-[#050A30] dark:text-white">{isSpanish ? "Selecciona una conversación" : "Choose a conversation"}</p>
                <p className="text-sm mt-1 max-w-sm">{isSpanish ? "Selecciona a alguien que te haya contactado en la lista para abrir el historial." : "Select someone who has contacted you from the inbox to open the conversation."}</p>
              </div>
            )}
          </section>

          <aside className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm hidden lg:block max-h-[78vh] overflow-y-auto">
            <div className="px-4 py-3.5 border-b border-slate-100 dark:border-slate-800">
              <h2 className="font-extrabold text-sm text-[#050A30] dark:text-white">{isSpanish ? "Perfil del contacto" : "Contact profile"}</h2>
              <p className="text-xs text-slate-400 mt-0.5">{isSpanish ? "Detalles del miembro" : "Member details"}</p>
            </div>
            <ProfilePanel profile={profile} isSpanish={isSpanish} />
          </aside>
        </div>
      </main>
    </div>
  );
}