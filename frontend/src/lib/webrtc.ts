export type StreamChannel = "webcam" | "screen";

const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
  { urls: "stun:stun2.l.google.com:19302" },
];

/**
 * ICE servers used by every peer connection. Starts with public STUN and is
 * replaced by the backend's list (which adds TURN relays when TURN_* env vars are
 * configured) as soon as `loadRtcConfig()` resolves. TURN is what lets the
 * screen share connect across strict NATs, campus Wi-Fi and mobile networks.
 */
export const RTC_CONFIG: RTCConfiguration = {
  iceServers: DEFAULT_ICE_SERVERS,
  iceCandidatePoolSize: 4,
};

let rtcConfigPromise: Promise<RTCConfiguration> | null = null;

export function loadRtcConfig(token: string | null): Promise<RTCConfiguration> {
  if (!rtcConfigPromise) {
    rtcConfigPromise = fetch("/api/interviews/rtc-config", {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.ice_servers) && data.ice_servers.length) {
          RTC_CONFIG.iceServers = data.ice_servers;
        }
        return RTC_CONFIG;
      })
      .catch(() => {
        rtcConfigPromise = null; // retry next time
        return RTC_CONFIG;
      });
  }
  return rtcConfigPromise;
}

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

/**
 * WebSocket URL for an interview room.
 * In production the frontend and backend are separate Vercel projects and the
 * frontend's /api rewrite cannot proxy WebSocket upgrades (it returns 404), so
 * the socket must go straight to the backend: set VITE_WS_BASE_URL
 * (e.g. wss://skillbridge-ai-backend-kappa.vercel.app). Locally it is unset and
 * the Vite dev proxy on the same host handles /api.
 */
export function buildInterviewWsUrl(interviewId: string, token: string): string {
  const configured = (import.meta.env.VITE_WS_BASE_URL as string | undefined)?.trim().replace(/\/+$/, "");
  const base = configured || `${window.location.protocol === "https:" ? "wss" : "ws"}://${window.location.host}`;
  return `${base}/api/interviews/ws/interview/${encodeURIComponent(interviewId)}?token=${encodeURIComponent(token)}`;
}

export type SocketState = "connecting" | "open" | "reconnecting" | "closed";

/** Close codes the backend uses for auth/permission problems: retrying will not help. */
const FATAL_CLOSE_CODES = new Set([4001, 4003, 4004]);

export interface ReconnectingSocket {
  /** The current socket (replaced on every reconnect). */
  readonly current: WebSocket | null;
  send(data: string): boolean;
  stop(): void;
}

/**
 * WebSocket that reconnects with backoff after network drops or when the hosting
 * platform recycles the connection (Vercel functions have a maximum duration),
 * so live monitoring survives long exams. Media keeps flowing peer-to-peer while
 * the signalling socket reconnects.
 */
export function createReconnectingSocket(opts: {
  url: () => string;
  onOpen?: (ws: WebSocket) => void;
  onMessage: (ev: MessageEvent) => void;
  onState?: (state: SocketState, info?: { code?: number }) => void;
}): ReconnectingSocket {
  let ws: WebSocket | null = null;
  let stopped = false;
  let attempt = 0;
  let retryTimer: number | null = null;
  let pingTimer: number | null = null;

  const clearTimers = () => {
    if (retryTimer) window.clearTimeout(retryTimer);
    if (pingTimer) window.clearInterval(pingTimer);
    retryTimer = pingTimer = null;
  };

  const connect = () => {
    if (stopped) return;
    opts.onState?.(attempt === 0 ? "connecting" : "reconnecting");
    const sock = new WebSocket(opts.url());
    ws = sock;
    sock.onopen = () => {
      if (stopped || ws !== sock) return;
      attempt = 0;
      opts.onState?.("open");
      // Keep idle proxies from dropping the socket during quiet exam periods
      pingTimer = window.setInterval(() => {
        if (sock.readyState === WebSocket.OPEN) sock.send(JSON.stringify({ type: "ping" }));
      }, 25000);
      opts.onOpen?.(sock);
    };
    sock.onmessage = (ev) => {
      if (!stopped && ws === sock) opts.onMessage(ev);
    };
    sock.onclose = (ev) => {
      if (ws !== sock) return;
      clearTimers();
      if (stopped) return;
      if (FATAL_CLOSE_CODES.has(ev.code)) {
        opts.onState?.("closed", { code: ev.code });
        return;
      }
      attempt += 1;
      const delay = Math.min(10000, 500 * 2 ** Math.min(attempt, 5)) + Math.random() * 400;
      opts.onState?.("reconnecting", { code: ev.code });
      retryTimer = window.setTimeout(connect, delay);
    };
    sock.onerror = () => {
      // onclose follows and schedules the retry
    };
  };

  connect();

  return {
    get current() {
      return ws;
    },
    send(data: string) {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(data);
        return true;
      }
      return false;
    },
    stop() {
      stopped = true;
      clearTimers();
      if (ws) {
        ws.onclose = null;
        try {
          ws.close();
        } catch {}
      }
      ws = null;
      opts.onState?.("closed");
    },
  };
}

/** What the examiner should see for one student's screen share. */
export type ShareStatus = "connecting" | "sharing" | "reconnecting" | "disconnected";

export const SHARE_STATUS_LABEL: Record<ShareStatus, string> = {
  connecting: "Connecting",
  sharing: "Sharing",
  reconnecting: "Reconnecting",
  disconnected: "Disconnected",
};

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
