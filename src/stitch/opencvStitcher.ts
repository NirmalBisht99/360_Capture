// Note: the standard opencv.js WASM build does NOT include cv.Stitcher —
// the stitching module is compiled out of the default browser build. This
// file re-implements the same idea (feature match -> homography -> warp ->
// blend) from the primitives that ARE present: ORB, BFMatcher,
// findHomography, warpPerspective. Frames are stitched left-to-right in
// capture order, which works well for a single-axis (yaw-only) panorama.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type CV = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Mat = any;

export const MAX_WORKING_DIMENSION = 1600;
const MIN_GOOD_MATCHES = 8;
const LOWE_RATIO = 0.75;
const RANSAC_REPROJ_THRESHOLD = 4;

export class StitchFailure extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

/** Tracks every Mat/vector created during one step so it can all be freed
 * in a single `finally`, regardless of where a failure happens. OpenCV.js
 * does not garbage-collect WASM memory — forgetting `.delete()` leaks and
 * eventually crashes the tab. */
class Disposables {
  private items: { delete(): void }[] = [];
  track<T extends { delete(): void }>(item: T): T {
    this.items.push(item);
    return item;
  }
  disposeAll() {
    for (const item of this.items) {
      try {
        item.delete();
      } catch {
        // already freed — ignore
      }
    }
    this.items = [];
  }
}

/** Draw an ImageBitmap into an OffscreenCanvas, downscaled to fit within
 * MAX_WORKING_DIMENSION on the long edge, and return it as an RGB cv.Mat. */
function bitmapToMat(cv: CV, bitmap: ImageBitmap): Mat {
  const scale = Math.min(1, MAX_WORKING_DIMENSION / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);

  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new StitchFailure("CANVAS_UNAVAILABLE", "This browser can't render to an offscreen canvas.");
  ctx.drawImage(bitmap, 0, 0, width, height);
  const imageData = ctx.getImageData(0, 0, width, height);

  const rgba = cv.matFromImageData(imageData);
  const rgb = new cv.Mat();
  cv.cvtColor(rgba, rgb, cv.COLOR_RGBA2RGB);
  rgba.delete();
  return rgb;
}

function matToImageData(cv: CV, mat: Mat): ImageData {
  const rgba = new cv.Mat();
  cv.cvtColor(mat, rgba, cv.COLOR_RGB2RGBA);
  const imageData = new ImageData(new Uint8ClampedArray(rgba.data), rgba.cols, rgba.rows);
  rgba.delete();
  return imageData;
}

/** Detect ORB features and return {keypoints, descriptors} — caller owns
 * disposal via the passed Disposables. */
function detectFeatures(cv: CV, gray: Mat, d: Disposables) {
  const keypoints = d.track(new cv.KeyPointVector());
  const descriptors = d.track(new cv.Mat());
  const orb = cv.ORB.create(1500);
  orb.detectAndCompute(gray, new cv.Mat(), keypoints, descriptors);
  orb.delete();
  return { keypoints, descriptors };
}

/** Match features from `next` into `base` and return the good matches
 * (Lowe's ratio test), each as {baseIdx, nextIdx}. */
function matchFeatures(cv: CV, baseDescriptors: Mat, nextDescriptors: Mat, d: Disposables) {
  if (baseDescriptors.rows === 0 || nextDescriptors.rows === 0) {
    throw new StitchFailure(
      "ERR_NEED_MORE_IMGS",
      "Couldn't find enough detail in one of the shots — try retaking in better light."
    );
  }
  const matcher = new cv.BFMatcher(cv.NORM_HAMMING, false);
  const knnMatches = d.track(new cv.DMatchVectorVector());
  matcher.knnMatch(nextDescriptors, baseDescriptors, knnMatches, 2);
  matcher.delete();

  const good: { baseIdx: number; nextIdx: number }[] = [];
  for (let i = 0; i < knnMatches.size(); i++) {
    const pair = knnMatches.get(i);
    if (pair.size() < 2) continue;
    const m = pair.get(0);
    const n = pair.get(1);
    if (m.distance < LOWE_RATIO * n.distance) {
      good.push({ baseIdx: m.trainIdx, nextIdx: m.queryIdx });
    }
  }

  if (good.length < MIN_GOOD_MATCHES) {
    throw new StitchFailure(
      "ERR_NEED_MORE_IMGS",
      "Couldn't find enough overlap between shots — try retaking with slower, steadier panning."
    );
  }
  return good;
}

/** Homography mapping points in the "next" frame into the base panorama's
 * coordinate space, estimated with RANSAC to reject outlier matches. */
