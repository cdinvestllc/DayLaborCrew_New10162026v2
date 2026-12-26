import React from "react";
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend } from "recharts";
const PIE_COLORS = ["#0000FF", "#7EC8E3", "#10B981", "#F59E0B", "#EF4444"];

export default function AdminOverviewCharts({ pieData, analytics, onUserSelect }) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="card p-6">
        <h3 className="font-bold text-[#050A30] dark:text-white mb-4" style={{ fontFamily: "Manrope, sans-serif" }}>User Distribution</h3>
        <ResponsiveContainer width="100%" height={220}>
          <PieChart>
            <Pie data={pieData.filter(d => d.value > 0)} cx="50%" cy="50%" outerRadius={75} dataKey="value" label={({ name, value }) => `${name}: ${value}`} labelLine={false}>
              {pieData.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
            </Pie>
            <Tooltip /><Legend />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <div className="card p-6">
        <h3 className="font-bold text-[#050A30] dark:text-white mb-4" style={{ fontFamily: "Manrope, sans-serif" }}>Recent Users</h3>
        <div className="space-y-2 max-h-56 overflow-y-auto">
          {analytics?.recent_users?.map(u => (
            <button key={u.id} onClick={() => onUserSelect(u.id)} className="flex items-center gap-3 p-2 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 w-full text-left">
              <div className="w-8 h-8 bg-[#0000FF] rounded-full flex items-center justify-center text-white text-xs font-bold flex-shrink-0">{u.name?.[0]?.toUpperCase()}</div>
              <div className="flex-1 min-w-0"><p className="text-sm font-semibold text-[#050A30] dark:text-white truncate">{u.name}</p><p className="text-xs text-slate-500 capitalize">{u.role}</p></div>
              <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${u.subscription_status === "trial" ? "bg-blue-100 text-blue-700" : u.subscription_status === "active" ? "bg-green-100 text-green-700" : "bg-red-100 text-red-600"}`}>{u.subscription_status}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
