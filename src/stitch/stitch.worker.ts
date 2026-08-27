/// <reference lib="webworker" />
import cvModule from "@techstark/opencv-js";
import { StitchFailure, stitchPanorama } from "./opencvStitcher";
import type { WorkerRequest, WorkerResponse } from "./protocol";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let cvReady: Promise<any> | null = null;

// Lazy-load OpenCV.js on first use rather than at worker startup, so the
// ~8-10MB WASM download doesn't block the initial page load.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function getOpenCv(): Promise<any> {
  if (cvReady) return cvReady;
  cvReady = new Promise((resolve) => {
    if (cvModule && typeof (cvModule as { then?: unknown }).then === "function") {
      (cvModule as unknown as Promise<unknown>).then(resolve);
    } else if ((cvModule as { Mat?: unknown }).Mat) {
      resolve(cvModule);
    } else {
      (cvModule as unknown as { onRuntimeInitialized: () => void }).onRuntimeInitialized = () => resolve(cvModule);
    }
  });
  return cvReady;
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const message = event.data;
  if (message.type !== "stitch") return;

  const post = (response: WorkerResponse, transfer?: Transferable[]) =>
    transfer ? (self as unknown as Worker).postMessage(response, transfer) : self.postMessage(response);

  try {
    post({ type: "progress", message: "Loading the stitching engine…" });
    const cv = await getOpenCv();

    post({ type: "progress", message: `Aligning ${message.frames.length} photos…` });
    const imageData = stitchPanorama(cv, message.frames, ({ step, totalSteps }) => {
      post({ type: "progress", message: `Blending photo ${step + 1} of ${totalSteps + 1}…` });
    });

    const canvas = new OffscreenCanvas(imageData.width, imageData.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new StitchFailure("CANVAS_UNAVAILABLE", "This browser can't render the final image.");
    ctx.putImageData(imageData, 0, 0);
    const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.92 });

    post({ type: "done", blob });
  } catch (err) {
    if (err instanceof StitchFailure) {
      post({ type: "error", code: err.code, message: err.message });
    } else {
      post({
        type: "error",
        code: "UNKNOWN",
        message: err instanceof Error ? err.message : "Stitching failed unexpectedly.",
      });
    }
  } finally {
    message.frames.forEach((frame) => frame.close());
  }
};
