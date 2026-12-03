import { useEffect, useState } from "react";
import type { HealthResponse } from "@devlens/shared";

export function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then(setHealth)
      .catch(() => setError(true));
  }, []);

  return (
    <main style={{ fontFamily: "system-ui", padding: 32 }}>
      <h1>DevLens</h1>
      <p>API: {error ? "unreachable" : health ? health.status : "checking…"}</p>
      {health && <p>Database: {health.checks.database}</p>}
    </main>
  );
}