function estimateHomography(
  cv: CV,
  baseKeypoints: Mat,
  nextKeypoints: Mat,
  matches: { baseIdx: number; nextIdx: number }[],
  d: Disposables
): number[] {
  const srcCoords = new Float32Array(matches.length * 2);
  const dstCoords = new Float32Array(matches.length * 2);
  matches.forEach((m, i) => {
    const src = nextKeypoints.get(m.nextIdx).pt;
    const dst = baseKeypoints.get(m.baseIdx).pt;
    srcCoords[i * 2] = src.x;
    srcCoords[i * 2 + 1] = src.y;
    dstCoords[i * 2] = dst.x;
    dstCoords[i * 2 + 1] = dst.y;
  });

  const srcMat = d.track(cv.matFromArray(matches.length, 1, cv.CV_32FC2, srcCoords));
  const dstMat = d.track(cv.matFromArray(matches.length, 1, cv.CV_32FC2, dstCoords));
  const mask = d.track(new cv.Mat());
  const H = d.track(cv.findHomography(srcMat, dstMat, cv.RANSAC, RANSAC_REPROJ_THRESHOLD, mask));

  if (H.empty() || H.rows !== 3) {
    throw new StitchFailure("ERR_HOMOGRAPHY_EST_FAIL", "Couldn't align two of the shots — try retaking the panorama.");
  }
  // Copy out as a plain 3x3 array so it survives the caller's disposeAll().
  const values: number[] = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) values.push(H.doubleAt(r, c));
  return values;
}

function multiply3x3(a: number[], b: number[]): number[] {
  const out = new Array(9).fill(0);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (let k = 0; k < 3; k++) sum += a[r * 3 + k] * b[k * 3 + c];
      out[r * 3 + c] = sum;
    }
  }
  return out;
}

function transformPoint(H: number[], x: number, y: number): { x: number; y: number } {
  const w = H[6] * x + H[7] * y + H[8];
  return { x: (H[0] * x + H[1] * y + H[2]) / w, y: (H[3] * x + H[4] * y + H[5]) / w };
}

/** Feather-blend `next` (already warped into the canvas) onto `base`
 * (already placed on the canvas) using a distance-transform weight map, so
 * the seam fades instead of showing a hard cut. Both images + masks must
 * already share the output canvas' size. */
function featherBlend(cv: CV, baseCanvas: Mat, baseMask: Mat, nextCanvas: Mat, nextMask: Mat, d: Disposables): Mat {
  const distBase = d.track(new cv.Mat());
  const distNext = d.track(new cv.Mat());
  cv.distanceTransform(baseMask, distBase, cv.DIST_L2, 3);
  cv.distanceTransform(nextMask, distNext, cv.DIST_L2, 3);

  const totalDist = d.track(new cv.Mat());
  cv.add(distBase, distNext, totalDist);
  const epsilon = d.track(new cv.Mat(totalDist.rows, totalDist.cols, totalDist.type(), new cv.Scalar(1e-6)));
  cv.add(totalDist, epsilon, totalDist);

  const weightNext = d.track(new cv.Mat());
  cv.divide(distNext, totalDist, weightNext); // 0 where only base, 1 where only next, smooth in overlap

  const weightNext3 = d.track(new cv.Mat());
  const weightChannels = new cv.MatVector();
  weightChannels.push_back(weightNext);
  weightChannels.push_back(weightNext);
  weightChannels.push_back(weightNext);
  cv.merge(weightChannels, weightNext3);
  weightChannels.delete();

  const baseF = d.track(new cv.Mat());
  const nextF = d.track(new cv.Mat());
  baseCanvas.convertTo(baseF, cv.CV_32FC3);
  nextCanvas.convertTo(nextF, cv.CV_32FC3);

  const weightBase3 = d.track(new cv.Mat());
  cv.subtract(cv.Mat.ones(weightNext3.rows, weightNext3.cols, weightNext3.type()), weightNext3, weightBase3);

  const baseWeighted = d.track(new cv.Mat());
  const nextWeighted = d.track(new cv.Mat());
  cv.multiply(baseF, weightBase3, baseWeighted);
  cv.multiply(nextF, weightNext3, nextWeighted);

  const blended = d.track(new cv.Mat());
  cv.add(baseWeighted, nextWeighted, blended);

  const result = new cv.Mat();
  blended.convertTo(result, cv.CV_8UC3);
  return result;
}

export interface StitchProgress {
  step: number;
  totalSteps: number;
}

