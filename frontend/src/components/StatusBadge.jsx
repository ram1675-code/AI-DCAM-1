const STATUS_STYLES = {
  online: 'bg-[#10B981]/10 text-[#10B981] border-[#10B981]/30',
  running: 'bg-[#2563EB]/15 text-[#60A5FA] border-[#2563EB]/40',
  connected: 'bg-[#10B981]/10 text-[#10B981] border-[#10B981]/30',
  reconnecting: 'bg-[#F59E0B]/10 text-[#F59E0B] border-[#F59E0B]/30',
  idle: 'bg-[#151F30] text-[#94A3B8] border-[#1E293B]',
  offline: 'bg-[#151F30] text-[#94A3B8] border-[#1E293B]',
  disabled: 'bg-[#090E19] text-[#94A3B8]/70 border-[#1E293B]',
  disconnected: 'bg-[#151F30] text-[#94A3B8] border-[#1E293B]',
  connecting: 'bg-[#F59E0B]/10 text-[#F59E0B] border-[#F59E0B]/30',
  error: 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/40',

  // Review statuses
  pending_review: 'bg-[#F59E0B]/10 text-[#F59E0B] border-[#F59E0B]/30',
  confirmed: 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/40',
  false_positive: 'bg-[#151F30] text-[#94A3B8] border-[#1E293B]',
  reviewed: 'bg-[#10B981]/10 text-[#10B981] border-[#10B981]/30',

  // Categories
  vehicle_collision: 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/30',
  restricted_area: 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/30',
  unusual_movement: 'bg-orange-500/15 text-orange-300 border-orange-500/30',
  suspicious_activity: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
  unusual_object_movement: 'bg-[#2563EB]/15 text-[#60A5FA] border-[#2563EB]/30',

  // Severity levels
  Minor: 'bg-[#60A5FA]/15 text-[#60A5FA] border-[#60A5FA]/30',
  Moderate: 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/30',
  Major: 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/40',
  Severe: 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/40',
  Uncertain: 'bg-[#151F30] text-[#94A3B8] border-[#1E293B]',

  // DCAM TRACE statuses
  active: 'bg-[#2563EB]/15 text-[#60A5FA] border-[#2563EB]/30',
  awaiting_review: 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/30',
  closed: 'bg-[#151F30] text-[#94A3B8] border-[#1E293B]',
  archived: 'bg-[#090E19] text-[#94A3B8] border-[#1E293B]',
  relevant_evidence: 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/30',
  verified: 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/30',
  unverified: 'bg-[#F59E0B]/10 text-[#F59E0B] border-[#F59E0B]/30',
  rejected: 'bg-[#151F30] text-[#94A3B8] border-[#1E293B]',
  inconclusive: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
  demo: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',

  live: 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/30',
};

const LABELS = {
  online: 'Online',
  running: 'Running',
  connected: 'Connected',
  reconnecting: 'Reconnecting',
  idle: 'Idle',
  offline: 'Offline',
  disabled: 'Disabled',
  disconnected: 'Disconnected',
  connecting: 'Connecting',
  error: 'Error',
  pending_review: 'Pending Review',
  confirmed: 'Confirmed',
  false_positive: 'False Positive',
  reviewed: 'Reviewed',
  vehicle_collision: 'Possible Vehicle Collision',
  restricted_area: 'Restricted Area Entry',
  unusual_movement: 'Unusual Movement',
  suspicious_activity: 'Suspicious Activity',
  unusual_object_movement: 'Unusual Object Movement',
  Severe: 'Major',
  Major: 'Major',
  active: 'Active',
  awaiting_review: 'Under Review',
  closed: 'Closed',
  archived: 'Archived',
  relevant_evidence: 'Relevant Evidence',
  verified: 'Verified',
  unverified: 'Unverified',
  rejected: 'Rejected Candidate',
  inconclusive: 'Inconclusive',
  demo: 'DEMO DATA',
  live: 'Live System',
};

export default function StatusBadge({ status, label, pulse = false, className = '' }) {
  const style = STATUS_STYLES[status] || 'bg-[#151F30] text-[#94A3B8] border-[#1E293B]';
  const text = label || LABELS[status] || status;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium border whitespace-nowrap ${style} ${className}`}
    >
      {pulse && (
        <span className="h-1.5 w-1.5 rounded-full bg-current animate-pulse" aria-hidden="true" />
      )}
      {text}
    </span>
  );
}
