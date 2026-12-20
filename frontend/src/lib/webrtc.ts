export type StreamChannel = "webcam" | "screen";

export const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun2.l.google.com:19302" },
  ],
  iceCandidatePoolSize: 4,
};

export interface MediaState {
  webcam_on: boolean;
  mic_on: boolean;
  screen_on: boolean;
  fullscreen: boolean;
  face_count?: number;
  face_state?: FaceState;
}

export type FaceState = "init" | "ok" | "no_face" | "moved" | "multiple_faces";

/**
 * Captures a lightweight resized JPEG frame from a live HTMLVideoElement.
 * Used as an automatic WebSocket live-monitoring fallback if WebRTC P2P ICE
 * is blocked by strict NAT/firewall or still negotiating.
 */
export function captureVideoFrame(
  video: HTMLVideoElement | null,
  maxWidth: number,
  quality = 0.55
): string | null {
  if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
    return null;
  }
  try {
    const scale = Math.min(1, maxWidth / video.videoWidth);
    const w = Math.max(2, Math.round(video.videoWidth * scale));
    const h = Math.max(2, Math.round(video.videoHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, w, h);
    return canvas.toDataURL("image/jpeg", quality);
  } catch {
    return null;
  }
}

export interface WsParticipant {
  conn_id: string;
  user_id: string;
  full_name: string;
  role: string;
  media_state?: Partial<MediaState>;
}

export function buildInterviewWsUrl(interviewId: string, token: string): string {
  const proto = window.location.protocol === "https:" ? "wss" : "ws";
  return `${proto}://${window.location.host}/api/interviews/ws/interview/${encodeURIComponent(interviewId)}?token=${encodeURIComponent(token)}`;
}

/**
 * Safely adds an ICE candidate, buffering it until remoteDescription is set
 * so candidates arriving before the SDP offer/answer are never dropped.
 */
export async function addIceCandidateSafely(
  pc: RTCPeerConnection,
  candidateInit: RTCIceCandidateInit,
  queue: RTCIceCandidateInit[]
): Promise<void> {
  if (!pc.remoteDescription) {
    queue.push(candidateInit);
    return;
  }
  try {
    await pc.addIceCandidate(new RTCIceCandidate(candidateInit));
  } catch {
    // Ignore stale candidates after track renegotiation
  }
}

export async function flushIceQueue(
  pc: RTCPeerConnection,
  queue: RTCIceCandidateInit[]
): Promise<void> {
  while (queue.length > 0) {
    const cand = queue.shift();
    if (!cand) continue;
    try {
      await pc.addIceCandidate(new RTCIceCandidate(cand));
    } catch {
      // Ignore stale candidate
    }
  }
}
