"use client";

import { useEffect } from "react";

// A bottom sheet on phones, a centred panel on wider screens. Esc or a tap outside closes it.
export default function Sheet({ label, onClose, children }: { label: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/55 md:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90dvh] w-full flex-col gap-3.5 overflow-y-auto rounded-t-[28px] border-t border-white/10 bg-surface px-4 pb-8 pt-2.5 md:max-w-md md:rounded-3xl md:border md:p-6"
      >
        <div className="mx-auto h-1 w-9 rounded-full bg-line md:hidden" aria-hidden="true" />
        {children}
      </div>
    </div>
  );
}
