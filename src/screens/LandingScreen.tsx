interface Props {
  onStart: () => void;
  starting: boolean;
  error: string | null;
}

export function LandingScreen({ onStart, starting, error }: Props) {
  return (
    <div className="screen screen--centered">
      <div className="landing-card">
        <h1>360° Panorama</h1>
        <p className="landing-copy">
          Capture a ring of photos and stitch them into one panorama, right here in your browser.
          Nothing is uploaded — the photos and the result never leave this device.
        </p>
        {error && <p className="error-text">{error}</p>}
        <button className="button button--primary" onClick={onStart} disabled={starting}>
          {starting ? "Requesting camera…" : "Start capture"}
        </button>
      </div>
    </div>
  );
}
