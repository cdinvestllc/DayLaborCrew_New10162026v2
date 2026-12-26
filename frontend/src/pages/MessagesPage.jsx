import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import axios from "axios";
import { ArrowLeft, Send, MessageSquare, UserRound, MapPin, Star, Briefcase, ShieldCheck, Images, RefreshCw, Globe, Users, Clock, Truck } from "lucide-react";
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
    if (!recipientId) { setRecipient(null); return; }
    let active = true;
    setSelectedJobId(jobId || "");
    Promise.all([
      axios.get(`${API}/users/public/${recipientId}`),
      axios.get(`${API}/messages/eligible-jobs/${recipientId}`)
    ]).then(([profileResponse, jobsResponse]) => {
      if (active) {
        setRecipient(profileResponse.data);
        setActiveThread(null);
        setSubject(user?.role === "contractor" ? "Work opportunity" : "Question about a job");
        const jobs = Array.isArray(jobsResponse.data) ? jobsResponse.data : [];
        setEligibleJobs(jobs);
        if (!jobId && jobs.length) setSelectedJobId(jobs[0].id);
      }
    }).catch(e => {
      if (active) setError(e?.response?.data?.detail || (isSpanish ? "No hay una conexión de trabajo pagada disponible." : "No eligible paid job connection is available."));
    });
    return () => { active = false; };
  }, [recipientId, jobId, user?.role, isSpanish]);

  const openThread = async (thread) => {
    setLoadingThread(true); setError("");
    try {
      const r = await axios.get(`${API}/messages/conversations/${thread.thread_id}`);
      setActiveThread(r.data); setRecipient(null); setShowProfile(false);
      await loadThreads();
    } catch (e) { setError(e?.response?.data?.detail || "Could not open conversation"); }
    finally { setLoadingThread(false); }
  };

  useEffect(() => {
    if (!requestedThreadId) return;
    let active = true;
    setLoadingThread(true);
    axios.get(API + "/messages/conversations/" + requestedThreadId).then(r => {
      if (active) { setActiveThread(r.data); setRecipient(null); setShowProfile(false); }
    }).catch(e => {
      if (active) setError(e?.response?.data?.detail || (isSpanish ? "No se pudo abrir la conversación." : "Could not open conversation."));
    }).finally(() => { if (active) setLoadingThread(false); });
    return () => { active = false; };
  }, [requestedThreadId, isSpanish]);

  const sendNew = async (e) => {
    e.preventDefault();
    if (!recipient || !selectedJobId || !subject.trim() || !draft.trim()) return;
    setSending(true); setError("");
    try {
      const r = await axios.post(`${API}/messages/conversations`, {
        recipient_id: recipient.id, subject: subject.trim(), body: draft.trim(), job_id: selectedJobId,
      });
      setDraft(""); setRecipient(null);
      await loadThreads();
      const thread = await axios.get(`${API}/messages/conversations/${r.data.thread_id}`);
      setActiveThread(thread.data);
      navigate("/messages", { replace: true });
    } catch (e) { setError(e?.response?.data?.detail || (isSpanish ? "No se pudo enviar el mensaje." : "Could not send message.")); }
    finally { setSending(false); }
  };

  const sendReply = async (e) => {
    e.preventDefault();
    if (!draft.trim() || !activeThread) return;
    setSending(true); setError("");
    try {
      await axios.post(`${API}/messages/conversations/${activeThread.thread_id}/reply`, { body: draft.trim() });
      setDraft("");
      const r = await axios.get(`${API}/messages/conversations/${activeThread.thread_id}`);
      setActiveThread(r.data); await loadThreads();
    } catch (e) { setError(e?.response?.data?.detail || (isSpanish ? "No se pudo enviar la respuesta." : "Could not send reply.")); }
    finally { setSending(false); }
  };

  const profile = activeThread?.other_profile || recipient;
  const timeline = useMemo(() => activeThread ? [
    { id: activeThread.id, sender_id: activeThread.sender_id, sender_name: activeThread.sender_name, body: activeThread.body, created_at: activeThread.created_at },
    ...(activeThread.replies || []),
  ] : [], [activeThread]);
  const conversationVisible = Boolean(activeThread || recipient);

  if (!user || !["crew","contractor"].includes(user.role)) return <div className="min-h-screen"><Navbar /><div className="p-8 text-center">Messaging is available in the Pro and client apps.</div></div>;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <Navbar />
      <main className="max-w-[1500px] mx-auto p-3 sm:p-5">
        <div className="flex items-center justify-between mb-4 gap-2">
          <div><h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">{isSpanish ? "Mensajes" : "Messages"}</h1><p className="text-xs text-slate-500">{user.role === "crew" ? (isSpanish ? "DayLaborCrew Daily Laborers" : "DayLaborCrew Daily Laborers") : "DayLaborCrew"}</p></div>
          <button onClick={loadThreads} className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500" aria-label={isSpanish ? "Actualizar mensajes" : "Refresh messages"}><RefreshCw className="w-4 h-4" /></button>
        </div>
        {error && <div role="alert" className="mb-3 rounded-lg bg-red-50 text-red-700 p-3 text-sm">{error}</div>}
        <div className="grid grid-cols-1 lg:grid-cols-[280px_minmax(0,1fr)_320px] gap-3 items-start">
          <aside className={`card overflow-hidden ${conversationVisible ? "hidden lg:block" : "block"}`}>
            <div className="p-3 border-b border-slate-100 dark:border-slate-800 font-bold">{isSpanish ? "Conversaciones" : "Conversations"} ({threads.length})</div>
            <div className="max-h-[72vh] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? <p className="p-4 text-sm text-slate-500">Loading...</p> : threads.length === 0 ? <div className="p-5 text-center text-sm text-slate-500"><MessageSquare className="w-8 h-8 mx-auto mb-2 opacity-40" />{isSpanish ? "Aún no tienes conversaciones." : "No conversations yet."}</div> : threads.map(t => (
                <button key={t.thread_id} onClick={() => openThread(t)} className={`w-full text-left p-3 hover:bg-slate-50 dark:hover:bg-slate-800 ${activeThread?.thread_id === t.thread_id ? "bg-sky-50 dark:bg-sky-950/40" : ""}`}>
                  <div className="flex items-center gap-2">
                    <div className="w-9 h-9 rounded-full overflow-hidden bg-slate-200 shrink-0">{(t.other_profile?.profile_photo || t.other_profile?.logo) && <SafeImage src={resolveImageUrl(t.other_profile.profile_photo || t.other_profile.logo)} alt="" className="w-full h-full object-cover" />}</div>
                    <div className="min-w-0 flex-1"><div className="font-semibold text-sm text-slate-900 dark:text-white truncate">{t.other_profile?.company_name || t.other_profile?.name}</div><div className="text-xs text-slate-500 truncate">{t.subject}</div></div>
                    {t.unread && <span className="w-2 h-2 rounded-full bg-sky-500 shrink-0" />}
                  </div>
                  <p className="text-xs text-slate-500 mt-2 truncate">{t.replies?.length ? t.replies[t.replies.length-1].body : t.body}</p>
                </button>
              ))}
            </div>
          </aside>

          <section className={`card min-h-[70vh] flex flex-col overflow-hidden ${conversationVisible ? "block" : "hidden lg:flex"}`}>
            {recipient ? (
              <>
                <div className="p-3 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
                  <button className="lg:hidden p-1" onClick={() => { setRecipient(null); navigate("/messages"); }}><ArrowLeft className="w-5 h-5" /></button>
                  <div className="font-bold text-slate-900 dark:text-white flex-1">{isSpanish ? "Nuevo mensaje para" : "New message to"} {recipient.company_name || recipient.name}</div>
                  <button onClick={() => setShowProfile(v => !v)} className="lg:hidden text-xs text-sky-600">{isSpanish ? "Ver perfil" : "View profile"}</button>
                </div>
                {showProfile && <div className="lg:hidden border-b border-slate-100 dark:border-slate-800 max-h-[45vh] overflow-y-auto"><ProfilePanel profile={profile} isSpanish={isSpanish} /></div>}
                <form onSubmit={sendNew} className="p-4 flex-1 flex flex-col gap-3">
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">{isSpanish ? "Conexión de trabajo pagada" : "Paid job connection"}
                    <select value={selectedJobId} onChange={e => setSelectedJobId(e.target.value)} required className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm">
                      <option value="">{isSpanish ? "Selecciona un trabajo" : "Select a job"}</option>
                      {eligibleJobs.map(job => <option key={job.id} value={job.id}>{job.title}</option>)}
                    </select>
                  </label>
                  {eligibleJobs.length === 0 && <p className="text-xs text-amber-700 dark:text-amber-300">{isSpanish ? "Ambas partes deben completar el pago requerido para el mismo trabajo antes de enviar mensajes." : "Both participants must complete the required payment for the same job before messaging."}</p>}
                  <input value={subject} onChange={e => setSubject(e.target.value)} maxLength={120} minLength={3} required placeholder={isSpanish ? "Asunto" : "Subject"} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" />
                  <textarea value={draft} onChange={e => setDraft(e.target.value)} maxLength={4000} required rows={7} placeholder={isSpanish ? "Escribe tu mensaje..." : "Write your message..."} className="w-full flex-1 min-h-[180px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 text-sm resize-y" />
                  <button disabled={sending || !selectedJobId || !draft.trim() || subject.trim().length < 3} className="self-end flex items-center gap-2 rounded-xl bg-[#0B1D36] text-white px-5 py-2.5 text-sm font-bold disabled:opacity-50"><Send className="w-4 h-4" />{sending ? "Sending..." : (isSpanish ? "Enviar" : "Send message")}</button>
                </form>
              </>
            ) : activeThread ? (
              <>
                <div className="p-3 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
                  <button className="lg:hidden p-1" onClick={() => { setActiveThread(null); navigate("/messages"); }}><ArrowLeft className="w-5 h-5" /></button>
                  <div className="min-w-0 flex-1"><div className="font-bold text-slate-900 dark:text-white truncate">{activeThread.other_profile?.company_name || activeThread.other_profile?.name}</div><div className="text-xs text-slate-500 truncate">{activeThread.subject}</div></div>
                  <button onClick={() => setShowProfile(v => !v)} className="lg:hidden text-xs text-sky-600">{showProfile ? (isSpanish ? "Ocultar perfil" : "Hide profile") : (isSpanish ? "Ver perfil" : "View profile")}</button>
                </div>
                {showProfile && <div className="lg:hidden border-b border-slate-100 dark:border-slate-800 max-h-[45vh] overflow-y-auto"><ProfilePanel profile={profile} isSpanish={isSpanish} /></div>}
                <div className="flex-1 min-h-[40vh] max-h-[58vh] overflow-y-auto p-3 sm:p-4 space-y-3">
                  {timeline.map((m,i) => <div key={m.id || i} className={`max-w-[88%] rounded-2xl p-3 ${m.sender_id === user.id ? "ml-auto bg-[#0B1D36] text-white" : "mr-auto bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100"}`}><div className="text-[10px] opacity-70 mb-1">{m.sender_name} · {m.created_at ? new Date(m.created_at).toLocaleString() : ""}</div><p className="text-sm whitespace-pre-wrap break-words">{m.body}</p></div>)}
                  {loadingThread && <div className="text-xs text-slate-500">Loading...</div>}
                </div>
                <form onSubmit={sendReply} className="p-3 border-t border-slate-100 dark:border-slate-800 flex items-end gap-2">
                  <textarea value={draft} onChange={e => setDraft(e.target.value)} rows={2} maxLength={4000} placeholder={isSpanish ? "Escribe una respuesta..." : "Type a reply..."} className="flex-1 resize-y rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 text-sm" />
                  <button disabled={sending || !draft.trim()} className="rounded-xl bg-[#E9FF00] text-[#0B1D36] p-3 disabled:opacity-50" aria-label={isSpanish ? "Enviar respuesta" : "Send reply"}><Send className="w-5 h-5" /></button>
                </form>
              </>
            ) : <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-500"><MessageSquare className="w-12 h-12 mb-3 opacity-30" /><p className="font-semibold">{isSpanish ? "Selecciona una conversación" : "Select a conversation"}</p><p className="text-sm mt-1">{isSpanish ? "Tus mensajes y respuestas aparecerán aquí." : "Your messages and replies will appear here."}</p></div>}
          </section>

          <aside className="card hidden lg:block max-h-[78vh] overflow-y-auto">
            <div className="p-3 border-b border-slate-100 dark:border-slate-800 font-bold text-sm">{isSpanish ? "Perfil" : "Profile"}</div>
            <ProfilePanel profile={profile} isSpanish={isSpanish} />
          </aside>
        </div>
      </main>
    </div>
  );
}
