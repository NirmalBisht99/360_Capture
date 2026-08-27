import { useCallback, useRef, useState } from "react";
import { LandingScreen } from "./screens/LandingScreen";
import { CaptureScreen } from "./screens/CaptureScreen";
import { StitchingScreen } from "./screens/StitchingScreen";
import { ViewerScreen } from "./screens/ViewerScreen";
import { useStitcher } from "./stitch/useStitcher";
import type { CapturedFrame, Screen } from "./types";

export default function App() {
  const [screen, setScreen] = useState<Screen>("landing");
  const [startError, setStartError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const framesRef = useRef<CapturedFrame[]>([]);
  const stitcher = useStitcher();

  const clearFrames = useCallback(() => {
    framesRef.current.forEach((f) => f.bitmap.close());
    framesRef.current = [];
  }, []);

  const handleStart = async () => {
    setStarting(true);
    setStartError(null);
    // getUserMedia itself requires a user gesture on most browsers, which is
    // why this lives behind a real button click rather than firing on load.
    const ok = await navigator.mediaDevices
      .getUserMedia({ video: true })
      .then((stream) => {
        stream.getTracks().forEach((t) => t.stop());
        return true;
      })
      .catch(() => false);
    setStarting(false);
    if (!ok) {
      setStartError("Camera permission is required to capture a panorama.");
      return;
    }
    setScreen("capture");
  };

  const handleCaptureComplete = (frames: CapturedFrame[]) => {
    framesRef.current = frames;
    setScreen("stitching");
    stitcher.stitch(frames.map((f) => f.bitmap));
  };

  const handleCancelCapture = () => {
    clearFrames();
    setScreen("landing");
  };

  const handleRetake = () => {
    clearFrames();
    stitcher.reset();
    setScreen("capture");
  };

  const handleStartOver = () => {
    clearFrames();
    stitcher.reset();
    setScreen("landing");
  };

  switch (screen) {
    case "landing":
      return <LandingScreen onStart={handleStart} starting={starting} error={startError} />;
    case "capture":
      return <CaptureScreen onComplete={handleCaptureComplete} onCancel={handleCancelCapture} />;
    case "stitching":
      // "done" is derived at render time (not pushed into `screen` via an
      // effect) so the viewer appears the instant the worker resolves.
      return stitcher.status === "done" && stitcher.resultBlob ? (
        <ViewerScreen blob={stitcher.resultBlob} onStartOver={handleStartOver} />
      ) : (
        <StitchingScreen message={stitcher.message} error={stitcher.error} onRetake={handleRetake} />
      );
    default:
      return null;
  }
}
