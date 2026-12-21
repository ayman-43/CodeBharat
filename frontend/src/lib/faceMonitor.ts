import { FaceDetector, FilesetResolver } from "@mediapipe/tasks-vision";
import { FaceState } from "./webrtc";

export interface FaceCheckResult {
  count: number;
  state: FaceState;
  center?: { x: number; y: number };
  area?: number;
  shift?: number;
}

let detectorPromise: Promise<FaceDetector> | null = null;

/**
 * Loads Google MediaPipe FaceDetector using LOCAL bundled WASM & BlazeFace model
 * from /mediapipe/ so it runs 100% client-side with zero CDN dependency.
 */
export async function getLocalFaceDetector(): Promise<FaceDetector> {
  if (!detectorPromise) {
    detectorPromise = (async () => {
      const vision = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
      try {
        return await FaceDetector.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: "/mediapipe/blaze_face_short_range.tflite",
            delegate: "GPU",
          },
          runningMode: "VIDEO",
          minDetectionConfidence: 0.55,
          minSuppressionThreshold: 0.3,
        });
      } catch {
        // CPU fallback if GPU delegate unavailable (e.g., VMs / headless / older GPUs)
        return await FaceDetector.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: "/mediapipe/blaze_face_short_range.tflite",
            delegate: "CPU",
          },
          runningMode: "VIDEO",
          minDetectionConfidence: 0.55,
          minSuppressionThreshold: 0.3,
        });
      }
    })();
    detectorPromise.catch(() => {
      detectorPromise = null;
    });
  }
  return detectorPromise;
}

export interface FaceBaseline {
  cx: number;
  cy: number;
  area: number;
}

/**
 * Analyzes a single video frame against an optional baseline face position.
 * Flags:
 * - multiple_faces: 2 or more people visible
 * - no_face: student stepped away / covered camera / turned out of frame
 * - moved: student shifted far (>28% of frame) from baseline or moved far back (<38% area)
 */
export function evaluateFaceFrame(
  detector: FaceDetector,
  video: HTMLVideoElement,
  timestampMs: number,
  baseline: FaceBaseline | null
): FaceCheckResult {
  if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
    return { count: 0, state: "init" };
  }
  const result = detector.detectForVideo(video, timestampMs);
  const dets = result.detections || [];
  const count = dets.length;

  if (count === 0) {
    return { count: 0, state: "no_face" };
  }
  if (count >= 2) {
    return { count, state: "multiple_faces" };
  }

  const bb = dets[0].boundingBox;
  if (!bb) {
    return { count: 1, state: "ok" };
  }
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const cx = (bb.originX + bb.width / 2) / vw;
  const cy = (bb.originY + bb.height / 2) / vh;
  const area = (bb.width * bb.height) / (vw * vh);

  if (baseline) {
    const dx = cx - baseline.cx;
    const dy = cy - baseline.cy;
    const shift = Math.hypot(dx, dy);
    const areaRatio = baseline.area > 0 ? area / baseline.area : 1;
    // Detect major movement away from seated position or leaning far out of view
    if (shift > 0.28 || areaRatio < 0.35 || cx < 0.08 || cx > 0.92 || cy < 0.08 || cy > 0.92) {
      return { count: 1, state: "moved", center: { x: cx, y: cy }, area, shift };
    }
    return { count: 1, state: "ok", center: { x: cx, y: cy }, area, shift };
  }

  return { count: 1, state: "ok", center: { x: cx, y: cy }, area, shift: 0 };
}
