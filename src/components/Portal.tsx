"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

/** Renders overlays on <body>, clear of any animated parent. */
export default function Portal({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return ready ? createPortal(children, document.body) : null;
}
