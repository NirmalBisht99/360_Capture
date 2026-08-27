import type { RefObject } from "react";

interface Props {
  videoRef: RefObject<HTMLVideoElement | null>;
}

/** Just the raw video element. Overlay UI (guide, thumbnails, buttons) is
 * composed on top of this by CaptureScreen — keep this component dumb. */
export function CameraPreview({ videoRef }: Props) {
  return (
    <video
      ref={videoRef}
      className="camera-preview"
      playsInline
      muted
      autoPlay
    />
  );
}
