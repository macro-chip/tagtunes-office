"use client";

import { useEffect, useState } from "react";

// Which of these song URIs Spotify marks explicit. Looks each URI up once.
export function useExplicit(uris: string[]): Set<string> {
  const [flags, setFlags] = useState<Record<string, boolean>>({});
  const key = [...new Set(uris)].sort().join(",");

  useEffect(() => {
    const need = key.split(",").filter((u) => u && !(u in flags));
    if (need.length === 0) return;
    let live = true;
    fetch(`/api/flags?uris=${encodeURIComponent(need.join(","))}`)
      .then((r) => (r.ok ? r.json() : {}))
      .then((d) => live && setFlags((f) => ({ ...f, ...d, ...Object.fromEntries(need.filter((u) => !(u in d)).map((u) => [u, false])) })))
      .catch(() => {});
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return new Set(Object.keys(flags).filter((u) => flags[u]));
}
