import { useCallback, useRef, useState } from "react";

interface Props {
  src: string;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;

/**
 * A deliberately simple pan/zoom viewer: drag to pan, wheel/pinch to zoom,
 * double-click to reset. This is a cylindrical panorama (single axis, not a
 * full sphere), so a plain draggable image gives the same experience as a
 * 360 viewer library without pulling in Three.js or Pannellum for v1.
 */
export function PanoramaViewer({ src }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const dragState = useRef<{ startX: number; startY: number; originX: number; originY: number } | null>(null);

  const clampOffset = useCallback(
    (next: { x: number; y: number }, currentZoom: number) => {
      const container = containerRef.current;
      if (!container) return next;
      const maxX = (container.clientWidth * (currentZoom - 1)) / 2;
      const maxY = (container.clientHeight * (currentZoom - 1)) / 2;
      return {
        x: Math.min(maxX, Math.max(-maxX, next.x)),
        y: Math.min(maxY, Math.max(-maxY, next.y)),
      };
    },
    []
  );

  const onPointerDown = (e: React.PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    dragState.current = { startX: e.clientX, startY: e.clientY, originX: offset.x, originY: offset.y };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragState.current) return;
    const dx = e.clientX - dragState.current.startX;
    const dy = e.clientY - dragState.current.startY;
    setOffset(clampOffset({ x: dragState.current.originX + dx, y: dragState.current.originY + dy }, zoom));
  };

  const onPointerUp = () => {
    dragState.current = null;
  };

  const onWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom - e.deltaY * 0.002));
    setZoom(next);
    setOffset((prev) => clampOffset(prev, next));
  };

  const reset = () => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  };

  return (
    <div
      ref={containerRef}
      className="panorama-viewer"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerLeave={onPointerUp}
      onWheel={onWheel}
      onDoubleClick={reset}
    >
      <img
        className="panorama-viewer-image"
        src={src}
        alt="Stitched panorama"
        draggable={false}
        style={{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})` }}
      />
      <div className="panorama-viewer-hint">Drag to look around · scroll to zoom · double-click to reset</div>
    </div>
  );
}
