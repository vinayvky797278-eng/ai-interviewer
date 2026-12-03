import { useState, useEffect, useRef } from 'react';
import * as faceapi from 'face-api.js';

const MODEL_URL = 'https://cdn.jsdelivr.net/npm/face-api.js@0.22.2/weights';
const CHECK_INTERVAL = 2500; // ms between checks

export default function useFaceDetection(videoRef, enabled) {
  const [modelReady, setModelReady] = useState(false);
  const [faceCount, setFaceCount] = useState(1);
  const [modelError, setModelError] = useState(false);
  const intervalRef = useRef(null);

  // Load model once
  useEffect(() => {
    if (!enabled) return;
    faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL)
      .then(() => setModelReady(true))
      .catch(() => setModelError(true));
  }, [enabled]);

  // Run detection loop
  useEffect(() => {
    if (!modelReady || !enabled) return;

    const detect = async () => {
      const video = videoRef.current;
      if (!video || video.readyState < 2) return;
      try {
        const detections = await faceapi.detectAllFaces(
          video,
          new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.5 })
        );
        setFaceCount(detections.length);
      } catch {
        // silent — video may not be ready yet
      }
    };

    detect();
    intervalRef.current = setInterval(detect, CHECK_INTERVAL);
    return () => clearInterval(intervalRef.current);
  }, [modelReady, enabled, videoRef]);

  return { faceCount, modelReady, modelError };
}
