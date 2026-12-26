import React, { useMemo, useState } from "react";
import SafeImage from "./SafeImage";
import { resolveImageUrl } from "../lib/media";

/**
 * One consistent picker for crew skills/trades, client service preferences,
 * and profile service selections. Values are stable catalog service IDs.
 */
export default function ServiceCatalogPicker({
  services = [],
  value = [],
  onChange,
  primaryId = null,
  onPrimaryChange,
  allowPrimary = true,
  title = "Choose services",
  description = "Select every service that applies.",
  testId = "service-catalog-picker",
}) {
  const [search, setSearch] = useState("");
  const selectedIds = Array.isArray(value) ? value : [];
  const normalizedSearch = search.trim().toLowerCase();

  const grouped = useMemo(() => {
    const filtered = (services || []).filter((service) => {
      if (!service?.id || service.is_active === false) return false;
      if (!normalizedSearch) return true;
      return [service.name, service.description, service.category, ...(service.aliases || [])]
        .filter(Boolean)
        .some((part) => String(part).toLowerCase().includes(normalizedSearch));
    });
    const groups = new Map();
    for (const service of filtered) {
      const category = service.category || "General Services";
      if (!groups.has(category)) groups.set(category, []);
      groups.get(category).push(service);
    }
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [services, normalizedSearch]);

  const toggle = (serviceId) => {
    const next = selectedIds.includes(serviceId)
      ? selectedIds.filter((id) => id !== serviceId)
      : [...selectedIds, serviceId];
    onChange?.(next);
    if (allowPrimary && onPrimaryChange && (!primaryId || !next.includes(primaryId))) {
      onPrimaryChange(next[0] || null);
    }
  };

  return (
    <section className="space-y-3" data-testid={testId}>
      <div>
        <h3 className="text-sm font-bold text-[#050A30] dark:text-white">{title}</h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{description}</p>
      </div>
      <input
        type="search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="Search services, skills, or trades"
        aria-label="Search service catalog"
        className="w-full border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#0000FF] dark:bg-slate-800 dark:text-white"
        data-testid="service-catalog-search"
      />
      <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
        <span>{selectedIds.length} selected</span>
        {selectedIds.length > 0 && (
          <button type="button" onClick={() => { onChange?.([]); onPrimaryChange?.(null); }}
            className="font-semibold text-[#0000FF] hover:underline">Clear selections</button>
        )}
      </div>
      {grouped.length === 0 ? (
        <p className="rounded-lg bg-slate-50 dark:bg-slate-800 p-4 text-sm text-slate-500">
          No services match that search.
        </p>
      ) : (
        <div className="space-y-4 max-h-[26rem] overflow-y-auto pr-1">
          {grouped.map(([category, items]) => (
            <div key={category}>
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-2">{category}</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {items.map((service) => {
                  const selected = selectedIds.includes(service.id);
                  const primary = primaryId === service.id;
                  return (
                    <div key={service.id}
                      className={`rounded-xl border p-3 transition-colors ${selected ? "border-[#0000FF] bg-blue-50 dark:bg-blue-950/30" : "border-slate-200 dark:border-slate-700"}`}
                      data-testid={`service-option-${service.slug}`}>
                      <button type="button" onClick={() => toggle(service.id)}
                        aria-pressed={selected}
                        className="w-full text-left flex items-start gap-3">
                        <span className="w-10 h-10 rounded-lg bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-700 flex items-center justify-center flex-shrink-0 overflow-hidden">
                          {service.icon_image_url
                            ? <SafeImage src={resolveImageUrl(service.icon_image_url)} alt="" className="w-full h-full object-cover" />
                            : <span className="text-xl" aria-hidden="true">{service.icon || "🛠️"}</span>}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-start justify-between gap-2">
                            <span className="font-semibold text-sm text-[#050A30] dark:text-white">{service.name}</span>
                            <span className={`w-4 h-4 mt-0.5 rounded border flex-shrink-0 flex items-center justify-center ${selected ? "bg-[#0000FF] border-[#0000FF] text-white" : "border-slate-300"}`}>
                              {selected ? "✓" : ""}
                            </span>
                          </span>
                          {service.description && <span className="block text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">{service.description}</span>}
                        </span>
                      </button>
                      {allowPrimary && selected && onPrimaryChange && (
                        <button type="button" onClick={() => onPrimaryChange(service.id)}
                          className={`mt-2 text-xs font-semibold ${primary ? "text-[#0000FF]" : "text-slate-500 hover:text-[#0000FF]"}`}
                          aria-pressed={primary}>
                          {primary ? "✓ Primary service" : "Set as primary"}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
