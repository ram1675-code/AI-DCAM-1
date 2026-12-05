export function SkeletonCards({ count = 4, cols = 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4' }) {
  return (
    <div className={`grid ${cols} gap-4 animate-pulse`}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="panel p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="h-3 w-24 rounded bg-[#151F30]" />
            <div className="h-8 w-8 rounded-lg bg-[#151F30]" />
          </div>
          <div className="h-7 w-16 rounded bg-[#151F30]" />
          <div className="h-2.5 w-32 rounded bg-[#151F30]" />
        </div>
      ))}
    </div>
  );
}

export function SkeletonTable({ rows = 5 }) {
  return (
    <div className="panel p-5 space-y-3 animate-pulse">
      <div className="h-4 w-48 rounded bg-[#151F30]" />
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-10 rounded-lg bg-[#151F30]/80 border border-[#1E293B]" />
      ))}
    </div>
  );
}

export default function LoadingSkeleton() {
  return (
    <div className="space-y-6">
      <SkeletonCards count={4} />
      <SkeletonTable rows={4} />
    </div>
  );
}