/**
 * Stitch frames (already in capture/angle order) into a single panorama.
 * Runs synchronously on whatever thread calls it — the worker wrapper is
 * what keeps this off the main thread.
 */
export function stitchPanorama(
  cv: CV,
  frames: ImageBitmap[],
  onProgress?: (progress: StitchProgress) => void
): ImageData {
  if (frames.length < 2) {
    throw new StitchFailure("ERR_NEED_MORE_IMGS", "Need at least two photos to stitch a panorama.");
  }

  let panoMat = bitmapToMat(cv, frames[0]);
  let panoMask = new cv.Mat(panoMat.rows, panoMat.cols, cv.CV_8UC1, new cv.Scalar(255));

  const totalSteps = frames.length - 1;

  for (let i = 1; i < frames.length; i++) {
    const d = new Disposables();
    let nextMat: Mat | null = null;
    try {
      nextMat = bitmapToMat(cv, frames[i]);
      const nextMask = new cv.Mat(nextMat.rows, nextMat.cols, cv.CV_8UC1, new cv.Scalar(255));
      d.track(nextMask);

      const grayBase = d.track(new cv.Mat());
      const grayNext = d.track(new cv.Mat());
      cv.cvtColor(panoMat, grayBase, cv.COLOR_RGB2GRAY);
      cv.cvtColor(nextMat, grayNext, cv.COLOR_RGB2GRAY);

      const baseFeatures = detectFeatures(cv, grayBase, d);
      const nextFeatures = detectFeatures(cv, grayNext, d);
      const matches = matchFeatures(cv, baseFeatures.descriptors, nextFeatures.descriptors, d);
      const H = estimateHomography(cv, baseFeatures.keypoints, nextFeatures.keypoints, matches, d);

      // Bounding box of the warped "next" frame plus the existing panorama,
      // so nothing gets clipped off canvas.
      const corners = [
        transformPoint(H, 0, 0),
        transformPoint(H, nextMat.cols, 0),
        transformPoint(H, nextMat.cols, nextMat.rows),
        transformPoint(H, 0, nextMat.rows),
      ];
      const xs = [0, panoMat.cols, ...corners.map((p) => p.x)];
      const ys = [0, panoMat.rows, ...corners.map((p) => p.y)];
      const minX = Math.floor(Math.min(...xs));
      const minY = Math.floor(Math.min(...ys));
      const maxX = Math.ceil(Math.max(...xs));
      const maxY = Math.ceil(Math.max(...ys));
      const outW = maxX - minX;
      const outH = maxY - minY;

      // Guard against runaway canvas growth from a bad homography.
      if (outW > MAX_WORKING_DIMENSION * frames.length || outH > MAX_WORKING_DIMENSION * 3 || outW <= 0 || outH <= 0) {
        throw new StitchFailure("ERR_CAMERA_PARAMS_ADJUST_FAIL", "The shots didn't line up into a consistent panorama — try retaking with a slower, level pan.");
      }

      const translation = [1, 0, -minX, 0, 1, -minY, 0, 0, 1];
      const HT = multiply3x3(translation, H);
      const HTMat = d.track(cv.matFromArray(3, 3, cv.CV_64F, HT));
      const size = new cv.Size(outW, outH);

      const warpedNext = d.track(new cv.Mat());
      const warpedNextMask = d.track(new cv.Mat());
      cv.warpPerspective(nextMat, warpedNext, HTMat, size);
      cv.warpPerspective(nextMask, warpedNextMask, HTMat, size);

      const placedBase = d.track(cv.Mat.zeros(outH, outW, cv.CV_8UC3));
      const placedBaseMask = d.track(cv.Mat.zeros(outH, outW, cv.CV_8UC1));
      const baseRect = new cv.Rect(-minX, -minY, panoMat.cols, panoMat.rows);
      panoMat.copyTo(placedBase.roi(baseRect));
      panoMask.copyTo(placedBaseMask.roi(baseRect));

      const blended = featherBlend(cv, placedBase, placedBaseMask, warpedNext, warpedNextMask, d);

      const combinedMask = new cv.Mat();
      cv.max(placedBaseMask, warpedNextMask, combinedMask);

      panoMat.delete();
      panoMask.delete();
      panoMat = blended;
      panoMask = combinedMask;

      onProgress?.({ step: i, totalSteps });
    } finally {
      nextMat?.delete();
      d.disposeAll();
    }
  }

  const imageData = matToImageData(cv, panoMat);
  panoMat.delete();
  panoMask.delete();
  return imageData;
}
