import React, { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Zap, Clock3, Wallet, CheckCircle2, RefreshCw } from "lucide-react";

const API = (import.meta.env.REACT_APP_BACKEND_URL || "") + "/api";

function newRequestKey() {
  return window.crypto?.randomUUID?.() || String(Date.now()) + "-" + Math.random().toString(36).slice(2);
}

function formatExpiry(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export default function ProfileBoostCard() {
  const [options, setOptions] = useState(null);
  const [loading, setLoading] = useState(true);
  const [boosting, setBoosting] = useState(false);
  const requestKeyRef = useRef(newRequestKey());

  const loadOptions = useCallback(async () => {
    try {
      const response = await axios.get(API + "/wallet/profile-boost/options");
      setOptions(response.data);
    } catch (error) {
      setOptions(null);
      if (error?.response?.status !== 403) {
        console.error("Profile boost options unavailable:", error?.response?.status || error?.name);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadOptions(); }, [loadOptions]);

  const purchaseBoost = async () => {
    if (boosting || !options) return;
    setBoosting(true);
    try {
      const response = await axios.post(API + "/wallet/profile-boost", {}, {
        headers: { "Idempotency-Key": requestKeyRef.current },
      });
      requestKeyRef.current = newRequestKey();
      toast.success(response.data?.message || "Your Pro profile boost is active.");
      await loadOptions();
    } catch (error) {
      const status = error?.response?.status;
      if (status === 402) {
        toast.error("Your wallet balance is too low for this boost. Add wallet credits and retry.");
      } else {
        toast.error(error?.response?.data?.detail || "Could not activate the profile boost. Retry safely.");
      }
    } finally {
      setBoosting(false);
    }
  };

  if (loading) {
    return (
      <div className="card p-4" data-testid="profile-boost-loading">
        <div className="flex items-center gap-2 text-sm text-slate-500"><RefreshCw className="w-4 h-4 animate-spin" /> Loading profile promotion...</div>
      </div>
    );
  }
  if (!options) return null;

  const balance = Number(options.balance_cents || 0);
  const price = Number(options.price_cents || 0);
  const active = Boolean(options.is_active);

  return (
    <section className="card p-4 text-left" data-testid="profile-boost-card">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 shrink-0 rounded-xl bg-amber-100 dark:bg-amber-950 flex items-center justify-center">
            <Zap className="w-5 h-5 text-amber-600" />
          </div>
          <div className="min-w-0">
            <h3 className="font-extrabold text-[#050A30] dark:text-white">Boost your Pro profile</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Move ahead of other qualified, available Pros in matching client searches.</p>
          </div>
        </div>
        {active && <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950 px-2 py-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="w-3 h-3" /> Active</span>}
      </div>

      <div className="grid grid-cols-2 gap-2 mt-4">
        <div className="rounded-lg bg-slate-50 dark:bg-slate-800 p-3">
          <p className="text-[10px] uppercase tracking-wide text-slate-400">Boost price</p>
          <p className="font-extrabold text-[#050A30] dark:text-white>{"$" + (price / 100).toFixed(2)}</p>
        </div>
        <div className="rounded-lg bg-slate-50 dark:bg-slate-800 p-3">
          <p className="text-[10px] uppercase tracking-wide text-slate-400">Duration</p>
          <p className="font-extrabold text-[#050A30] dark:text-white">{options.duration_days} days</p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 mt-3 text-xs">
        <span className="inline-flex items-center gap-1 text-slate-500"><Wallet className="w-3.5 h-3.5" /> Wallet balance</span>
        <strong className="text-[#050A30] dark:text-white tabular-nums>{"$" + (balance / 100).toFixed(2)}</strong>
      </div>

      {active && (
        <p className="inline-flex items-start gap-1.5 text-xs text-emerald-700 dark:text-emerald-300 mt-2">
          <Clock3 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          Active until {formatExpiry(options.expires_at)}. A new boost extends the current period.
        </p>
      )}

      <button type="button" onClick={purchaseBoost} disabled={boosting || balance < price}
        className="w-full mt-4 inline-flex items-center justify-center gap-2 rounded-xl bg-[#0000FF] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#050A30] disabled:opacity-50"
        data-testid="boost-profile-btn">
        <Zap className="w-4 h-4" />
        {boosting ? "Activating..." : active ? "Extend profile boost" : "Boost my profile"}
      </button>
      {balance < price && (
        <p className="text-[11px] text-amber-700 dark:text-amber-300 mt-2 text-center">
          Add {"$" + (Math.max(0, price - balance) / 100).toFixed(2)} to your wallet to activate this boost.
        </p>
      )}
      <p className="text-[10px] text-slate-400 leading-relaxed mt-2">
        Boost changes placement only. Search matching still requires an active, available profile with the requested service and qualifying search filters. Boost does not guarantee a hire.
      </p>
    </section>
  );
}
