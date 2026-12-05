export default function StatCard({ title, value, subtitle, icon: Icon, accent = 'blue', badge }) {
  const accentMap = {
    blue: 'text-[#60A5FA] bg-[#2563EB]/10 border-[#2563EB]/25',
    emerald: 'text-[#10B981] bg-[#10B981]/10 border-[#10B981]/25',
    amber: 'text-[#F59E0B] bg-[#F59E0B]/10 border-[#F59E0B]/25',
    red: 'text-[#EF4444] bg-[#EF4444]/10 border-[#EF4444]/25',
  };

  return (
    <div className="panel p-4 sm:p-5 flex flex-col justify-between gap-3.5 hover:border-slate-600/80 transition-colors">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-medium uppercase tracking-wider text-[#94A3B8] truncate">
            {title}
          </p>
          <p className="mt-1.5 text-2xl sm:text-3xl font-semibold tracking-tight text-[#F8FAFC] font-mono">
            {value}
          </p>
        </div>
        {Icon && (
          <div className={`p-2.5 rounded-lg border shrink-0 ${accentMap[accent] || accentMap.blue}`}>
            <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 text-[11px] text-[#94A3B8] border-t border-[#1E293B]/60 pt-2.5">
        <span className="truncate">{subtitle}</span>
        {badge}
      </div>
    </div>
  );
}
