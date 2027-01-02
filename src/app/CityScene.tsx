"use client";

import { useEffect, useRef, useState } from "react";

/** Original artwork with decorative camera motion; not a live city feed. */
export default function CityScene() {
  const sceneRef = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(true);
  const [pageVisible, setPageVisible] = useState(true);
  const [secondReady, setSecondReady] = useState(false);
  const secondRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const scene = sceneRef.current;
    const intersection = new IntersectionObserver(
      ([entry]) => setVisible(entry.isIntersecting),
      { threshold: 0.02 }
    );
    if (scene) intersection.observe(scene);
    const onVisibility = () => setPageVisible(!document.hidden);
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    // Cached assets can finish before hydration, so handle both that and load.
    if (secondRef.current?.complete && secondRef.current.naturalWidth > 0) setSecondReady(true);
    return () => {
      intersection.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <div
      ref={sceneRef}
      className="bank-scene"
      data-paused={paused || !visible || !pageVisible}
      data-second-ready={secondReady}
    >
      <div className="bank-scene-images" aria-hidden="true">
        {/* Local decorative image assets; the hero does not need an external service. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="bank-shot bank-shot-one" src="/edition/skyline-terrace.webp" alt="" fetchPriority="high" decoding="async" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img ref={secondRef} className="bank-shot bank-shot-two" src="/edition/skyline-towers.webp" alt="" fetchPriority="low" decoding="async" onLoad={() => setSecondReady(true)} />
      </div>
      <button
        type="button"
        className="bank-scene-control"
        onClick={() => setPaused(value => !value)}
        aria-label={paused ? "Resume skyline animation" : "Pause skyline animation"}
      >
        <span className={paused ? "bank-resume-icon" : "bank-pause-icon"} aria-hidden="true" />
        {paused ? "Resume motion" : "Pause motion"}
      </button>
    </div>
  );
}
