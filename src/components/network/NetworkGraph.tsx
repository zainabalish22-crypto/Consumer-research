"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ForceLayout } from "@/lib/network/layout";
import { colourOf, graphSvg, radii, SIZE_BY, sizeValues, type SizeBy } from "@/lib/network/exporter";
import { getPositions, setPositions, type NetworkDataset, type NetworkResult } from "@/lib/network/session";

const field = "min-h-11 rounded-md border border-line-2 bg-void px-3 text-[15px] text-photon focus:border-ice focus:outline-none";
const LABEL_OPTIONS = [0, 10, 30, 100] as const;

export function downloadBlob(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/** Draws an SVG string onto a canvas and returns it as a PNG. */
export async function svgToPng(svg: string, width: number, height: number, scale = 2): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const img = new Image();
    img.decoding = "async";
    await new Promise<void>((ok, fail) => {
      img.onload = () => ok();
      img.onerror = () => fail(new Error("image"));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext("2d")!;
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, width, height);
    return await new Promise<Blob>((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error("png"))), "image/png"));
  } finally {
    URL.revokeObjectURL(url);
  }
}

export type GraphView = { sizeBy: SizeBy; labels: number; community: number; minDegree: number; /** Only the N largest nodes by the size measure; 0 = all. */ top: number };
export const DEFAULT_VIEW: GraphView = { sizeBy: "degree", labels: 10, community: 0, minDegree: 0, top: 0 };
const TOP_OPTIONS = [0, 25, 50, 100, 250, 500];

/** Which nodes the current filters show. community 0 = all; 9 = all smaller communities. */
export function visibility(res: NetworkResult, v: GraphView) {
  const c = res.communities.of;
  let top: Set<number> | null = null;
  if (v.top > 0) {
    const val = sizeValues(res, v.sizeBy);
    top = new Set([...val.keys()].sort((a, b) => val[b] - val[a]).slice(0, v.top));
  }
  return (i: number) => (v.community === 0 || (v.community === 9 ? c[i] > 8 : c[i] === v.community)) && res.measures[i].degree >= v.minDegree && (!top || top.has(i));
}

/**
 * The interactive network: drag the background to move, scroll or the buttons to zoom, drag a
 * node to move it, point at a node to see its figures, click it to show its ties. Colour is the
 * community; size is the measure the researcher chooses. The layout settles on screen.
 */
