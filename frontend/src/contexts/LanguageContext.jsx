import React, { createContext, useContext, useEffect, useState, useCallback } from "react";

// English text is the key; missing Spanish entries fall back to English. User-entered content is never translated.
const ES = {
  "Dashboard": "Panel",
  "My Profile": "Mi perfil",
  "Profile": "Perfil",
  "Subscription": "Suscripción",
  "App Settings": "Configuración",
  "Log Out": "Cerrar sesión",
  "Log In": "Iniciar sesión",
  "Sign Up": "Registrarse",
  "Available": "Disponible",
  "Unavailable": "No disponible",
  "Transport": "Transporte",
  "Map": "Mapa",
  "List": "Lista",
  "AI Match": "Coincidencia IA",
  "Use My Location": "Usar mi ubicación",
  "All States": "Todos los estados",
  "Any Distance": "Cualquier distancia",
  "All": "Todos",
  "Refresh": "Actualizar",
  "Your Stats": "Tus estadísticas",
  "Jobs Done": "Trabajos hechos",
  "Rating": "Calificación",
  "Points": "Puntos",
  "Nearby": "Cercanos",
  "My Active Jobs": "Mis trabajos activos",
  "No active jobs. Accept a job to get started!": "No tienes trabajos activos. ¡Acepta uno para empezar!",
  "Your Referral Code": "Tu código de referido",
  "No jobs found nearby": "No hay trabajos cerca",
  "Try expanding your search radius": "Intenta ampliar el radio de búsqueda",
  "Subscribe now": "Suscríbete ahora",
  "Complete profile": "Completar perfil",
  "Live updates active": "Actualizaciones en vivo",
  "Connecting...": "Conectando...",
  "Good morning": "Buenos días",
  "Good afternoon": "Buenas tardes",
  "Good evening": "Buenas noches",
  "Job accepted!": "¡Trabajo aceptado!",
  "Failed to accept job": "No se pudo aceptar el trabajo",
  "You are now available for work": "Ahora estás disponible para trabajar",
  "You are now unavailable for work": "Ahora no estás disponible para trabajar",
  "Failed to update availability": "No se pudo actualizar la disponibilidad",
  "Job marked as complete. Awaiting contractor verification.": "Trabajo marcado como terminado. Esperando verificación del contratista.",
  "Location updated!": "¡Ubicación actualizada!",
  "Location access denied": "Acceso a la ubicación denegado",
  "Job link copied!": "¡Enlace del trabajo copiado!",
  "You already have a job scheduled that overlaps with this time slot.": "Ya tienes un trabajo programado que se cruza con este horario.",
  "Profile Completion": "Perfil completado",
  "Complete my profile": "Completar mi perfil",
  "Profile photo": "Foto de perfil",
  "Phone number": "Número de teléfono",
  "Address / location": "Dirección / ubicación",
  "Short bio": "Biografía corta",
  "Primary trade": "Oficio principal",
  "At least one portfolio photo": "Al menos una foto de portafolio",
  "Skills": "Habilidades",
  "Transportation": "Transporte",
  "Privacy Settings": "Privacidad",
  "Hide phone number": "Ocultar número de teléfono",
  "Hide email address": "Ocultar correo electrónico",
  "Hide exact location": "Ocultar ubicación exacta",
  "Privacy setting saved": "Privacidad guardada",
  "Portfolio": "Portafolio",
  "Profile Information": "Información del perfil",
  "Licenses & Certifications": "Licencias y certificaciones",
  "Add certification": "Agregar certificación",
  "Choose Your Plan": "Elige tu plan",
  "Find jobs and grow your career": "Encuentra trabajo y haz crecer tu carrera",
  "Language": "Idioma",
  "Email": "Correo electrónico",
  "Password": "Contraseña",
  "An active subscription is required. Please choose a plan.": "Se requiere una suscripción activa. Elige un plan.",
  "This job is no longer accepting crew": "Este trabajo ya no acepta personal",
  "Live Jobs Available Now": "Trabajos disponibles ahora",
  "Find Work Today.": "Encuentra trabajo hoy.",
  "Find Workers Now.": "Encuentra trabajadores ahora.",
  "Sign Up Free": "Regístrate gratis",
  "Crew Member Sign Up": "Registro de trabajador",
  "Contractor Sign Up": "Registro de contratista",
  "Find Verified Contractors": "Buscar contratistas verificados",
  "Our App": "Nuestra aplicación",
  "How It Works": "Cómo funciona",
  "For Workers": "Para trabajadores",
  "For Contractors": "Para contratistas",
  "Rate Workers": "Calificar trabajadores",
  "Submit Ratings": "Enviar calificaciones",
  "Confirming your payment...": "Confirmando tu pago...",
  "Please wait while we verify your Verified Contractor payment.": "Espera mientras verificamos tu pago de contratista verificado.",
  "You are a Verified Contractor!": "¡Eres un contratista verificado!",
  "Your profile appears on the Verified Contractors page with a verified badge.": "Tu perfil aparece en la página de contratistas verificados con una insignia.",
  "View Page": "Ver página",
  "Get Verified — Stand Out from the Crowd": "Verifícate — Destaca entre los demás",
  "Post Job": "Publicar trabajo",
  "Search Crew": "Buscar trabajadores",
  "All Trades": "Todos los oficios",
  "No crew found": "No se encontraron trabajadores",
  "Offer": "Ofrecer",
  "Open": "Abierto",
  "Active": "Activo",
  "Done": "Terminado",
  "No jobs yet": "Aún no hay trabajos",
  "Post your first job": "Publica tu primer trabajo",
  "Boost": "Destacar",
  "Featured": "Destacado",
  "Pause": "Pausar",
  "Cancel": "Cancelar",
  "Resume": "Reanudar",
  "Post a Job": "Publicar un trabajo",
  "Workers will be notified in real-time": "Los trabajadores recibirán notificaciones en tiempo real",
  "Regular Job": "Trabajo regular",
  "Emergency": "Emergencia",
  "Job Title *": "Título del trabajo *",
  "Description *": "Descripción *",
  "Trade *": "Oficio *",
  "Select trade": "Seleccionar oficio",
  "Crew Needed *": "Personal necesario *",
  "Start Date/Time *": "Fecha y hora de inicio *",
  "End Date/Time": "Fecha y hora de finalización",
  "Pay Rate ($/hr) *": "Pago por hora ($) *",
  "Job Location *": "Ubicación del trabajo *",
  "Get your Verified Badge": "Obtén tu insignia verificada",
  "DayLaborCrew reviewed your account and profile information. This is not a background check.": "DayLaborCrew revisó tu cuenta y la información de tu perfil. Esto no es una verificación de antecedentes.",
  "Your Verified Badge is active": "Tu insignia verificada está activa",
  "Your Verified Badge application is under review": "Tu solicitud de insignia verificada está en revisión",
  "Payment received. Your badge appears only after DayLaborCrew completes its review.": "Pago recibido. Tu insignia aparecerá solo después de que DayLaborCrew complete la revisión.",
  "Show clients that DayLaborCrew reviewed your account and profile. This is separate from a background check and approval is not automatic.": "Muestra a los clientes que DayLaborCrew revisó tu cuenta y perfil. Esto es independiente de una verificación de antecedentes y la aprobación no es automática.",
  "Verified Badge — Opening Soon": "Insignia verificada — Próximamente",
  "Apply": "Solicitar",
  "Payment is confirmed. Your badge will appear only after DayLaborCrew completes its review. This is not a background check.": "El pago está confirmado. Tu insignia aparecerá solo después de que DayLaborCrew complete la revisión. Esto no es una verificación de antecedentes.",
  "Apply for a DayLaborCrew Verified Badge. We review your account and profile before the badge appears; payment does not guarantee approval.": "Solicita una insignia verificada de DayLaborCrew. Revisamos tu cuenta y perfil antes de mostrarla; el pago no garantiza la aprobación.",
  "Apply for Verified Badge": "Solicitar insignia verificada",
  "DayLaborCrew Verified": "Verificado por DayLaborCrew",
  "Account and profile review only — not a background check.": "Solo revisión de cuenta y perfil; no es una verificación de antecedentes.",
  "What kind of help do you need?": "¿Qué tipo de ayuda necesitas?",
  "Choose the option that best describes the help. You can add details below.": "Elige la opción que mejor describa la ayuda. Puedes agregar detalles abajo.",
  "One-time task": "Tarea única",
  "Short shift": "Turno corto",
  "Temporary crew assistance": "Ayuda temporal para un equipo",
  "One specific task, like a garage cleanout, moving furniture, or yard cleanup.": "Una tarea específica, como limpiar un garaje, mover muebles o limpiar el jardín.",
  "A few hours or a day of help, such as event setup, loading, or cleanup.": "Ayuda por unas horas o un día, como preparar un evento, cargar objetos o limpiar.",
  "Extra hands for a work crew, such as carrying materials or holding a ladder.": "Manos adicionales para un equipo de trabajo, como cargar materiales o sostener una escalera.",
  "What do you need help with? *": "¿Con qué necesitas ayuda? *",
  "Tell us what needs to be done *": "Cuéntanos qué hay que hacer *",
  "Category of help *": "Categoría de ayuda *",
  "Choose a category": "Elige una categoría",
  "How many people do you need? *": "¿Cuántas personas necesitas? *",
  "When do you need help? *": "¿Cuándo necesitas ayuda? *",
  "When should the work end? (optional)": "¿Cuándo debería terminar el trabajo? (opcional)",
  "Pay per hour ($) *": "Pago por hora ($) *",
  "Where is the help needed? *": "¿Dónde necesitas ayuda? *",
  "Post Job Now": "Publicar trabajo ahora",
  "Overview": "Resumen",
  "Users": "Usuarios",
  "Jobs": "Trabajos",
  "Payments": "Pagos",
  "Trades": "Oficios",
  "CMS": "Contenido",
  "Ads": "Anuncios",
  "Map Monitor": "Monitor del mapa",
  "Bulk Email": "Correo masivo",
  "Messages": "Mensajes",
  "Coupons": "Cupones",
  "Activity Log": "Registro de actividad",
  "Settings": "Configuración",
  "Interface appearance": "Apariencia de la interfaz",
  "Switch the visual design for this browser. This does not change account data or application behavior.": "Cambia el diseño visual de este navegador. No modifica los datos de la cuenta ni el funcionamiento de la aplicación.",
  "Classic UI": "Interfaz clásica",
  "New UI": "Nueva interfaz",
  "DayLaborCrew brand design": "Diseño de marca DayLaborCrew",
  "Current selection:": "Selección actual:",
  "Original interface": "Interfaz original",
  "Saved locally and reversible at any time.": "Guardado localmente y reversible en cualquier momento."

};

