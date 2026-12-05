export default function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-6">
      {Icon && (
        <div className="w-12 h-12 rounded-xl bg-[#151F30] border border-[#1E293B] flex items-center justify-center text-[#94A3B8] mb-4">
          <Icon className="w-5 h-5" />
        </div>
      )}
      <h3 className="text-sm font-semibold text-[#F8FAFC]">{title}</h3>
      {description && <p className="mt-1.5 text-xs text-[#94A3B8] max-w-md leading-relaxed">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
