# 360° Panorama Capture

Client-side panorama capture + stitching. Camera in, panorama out, nothing
ever leaves the device — no server, no upload, no database.

## Run it

```bash
npm install
npm run dev      # https not required for localhost; use a phone over LAN + HTTPS for camera/orientation testing
npm run build    # static output in dist/, deploy anywhere (Vercel/Netlify/Pages)
```

Camera and device-orientation APIs require a secure context (`https://` or
`localhost`) on real devices.

## One important deviation from the original spec

The spec assumes `cv.Stitcher` is available in opencv.js. **It isn't** — the
stitching module is compiled out of the standard prebuilt opencv.js WASM
bundle (the one this project's `@techstark/opencv-js` package mirrors)
because of its size. What the standard build *does* ship: ORB feature
detection, `BFMatcher`, `findHomography`, `warpPerspective` — the actual
building blocks `cv.Stitcher` is built from internally.

So `src/stitch/opencvStitcher.ts` implements the same idea by hand:

1. Detect ORB keypoints/descriptors in the accumulated panorama and the next
   frame.
2. Match with `BFMatcher` + Lowe's ratio test to keep only confident matches.
3. Estimate a homography with `findHomography` + RANSAC.
4. Warp the next frame into the panorama's coordinate space and grow the
   canvas to fit.
5. Feather-blend the overlap using a distance-transform weight map (fades
   the seam instead of a hard cut), rather than a simple overwrite.

Frames are stitched in capture order (left to right), which works well for a
single-axis, evenly-spaced yaw sweep like this app captures. It won't
recover from wildly out-of-order or non-overlapping frames — that's a
reasonable v1 constraint given the guided capture flow enforces overlap.

If you'd rather depend on a build that *does* include stitching, you'd need
to compile opencv.js yourself with `stitching` added to the module whitelist
in `platforms/js/opencv_js.config.py` — that's a real build step (Docker +
emscripten), not an npm install, so it's out of scope for v1.

## Structure

```
src/
  capture/    camera + device-orientation hooks, capture UI pieces
  stitch/     the stitcher itself, the Web Worker wrapper, and the
              main-thread hook that talks to it
  viewer/     dependency-free pan/zoom viewer for the result
  screens/    one component per app screen (landing/capture/stitching+viewer)
  App.tsx     screen state machine
```

## Notable simplifications vs. the full spec (v1 scope)

- **Viewer**: a plain draggable/zoomable `<img>` instead of Pannellum or
  Three.js. This is a cylindrical (single-axis) panorama, not a full sphere,
  so a 2D pan/zoom gives the same experience without an extra dependency.
  Swap in Pannellum later if you add spherical capture.
- **IndexedDB mirroring**: not implemented. Frames live in memory
  (`ImageBitmap[]`) for the session only; a page reload mid-capture loses
  progress. Spec called this out as optional — add it if reload-resilience
  matters for your users.
- **iOS orientation permission timing**: requested in a `useEffect` right
  after the capture screen mounts (itself reached via a button click), not
  synchronously inside the click handler. In practice this stays inside
  Safari's brief "sticky activation" window, but if you see the permission
  prompt silently fail to appear on an iOS device, move the
  `requestPermission()` call into the landing screen's click handler
  directly.
