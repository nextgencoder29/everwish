/** Neutral loading placeholder for streamed auth content (to be replaced by designed skeletons). */
export function LoadingBlock({ label = "Loading…" }: { label?: string }) {
  return (
    <p role="status" className="text-center text-sm text-mist">
      {label}
    </p>
  );
}
