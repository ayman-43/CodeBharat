import { useEffect, useRef, useState } from "react";
import type { ShareStatus, SocketState } from "./webrtc";

/** A WebSocket fallback frame older than this no longer counts as "live". */
const FRAME_STALE_MS = 4000;
/** Sockets are recycled by the host every ~5 min; a student gone for less than this is "reconnecting". */
const STUDENT_GRACE_MS = 15000;

export interface ShareStatusInput {
  /** Examiner's own signalling socket. */
  socketState: SocketState;
  /** Student currently connected to the interview room. */
  studentOnline: boolean;
  /** Student reports an active screen-share track. */
  screenOn: boolean;
  /** WebRTC screen track is playing. */
  webrtcLive: boolean;
  /** connectionState of the screen peer connection, if any. */
  pcState?: RTCPeerConnectionState;
  /** Time (ms) the last WebSocket fallback screen frame arrived, 0 if never. */
  lastFrameAt: number;
  /** Exam submitted, completed or terminated: sharing is expected to be over. */
  ended: boolean;
}

/**
 * Derives the examiner-facing screen-share state and a message explaining an
 * interruption (connection lost after the screen had been visible).
 */
export function useShareStatus(input: ShareStatusInput): { status: ShareStatus; interruption: string } {
  const [now, setNow] = useState(() => Date.now());
  const wasSharingRef = useRef(false);
  const studentOfflineSinceRef = useRef<number | null>(null);

  // Re-evaluate frame staleness every second
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  const frameFresh = input.lastFrameAt > 0 && now - input.lastFrameAt < FRAME_STALE_MS;
  const p2pLive = input.webrtcLive && input.pcState !== "disconnected" && input.pcState !== "failed" && input.pcState !== "closed";

  if (input.studentOnline) studentOfflineSinceRef.current = null;
  else if (studentOfflineSinceRef.current === null) studentOfflineSinceRef.current = now;
  const studentBriefOffline =
    studentOfflineSinceRef.current !== null && now - studentOfflineSinceRef.current < STUDENT_GRACE_MS;

  let status: ShareStatus;
  let interruption = "";

  if (input.ended) {
    status = "disconnected";
  } else if (p2pLive || frameFresh) {
    // Video is arriving: that is what matters, even while a signalling socket reconnects
    status = "sharing";
  } else if (input.socketState === "closed") {
    status = "disconnected";
    interruption = "Monitoring connection closed. Refresh the page to reconnect.";
  } else if (input.socketState !== "open") {
    status = wasSharingRef.current || input.socketState === "reconnecting" ? "reconnecting" : "connecting";
    if (wasSharingRef.current) interruption = "Your connection to the exam room dropped. Reconnecting…";
  } else if (!input.studentOnline) {
    if (wasSharingRef.current && studentBriefOffline) {
      status = "reconnecting";
      interruption = "The student's screen-sharing connection was interrupted. Reconnecting…";
    } else {
      status = "disconnected";
      if (wasSharingRef.current) interruption = "The student's connection was lost. Their screen will reappear when they reconnect.";
    }
  } else if (!input.screenOn) {
    status = "disconnected";
    if (wasSharingRef.current) interruption = "The student stopped sharing their screen.";
  } else if (wasSharingRef.current || input.pcState === "disconnected" || input.pcState === "failed") {
    status = "reconnecting";
    interruption = "The student's screen-sharing connection was interrupted. Reconnecting…";
  } else {
    status = "connecting";
  }

  useEffect(() => {
    if (status === "sharing") wasSharingRef.current = true;
    else if (input.ended) wasSharingRef.current = false;
  }, [status, input.ended]);

  return { status, interruption };
}

export const SHARE_STATUS_CLASS: Record<ShareStatus, string> = {
  connecting: "bg-haldi text-ink",
  sharing: "bg-peacock-200 text-ink",
  reconnecting: "bg-rani-200 text-ink",
  disconnected: "bg-stone text-ink/70",
};
