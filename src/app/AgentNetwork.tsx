"use client";

import { useEffect, useRef } from "react";

// A conceptual architecture illustration, not a feed of live agent activity.
const agents = [
  { x: 162, y: 174, label: "Research", color: "#b3cbd6", face: ["01110","11011","11111","10101","01110"] },
  { x: 455, y: 128, label: "Monitor", color: "#a7e4dc", face: ["01110","11111","10101","11111","01010"] },
  { x: 478, y: 356, label: "Paper trade", color: "#bbbccf", face: ["11111","10001","10101","10001","11111"] },
] as const;
const center = { x: 315, y: 265 };
const paths = agents.map(a => ({
  a, c1: { x: center.x, y: a.y }, c2: { x: a.x, y: center.y },
}));

function pointOnPath(p: typeof paths[number], t: number) {
  const s = 1 - t;
  return {
    x: s*s*s*center.x + 3*s*s*t*p.c1.x + 3*s*t*t*p.c2.x + t*t*t*p.a.x,
    y: s*s*s*center.y + 3*s*s*t*p.c1.y + 3*s*t*t*p.c2.y + t*t*t*p.a.y,
  };
}

function draw(ctx: CanvasRenderingContext2D, w: number, h: number, time: number) {
  ctx.clearRect(0, 0, w, h);
  const scale = Math.min(w / 640, h / 510);
  ctx.save();
  ctx.translate((w - 640*scale)/2, (h - 510*scale)/2);
  ctx.scale(scale, scale);

  // The field is intentionally subtle, with dots fading towards the edges.
  for (let x = 20; x < 640; x += 20) {
    for (let y = 15; y < 510; y += 20) {
      const d = Math.hypot((x - center.x)/345, (y - center.y)/265);
      ctx.fillStyle = `rgba(138,180,185,${Math.max(0, .32*(1-d))})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const glow = ctx.createRadialGradient(center.x, center.y, 0, center.x, center.y, 240);
  glow.addColorStop(0, "#75b5b51a");
  glow.addColorStop(.55, "#557b8b09");
  glow.addColorStop(1, "#10141500");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 640, 510);

  // Three offset orbital tracks; a visual metaphor for independent agents.
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.ellipse(center.x, center.y, 125+i*57, 78+i*45, -.31+i*.16, 0, Math.PI*2);
    ctx.strokeStyle = i === 0 ? "#8db3b34d" : "#8db3b32a";
    ctx.lineWidth = .75;
    ctx.stroke();
  }
  for (let i = 0; i < 52; i++) {
    const theta = i*Math.PI*2/52;
    const rx = 239, ry = 169;
    const x = center.x + Math.cos(theta)*rx;
    const y = center.y + Math.sin(theta)*ry;
    ctx.fillStyle = i % 4 === 0 ? "#8aadb65c" : "#8aadb61c";
    ctx.fillRect(x, y, i % 4 === 0 ? 2 : 1, i % 4 === 0 ? 2 : 1);
  }

  for (const [i, p] of paths.entries()) {
    ctx.beginPath();
    ctx.moveTo(center.x, center.y);
    ctx.bezierCurveTo(p.c1.x, p.c1.y, p.c2.x, p.c2.y, p.a.x, p.a.y);
    ctx.lineWidth = 1;
    ctx.strokeStyle = "#b0d1d17a";
    ctx.stroke();
    // Traveling packets are decorative only. They are not order or status indicators.
    const phase = ((time / (4.4+i*.4)) + i*.27)%1;
    for (let j = 0; j < 5; j++) {
      const t = (phase - j*.025 + 1)%1;
      const pos = pointOnPath(p, t);
      ctx.beginPath();
      ctx.arc(pos.x,pos.y,j===0?2.9:1.6,0,Math.PI*2);
      ctx.fillStyle = j===0 ? p.a.color : `rgba(145,215,208,${.42-j*.07})`;
      if (j === 0) {
        ctx.shadowBlur = 9;
        ctx.shadowColor = p.a.color;
      }
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }
  ctx.beginPath();
  ctx.arc(center.x, center.y, 47, 0, Math.PI*2);
  ctx.strokeStyle = "#91c5c24d";
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(center.x, center.y, 38, 0, Math.PI*2);
  ctx.fillStyle = "#1b292b";
  ctx.fill();
  ctx.font = "600 21px monospace";
  ctx.fillStyle = "#d6ece9";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("IC", center.x, center.y);
  ctx.font = `${Math.max(11, 9/scale)}px monospace`;
  ctx.fillStyle = "#91a4a8";
  ctx.fillText("INFOCHAIN", center.x, center.y+66);

  for (const [i, a] of agents.entries()) {
    const r = 30;
    const pulse = ((time / (4.4+i*.4)) + i*.27)%1;
    ctx.beginPath();
    ctx.arc(a.x,a.y,r+7+11*pulse,0,Math.PI*2);
    ctx.strokeStyle = `rgba(159,216,207,${.16*(1-pulse)})`;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(a.x,a.y,r+6,0,Math.PI*2);
    ctx.strokeStyle = "#9db4b430";
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(a.x,a.y,r,0,Math.PI*2);
    ctx.fillStyle = "#202a2d";
    ctx.fill();
    // Original pixel glyph: each role gets its own recognizable expression.
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col < 5; col++) {
        if (a.face[row][col] === "1") {
          ctx.fillStyle = a.color;
          ctx.fillRect(a.x-13+col*5.5,a.y-13+row*5.5,4,4);
        }
      }
    }
    ctx.font = `${Math.max(14, 11/scale)}px monospace`;
    ctx.fillStyle = "#bdc8c9";
    ctx.fillText(a.label, a.x, a.y+48);
  }
  ctx.restore();
}

export default function AgentNetwork() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let visible = true;
    let width = 0, height = 0;
    let pixelRatio = 1;
    let elapsed = 0, last = 0;

    function paint() {
      if (!ctx || !width || !height) return;
      ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      draw(ctx, width, height, elapsed);
    }
    function stop() {
      cancelAnimationFrame(frame);
      frame = 0;
      last = 0;
    }
    function tick(now: number) {
      if (last) elapsed += Math.min(now - last, 100)/1000;
      last = now;
      paint();
      frame = requestAnimationFrame(tick);
    }
    function sync() {
      stop();
      paint();
      if (visible && !document.hidden && !reduceMotion.matches) frame = requestAnimationFrame(tick);
    }
    function resize() {
      if (!canvas) return;
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * pixelRatio);
      canvas.height = Math.round(height * pixelRatio);
      paint();
    }
    const size = new ResizeObserver(resize);
    size.observe(canvas);
    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    intersection.observe(canvas);
    document.addEventListener("visibilitychange", sync);
    reduceMotion.addEventListener("change", sync);
    resize();
    sync();
    return () => {
      stop();
      size.disconnect();
      intersection.disconnect();
      document.removeEventListener("visibilitychange", sync);
      reduceMotion.removeEventListener("change", sync);
    };
  }, []);

  return <canvas ref={ref} className="ic-agent-canvas" aria-hidden="true"/>;
}
