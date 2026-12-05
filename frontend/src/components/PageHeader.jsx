export default function PageHeader({
  eyebrow,
  title,
  description,
  badges,
  actions,
}) {
  return (
    <div className="panel px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
      <div className="min-w-0 space-y-1">
        {eyebrow && (
          <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#60A5FA]">
            {eyebrow}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-lg font-semibold tracking-tight text-[#F8FAFC]">{title}</h1>
          {badges}
        </div>
        {description && (
          <p className="text-xs text-[#94A3B8] max-w-3xl leading-relaxed">{description}</p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>
      )}
    </div>
  );
}
