/** Change one table's cursor while preserving the other table's position. */
export function PageLinks({
  path,
  cursors,
  name,
  next,
  firstLabel,
  nextLabel,
}: {
  path: string;
  cursors: Record<string, string | undefined>;
  name: string;
  next: string | null;
  firstLabel: string;
  nextLabel: string;
}) {
  if (!cursors[name] && !next) return null;

  function href(cursor?: string) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries({ ...cursors, [name]: cursor })) {
      if (value) params.set(key, value);
    }
    return params.size ? `${path}?${params}` : path;
  }

  return (
    <div style={{ display: "flex", gap: "0.75rem", justifyContent: "flex-end", marginTop: "0.75rem" }}>
      {cursors[name] && (
        <a href={href()} className="workspace-button workspace-button--secondary">
          {firstLabel}
        </a>
      )}
      {next && (
        <a href={href(next)} className="workspace-button workspace-button--secondary">
          {nextLabel}
        </a>
      )}
    </div>
  );
}
