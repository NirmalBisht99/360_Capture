import { useEffect, useRef, useState } from "react";
import { CameraPreview } from "../capture/CameraPreview";
import { OrientationGuide } from "../capture/OrientationGuide";
import { useCameraCapture } from "../capture/useCameraCapture";
import { useDeviceOrientation } from "../capture/useDeviceOrientation";
import { buildTargetAngles, angularDistance, CAPTURE_TOLERANCE_DEG, CAPTURE_HOLD_MS } from "../capture/angles";
import type { CapturedFrame } from "../types";

interface Props {
  onComplete: (frames: CapturedFrame[]) => void;
  onCancel: () => void;
}

const targets = buildTargetAngles();

export function CaptureScreen({ onComplete, onCancel }: Props) {
  const camera = useCameraCapture();
  const orientation = useDeviceOrientation();
  const [frames, setFrames] = useState<CapturedFrame[]>([]);
  const [manualMode, setManualMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const holdTimer = useRef<number | null>(null);

  useEffect(() => {
    camera.start();
    return () => camera.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    // If orientation permission was never granted (denied, or the device has
    // no sensor at all), guided auto-capture can't work — fall back to a
    // manual "tap to capture, then rotate yourself" flow per spec §4.1.
    if (!orientation.supported) {
      setManualMode(true);
      return;
    }
    orientation.requestPermission().then((granted) => {
      if (!granted) setManualMode(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orientation.supported]);

  // Pause the camera stream when the tab is backgrounded mid-capture, and
  // resume cleanly when it's foregrounded again (spec §7).
  useEffect(() => {
    const handleVisibility = () => {
      if (document.hidden) camera.stop();
      else camera.start();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const capturedAngles = frames.map((f) => f.angle);
  const nextTarget = targets.find((t) => !capturedAngles.includes(t)) ?? null;
  const aligned = nextTarget !== null && angularDistance(orientation.yaw, nextTarget) <= CAPTURE_TOLERANCE_DEG;
  const done = frames.length >= targets.length;

  const commitCapture = async (angle: number) => {
    if (busy) return;
    setBusy(true);
    const bitmap = await camera.captureFrame();
    setBusy(false);
    if (!bitmap) return;
    setFrames((prev) => [...prev, { bitmap, angle }]);
  };

  // Auto-capture: hold alignment for CAPTURE_HOLD_MS to avoid motion blur
  // from a snap-judgement shot mid-pan.
  useEffect(() => {
    if (manualMode || !aligned || busy || nextTarget === null) {
      if (holdTimer.current) window.clearTimeout(holdTimer.current);
      holdTimer.current = null;
      return;
    }
    if (holdTimer.current) return;
    holdTimer.current = window.setTimeout(() => {
      commitCapture(nextTarget);
      holdTimer.current = null;
    }, CAPTURE_HOLD_MS);
    return () => {
      if (holdTimer.current) window.clearTimeout(holdTimer.current);
      holdTimer.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aligned, manualMode, busy, nextTarget]);

  const handleManualShutter = () => {
    // In manual mode there's no sensor-driven target angle, so frames are
    // just ordered by capture sequence (0, 30, 60...) as the user physically
    // rotates between shots.
    const angle = nextTarget ?? targets[frames.length] ?? frames.length * (360 / targets.length);
    commitCapture(angle);
  };

  const retakeLast = () => {
    setFrames((prev) => {
      const last = prev[prev.length - 1];
      last?.bitmap.close();
      return prev.slice(0, -1);
    });
  };

  const handleCancel = () => {
    frames.forEach((f) => f.bitmap.close());
    onCancel();
  };

  if (camera.error) {
    return (
      <div className="screen screen--centered">
        <p className="error-text">{camera.error}</p>
        <button className="button" onClick={onCancel}>
          Back
        </button>
      </div>
    );
  }

  return (
    <div className="screen capture-screen">
      <CameraPreview videoRef={camera.videoRef} />

      {!manualMode && (
        <OrientationGuide
          yaw={orientation.yaw}
          targets={targets}
          capturedAngles={capturedAngles}
          nextTarget={nextTarget}
          aligned={aligned}
        />
      )}

      <div className="capture-top-bar">
        <button className="button button--ghost" onClick={handleCancel}>
          Cancel
        </button>
        <span className="capture-progress">
          {frames.length} / {targets.length} captured
        </span>
        <button className="button button--ghost" onClick={retakeLast} disabled={frames.length === 0}>
          Retake last
        </button>
      </div>

      {frames.length > 0 && (
        <div className="thumbnail-strip">
          {frames.map((f, i) => (
            <ThumbnailImage key={i} bitmap={f.bitmap} />
          ))}
        </div>
      )}

      <div className="capture-bottom-bar">
        {manualMode ? (
          <p className="capture-hint">Rotate a little, then tap the shutter. Keep the phone level.</p>
        ) : (
          <p className="capture-hint">
            {aligned ? "Hold still…" : "Pan slowly until the marker lines up with the center"}
          </p>
        )}
        <div className="capture-controls">
          {manualMode && (
            <button className="button button--shutter" onClick={handleManualShutter} disabled={busy || done}>
              Capture
            </button>
          )}
          {done && (
            <button className="button button--primary" onClick={() => onComplete(frames)}>
              Stitch panorama →
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Renders an in-memory ImageBitmap without ever encoding it — keeps a
 * detached canvas per thumbnail rather than converting to a data URL. */
function ThumbnailImage({ bitmap }: { bitmap: ImageBitmap }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    canvas.width = 80;
    canvas.height = 80;
    const scale = Math.max(80 / bitmap.width, 80 / bitmap.height);
    const w = bitmap.width * scale;
    const h = bitmap.height * scale;
    ctx.drawImage(bitmap, (80 - w) / 2, (80 - h) / 2, w, h);
  }, [bitmap]);
  return <canvas ref={canvasRef} className="thumbnail" />;
}
