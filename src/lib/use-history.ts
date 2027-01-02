"use client";

import { useEffect, useState } from "react";
import type { History } from "@/lib/lab";

/** Past seasons, and this season so far when it can be loaded. */
export function useHistory() {
  const [history, setHistory] = useState<History | null>(null);
  /** undefined while loading, null when there is none. */
  const [current, setCurrent] = useState<History | null | undefined>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    const load = async (url: string): Promise<History | null> => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    };
    load("/data/history.json").then((h) => live && setHistory(h), () => live && setFailed(true));
    load("/api/season").then((h) => live && setCurrent(h), () => live && setCurrent(null));
    return () => {
      live = false;
    };
  }, []);

  return { history, current, failed };
}
