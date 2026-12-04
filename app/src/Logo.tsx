// Upstream mark (U1 "River U"): a U whose right arm turns into an arrow pointing up, against the current.
export default function Logo({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" style={{ flex: 'none', display: 'block' }}>
      <defs><linearGradient id="upstream-g" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor="#2f80ed" /><stop offset="1" stopColor="#7cc0ff" /></linearGradient></defs>
      <rect width="48" height="48" rx="12" fill="url(#upstream-g)" />
      <path d="M15 14 V26 a9 9 0 0 0 18 0 V15" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
      <path d="M27.5 19.5 L33 13.5 L38.5 19.5" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
