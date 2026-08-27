import { useCallback, useRef, useState } from "react";

// `ImageCapture` is not in the standard TS DOM lib yet, but is supported on
// Chromium browsers where it gives full-resolution stills instead of the
// (often downscaled) live preview frame.
interface ImageCaptureLike {
  takePhoto(): Promise<Blob>;
}
declare const ImageCapture: {
  new (track: MediaStreamTrack): ImageCaptureLike;
} | undefined;

export function useCameraCapture() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const imageCaptureRef = useRef<ImageCaptureLike | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  const start = useCallback(async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      const track = stream.getVideoTracks()[0];
      if (typeof ImageCapture !== "undefined" && track) {
        imageCaptureRef.current = new ImageCapture(track);
      }
      setReady(true);
      return true;
    } catch (err) {
      setError(
        err instanceof Error && err.name === "NotAllowedError"
          ? "Camera permission was denied. Enable it in your browser settings to continue."
          : "Couldn't access the camera on this device."
      );
      return false;
    }
  }, []);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    imageCaptureRef.current = null;
    setReady(false);
  }, []);

  /** Capture the current frame as an ImageBitmap. Prefers ImageCapture (full
   * resolution still) and falls back to a canvas snapshot of the <video>. */
  const captureFrame = useCallback(async (): Promise<ImageBitmap | null> => {
    try {
      if (imageCaptureRef.current) {
        const blob = await imageCaptureRef.current.takePhoto();
        return await createImageBitmap(blob);
      }
      const video = videoRef.current;
      if (!video) return null;
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.drawImage(video, 0, 0);
      return await createImageBitmap(canvas);
    } catch {
      return null;
    }
  }, []);

  return { videoRef, ready, error, start, stop, captureFrame };
}
