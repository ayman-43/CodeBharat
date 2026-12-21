import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertOctagon,
  Camera,
  ExternalLink,
  Maximize2,
  Monitor,
  RefreshCw,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from "lucide-react";
import { apiFetch, getToken } from "../lib/api";
import {
  addIceCandidateSafely,
  buildInterviewWsUrl,
  createReconnectingSocket,
  FaceState,
  flushIceQueue,
  loadRtcConfig,
  MediaState,
  RTC_CONFIG,
  SHARE_STATUS_LABEL,
  SocketState,
  StreamChannel,
  WsParticipant,
} from "../lib/webrtc";
import { SHARE_STATUS_CLASS, useShareStatus } from "../lib/useShareStatus";

interface ExaminerMonitorTileProps {
  interview: any;
  onTerminated?: () => void;
}

function faceBadgeInfo(state?: FaceState, count?: number) {
  if (state === "multiple_faces" || (count ?? 0) >= 2) {
    return { label: `🚨 ${count || 2}+ PEOPLE`, cls: "bg-rani text-white" };
  }
  if (state === "no_face") {
    return { label: "⚠ NO FACE", cls: "bg-rani-200 text-ink" };
  }
  if (state === "moved") {
    return { label: "⚠ MOVED", cls: "bg-haldi text-ink" };
  }
  if (state === "ok" || count === 1) {
    return { label: "✓ 1 FACE OK", cls: "bg-peacock-100 text-ink" };
  }
  return { label: "FACE: WAIT", cls: "bg-stone text-ink/70" };
}

/**
 * Live WebRTC + WebSocket monitoring tile used on the Recruiter's Live Exam wall.
 * Uses native WebRTC as primary transport and seamlessly displays live WebSocket
 * JPEG fallback frames when P2P ICE is negotiating or blocked across NAT/LAN.
 */
