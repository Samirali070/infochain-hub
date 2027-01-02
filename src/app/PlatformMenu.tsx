"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";

export default function PlatformMenu() {
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  useEffect(() => {
    if (!open) return;
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !menu.current?.contains(event.target)) setOpen(false);
    }
    function closeEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeEscape);
    };
  }, [open]);

  return (
    <div className="bank-platform-menu" ref={menu} onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
      <button className="bank-nav-toggle" type="button" ref={trigger}
        aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(value => !value)}>
        Platform <span className="bank-chevron" aria-hidden="true" />
      </button>
      <div className="bank-menu-panel" id={panelId} hidden={!open}>
        <Link prefetch={false} href="/app" onClick={() => setOpen(false)}>
          <span>Trade</span><small>Explore onchain order flows.</small>
        </Link>
        <Link prefetch={false} href="/app?tab=ai" onClick={() => setOpen(false)}>
          <span>AI Studio</span><small>Research and build strategies.</small>
        </Link>
        <Link prefetch={false} href="/app?tab=paper" onClick={() => setOpen(false)}>
          <span>Paper Trading</span><small>Test using virtual capital.</small>
        </Link>
      </div>
    </div>
  );
}
