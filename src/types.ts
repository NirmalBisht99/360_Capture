// Central place for cross-module types. Keep this small — only add a type
// here if more than one module (capture/stitch/viewer/screens) needs it.

/** A single captured frame, kept in memory only. */
export interface CapturedFrame {
  bitmap: ImageBitmap;
  /** Yaw angle (degrees, 0-360) the frame was captured at. Used for ordering. */
  angle: number;
}

export type StitchStatus = "idle" | "running" | "done" | "error";

export interface StitchResult {
  status: "done";
  blob: Blob;
}

export interface StitchError {
  status: "error";
  message: string;
}

/** Screens the app moves through, in order. "viewer" isn't its own state —
 * App derives it from stitcher.status while `screen === "stitching"`. */
export type Screen = "landing" | "capture" | "stitching";
