import { useEffect, useMemo } from "react";
import { PanoramaViewer } from "../viewer/PanoramaViewer";

interface Props {
  blob: Blob;
  onStartOver: () => void;
}

export function ViewerScreen({ blob, onStartOver }: Props) {
  // Object URL lives only as long as this screen does — created here,
  // revoked on unmount/start-over so the decoded image doesn't linger in
  // memory (spec §9 "definition of done").
  const objectUrl = useMemo(() => URL.createObjectURL(blob), [blob]);
  useEffect(() => () => URL.revokeObjectURL(objectUrl), [objectUrl]);

  return (
    <div className="screen viewer-screen">
      <PanoramaViewer src={objectUrl} />
      <div className="viewer-controls">
        <button className="button button--ghost" onClick={onStartOver}>
          Start over
        </button>
        <a className="button button--primary" href={objectUrl} download="panorama.jpg">
          Download
        </a>
      </div>
    </div>
  );
}