export function NetworkGraph({ data, res, view, setView, fileSlug }: { data: NetworkDataset; res: NetworkResult; view: GraphView; setView: (v: GraphView) => void; fileSlug: string }) {
  const t = useTranslations("tools.netResults");
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const layout = useRef<{ x: Float64Array; y: Float64Array } | null>(null);
  const cam = useRef({ k: 1, tx: 0, ty: 0, auto: true });
  const [progress, setProgress] = useState(1);
  const [hover, setHover] = useState<{ i: number; x: number; y: number } | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [size, setSize] = useState({ w: 800, h: 560 });
  const [busy, setBusy] = useState(false);
  const draw = useRef<() => void>(() => {});
  const [find, setFind] = useState("");
  const [findMiss, setFindMiss] = useState(false);
  const cname = (c: number) => data.names?.[c]?.trim() || t("communityN", { n: c });

  const n = res.graph.nodes.length;
  const rad = useMemo(() => radii(res, view.sizeBy, 2.5, 14), [res, view.sizeBy]);
  const values = useMemo(() => sizeValues(res, view.sizeBy), [res, view.sizeBy]);
  const show = useMemo(() => visibility(res, view), [res, view]);
  const edgeIdx = useMemo(() => res.graph.edges.map((e) => [res.adj.index.get(e.source)!, res.adj.index.get(e.target)!] as const), [res]);
  const labelled = useMemo(() => {
    const order = [...Array(n).keys()].filter(show).sort((a, b) => values[b] - values[a]);
    return new Set(order.slice(0, view.labels));
  }, [n, show, values, view.labels]);
  const neighbours = useMemo(() => (selected === null ? null : new Set([selected, ...res.adj.und[selected]])), [selected, res]);

  // Canvas size follows its box.
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: Math.max(380, Math.min(640, Math.round(el.clientWidth * 0.7))) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fit = useCallback(() => {
    const p = layout.current;
    if (!p) return;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < n; i++) {
      if (!show(i)) continue;
      minX = Math.min(minX, p.x[i]);
      maxX = Math.max(maxX, p.x[i]);
      minY = Math.min(minY, p.y[i]);
      maxY = Math.max(maxY, p.y[i]);
    }
    if (!Number.isFinite(minX)) return;
    const pad = 30;
    const k = Math.min((size.w - 2 * pad) / Math.max(1, maxX - minX), (size.h - 2 * pad) / Math.max(1, maxY - minY));
    cam.current.k = k;
    cam.current.tx = size.w / 2 - ((minX + maxX) / 2) * k;
    cam.current.ty = size.h / 2 - ((minY + maxY) / 2) * k;
  }, [n, show, size]);

  draw.current = () => {
    const cv = canvas.current;
    const p = layout.current;
    if (!cv || !p) return;
    const dpr = window.devicePixelRatio || 1;
    if (cv.width !== size.w * dpr || cv.height !== size.h * dpr) {
      cv.width = size.w * dpr;
      cv.height = size.h * dpr;
    }
    const ctx = cv.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#0e0f11";
    ctx.fillRect(0, 0, size.w, size.h);
    const { k, tx, ty } = cam.current;
    const sx = (i: number) => p.x[i] * k + tx;
    const sy = (i: number) => p.y[i] * k + ty;
    // Ties.
    const many = edgeIdx.length > 20000;
    ctx.lineWidth = many ? 0.4 : 0.8;
    ctx.strokeStyle = neighbours ? "rgba(160,166,176,0.08)" : `rgba(160,166,176,${many ? 0.12 : 0.28})`;
    ctx.beginPath();
    for (const [a, b] of edgeIdx) {
      if (a === b || !show(a) || !show(b)) continue;
      if (neighbours && (a === selected || b === selected)) continue;
      ctx.moveTo(sx(a), sy(a));
      ctx.lineTo(sx(b), sy(b));
    }
    ctx.stroke();
    if (neighbours) {
      ctx.strokeStyle = "rgba(207,232,242,0.85)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (const [a, b] of edgeIdx) {
        if (a === b || (a !== selected && b !== selected) || !show(a) || !show(b)) continue;
        ctx.moveTo(sx(a), sy(a));
        ctx.lineTo(sx(b), sy(b));
      }
      ctx.stroke();
    }
    // Nodes, small first so large ones stay on top.
    const scale = Math.min(2.2, Math.max(0.6, Math.sqrt(k / 2)));
    const order = [...Array(n).keys()].filter(show).sort((a, b) => rad[a] - rad[b]);
    for (const i of order) {
      const dim = neighbours && !neighbours.has(i);
      ctx.globalAlpha = dim ? 0.18 : 1;
      ctx.fillStyle = colourOf(res.communities.of[i], true);
      ctx.beginPath();
      ctx.arc(sx(i), sy(i), rad[i] * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = i === selected ? "#ffffff" : "#0e0f11";
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // Labels.
    ctx.font = "12px system-ui, 'Segoe UI', 'Noto Sans Arabic', sans-serif";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    for (const i of order) {
      if (!(labelled.has(i) || i === selected || (neighbours?.has(i) && neighbours.size <= 40))) continue;
      if (neighbours && !neighbours.has(i)) continue;
      const x = sx(i) + rad[i] * scale + 4;
      const y = sy(i);
      ctx.lineWidth = 3;
      ctx.strokeStyle = "rgba(14,15,17,0.9)";
      ctx.strokeText(res.graph.nodes[i].label, x, y);
      ctx.fillStyle = "#eef1f4";
      ctx.fillText(res.graph.nodes[i].label, x, y);
    }
  };

  // Lay out (or reuse the earlier layout), drawing as it settles.
  useEffect(() => {
    const saved = getPositions(data);
    if (saved) {
      layout.current = { x: saved.x, y: saved.y };
      setProgress(1);
      fit();
      draw.current();
      return;
    }
    const f = new ForceLayout(res.adj);
    layout.current = { x: f.x, y: f.y };
    let raf = 0;
    const tick = () => {
      const start = performance.now();
      while (!f.done && performance.now() - start < 14) f.run(1);
      setProgress(f.progress);
      if (cam.current.auto) fit();
      draw.current();
      if (f.done) setPositions(data, f.x, f.y);
      else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [res, data]);

  useEffect(() => {
    if (cam.current.auto) fit();
    draw.current();
  }, [size, view, selected, fit, rad, labelled]);

  // Pointer: pan, drag a node, hover, select.
  const drag = useRef<{ mode: "pan" | "node"; i: number; x: number; y: number; moved: boolean } | null>(null);
  const nodeAt = (mx: number, my: number) => {
    const p = layout.current;
    if (!p) return -1;
    const { k, tx, ty } = cam.current;
    const scale = Math.min(2.2, Math.max(0.6, Math.sqrt(k / 2)));
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < n; i++) {
      if (!show(i)) continue;
      const dx = p.x[i] * k + tx - mx;
      const dy = p.y[i] * k + ty - my;
      const d = dx * dx + dy * dy;
      const r = Math.max(rad[i] * scale, 6) + 2;
      if (d <= r * r && d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  };
  const local = (e: React.PointerEvent | React.WheelEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const zoomAt = (factor: number, x: number, y: number) => {
    const c = cam.current;
    c.auto = false;
    c.tx = x - (x - c.tx) * factor;
    c.ty = y - (y - c.ty) * factor;
    c.k *= factor;
    draw.current();
  };

  // Wheel zoom without scrolling the page.
  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = cv.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    };
    cv.addEventListener("wheel", onWheel, { passive: false });
    return () => cv.removeEventListener("wheel", onWheel);
  }, []);

  const fileBase = `${fileSlug}-network`;
  const legend = { title: t("legendTitle"), other: t("otherCommunities"), community: cname };
  async function download(kind: "png" | "svg") {
    const p = layout.current;
    if (!p) return;
    setBusy(true);
    try {
      const svg = graphSvg(res, { x: p.x, y: p.y, sizeBy: view.sizeBy, labels: view.labels, visible: show }, 1600, 1200, legend);
      if (kind === "svg") downloadBlob(`${fileBase}.svg`, new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
      else downloadBlob(`${fileBase}.png`, await svgToPng(svg, 1600, 1200));
    } finally {
      setBusy(false);
    }
  }

  const hoverNode = hover ? res.graph.nodes[hover.i] : null;
  const count = res.communities.sizes.length;
  const m = hover ? res.measures[hover.i] : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1.5 text-[13px] font-medium text-mist">
          <span>{t("sizeBy")}</span>
          <select value={view.sizeBy} onChange={(e) => setView({ ...view, sizeBy: e.target.value as SizeBy })} className={field}>
            {SIZE_BY.filter((s) => s !== "closeness" || !res.summary.estimated).map((s) => (
              <option key={s} value={s}>
                {t(`measure.${s}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-[13px] font-medium text-mist">
          <span>{t("labels")}</span>
          <select value={view.labels} onChange={(e) => setView({ ...view, labels: Number(e.target.value) })} className={field}>
            {LABEL_OPTIONS.map((l) => (
              <option key={l} value={l}>
                {l === 0 ? t("labelsNone") : t("labelsTop", { n: l })}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-[13px] font-medium text-mist">
          <span>{t("showCommunity")}</span>
          <select
            value={view.community}
            onChange={(e) => {
              cam.current.auto = true;
              setSelected(null);
              setView({ ...view, community: Number(e.target.value) });
            }}
            className={field}
          >
            <option value={0}>{t("allCommunities")}</option>
            {Array.from({ length: Math.min(8, count) }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                {cname(i + 1)}
              </option>
            ))}
            {count > 8 && <option value={9}>{t("otherCommunities")}</option>}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-[13px] font-medium text-mist">
          <span>{t("topN")}</span>
          <select
            value={view.top}
            onChange={(e) => {
              cam.current.auto = true;
              setView({ ...view, top: Number(e.target.value) });
            }}
            className={field}
          >
            {TOP_OPTIONS.filter((o) => o < n).map((o) => (
              <option key={o} value={o}>
                {o === 0 ? t("topAll") : t("topOption", { n: o })}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-[13px] font-medium text-mist">
          <span>{t("minDegree")}</span>
          <input
            type="number"
            min={0}
            value={view.minDegree}
            onChange={(e) => {
              cam.current.auto = true;
              setView({ ...view, minDegree: Math.max(0, Number(e.target.value) || 0) });
            }}
            className={`${field} w-28`}
            dir="ltr"
          />
        </label>
      </div>

      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const q = find.trim().replace(/^[@#]/, "").toLowerCase();
          if (!q) return;
          const nodes = res.graph.nodes;
          let i = nodes.findIndex((v) => v.label.replace(/^[@#]/, "").toLowerCase() === q);
          if (i < 0) i = nodes.findIndex((v) => v.label.toLowerCase().includes(q));
          if (i < 0) return setFindMiss(true);
          setFindMiss(false);
          if (!show(i)) setView({ ...view, community: 0, minDegree: 0, top: 0 });
          setSelected(i);
          const p = layout.current;
          if (p) {
            cam.current.auto = false;
            cam.current.k = Math.max(cam.current.k, 1.5);
            cam.current.tx = size.w / 2 - p.x[i] * cam.current.k;
            cam.current.ty = size.h / 2 - p.y[i] * cam.current.k;
            draw.current();
          }
        }}
      >
        <label className="flex min-w-56 flex-1 flex-col gap-1.5 text-[13px] font-medium text-mist sm:max-w-sm">
          <span>{t("findNode")}</span>
          <input value={find} onChange={(e) => (setFind(e.target.value), setFindMiss(false))} list="net-nodes" className={field} dir="auto" placeholder={t("findPlaceholder")} />
        </label>
        <datalist id="net-nodes">
          {res.graph.nodes.slice(0, 5000).map((v) => (
            <option key={v.id} value={v.label} />
          ))}
        </datalist>
        <button type="submit" className="min-h-11 rounded-md border border-line-3 px-4 text-sm font-semibold hover:border-photon">
          {t("findButton")}
        </button>
        {selected !== null && (
          <button type="button" onClick={() => setSelected(null)} className="min-h-11 rounded-md px-3 text-sm text-mist hover:text-photon">
            {t("clearSelection")}
          </button>
        )}
        <span role="status" className="text-sm text-warn">
          {findMiss ? t("findNone") : ""}
        </span>
      </form>
      {selected !== null && (
        <p className="text-sm text-mist" role="status">
          <bdi className="font-semibold text-photon">{res.graph.nodes[selected].label}</bdi> · {cname(res.communities.of[selected])} · {t("measure.degree")} {res.measures[selected].degree} · {t("selectedTies", { n: res.adj.und[selected].length })}
        </p>
      )}

      <div ref={wrap} className="relative overflow-hidden rounded-md border border-line-2">
        <canvas
          ref={canvas}
          role="img"
          aria-label={t("graphAlt", { nodes: n, ties: res.graph.edges.length, communities: count })}
          style={{ width: size.w, height: size.h, touchAction: "none", cursor: hover ? "pointer" : "grab" }}
          onPointerDown={(e) => {
            const { x, y } = local(e);
            const i = nodeAt(x, y);
            (e.target as HTMLElement).setPointerCapture(e.pointerId);
            drag.current = { mode: i >= 0 ? "node" : "pan", i, x, y, moved: false };
          }}
          onPointerMove={(e) => {
            const { x, y } = local(e);
            const d = drag.current;
            if (d) {
              const dx = x - d.x;
              const dy = y - d.y;
              if (Math.abs(dx) + Math.abs(dy) > 2) d.moved = true;
              if (d.mode === "pan") {
                cam.current.tx += dx;
                cam.current.ty += dy;
              } else if (layout.current) {
                layout.current.x[d.i] += dx / cam.current.k;
                layout.current.y[d.i] += dy / cam.current.k;
              }
              cam.current.auto = false;
              d.x = x;
              d.y = y;
              draw.current();
              return;
            }
            const i = nodeAt(x, y);
            setHover(i >= 0 ? { i, x, y } : null);
          }}
          onPointerUp={(e) => {
            const d = drag.current;
            drag.current = null;
            if (d && !d.moved) {
              const { x, y } = local(e);
              const i = nodeAt(x, y);
              setSelected(i >= 0 && i !== selected ? i : null);
            }
          }}
          onPointerLeave={() => setHover(null)}
        />
        {progress < 1 && (
          <div className="pointer-events-none absolute start-3 top-3 rounded bg-void/80 px-3 py-1.5 text-xs text-mist" role="status">
            {t("settling", { p: Math.round(progress * 100) })}
          </div>
        )}
        <div className="absolute end-3 top-3 flex flex-col gap-1">
          {[
            ["+", t("zoomIn"), () => zoomAt(1.3, size.w / 2, size.h / 2)],
            ["−", t("zoomOut"), () => zoomAt(1 / 1.3, size.w / 2, size.h / 2)],
            ["⤢", t("fit"), () => {
              cam.current.auto = true;
              fit();
              draw.current();
            }],
          ].map(([s, label, fn]) => (
            <button key={label as string} type="button" aria-label={label as string} title={label as string} onClick={fn as () => void} className="flex h-9 w-9 items-center justify-center rounded-md border border-line-3 bg-void/90 text-lg hover:border-photon">
              {s as string}
            </button>
          ))}
        </div>
        {hoverNode && m && hover && (
          <div className="pointer-events-none absolute z-10 max-w-64 rounded-md border border-line-3 bg-void/95 px-3 py-2 text-xs shadow-lg" style={{ left: Math.min(hover.x + 14, size.w - 260), top: Math.min(hover.y + 14, size.h - 120) }}>
            <p className="mb-1 text-sm font-semibold" dir="auto">
              {hoverNode.label}
            </p>
            <p className="text-mist">{cname(res.communities.of[hover.i])}</p>
            <p className="text-mist" dir="ltr">
              {t("measure.degree")}: {m.degree} · {t("measure.betweenness")}: {m.betweenness.toFixed(4)}
            </p>
            <p className="text-mist" dir="ltr">
              {m.closeness !== null && `${t("measure.closeness")}: ${m.closeness.toFixed(4)} · `}
              {t("measure.pagerank")}: {m.pagerank.toFixed(4)}
            </p>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-mist" aria-label={t("legendTitle")}>
          {Array.from({ length: Math.min(8, count) }, (_, i) => (
            <li key={i} className="flex items-center gap-1.5">
              <span className="inline-block h-3 w-3 rounded-full" style={{ background: colourOf(i + 1, true) }} aria-hidden="true" />
              {cname(i + 1)}
            </li>
          ))}
          {count > 8 && (
            <li className="flex items-center gap-1.5">
              <span className="inline-block h-3 w-3 rounded-full" style={{ background: colourOf(9, true) }} aria-hidden="true" />
              {t("otherCommunities")}
            </li>
          )}
        </ul>
        <div className="flex gap-2">
          <button type="button" disabled={busy || progress < 1} onClick={() => download("png")} className="min-h-11 rounded-md border border-line-3 px-4 text-sm font-semibold hover:border-photon disabled:opacity-40">
            {t("downloadPng")}
          </button>
          <button type="button" disabled={busy || progress < 1} onClick={() => download("svg")} className="min-h-11 rounded-md border border-line-3 px-4 text-sm font-semibold hover:border-photon disabled:opacity-40">
            {t("downloadSvg")}
          </button>
        </div>
      </div>
      <p className="text-xs leading-relaxed text-faint">{t("graphHelp")}</p>
    </div>
  );
}