const LanguageContext = createContext(null);
const SUPPORTED_LANGUAGES = new Set(["en", "es"]);

function readLanguage() {
  try {
    const saved = window.localStorage.getItem("tdl_lang");
    return SUPPORTED_LANGUAGES.has(saved) ? saved : "en";
  } catch {
    return "en";
  }
}

function writeLanguage(value) {
  try { window.localStorage.setItem("tdl_lang", value); } catch {
    // Language selection remains usable when browser storage is unavailable.
  }
}

export function LanguageProvider({ children }) {
  const [lang, setLang] = useState(readLanguage);
  useEffect(() => {
    const safeLang = SUPPORTED_LANGUAGES.has(lang) ? lang : "en";
    writeLanguage(safeLang);
    document.documentElement.lang = safeLang;
    if (safeLang !== lang) setLang(safeLang);
  }, [lang]);
  const t = useCallback((text) => (lang === "es" && text ? ES[text] ?? text : text), [lang]);
  const changeLanguage = useCallback((next) => {
    if (SUPPORTED_LANGUAGES.has(next)) setLang(next);
  }, []);
  return (
    <LanguageContext.Provider value={{ lang, setLang: changeLanguage, t, toggleLang: () => changeLanguage(lang === "es" ? "en" : "es") }}>
      {children}
    </LanguageContext.Provider>
  );
}

export const useLanguage = () => {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error("useLanguage must be used within LanguageProvider");
  return ctx;
};
