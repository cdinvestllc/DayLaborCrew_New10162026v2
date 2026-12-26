import React, { useEffect, useRef, useState } from "react";
import axios from "axios";
import { Bot, X, Send, Loader2, LifeBuoy, ChevronDown, MessageCircle, ShieldCheck, ClipboardList, RefreshCw } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { useLanguage } from "../contexts/LanguageContext";

const API = (import.meta.env.REACT_APP_BACKEND_URL || "") + "/api";
const CATEGORIES = [
  ["account", "Account & profile"], ["job", "Jobs & applications"], ["matching", "Matching"],
  ["verification", "Verification"], ["verification_appeal", "Verification appeal"],
  ["wallet_payment", "Wallet & payments"], ["refund_dispute", "Refund or payment dispute"],
  ["safety_security", "Safety & security"], ["privacy", "Privacy"], ["other", "Other"],
];

export default function AssistantWidget() {
  const { user } = useAuth();
  const { lang } = useLanguage();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const [category, setCategory] = useState("other");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [review, setReview] = useState(false);
  const [savingCase, setSavingCase] = useState(false);
  const [showCases, setShowCases] = useState(false);
  const [supportCases, setSupportCases] = useState([]);
  const [loadingCases, setLoadingCases] = useState(false);
  const [casesError, setCasesError] = useState("");
  const scrollRef = useRef(null);
  const isSpanish = lang === "es";

  useEffect(() => {
    if (open && messages.length === 0) {
      setMessages([{ role: "assistant", text: isSpanish
        ? "¡Hola! Soy el asistente de DayLaborCrew. Puedo explicar cómo funciona la plataforma y ayudarte a encontrar el siguiente paso. No puedo ver ni cambiar los datos de tu cuenta."
        : "Hi! I’m the DayLaborCrew Assistant. I can explain how the platform works and help you find the next step. I can’t view or change your account data." }]);
    }
  }, [open, messages.length, isSpanish]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, sending, supportOpen]);

  const sendMessage = async (value) => {
    const message = (value === undefined ? draft : value).trim();
    if (!message || sending) return;
    setDraft("");
    setMessages(prev => [...prev, { role: "user", text: message }]);
    setSending(true);
    try {
      const response = await axios.post(API + "/ai/assistant/message", { message, language: lang });
      setMessages(prev => [...prev, {
        role: "assistant",
        text: response.data?.answer || (isSpanish ? "No pude generar una respuesta." : "I couldn’t generate a response."),
      }]);
    } catch (error) {
      const detail = error?.response?.data?.detail;
      setMessages(prev => [...prev, {
        role: "assistant",
        text: detail || (isSpanish
          ? "El asistente no está disponible ahora. Puedes enviar una solicitud de soporte por escrito."
          : "The assistant is unavailable right now. You can still send a written support request."),
      }]);
    } finally {
      setSending(false);
    }
  };

  const loadSupportCases = async () => {
    setLoadingCases(true);
    setCasesError("");
    try {
      const response = await axios.get(API + "/ai/support/cases", { params: { limit: 50 } });
      setSupportCases(Array.isArray(response.data?.cases) ? response.data.cases : []);
    } catch (error) {
      setCasesError(error?.response?.data?.detail || (isSpanish
        ? "No se pudieron cargar tus solicitudes."
        : "We couldn’t load your support requests."));
    } finally {
      setLoadingCases(false);
    }
  };

  const caseStatusLabel = (status) => {
    const labels = isSpanish
      ? { open: "Abierto", in_progress: "En progreso", waiting_on_user: "Esperando tu respuesta", resolved: "Resuelto", closed: "Cerrado" }
      : { open: "Open", in_progress: "In progress", waiting_on_user: "Waiting on you", resolved: "Resolved", closed: "Closed" };
    return labels[status] || status || (isSpanish ? "Desconocido" : "Unknown");
  };

  const formatCaseDate = (value) => {
    if (!value) return "";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString(isSpanish ? "es-US" : "en-US");
  };

  const createSupportCase = async (event) => {
    event.preventDefault();
    if (!subject.trim() || description.trim().length < 10 || savingCase) return;
    setSavingCase(true);
    try {
      const key = window.crypto?.randomUUID?.() || ("support-" + Date.now() + "-" + Math.random().toString(16).slice(2));
      const response = await axios.post(API + "/ai/support/cases", {
        category, subject: subject.trim(), description: description.trim(),
        request_human_review: review,
      }, { headers: { "Idempotency-Key": key } });
      const caseId = response.data?.case?.id;
      setMessages(prev => [...prev, {
        role: "assistant",
        text: isSpanish
          ? "Tu solicitud escrita fue enviada. Número de caso: " + (caseId || "creado") + "."
          : "Your written support request was submitted. Keep this case number for reference: " + (caseId || "created") + ".",
      }]);
      setSupportOpen(false);
      setShowCases(false);
      setSubject("");
      setDescription("");
      setReview(false);
    } catch (error) {
      setMessages(prev => [...prev, {
        role: "assistant",
        text: error?.response?.data?.detail || (isSpanish ? "No se pudo enviar la solicitud. Inténtalo de nuevo." : "We couldn’t submit the request. Please try again."),
      }]);
    } finally {
      setSavingCase(false);
    }
  };

  if (!user) return null;

  return (
    <div className="fixed bottom-5 right-4 sm:right-6 z-[90] flex flex-col items-end gap-3" data-testid="assistant-widget">
      {open && (
        <section className="w-[calc(100vw-2rem)] sm:w-[390px] max-h-[min(78vh,700px)] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col"
          aria-label={isSpanish ? "Asistente DayLaborCrew" : "DayLaborCrew Assistant"}>
          <header className="bg-[#0B1D36] text-white px-4 py-3 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#E9FF00] text-[#0B1D36] flex items-center justify-center"><Bot className="w-6 h-6" /></div>
            <div className="min-w-0 flex-1">
              <div className="font-bold text-sm">{isSpanish ? "Asistente DayLaborCrew" : "DayLaborCrew Assistant"}</div>
              <div className="text-xs text-sky-200">{isSpanish ? "Ayuda de la plataforma" : "Platform guidance"}</div>
            </div>
            <button type="button" onClick={() => setOpen(false)} className="p-2 rounded-lg hover:bg-white/10" aria-label={isSpanish ? "Cerrar asistente" : "Close assistant"}><X className="w-5 h-5" /></button>
          </header>

          <div ref={scrollRef} className="flex-1 min-h-[220px] max-h-[42vh] overflow-y-auto p-4 space-y-3 bg-slate-50 dark:bg-slate-950" aria-live="polite">
            {messages.map((message, index) => (
              <div key={String(index) + "-" + message.role} className={"flex " + (message.role === "user" ? "justify-end" : "justify-start")}>
                <div className={"max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm whitespace-pre-wrap leading-relaxed " + (
                  message.role === "user" ? "bg-[#0B1D36] text-white rounded-br-md" : "bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-bl-md"
                )}>{message.text}</div>
              </div>
            ))}
            {sending && <div className="flex items-center gap-2 text-xs text-slate-500"><Loader2 className="w-4 h-4 animate-spin" />{isSpanish ? "Pensando..." : "Thinking..."}</div>}
          </div>

          {!supportOpen && (
            <div className="px-3 pt-3 flex flex-wrap gap-2 border-t border-slate-100 dark:border-slate-800">
              <button type="button" onClick={() => sendMessage(isSpanish ? "¿Cómo publico una tarea o un turno corto?" : "How do I post a task or short shift?")} className="text-xs rounded-full border border-slate-200 dark:border-slate-700 px-3 py-1.5 hover:border-sky-500">{isSpanish ? "Publicar una tarea" : "Post a task"}</button>
              <button type="button" onClick={() => sendMessage(isSpanish ? "¿Cómo funciona la verificación?" : "How does verification work?")} className="text-xs rounded-full border border-slate-200 dark:border-slate-700 px-3 py-1.5 hover:border-sky-500">{isSpanish ? "Verificación" : "Verification"}</button>
              <button type="button" onClick={() => { setShowCases(false); setSupportOpen(true); }} className="text-xs rounded-full border border-slate-200 dark:border-slate-700 px-3 py-1.5 hover:border-sky-500 flex items-center gap-1"><LifeBuoy className="w-3.5 h-3.5" /> {isSpanish ? "Soporte escrito" : "Written support"}</button>
              <button type="button" onClick={() => { setSupportOpen(false); setShowCases(true); loadSupportCases(); }} className="text-xs rounded-full border border-slate-200 dark:border-slate-700 px-3 py-1.5 hover:border-sky-500 flex items-center gap-1"><ClipboardList className="w-3.5 h-3.5" /> {isSpanish ? "Mis solicitudes" : "My requests"}</button>
            </div>
          )}

          {showCases ? (
            <div className="p-3 border-t border-slate-200 dark:border-slate-700 space-y-3 max-h-[34vh] overflow-y-auto">
              <div className="flex items-center justify-between gap-2">
                <div className="text-sm font-bold">{isSpanish ? "Mis solicitudes de soporte" : "My support requests"}</div>
                <button type="button" onClick={loadSupportCases} disabled={loadingCases} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50" aria-label={isSpanish ? "Actualizar solicitudes" : "Refresh requests"}><RefreshCw className={"w-4 h-4 " + (loadingCases ? "animate-spin" : "")} /></button>
              </div>
              {loadingCases && <div className="text-xs text-slate-500">{isSpanish ? "Cargando..." : "Loading..."}</div>}
              {casesError && <div role="alert" className="text-xs text-red-600">{casesError}</div>}
              {!loadingCases && !casesError && supportCases.length === 0 && (
                <div className="text-xs text-slate-500">{isSpanish ? "Todavía no has enviado solicitudes de soporte." : "You haven’t submitted any support requests yet."}</div>
              )}
              {supportCases.map((item) => (
                <article key={item.id} className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 bg-white dark:bg-slate-900 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-sm font-semibold text-slate-800 dark:text-slate-100 break-words">{item.subject}</div>
                    <span className="shrink-0 text-[10px] rounded-full px-2 py-1 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">{caseStatusLabel(item.status)}</span>
                  </div>
                  <div className="text-[10px] text-slate-500">{isSpanish ? "Caso" : "Case"}: {item.id} {item.created_at ? "· " + formatCaseDate(item.created_at) : ""}</div>
                  {item.description && <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap">{item.description}</p>}
                  {item.resolution_summary && <p className="text-xs text-slate-700 dark:text-slate-200 border-t border-slate-100 dark:border-slate-800 pt-2">{isSpanish ? "Actualización" : "Update"}: {item.resolution_summary}</p>}
                  {item.review_requested && <div className="text-[10px] text-sky-700 dark:text-sky-300">{isSpanish ? "Revisión humana solicitada" : "Human review requested"}</div>}
                </article>
              ))}
              <button type="button" onClick={() => setShowCases(false)} className="w-full text-sm rounded-xl border border-slate-200 dark:border-slate-700 py-2">{isSpanish ? "Volver al chat" : "Back to chat"}</button>
            </div>
          ) : supportOpen ? (
            <form onSubmit={createSupportCase} className="p-3 space-y-2 border-t border-slate-200 dark:border-slate-700">
              <div className="flex items-center justify-between">
                <div className="text-sm font-bold">{isSpanish ? "Crear solicitud de soporte" : "Create a support request"}</div>
                <button type="button" onClick={() => setSupportOpen(false)} className="text-xs text-slate-500">{isSpanish ? "Volver al chat" : "Back to chat"}</button>
              </div>
              <select value={category} onChange={e => setCategory(e.target.value)} className="w-full text-sm border border-slate-300 dark:border-slate-700 rounded-lg p-2 bg-white dark:bg-slate-800 text-slate-800 dark:text-white">
                {CATEGORIES.map(([value, label]) => <option key={value} value={value}>{isSpanish ? ({
                  account: "Cuenta y perfil", job: "Trabajos y solicitudes", matching: "Coincidencias",
                  verification: "Verificación", verification_appeal: "Apelación de verificación",
                  wallet_payment: "Billetera y pagos", refund_dispute: "Reembolso o disputa de pago",
                  safety_security: "Seguridad", privacy: "Privacidad", other: "Otro",
                })[value] : label}</option>)}
              </select>
              <input value={subject} onChange={e => setSubject(e.target.value)} required minLength={3} maxLength={120} placeholder={isSpanish ? "Asunto" : "Subject"} className="w-full text-sm border border-slate-300 dark:border-slate-700 rounded-lg p-2 bg-white dark:bg-slate-800 text-slate-800 dark:text-white" />
              <textarea value={description} onChange={e => setDescription(e.target.value)} required minLength={10} maxLength={4000} rows={3} placeholder={isSpanish ? "Describe el problema (mínimo 10 caracteres)" : "Describe the issue (at least 10 characters)"} className="w-full text-sm border border-slate-300 dark:border-slate-700 rounded-lg p-2 bg-white dark:bg-slate-800 text-slate-800 dark:text-white resize-y" />
              <label className="flex gap-2 items-start text-xs text-slate-600 dark:text-slate-300">
                <input type="checkbox" checked={review} onChange={e => setReview(e.target.checked)} className="mt-0.5" />
                <span>{isSpanish ? "Solicito revisión de una persona" : "I’m requesting human review"}</span>
              </label>
              <button type="submit" disabled={savingCase || subject.trim().length < 3 || description.trim().length < 10} className="w-full bg-[#0B1D36] text-white rounded-xl py-2.5 text-sm font-semibold disabled:opacity-50 flex items-center justify-center gap-2">
                {savingCase ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                {isSpanish ? "Enviar solicitud" : "Submit request"}
              </button>
            </form>
          ) : (
            <form onSubmit={e => { e.preventDefault(); sendMessage(); }} className="p-3 flex items-end gap-2 border-t border-slate-200 dark:border-slate-700">
              <textarea value={draft} onChange={e => setDraft(e.target.value)} rows={1} maxLength={2000}
                onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); } }}
                placeholder={isSpanish ? "Escribe tu pregunta..." : "Ask a question..."}
                className="flex-1 resize-none text-sm border border-slate-300 dark:border-slate-700 rounded-xl p-3 bg-white dark:bg-slate-800 text-slate-800 dark:text-white" />
              <button type="submit" disabled={!draft.trim() || sending} aria-label={isSpanish ? "Enviar mensaje" : "Send message"} className="p-3 rounded-xl bg-[#E9FF00] text-[#0B1D36] disabled:opacity-40"><Send className="w-4 h-4" /></button>
            </form>
          )}
          <div className="px-3 pb-3 flex items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400"><ShieldCheck className="w-3 h-3" />{isSpanish ? "No compartas contraseñas, datos de tarjeta ni números de identificación. El asistente no ve los datos de tu cuenta." : "Do not share passwords, card details, or ID numbers. The assistant cannot view your account data."}</div>
        </section>
      )}
      <button type="button" onClick={() => setOpen(value => !value)} className="flex items-center gap-2 rounded-full bg-[#E9FF00] text-[#0B1D36] px-4 py-3 font-bold shadow-xl hover:shadow-2xl" aria-expanded={open} aria-label={isSpanish ? "Abrir asistente" : "Open assistant"} data-testid="assistant-launcher">
        {open ? <ChevronDown className="w-5 h-5" /> : <MessageCircle className="w-5 h-5" />}
        <span className="text-sm">{isSpanish ? "Ayuda" : "Help"}</span>
      </button>
    </div>
  );
}
