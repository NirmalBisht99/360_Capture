export interface StitchRequest {
  type: "stitch";
  frames: ImageBitmap[];
}

export type WorkerRequest = StitchRequest;

export type WorkerResponse =
  | { type: "progress"; message: string }
  | { type: "done"; blob: Blob }
  | { type: "error"; code: string; message: string };
