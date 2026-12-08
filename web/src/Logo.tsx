/** The SolVol mark: a seismograph trace in ink, ending in an accent dot. */
export function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <path d="M2 17h6l3-9 4 16 4-12 2 5h5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx="28.5" cy="17" r="2.6" fill="var(--accent)" />
    </svg>
  );
}
