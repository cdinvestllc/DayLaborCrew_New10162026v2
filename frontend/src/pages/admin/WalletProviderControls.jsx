import React, { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { toast } from "sonner";

const API = `${import.meta.env.REACT_APP_BACKEND_URL}/api`;
const PROVIDERS = [
  ["stripe", "Stripe"],
  ["paypal", "PayPal"],
  ["square", "Square"],
];

export default function WalletProviderControls() {
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState("");
  const [reason, setReason] = useState("");

  const refresh = useCallback(async () => {
    try {
      const response = await axios.get(`${API}/wallet/admin/providers`);
      setState(response.data);
    } catch (error) {
      toast.error(error.response?.data?.detail || "Unable to load wallet provider controls");
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const toggle = async (provider, enabled) => {
    const note = reason.trim();
    if (note.length < 5) {
      toast.error("Enter an audit reason (at least 5 characters) before changing a provider.");
      return;
    }
    setBusy(provider);
    try {
      const response = await axios.put(`${API}/wallet/admin/providers/${provider}`, {
        enabled,
        reason: note,
      });
      setState(response.data);
      setReason("");
      toast.success(`${provider} wallet funding ${enabled ? "enabled" : "disabled"}`);
    } catch (error) {
      toast.error(error.response?.data?.detail || "Provider setting was not changed");
    } finally {
      setBusy("");
    }
  };

  return (
    <section className="card p-6 mt-6" data-testid="wallet-provider-controls">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h3 className="text-lg font-bold text-[#050A30] dark:text-white">Wallet payment providers</h3>
          <p className="text-sm text-slate-500 mt-1">
            Independently control Stripe, PayPal, and Square for new wallet top-ups.
            Disabling a provider does not alter credentials, webhooks, refunds, or transaction history.
          </p>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-bold ${state?.wallet_funding_enabled ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-800"}`}>
          {state?.wallet_funding_enabled ? "Funding gates passed" : "Wallet funding locked"}
        </span>
      </div>

      {!state ? <p className="text-sm text-slate-500">Loading provider status…</p> : (
        <>
          <div className="space-y-3">
            {PROVIDERS.map(([id, label]) => {
              const item = state.providers[id];
              return (
                <div key={id} className="rounded-xl border border-slate-200 dark:border-slate-700 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h4 className="font-semibold text-[#050A30] dark:text-white">{label}</h4>
                      <p className="text-xs text-slate-500 mt-1">
                        {item.configured ? "Credentials detected" : "Credentials not configured"}
                        {" · "}
                        {item.enabled ? "Admin enabled" : "Admin disabled"}{" · "}{item.adapter_ready ? "Wallet adapter ready" : "Wallet adapter pending"}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={!!busy || (!item.enabled && (!item.configured || !item.adapter_ready || !Object.values(item.gates).every(Boolean)))}
                      onClick={() => toggle(id, !item.enabled)}
                      className={`rounded-lg px-4 py-2 text-sm font-bold disabled:opacity-40 ${item.enabled ? "bg-red-50 text-red-700" : "bg-slate-900 text-white"}`}
                      data-testid={`wallet-provider-${id}-toggle`}
                    >
                      {busy === id ? "Saving…" : item.enabled ? "Disable new top-ups" : "Enable new top-ups"}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3">
                    {Object.entries(item.gates).map(([gate, passed]) => (
                      <div key={gate} className="text-xs rounded-md bg-slate-50 dark:bg-slate-800 px-2 py-2">
                        <span className={passed ? "text-green-700 dark:text-green-400" : "text-amber-700 dark:text-amber-400"}>
                          {passed ? "✓ " : "○ "}{gate.replaceAll("_", " ")}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
          <label className="block text-sm font-semibold text-[#050A30] dark:text-white mt-5 mb-1">
            Required audit reason for the next change
          </label>
          <input
            value={reason}
            onChange={event => setReason(event.target.value)}
            maxLength={500}
            placeholder="e.g. Temporarily disable new Square top-ups during provider maintenance"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2.5 text-sm"
            data-testid="wallet-provider-audit-reason"
          />
          {!state.all_provider_gates_passed && (
            <p className="text-sm text-amber-700 dark:text-amber-400 mt-3">
              Wallet funding is locked until every provider has written approval, sandbox verification,
              webhook verification, and live approval. Existing payment operations are not disabled by this lock.
            </p>
          )}
          <button type="button" onClick={refresh} className="mt-4 text-sm font-semibold text-blue-700 dark:text-blue-300">
            Refresh provider status
          </button>
        </>
      )}
    </section>
  );
}
