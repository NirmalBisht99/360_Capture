import { useCallback, useRef, useState } from "react";
import type { WorkerResponse } from "./protocol";
import type { StitchStatus } from "../types";

export function useStitcher() {
  const [status, setStatus] = useState<StitchStatus>("idle");
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [resultBlob, setResultBlob] = useState<Blob | null>(null);
  const workerRef = useRef<Worker | null>(null);

  const stitch = useCallback((frames: ImageBitmap[]) => {
    setStatus("running");
    setError(null);
    setResultBlob(null);
    setMessage("Starting…");

    // Fresh worker per run — simplest way to guarantee no state leaks
    // between sessions, and the WASM module itself is cached by the browser
    // so re-loading it in a new worker is cheap after the first run.
    const worker = new Worker(new URL("./stitch.worker.ts", import.meta.url), { type: "module" });
    workerRef.current = worker;

    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const response = event.data;
      if (response.type === "progress") {
        setMessage(response.message);
      } else if (response.type === "done") {
        setStatus("done");
        setResultBlob(response.blob);
        worker.terminate();
      } else if (response.type === "error") {
        setStatus("error");
        setError(response.message);
        worker.terminate();
      }
    };
    worker.onerror = (event) => {
      setStatus("error");
      setError(event.message || "Stitching crashed unexpectedly.");
      worker.terminate();
    };

    worker.postMessage({ type: "stitch", frames }, frames);
  }, []);

  const reset = useCallback(() => {
    workerRef.current?.terminate();
    setStatus("idle");
    setMessage("");
    setError(null);
    setResultBlob(null);
  }, []);

  return { status, message, error, resultBlob, stitch, reset };
}
