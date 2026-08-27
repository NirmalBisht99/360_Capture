interface Props {
  message: string;
  error: string | null;
  onRetake: () => void;
}

export function StitchingScreen({ message, error, onRetake }: Props) {
  if (error) {
    return (
      <div className="screen screen--centered">
        <h2>Stitching didn't work out</h2>
        <p className="error-text">{error}</p>
        <button className="button button--primary" onClick={onRetake}>
          Retake photos
        </button>
      </div>
    );
  }

  return (
    <div className="screen screen--centered">
      <div className="spinner" aria-hidden="true" />
      <p>{message || "Stitching…"}</p>
      <p className="capture-hint">This can take 10–30 seconds on a phone — thanks for your patience.</p>
    </div>
  );
}
