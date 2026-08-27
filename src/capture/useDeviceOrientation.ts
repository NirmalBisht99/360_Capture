import { useCallback, useEffect, useRef, useState } from "react";

// iOS gates DeviceOrientationEvent behind an explicit permission prompt that
// must be triggered by a user gesture. Other browsers don't have this API at
// all (desktop) — callers should treat `supported === false` as "fall back
// to manual capture", not as an error.
type PermissionState = "unknown" | "granted" | "denied" | "unsupported";

interface DeviceOrientationApiCtor {
  requestPermission?: () => Promise<"granted" | "denied">;
}

function normalizeDegrees(deg: number): number {
  const wrapped = deg % 360;
  return wrapped < 0 ? wrapped + 360 : wrapped;
}

export function useDeviceOrientation() {
  const [permission, setPermission] = useState<PermissionState>("unknown");
  const [yaw, setYaw] = useState(0);
  const baselineAlpha = useRef<number | null>(null);

  const supported = typeof window !== "undefined" && "DeviceOrientationEvent" in window;

  const handleEvent = useCallback((event: DeviceOrientationEvent) => {
    if (event.alpha === null) return;
    // Use the first reading as the "0 yaw" baseline so guidance is relative
    // to wherever the user happened to be facing when capture started.
    if (baselineAlpha.current === null) {
      baselineAlpha.current = event.alpha;
    }
    setYaw(normalizeDegrees(event.alpha - baselineAlpha.current));
  }, []);

  const requestPermission = useCallback(async () => {
    if (!supported) {
      setPermission("unsupported");
      return false;
    }
    const ctor = DeviceOrientationEvent as unknown as DeviceOrientationApiCtor;
    // Only iOS 13+ requires the explicit prompt; everywhere else orientation
    // events are available without asking.
    if (typeof ctor.requestPermission === "function") {
      try {
        const result = await ctor.requestPermission();
        setPermission(result === "granted" ? "granted" : "denied");
        return result === "granted";
      } catch {
        setPermission("denied");
        return false;
      }
    }
    setPermission("granted");
    return true;
  }, [supported]);

  useEffect(() => {
    if (permission !== "granted") return;
    window.addEventListener("deviceorientation", handleEvent);
    return () => window.removeEventListener("deviceorientation", handleEvent);
  }, [permission, handleEvent]);

  const resetBaseline = useCallback(() => {
    baselineAlpha.current = null;
    setYaw(0);
  }, []);

  return { supported, permission, yaw, requestPermission, resetBaseline };
}