export function ExaminerMonitorTile({ interview, onTerminated }: ExaminerMonitorTileProps) {
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const camVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const pcsRef = useRef<Record<string, RTCPeerConnection>>({});
  const iceQueuesRef = useRef<Record<string, RTCIceCandidateInit[]>>({});
  const studentConnIdRef = useRef<string | null>(null);
  const fallbackReqTimerRef = useRef<number | null>(null);
  const webrtcScreenLiveRef = useRef(false);
  const webrtcCamLiveRef = useRef(false);
  const lastRetryAtRef = useRef(0);
  const retryTimerRef = useRef<number | null>(null);

  const [socketState, setSocketState] = useState<SocketState>("connecting");
  const wsConnected = socketState === "open";
  const [screenPcState, setScreenPcState] = useState<RTCPeerConnectionState | undefined>(undefined);
  const [lastScreenFrameAt, setLastScreenFrameAt] = useState(0);
  const [studentOnline, setStudentOnline] = useState(Boolean(interview.live_room?.student_online));
  const [camLive, setCamLive] = useState(false);
  const [screenLive, setScreenLive] = useState(false);
  const [wsScreenFrame, setWsScreenFrame] = useState<string>("");
  const [wsCamFrame, setWsCamFrame] = useState<string>("");
  const [mediaState, setMediaState] = useState<Partial<MediaState>>({
    webcam_on: interview.live_room?.webcam_on,
    screen_on: interview.live_room?.screen_on,
    mic_on: interview.live_room?.mic_on,
    fullscreen: interview.live_room?.fullscreen,
    face_count: interview.live_room?.face_count,
    face_state: interview.live_room?.face_state,
  });
  const [tabCount, setTabCount] = useState<number>(interview.tab_switch_count ?? 0);
  const [pasteCount, setPasteCount] = useState<number>(interview.paste_count ?? 0);
  const [faceWarning, setFaceWarning] = useState("");
  const [terminatedInfo, setTerminatedInfo] = useState<null | { detail: string; at?: string }>(
    interview.status === "terminated"
      ? {
          detail: interview.evaluation_report?.termination_detail || "Violation detected — auto-terminated (FAILED).",
          at: interview.evaluation_report?.terminated_at,
        }
      : null
  );
  const [muted, setMuted] = useState(true);
  const [expanded, setExpanded] = useState<"screen" | "webcam" | null>(null);

  useEffect(() => {
    webrtcScreenLiveRef.current = screenLive;
    if (screenLive && screenVideoRef.current && screenStreamRef.current) {
      screenVideoRef.current.srcObject = screenStreamRef.current;
      screenVideoRef.current.play().catch(() => {});
    }
  }, [screenLive]);

  useEffect(() => {
    webrtcCamLiveRef.current = camLive;
    if (camLive && camVideoRef.current && camStreamRef.current) {
      camVideoRef.current.srcObject = camStreamRef.current;
      camVideoRef.current.play().catch(() => {});
    }
  }, [camLive]);

  const closePc = (key: string) => {
    const pc = pcsRef.current[key];
    if (pc) {
      try {
        pc.close();
      } catch {}
      delete pcsRef.current[key];
    }
    delete iceQueuesRef.current[key];
  };

  const requestStreams = (targetConnId?: string) => {
    if (wsRef.current?.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(
      JSON.stringify({
        type: "webrtc_request_stream",
        channels: ["webcam", "screen"],
        target_conn_id: targetConnId || studentConnIdRef.current || undefined,
      })
    );
  };

  /** Ask the student for a fresh offer (ICE restart) at most every 5s. */
  const scheduleStreamRetry = (delayMs: number) => {
    if (retryTimerRef.current) return;
    retryTimerRef.current = window.setTimeout(() => {
      retryTimerRef.current = null;
      if (Date.now() - lastRetryAtRef.current < 5000) return;
      lastRetryAtRef.current = Date.now();
      requestStreams();
    }, delayMs);
  };

  const handleOffer = async (msg: any) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const channel: StreamChannel = msg.channel === "screen" ? "screen" : "webcam";
    const senderConnId: string = msg.sender_conn_id || msg.sender_id;
    studentConnIdRef.current = senderConnId;
    const key = `${senderConnId}:${channel}`;

    if (fallbackReqTimerRef.current) {
      window.clearTimeout(fallbackReqTimerRef.current);
      fallbackReqTimerRef.current = null;
    }

    // Connections from the student's previous socket keep the video playing until
    // this one connects (sockets are recycled every ~5 min); they are closed below.
    const dropStaleForChannel = () =>
      Object.keys(pcsRef.current)
        .filter((k) => k.endsWith(`:${channel}`) && k !== key)
        .forEach(closePc);
    closePc(key);
    const pc = new RTCPeerConnection(RTC_CONFIG);
    pcsRef.current[key] = pc;
    iceQueuesRef.current[key] = [];

    pc.ontrack = (ev) => {
      const stream = ev.streams?.[0] || new MediaStream([ev.track]);
      if (channel === "screen") {
        screenStreamRef.current = stream;
        if (screenVideoRef.current) {
          screenVideoRef.current.srcObject = stream;
          screenVideoRef.current.play().catch(() => {});
        }
        setScreenLive(true);
        ev.track.onended = () => setScreenLive(false);
      } else {
        camStreamRef.current = stream;
        if (camVideoRef.current) {
          camVideoRef.current.srcObject = stream;
          camVideoRef.current.play().catch(() => {});
        }
        setCamLive(true);
        ev.track.onended = () => setCamLive(false);
      }
    };

    pc.onconnectionstatechange = () => {
      if (pcsRef.current[key] !== pc) return; // replaced by a newer connection
      if (channel === "screen") setScreenPcState(pc.connectionState);
      if (pc.connectionState === "connected") {
        dropStaleForChannel();
        if (channel === "screen") setScreenLive(true);
        else setCamLive(true);
      } else if (pc.connectionState === "failed" || pc.connectionState === "closed") {
        if (channel === "screen") setScreenLive(false);
        else setCamLive(false);
        if (pc.connectionState === "failed") scheduleStreamRetry(1500);
      } else if (pc.connectionState === "disconnected") {
        // Often recovers by itself; if not, renegotiate
        scheduleStreamRetry(4000);
      }
    };

    pc.onicecandidate = (ev) => {
      if (ev.candidate && ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: "webrtc_ice",
            channel,
            candidate: ev.candidate.toJSON(),
            target_conn_id: senderConnId,
          })
        );
      }
    };

    await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
    await flushIceQueue(pc, iceQueuesRef.current[key]);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    ws.send(
      JSON.stringify({
        type: "webrtc_answer",
        channel,
        sdp: pc.localDescription?.toJSON(),
        target_conn_id: senderConnId,
      })
    );
  };

  useEffect(() => {
    const token = getToken();
    if (!token) return;

    let cancelled = false;
    loadRtcConfig(token);

    const onMessage = async (ev: MessageEvent) => {
      if (cancelled) return;
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === "welcome" || msg.type === "presence") {
          const parts: WsParticipant[] = msg.participants || [];
          const student = parts.find((p) => p.role === "student");
          setStudentOnline(Boolean(student));
          if (student) {
            studentConnIdRef.current = student.conn_id;
            if (student.media_state) setMediaState(student.media_state);
            // Single-initiator rule: student automatically sends offers when examiner joins!
            // Only send ONE backup request after 2.2s if neither WebRTC nor offer arrived yet.
            if (msg.type === "welcome" && !fallbackReqTimerRef.current) {
              fallbackReqTimerRef.current = window.setTimeout(() => {
                fallbackReqTimerRef.current = null;
                if (!cancelled && (!webrtcScreenLiveRef.current || !webrtcCamLiveRef.current)) {
                  requestStreams(student.conn_id);
                }
              }, 2200);
            }
          } else {
            setWsCamFrame("");
            setWsScreenFrame("");
            // Keep peer connections: P2P video survives the student's socket being
            // recycled. If the student is really gone they fail and the status says so.
            studentConnIdRef.current = null;
          }
        } else if (msg.type === "media_state" && msg.sender_role === "student") {
          setStudentOnline(true);
          setMediaState((prev) => ({ ...prev, ...(msg.media_state || {}) }));
          if (msg.media_state?.screen_on === false) {
            setScreenLive(false);
            setWsScreenFrame("");
          }
          if (msg.media_state?.webcam_on === false) {
            setCamLive(false);
            setWsCamFrame("");
          }
        } else if (msg.type === "face_status" && msg.sender_role === "student") {
          setStudentOnline(true);
          setMediaState((prev) => ({ ...prev, face_count: msg.face_count, face_state: msg.face_state }));
          setFaceWarning(msg.warning || "");
        } else if (msg.type === "screen_frame" && msg.sender_role === "student" && typeof msg.data === "string") {
          setStudentOnline(true);
          setWsScreenFrame(msg.data);
          setLastScreenFrameAt(Date.now());
        } else if (msg.type === "cam_frame" && msg.sender_role === "student" && typeof msg.data === "string") {
          setStudentOnline(true);
          setWsCamFrame(msg.data);
        } else if (msg.type === "webrtc_offer") {
          await handleOffer(msg);
        } else if (msg.type === "webrtc_ice") {
          const channel: StreamChannel = msg.channel === "screen" ? "screen" : "webcam";
          const key = `${msg.sender_conn_id || msg.sender_id}:${channel}`;
          const pc = pcsRef.current[key];
          if (pc && msg.candidate) {
            await addIceCandidateSafely(pc, msg.candidate, iceQueuesRef.current[key] || (iceQueuesRef.current[key] = []));
          }
        } else if (msg.type === "proctor_event") {
          if (typeof msg.tab_switch_count === "number") setTabCount(msg.tab_switch_count);
          if (typeof msg.paste_count === "number") setPasteCount(msg.paste_count);
        } else if (msg.type === "exam_terminated") {
          setTerminatedInfo({ detail: msg.detail || "Violation detected — exam terminated (FAILED).", at: msg.terminated_at });
          setTabCount((prev) => Math.max(prev, msg.tab_switch_count ?? 0));
          setCamLive(false);
          setScreenLive(false);
          setWsCamFrame("");
          setWsScreenFrame("");
          onTerminated?.();
        }
      } catch {
        // Ignore malformed frame
      }
    };

    const sock = createReconnectingSocket({
      url: () => buildInterviewWsUrl(interview.id, getToken() || token),
      onOpen: (ws) => {
        wsRef.current = ws;
      },
      onMessage,
      onState: (state) => {
        if (!cancelled) setSocketState(state);
      },
    });

    return () => {
      cancelled = true;
      if (fallbackReqTimerRef.current) window.clearTimeout(fallbackReqTimerRef.current);
      fallbackReqTimerRef.current = null;
      if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
      Object.keys(pcsRef.current).forEach(closePc);
      sock.stop();
      wsRef.current = null;
    };
  }, [interview.id]);

  const terminateFromMonitor = async () => {
    if (!window.confirm(`Terminate exam for ${interview.student_name} and mark FAILED (0/100)?`)) return;
    await apiFetch(`/api/interviews/${interview.id}/terminate`, {
      method: "POST",
      body: JSON.stringify({
        reason: "examiner_terminated",
        detail: "Exam terminated by examiner during live WebRTC monitoring.",
      }),
    });
    onTerminated?.();
  };

  const examEnded = Boolean(terminatedInfo) || ["submitted", "completed", "terminated"].includes(interview.status);
  const { status: shareStatus, interruption } = useShareStatus({
    socketState,
    studentOnline,
    screenOn: Boolean(mediaState.screen_on),
    webrtcLive: screenLive,
    pcState: screenPcState,
    lastFrameAt: lastScreenFrameAt,
    ended: examEnded,
  });
  const showingScreen = screenLive || Boolean(wsScreenFrame);
  const showingCam = camLive || Boolean(wsCamFrame);
  const faceBadge = faceBadgeInfo(mediaState.face_state, mediaState.face_count);

  return (
    <div
      data-interview-id={interview.id}
      className={`sb-card p-4 space-y-3 ${terminatedInfo ? "border-rose-600" : ""}`}
      style={{ backgroundColor: terminatedInfo ? "#FFE0EC" : "#FFFFFF" }}
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-display font-bold text-sm truncate flex items-center gap-2">
            {interview.student_name}
            {studentOnline && !terminatedInfo ? (
              <span className="inline-flex items-center gap-1 rounded-full border-2 border-ink bg-peacock-200 px-2 py-0.5 text-[10px] font-bold">
                <Wifi className="h-3 w-3" /> ONLINE
              </span>
            ) : !terminatedInfo ? (
              <span className="inline-flex items-center gap-1 rounded-full border-2 border-ink bg-stone px-2 py-0.5 text-[10px] font-bold opacity-75">
                <WifiOff className="h-3 w-3" /> WAITING
              </span>
            ) : null}
          </div>
          <div className="text-[11px] font-semibold text-ink/70 truncate">
            {interview.title} · {interview.question_title}
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => requestStreams()}
            className="sb-btn-secondary py-1 px-2 text-[11px]"
            title="Request fresh webcam + screen share streams"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            className="sb-btn-secondary py-1 px-2 text-[11px]"
            title={muted ? "Unmute student mic" : "Mute student mic"}
          >
            {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>
          <Link to={`/interview/${interview.id}`} className="sb-btn-primary py-1 px-2.5 text-[11px] whitespace-nowrap">
            <ExternalLink className="h-3.5 w-3.5" /> Full Monitor
          </Link>
        </div>
      </div>

      {/* Terminated Banner */}
      {terminatedInfo && (
        <div
          className="rounded-xl border-2 border-ink px-3 py-2 text-xs font-bold flex items-start gap-2"
          style={{ backgroundColor: "#FF3D8B", color: "#FFFFFF" }}
        >
          <AlertOctagon className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            <div>TERMINATED — FAILED (0/100)</div>
            <div className="font-medium opacity-95 text-[11px]">{terminatedInfo.detail}</div>
          </div>
        </div>
      )}

      {faceWarning && !terminatedInfo && (
        <div className="rounded-xl border-2 border-ink bg-haldi px-3 py-1.5 text-[11px] font-bold flex items-center gap-1.5">
          <Users className="h-3.5 w-3.5 shrink-0" /> {faceWarning}
        </div>
      )}

      {/* Dual Video Feeds: Screen Share + Webcam (Always keep <video> mounted at opacity-0 so Chromium decodes immediately!) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div className="sm:col-span-2 relative rounded-xl border-2 border-ink bg-ink overflow-hidden aspect-video">
          <video
            ref={screenVideoRef}
            autoPlay
            playsInline
            muted
            className={`w-full h-full object-contain transition-opacity ${screenLive ? "opacity-100" : "opacity-0 pointer-events-none"}`}
          />
          {!screenLive && wsScreenFrame && (
            <img src={wsScreenFrame} alt="Student live screen" className="absolute inset-0 w-full h-full object-contain" />
          )}
          {!showingScreen && (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-white/75 text-[11px] font-bold gap-1 p-2 text-center">
              <Monitor className="h-5 w-5" />
              <span>{studentOnline ? "Waiting for student screen share…" : "Student has not joined yet"}</span>
            </div>
          )}
          <div className="absolute top-1.5 left-1.5 flex items-center gap-1 rounded border border-white/40 bg-black/75 px-1.5 py-0.5 text-[10px] font-mono text-white">
            <Monitor className="h-3 w-3" /> {screenLive ? "SCREEN LIVE (WebRTC)" : wsScreenFrame ? "SCREEN LIVE (WS)" : "SCREEN OFF"}
          </div>
          <div
            className={`absolute top-1.5 right-1.5 rounded border-2 border-ink px-1.5 py-0.5 text-[10px] font-bold ${SHARE_STATUS_CLASS[shareStatus]}`}
            role="status"
            aria-live="polite"
          >
            {SHARE_STATUS_LABEL[shareStatus]}
          </div>
          {interruption && (
            <div className="absolute inset-x-1.5 bottom-9 rounded border-2 border-ink bg-rani-200 px-2 py-1 text-[10px] font-bold text-ink text-center" role="alert">
              {interruption}
            </div>
          )}
          {showingScreen && (
            <button
              type="button"
              onClick={() => setExpanded("screen")}
              className="absolute bottom-1.5 right-1.5 rounded border border-white/40 bg-black/75 p-1 text-white"
              title="Expand screen share"
            >
              <Maximize2 className="h-3 w-3" />
            </button>
          )}
        </div>

        <div className="relative rounded-xl border-2 border-ink bg-ink overflow-hidden aspect-video sm:aspect-auto min-h-[110px]">
          <video
            ref={camVideoRef}
            autoPlay
            playsInline
            muted={muted}
            className={`w-full h-full object-cover transition-opacity ${camLive ? "opacity-100" : "opacity-0 pointer-events-none"}`}
          />
          {!camLive && wsCamFrame && (
            <img src={wsCamFrame} alt="Student live webcam" className="absolute inset-0 w-full h-full object-cover" />
          )}
          {!showingCam && (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-white/75 text-[11px] font-bold gap-1 p-2 text-center">
              <Camera className="h-5 w-5" />
              <span>{studentOnline ? "Waiting for webcam…" : "No webcam feed"}</span>
            </div>
          )}
          <div className="absolute top-1.5 left-1.5 flex items-center gap-1 rounded border border-white/40 bg-black/75 px-1.5 py-0.5 text-[10px] font-mono text-white">
            <Camera className="h-3 w-3" /> {camLive ? "CAM LIVE" : wsCamFrame ? "CAM (WS)" : "CAM OFF"}
          </div>
          {showingCam && (
            <button
              type="button"
              onClick={() => setExpanded("webcam")}
              className="absolute bottom-1.5 right-1.5 rounded border border-white/40 bg-black/75 p-1 text-white"
              title="Expand webcam"
            >
              <Maximize2 className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {/* Telemetry Pills + Quick Terminate */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono font-bold">
        <div className="flex flex-wrap gap-1.5">
          <span className={`rounded border-2 border-ink px-2 py-0.5 ${wsConnected ? "bg-peacock-100" : "bg-stone"}`}>
            WS: {wsConnected ? "OK" : "…"}
          </span>
          <span className={`rounded border-2 border-ink px-2 py-0.5 ${faceBadge.cls}`}>
            {faceBadge.label}
          </span>
          <span className={`rounded border-2 border-ink px-2 py-0.5 ${mediaState.fullscreen ? "bg-peacock-100" : "bg-haldi-200"}`}>
            FS: {mediaState.fullscreen ? "ON" : "OFF"}
          </span>
          <span className={`rounded border-2 border-ink px-2 py-0.5 ${tabCount > 0 ? "bg-rani-200" : "bg-paper"}`}>
            Tabs: {tabCount}
          </span>
          <span className={`rounded border-2 border-ink px-2 py-0.5 ${pasteCount > 0 ? "bg-haldi-200" : "bg-paper"}`}>
            Pastes: {pasteCount}
          </span>
        </div>
        {!terminatedInfo && (
          <button
            type="button"
            onClick={terminateFromMonitor}
            className="rounded-lg border-2 border-ink bg-rani-200 hover:bg-rani hover:text-white px-2.5 py-1 text-[10px] font-bold transition"
          >
            Terminate (Fail)
          </button>
        )}
      </div>

      {/* Expanded Live Modal */}
      {expanded && (
        <div className="fixed inset-0 z-[999] flex items-center justify-center p-4" style={{ backgroundColor: "rgba(27,20,70,0.85)" }}>
          <div className="w-full max-w-5xl rounded-2xl border-[3px] border-ink bg-ink p-4 space-y-3 shadow-sticker-lg">
            <div className="flex items-center justify-between text-white text-sm font-bold">
              <span>{interview.student_name} — Live {expanded === "screen" ? "Screen Share" : "Webcam"}</span>
              <button type="button" onClick={() => setExpanded(null)} className="rounded-lg border-2 border-white px-3 py-1 text-xs">Close</button>
            </div>
            {(expanded === "screen" ? screenLive : camLive) ? (
              <video
                autoPlay
                playsInline
                muted={expanded === "screen" ? true : muted}
                ref={(el) => {
                  if (el) {
                    el.srcObject = expanded === "screen" ? screenStreamRef.current : camStreamRef.current;
                    el.play().catch(() => {});
                  }
                }}
                className="w-full max-h-[75vh] object-contain rounded-xl bg-black"
              />
            ) : (
              <img
                src={expanded === "screen" ? wsScreenFrame : wsCamFrame}
                alt="Expanded live feed"
                className="w-full max-h-[75vh] object-contain rounded-xl bg-black mx-auto"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
