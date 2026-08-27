interface Props {
  /** Current device yaw, degrees 0-360. */
  yaw: number;
  /** All target capture angles for the session. */
  targets: number[];
  /** Angles already captured. */
  capturedAngles: number[];
  /** The next angle the user needs to reach. */
  nextTarget: number | null;
  /** True when yaw is within capture tolerance of nextTarget. */
  aligned: boolean;
}

const VISIBLE_RANGE = 100; // degrees shown either side of center

function shortestDelta(from: number, to: number): number {
  let delta = (to - from) % 360;
  if (delta > 180) delta -= 360;
  if (delta < -180) delta += 360;
  return delta;
}

/** A horizontal strip (like Street View's capture app) — a fixed center
 * reticle the user pans a target marker into. */
export function OrientationGuide({ yaw, targets, capturedAngles, nextTarget, aligned }: Props) {
  return (
    <div className="orientation-guide" aria-hidden="true">
      <div className={`orientation-reticle ${aligned ? "orientation-reticle--aligned" : ""}`} />
      <div className="orientation-strip">
        {targets.map((target) => {
          const delta = shortestDelta(yaw, target);
          if (Math.abs(delta) > VISIBLE_RANGE) return null;
          const percent = 50 + (delta / VISIBLE_RANGE) * 50;
          const isCaptured = capturedAngles.includes(target);
          const isNext = target === nextTarget;
          return (
            <div
              key={target}
              className={[
                "orientation-mark",
                isCaptured ? "orientation-mark--captured" : "",
                isNext ? "orientation-mark--next" : "",
              ].join(" ")}
              style={{ left: `${percent}%` }}
            />
          );
        })}
      </div>
    </div>
  );
}
