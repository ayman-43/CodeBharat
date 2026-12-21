import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AlertOctagon,
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  Clock,
  Eye,
  Maximize2,
  Mic,
  MicOff,
  Monitor,
  Play,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from "lucide-react";
import { CodeEditorPanel } from "../../components/CodeEditorPanel";
import { useAuth } from "../../context/AuthContext";
import { apiFetch, getToken } from "../../lib/api";
import { evaluateFaceFrame, FaceBaseline, getLocalFaceDetector } from "../../lib/faceMonitor";
import {
  addIceCandidateSafely,
  buildInterviewWsUrl,
  captureVideoFrame,
  createReconnectingSocket,
  FaceState,
  flushIceQueue,
  loadRtcConfig,
  MediaState,
  RTC_CONFIG,
  SHARE_STATUS_LABEL,
  ShareStatus,
  SocketState,
  StreamChannel,
  WsParticipant,
} from "../../lib/webrtc";
import { SHARE_STATUS_CLASS, useShareStatus } from "../../lib/useShareStatus";

function fmtTime(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

function faceBadgeInfo(state?: FaceState, count?: number) {
  if (state === "multiple_faces" || (count ?? 0) >= 2) {
    return { label: `🚨 ${count || 2}+ PEOPLE`, cls: "bg-rani text-white" };
  }
  if (state === "no_face") {
    return { label: "⚠ NO FACE", cls: "bg-rani-200 text-ink" };
  }
  if (state === "moved") {
    return { label: "⚠ MOVED AWAY", cls: "bg-haldi text-ink" };
  }
  if (state === "ok" || count === 1) {
    return { label: "✓ 1 FACE OK", cls: "bg-peacock-100 text-ink" };
  }
  return { label: "FACE: LOADING", cls: "bg-stone text-ink/75" };
}

export default function LiveInterviewRoom() {
  const { interviewId } = useParams();
  const isPractice = interviewId === "practice";
  const { user } = useAuth();
  const isRecruiterView = user?.role === "recruiter" || user?.role === "admin";

  const [iv, setIv] = useState<any>(null);
  const [language, setLanguage] = useState("python");
  const [code, setCode] = useState(
    'target = int(input().strip())\nnums = list(map(int, input().strip().split()))\nseen = {}\nfor i, n in enumerate(nums):\n    if target - n in seen:\n        print(f"{seen[target-n]} {i}")\n        break\n    seen[n] = i\n'
  );
  const [stdin, setStdin] = useState("9\n2 7 11 15\n");
  const [runOut, setRunOut] = useState<any>(null);
  const [consentOk, setConsentOk] = useState(isPractice || isRecruiterView);
  const [consentChecked, setConsentChecked] = useState(false);
  const [chat, setChat] = useState<any[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [aiFollowups, setAiFollowups] = useState<string[]>([]);
  const [evalTech, setEvalTech] = useState<number>(80);
  const [evalComm, setEvalComm] = useState<number>(78);
  const [evalSummary, setEvalSummary] = useState("");
  const [evalSavedMsg, setEvalSavedMsg] = useState("");

  // Live Timer & Proctoring State
  const [elapsed, setElapsed] = useState(0);
  const [tabSwitches, setTabSwitches] = useState(0);
  const [pasteAttempts, setPasteAttempts] = useState(0);
  const [fullscreenExits, setFullscreenExits] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [proctorAlert, setProctorAlert] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [terminatedInfo, setTerminatedInfo] = useState<null | { reason: string; detail: string; at?: string }>(null);

  // Face Detection State (MediaPipe BlazeFace local model)
  const [faceCount, setFaceCount] = useState(0);
  const [faceState, setFaceState] = useState<FaceState>("init");
  const [faceModelStatus, setFaceModelStatus] = useState<"loading" | "ready" | "error">("loading");
  const [faceAlert, setFaceAlert] = useState("");
  const [remoteFaceCount, setRemoteFaceCount] = useState(0);
  const [remoteFaceState, setRemoteFaceState] = useState<FaceState>("init");
  const [remoteFaceWarning, setRemoteFaceWarning] = useState("");

  // WebRTC & WebSocket State
  const [socketState, setSocketState] = useState<SocketState>("connecting");
  const wsConnected = socketState === "open";
  const [remoteScreenPcState, setRemoteScreenPcState] = useState<RTCPeerConnectionState | undefined>(undefined);
  const [lastRemoteFrameAt, setLastRemoteFrameAt] = useState(0);
  const [studentPcStates, setStudentPcStates] = useState<Record<string, RTCPeerConnectionState>>({});
  const [mediaError, setMediaError] = useState("");
  const [camReady, setCamReady] = useState(false);
  const [micOn, setMicOn] = useState(true);
  const [screenReady, setScreenReady] = useState(false);
  const [remoteCamLive, setRemoteCamLive] = useState(false);
  const [remoteScreenLive, setRemoteScreenLive] = useState(false);
  const [wsRemoteScreen, setWsRemoteScreen] = useState("");
  const [wsRemoteCam, setWsRemoteCam] = useState("");
  const [remoteMuted, setRemoteMuted] = useState(true);
  const [remoteMediaState, setRemoteMediaState] = useState<Partial<MediaState>>({});
  const [studentOnline, setStudentOnline] = useState(false);
  const [expandedRemote, setExpandedRemote] = useState<"screen" | "webcam" | null>(null);
  const [liveCodeReceivedAt, setLiveCodeReceivedAt] = useState<string>("");

  const wsRef = useRef<WebSocket | null>(null);
  const myConnIdRef = useRef<string | null>(null);
  const studentConnIdRef = useRef<string | null>(null);
  const examinerConnIdsRef = useRef<Set<string>>(new Set());

  // Always-mounted capture video elements for student (never unmounted across UI phase switch!)
  const camStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const captureCamRef = useRef<HTMLVideoElement | null>(null);
  const captureScreenRef = useRef<HTMLVideoElement | null>(null);
  const localCamVideoRef = useRef<HTMLVideoElement | null>(null);
  const localScreenVideoRef = useRef<HTMLVideoElement | null>(null);
  const pipCamVideoRef = useRef<HTMLVideoElement | null>(null);
  const pipScreenVideoRef = useRef<HTMLVideoElement | null>(null);

  // Remote (examiner) video element refs + stream refs
  const remoteCamVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteScreenVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteCamStreamRef = useRef<MediaStream | null>(null);
  const remoteScreenStreamRef = useRef<MediaStream | null>(null);
  const remoteScreenLiveRef = useRef(false);
  const remoteCamLiveRef = useRef(false);
  const fallbackReqTimerRef = useRef<number | null>(null);
  const streamRetryTimerRef = useRef<number | null>(null);
  const lastStreamRetryAtRef = useRef(0);

  // Dual-channel PeerConnections keyed by `${peerConnId}:${channel}`
  const pcsRef = useRef<Record<string, RTCPeerConnection>>({});
  const iceQueuesRef = useRef<Record<string, RTCIceCandidateInit[]>>({});

  // Strict termination & face-tracking guards
  const terminatedRef = useRef(false);
  const consentOkRef = useRef(consentOk);
  const ivStatusRef = useRef<string>("");
  const elapsedRef = useRef(0);
  const tabSwitchesRef = useRef(0);
  const pasteRef = useRef(0);
  const fsExitRef = useRef(0);
  const pickingScreenRef = useRef(false);
  const fsGraceUntilRef = useRef(0);
  const blurTimerRef = useRef<number | null>(null);
  const faceBaselineRef = useRef<FaceBaseline | null>(null);
  const noFaceStreakRef = useRef(0);
  const movedStreakRef = useRef(0);
  const multiFaceStreakRef = useRef(0);
  const lastFaceTsRef = useRef(0);

  useEffect(() => { consentOkRef.current = consentOk; }, [consentOk]);
  useEffect(() => { ivStatusRef.current = iv?.status || ""; }, [iv?.status]);
  useEffect(() => { elapsedRef.current = elapsed; }, [elapsed]);
  useEffect(() => { tabSwitchesRef.current = tabSwitches; }, [tabSwitches]);
  useEffect(() => { pasteRef.current = pasteAttempts; }, [pasteAttempts]);
  useEffect(() => { fsExitRef.current = fullscreenExits; }, [fullscreenExits]);

  useEffect(() => {
    remoteScreenLiveRef.current = remoteScreenLive;
    if (remoteScreenLive && remoteScreenVideoRef.current && remoteScreenStreamRef.current) {
      remoteScreenVideoRef.current.srcObject = remoteScreenStreamRef.current;
      remoteScreenVideoRef.current.play().catch(() => {});
    }
  }, [remoteScreenLive]);

  useEffect(() => {
    remoteCamLiveRef.current = remoteCamLive;
    if (remoteCamLive && remoteCamVideoRef.current && remoteCamStreamRef.current) {
      remoteCamVideoRef.current.srcObject = remoteCamStreamRef.current;
      remoteCamVideoRef.current.play().catch(() => {});
    }
  }, [remoteCamLive]);

  // Attach local streams to capture + preview video elements
  useEffect(() => {
    const s = camStreamRef.current;
    if (!s) return;
    [captureCamRef.current, localCamVideoRef.current, pipCamVideoRef.current].forEach((el) => {
      if (el && el.srcObject !== s) {
        el.srcObject = s;
        el.play().catch(() => {});
      }
    });
  }, [camReady, consentOk]);

  useEffect(() => {
    const s = screenStreamRef.current;
    if (!s) return;
    [captureScreenRef.current, localScreenVideoRef.current, pipScreenVideoRef.current].forEach((el) => {
      if (el && el.srcObject !== s) {
        el.srcObject = s;
        el.play().catch(() => {});
      }
    });
  }, [screenReady, consentOk]);

  const closePc = (key: string) => {
    const pc = pcsRef.current[key];
    if (pc) {
      try { pc.close(); } catch {}
      delete pcsRef.current[key];
    }
    delete iceQueuesRef.current[key];
  };

  const closeAllPcs = () => {
    Object.keys(pcsRef.current).forEach(closePc);
  };

  // Student: close peer connections to examiner sockets that have left the room.
  // Connected ones are kept (the examiner's socket may just have been recycled and
  // the video is still flowing); they are closed when they stop working.
  const dropPcsForMissingExaminers = () => {
    Object.keys(pcsRef.current).forEach((key) => {
      const connId = key.split(":")[0];
      if (!examinerConnIdsRef.current.has(connId) && pcsRef.current[key]?.connectionState !== "connected") closePc(key);
    });
    setStudentPcStates((prev) => {
      const next: Record<string, RTCPeerConnectionState> = {};
      for (const [id, st] of Object.entries(prev)) if (examinerConnIdsRef.current.has(id)) next[id] = st;
      return next;
    });
  };

  const stopLocalMedia = () => {
    camStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    camStreamRef.current = null;
    screenStreamRef.current = null;
    setCamReady(false);
    setScreenReady(false);
  };

  const sendMediaState = (overrides?: Partial<MediaState>) => {
    if (isRecruiterView || wsRef.current?.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(
      JSON.stringify({
        type: "media_state",
        webcam_on: overrides?.webcam_on ?? Boolean(camStreamRef.current?.getVideoTracks().some((t) => t.readyState === "live")),
        mic_on: overrides?.mic_on ?? Boolean(camStreamRef.current?.getAudioTracks().some((t) => t.enabled && t.readyState === "live")),
        screen_on: overrides?.screen_on ?? Boolean(screenStreamRef.current?.getVideoTracks().some((t) => t.readyState === "live")),
        fullscreen: overrides?.fullscreen ?? Boolean(document.fullscreenElement),
      })
    );
  };

  // Student pushes WebRTC offer for one channel (`webcam` or `screen`) to one examiner connection
  const sendOfferForChannel = async (targetConnId: string, channel: StreamChannel) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN || isRecruiterView || terminatedRef.current) return;
    const stream = channel === "screen" ? screenStreamRef.current : camStreamRef.current;
    if (!stream || stream.getTracks().every((t) => t.readyState !== "live")) return;

    const key = `${targetConnId}:${channel}`;
    closePc(key);
    const pc = new RTCPeerConnection(RTC_CONFIG);
    pcsRef.current[key] = pc;
    iceQueuesRef.current[key] = [];

    stream.getTracks().forEach((track) => {
      if (track.readyState === "live") pc.addTrack(track, stream);
    });

    pc.onconnectionstatechange = () => {
      if (pcsRef.current[key] !== pc) return;
      const st = pc.connectionState;
      if ((st === "failed" || st === "closed" || st === "disconnected") && !examinerConnIdsRef.current.has(targetConnId)) {
        closePc(key); // examiner left for good
        setStudentPcStates((prev) => {
          const { [targetConnId]: _gone, ...rest } = prev;
          return rest;
        });
        return;
      }
      if (channel === "screen") setStudentPcStates((prev) => ({ ...prev, [targetConnId]: st }));
    };

    pc.onicecandidate = (ev) => {
      if (ev.candidate && ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: "webrtc_ice",
            channel,
            candidate: ev.candidate.toJSON(),
            target_conn_id: targetConnId,
          })
        );
      }
    };

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    ws.send(
      JSON.stringify({
        type: "webrtc_offer",
        channel,
        sdp: pc.localDescription?.toJSON(),
        target_conn_id: targetConnId,
      })
    );
  };

  const broadcastStreamsToExaminers = async (channels: StreamChannel[] = ["webcam", "screen"]) => {
    if (isRecruiterView || terminatedRef.current) return;
    for (const exConnId of Array.from(examinerConnIdsRef.current)) {
      for (const ch of channels) {
        await sendOfferForChannel(exConnId, ch).catch(() => {});
      }
    }
  };

  // Examiner accepts WebRTC offer for one channel
  const handleExaminerOffer = async (msg: any) => {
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
        remoteScreenStreamRef.current = stream;
        if (remoteScreenVideoRef.current) {
          remoteScreenVideoRef.current.srcObject = stream;
          remoteScreenVideoRef.current.play().catch(() => {});
        }
        setRemoteScreenLive(true);
        ev.track.onended = () => setRemoteScreenLive(false);
      } else {
        remoteCamStreamRef.current = stream;
        if (remoteCamVideoRef.current) {
          remoteCamVideoRef.current.srcObject = stream;
          remoteCamVideoRef.current.play().catch(() => {});
        }
        setRemoteCamLive(true);
        ev.track.onended = () => setRemoteCamLive(false);
      }
    };

    pc.onconnectionstatechange = () => {
      if (pcsRef.current[key] !== pc) return; // replaced by a newer connection
      if (channel === "screen") setRemoteScreenPcState(pc.connectionState);
      if (pc.connectionState === "connected") {
        dropStaleForChannel();
        if (channel === "screen") setRemoteScreenLive(true);
        else setRemoteCamLive(true);
      } else if (pc.connectionState === "failed" || pc.connectionState === "closed") {
        if (channel === "screen") setRemoteScreenLive(false);
        else setRemoteCamLive(false);
        if (pc.connectionState === "failed") scheduleStreamRetry(1500);
      } else if (pc.connectionState === "disconnected") {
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

  /** Examiner: ask the student for a fresh offer (ICE restart) at most every 5s. */
  const scheduleStreamRetry = (delayMs: number) => {
    if (streamRetryTimerRef.current) return;
    streamRetryTimerRef.current = window.setTimeout(() => {
      streamRetryTimerRef.current = null;
      if (Date.now() - lastStreamRetryAtRef.current < 5000) return;
      lastStreamRetryAtRef.current = Date.now();
      requestStudentStreams();
    }, delayMs);
  };

  const requestStudentStreams = (targetConnId?: string) => {
    if (!isRecruiterView || wsRef.current?.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(
      JSON.stringify({
        type: "webrtc_request_stream",
        channels: ["webcam", "screen"],
        target_conn_id: targetConnId || studentConnIdRef.current || undefined,
      })
    );
  };

  // Load interview details
  const loadInterview = () => {
    if (isPractice || !interviewId) return;
    apiFetch(`/api/interviews/${interviewId}`)
      .then((data) => {
        setIv(data);
        ivStatusRef.current = data.status || "";
        if (data.status === "terminated") {
          terminatedRef.current = true;
          setTerminatedInfo({
            reason: data.evaluation_report?.termination_reason || "tab_switch",
            detail: data.evaluation_report?.termination_detail || "Exam terminated due to proctoring violation.",
            at: data.evaluation_report?.terminated_at,
          });
          setConsentOk(true);
          stopLocalMedia();
          closeAllPcs();
        } else {
          setConsentOk((prev) => prev || isRecruiterView);
        }
        if (isRecruiterView && data.submissions?.[0]?.source_code) {
          setCode(data.submissions[0].source_code);
        } else if (data.question?.starter_code?.python) {
          setCode(data.question.starter_code.python);
        }
        if (data.technical_score !== null && data.technical_score !== undefined) setEvalTech(data.technical_score);
        else if (data.ai_auto_score !== null && data.ai_auto_score !== undefined) setEvalTech(data.ai_auto_score);
        if (data.communication_score !== null && data.communication_score !== undefined) setEvalComm(data.communication_score);
        setEvalSummary(data.evaluation_report?.summary || "");
        setTabSwitches(data.tab_switch_count ?? 0);
        setPasteAttempts(data.paste_count ?? 0);
        setFullscreenExits(data.fullscreen_exit_count ?? 0);
        if (data.live_room?.student_online) setStudentOnline(true);
        if (data.live_room?.face_count !== undefined) setRemoteFaceCount(data.live_room.face_count);
        if (data.live_room?.face_state) setRemoteFaceState(data.live_room.face_state);
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadInterview();
    return () => {
      stopLocalMedia();
      closeAllPcs();
      if (blurTimerRef.current) window.clearTimeout(blurTimerRef.current);
      if (fallbackReqTimerRef.current) window.clearTimeout(fallbackReqTimerRef.current);
    };
  }, [interviewId, isPractice]);

  // Student: re-check the exam status every 15s. Termination is also pushed over the
  // socket, but that message can be missed while the socket reconnects (or lands on a
  // different server instance), and the screen capture must stop either way.
  useEffect(() => {
    if (isPractice || !interviewId || isRecruiterView || !consentOk || terminatedInfo) return;
    if (iv?.status === "submitted" || iv?.status === "completed") return;
    const t = window.setInterval(() => {
      if (document.hidden || terminatedRef.current) return;
      // Status only: loadInterview() would also reset the code editor
      apiFetch(`/api/interviews/${interviewId}`)
        .then((data) => {
          if (data.status === "terminated" && !terminatedRef.current) {
            terminatedRef.current = true;
            setTerminatedInfo({
              reason: data.evaluation_report?.termination_reason || "examiner_terminated",
              detail: data.evaluation_report?.termination_detail || "Exam terminated.",
              at: data.evaluation_report?.terminated_at,
            });
            sendMediaState({ screen_on: false, webcam_on: false, mic_on: false });
            stopLocalMedia();
            closeAllPcs();
            setIv((prev: any) => (prev ? { ...prev, status: "terminated" } : prev));
          } else if (data.status === "submitted" || data.status === "completed") {
            sendMediaState({ screen_on: false, webcam_on: false, mic_on: false });
            stopLocalMedia();
            closeAllPcs();
            setIv((prev: any) => (prev ? { ...prev, status: data.status } : prev));
          }
        })
        .catch(() => {});
    }, 15000);
    return () => window.clearInterval(t);
  }, [isPractice, interviewId, isRecruiterView, consentOk, terminatedInfo, iv?.status]);

  // Strict exam termination (fires BOTH WebSocket frame + keepalive POST in <10ms!)
  const terminateExam = async (reason: string, detail: string) => {
    if (isPractice || !interviewId || terminatedRef.current) return;
    terminatedRef.current = true;
    const isTab = reason.includes("tab") || reason.includes("blur") || reason.includes("focus") || reason.includes("pagehide");
    const nextTabs = isTab ? tabSwitchesRef.current + 1 : tabSwitchesRef.current;
    setTabSwitches(nextTabs);
    setTerminatedInfo({ reason, detail, at: new Date().toISOString() });
    setProctorAlert(`EXAM TERMINATED — FAILED (0/100): ${detail}`);
    stopLocalMedia();
    closeAllPcs();

    const payload = {
      reason,
      detail,
      time_taken_seconds: elapsedRef.current,
      tab_switch_count: nextTabs,
      paste_count: pasteRef.current,
      fullscreen_exit_count: fsExitRef.current,
    };

    // 1. Instant WebSocket termination command (persists DB + broadcasts immediately!)
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      try {
        wsRef.current.send(JSON.stringify({ type: "terminate_exam", ...payload }));
      } catch {}
    }

    // 2. Redundant keepalive HTTP POST (succeeds even if tab closes immediately!)
    try {
      const token = getToken();
      const resp = await fetch(`/api/interviews/${interviewId}/terminate`, {
        method: "POST",
        keepalive: true,
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
      });
      if (resp.ok) {
        const res = await resp.json();
        setIv((prev: any) => (prev ? { ...prev, status: "terminated", technical_score: 0, evaluation_report: res.evaluation_report } : prev));
      }
    } catch {
      // WS call above already terminates & notifies examiner
    }

    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  // Timer tick
  useEffect(() => {
    if (!consentOk || iv?.status === "submitted" || iv?.status === "completed" || terminatedInfo) return;
    const t = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [consentOk, iv?.status, terminatedInfo]);

  // Pre-load local MediaPipe BlazeFace detector for Student
  useEffect(() => {
    if (isPractice || isRecruiterView) return;
    let alive = true;
    getLocalFaceDetector()
      .then(() => {
        if (alive) setFaceModelStatus("ready");
      })
      .catch(() => {
        if (alive) setFaceModelStatus("error");
      });
    return () => {
      alive = false;
    };
  }, [isPractice, isRecruiterView]);

  // Real-time AI Face Monitoring Loop (Pre-exam check + Strict Exam Enforcement)
  useEffect(() => {
    if (isPractice || isRecruiterView || !camReady || terminatedInfo) return;
    if (iv?.status === "submitted" || iv?.status === "completed") return;
    if (faceModelStatus !== "ready") return;

    let stopped = false;
    let detector: any = null;
    getLocalFaceDetector().then((d) => { detector = d; }).catch(() => {});

    const timer = window.setInterval(() => {
      if (stopped || !detector || terminatedRef.current || !captureCamRef.current) return;
      if (pickingScreenRef.current) return;

      const ts = Math.max(performance.now(), lastFaceTsRef.current + 1);
      lastFaceTsRef.current = ts;
      let res;
      try {
        res = evaluateFaceFrame(detector, captureCamRef.current, ts, consentOkRef.current ? faceBaselineRef.current : null);
      } catch {
        return;
      }

      if (res.state === "init") return;
      setFaceCount(res.count);
      setFaceState(res.state);

      let warning = "";
      if (consentOkRef.current) {
        // Active exam enforcement!
        if (res.state === "multiple_faces") {
          multiFaceStreakRef.current += 1;
          noFaceStreakRef.current = 0;
          movedStreakRef.current = 0;
          warning = `🚨 ${res.count} people detected in webcam! (${multiFaceStreakRef.current}/2)`;
          if (multiFaceStreakRef.current >= 2) {
            terminateExam(
              "multiple_faces",
              `Multiple people detected in front of webcam (${res.count} faces visible).`
            );
            return;
          }
        } else if (res.state === "no_face") {
          noFaceStreakRef.current += 1;
          multiFaceStreakRef.current = 0;
          movedStreakRef.current = 0;
          warning = `⚠ No face visible! Return to camera immediately (${noFaceStreakRef.current}/6)`;
          if (noFaceStreakRef.current >= 6) {
            terminateExam(
              "no_face",
              "Student left camera view / no face detected for ~3 seconds during the exam."
            );
            return;
          }
        } else if (res.state === "moved") {
          movedStreakRef.current += 1;
          multiFaceStreakRef.current = 0;
          noFaceStreakRef.current = 0;
          warning = `⚠ You moved out of position! Stay centered in webcam (${movedStreakRef.current}/6)`;
          if (movedStreakRef.current >= 6) {
            terminateExam(
              "face_moved",
              "Student moved significantly away from their exam position."
            );
            return;
          }
        } else {
          // 1 centered face OK — calibrate baseline if not locked yet!
          if (!faceBaselineRef.current && res.center && res.area) {
            faceBaselineRef.current = { cx: res.center.x, cy: res.center.y, area: res.area };
          }
          multiFaceStreakRef.current = 0;
          noFaceStreakRef.current = 0;
          movedStreakRef.current = 0;
        }
      } else {
        // Pre-exam check: continuously keep latest single-face center as candidate's baseline
        if (res.count === 1 && res.center && res.area) {
          faceBaselineRef.current = { cx: res.center.x, cy: res.center.y, area: res.area };
        }
      }

      setFaceAlert(warning);

      // Push live face status to examiner monitor
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: "face_status",
            face_count: res.count,
            face_state: res.state,
            warning,
          })
        );
      }
    }, 450);

    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [isPractice, isRecruiterView, camReady, faceModelStatus, terminatedInfo, iv?.status]);

  // Automatic WebSocket JPEG Live-Frame Fallback (guarantees examiner sees screen & cam even behind NAT/firewalls!)
  useEffect(() => {
    if (isPractice || isRecruiterView || terminatedInfo) return;
    if (!camReady && !screenReady) return;
    if (iv?.status === "submitted" || iv?.status === "completed") return;

    const timer = window.setInterval(() => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN || terminatedRef.current) return;
      if (examinerConnIdsRef.current.size === 0) return;

      // Only relay fallback frames for channels where any examiner PC isn't actively "connected"
      const exIds = Array.from(examinerConnIdsRef.current);
      const needScreen = screenReady && exIds.some((id) => pcsRef.current[`${id}:screen`]?.connectionState !== "connected");
      const needCam = camReady && exIds.some((id) => pcsRef.current[`${id}:webcam`]?.connectionState !== "connected");

      if (needScreen) {
        const frame = captureVideoFrame(captureScreenRef.current, 960, 0.55);
        if (frame) ws.send(JSON.stringify({ type: "screen_frame", data: frame }));
      }
      if (needCam) {
        const frame = captureVideoFrame(captureCamRef.current, 320, 0.55);
        if (frame) ws.send(JSON.stringify({ type: "cam_frame", data: frame }));
      }
    }, 750);

    return () => window.clearInterval(timer);
  }, [isPractice, isRecruiterView, camReady, screenReady, terminatedInfo, iv?.status]);

  // WebSocket signaling & presence
  useEffect(() => {
    if (isPractice || !interviewId) return;
    const token = getToken();
    if (!token) return;

    let cancelled = false;
    loadRtcConfig(token);

    const onMessage = async (ev: MessageEvent) => {
      if (cancelled) return;
      try {
        const msg = JSON.parse(ev.data);

        if (msg.type === "welcome") {
          myConnIdRef.current = msg.conn_id;
          const parts: WsParticipant[] = msg.participants || [];
          if (isRecruiterView) {
            const st = parts.find((p) => p.role === "student");
            setStudentOnline(Boolean(st));
            if (st) {
              studentConnIdRef.current = st.conn_id;
              setRemoteMediaState(st.media_state || {});
              if (st.media_state?.face_count !== undefined) setRemoteFaceCount(st.media_state.face_count);
              if (st.media_state?.face_state) setRemoteFaceState(st.media_state.face_state);
              // Single backup request after 2.2s if WebRTC didn't connect on student's automatic offer
              if (!fallbackReqTimerRef.current) {
                fallbackReqTimerRef.current = window.setTimeout(() => {
                  fallbackReqTimerRef.current = null;
                  if (!cancelled && (!remoteScreenLiveRef.current || !remoteCamLiveRef.current)) {
                    requestStudentStreams(st.conn_id);
                  }
                }, 2200);
              }
            }
          } else {
            examinerConnIdsRef.current = new Set(
              parts.filter((p) => p.role === "recruiter" || p.role === "admin").map((p) => p.conn_id)
            );
            dropPcsForMissingExaminers();
            if (camStreamRef.current || screenStreamRef.current) {
              await broadcastStreamsToExaminers(["webcam", "screen"]);
            }
          }
        } else if (msg.type === "presence") {
          const parts: WsParticipant[] = msg.participants || [];
          if (isRecruiterView) {
            const st = parts.find((p) => p.role === "student");
            setStudentOnline(Boolean(st));
            if (st) {
              studentConnIdRef.current = st.conn_id;
              setRemoteMediaState(st.media_state || {});
            } else {
              setWsRemoteCam("");
              setWsRemoteScreen("");
              // Keep peer connections: P2P video survives the student's socket being
              // recycled. If the student is really gone they fail and the status says so.
              studentConnIdRef.current = null;
            }
          } else {
            examinerConnIdsRef.current = new Set(
              parts.filter((p) => p.role === "recruiter" || p.role === "admin").map((p) => p.conn_id)
            );
            dropPcsForMissingExaminers();
            // Student is the SOLE WebRTC offerer when a new examiner joins!
            if (msg.event === "joined" && (msg.role === "recruiter" || msg.role === "admin") && msg.conn_id) {
              sendMediaState();
              if (camStreamRef.current) await sendOfferForChannel(msg.conn_id, "webcam").catch(() => {});
              if (screenStreamRef.current) await sendOfferForChannel(msg.conn_id, "screen").catch(() => {});
            }
          }
        } else if (msg.type === "webrtc_request_stream" && !isRecruiterView) {
          const senderConnId = msg.sender_conn_id;
          const channels: StreamChannel[] = Array.isArray(msg.channels) ? msg.channels : ["webcam", "screen"];
          if (senderConnId) {
            examinerConnIdsRef.current.add(senderConnId);
            for (const ch of channels) {
              await sendOfferForChannel(senderConnId, ch).catch(() => {});
            }
          }
        } else if (msg.type === "webrtc_offer" && isRecruiterView) {
          await handleExaminerOffer(msg);
        } else if (msg.type === "webrtc_answer" && !isRecruiterView) {
          const channel: StreamChannel = msg.channel === "screen" ? "screen" : "webcam";
          const key = `${msg.sender_conn_id || msg.sender_id}:${channel}`;
          const pc = pcsRef.current[key];
          if (pc && msg.sdp && pc.signalingState !== "stable") {
            await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
            await flushIceQueue(pc, iceQueuesRef.current[key] || (iceQueuesRef.current[key] = []));
          }
        } else if (msg.type === "webrtc_ice") {
          const channel: StreamChannel = msg.channel === "screen" ? "screen" : "webcam";
          const key = `${msg.sender_conn_id || msg.sender_id}:${channel}`;
          const pc = pcsRef.current[key];
          if (pc && msg.candidate) {
            await addIceCandidateSafely(pc, msg.candidate, iceQueuesRef.current[key] || (iceQueuesRef.current[key] = []));
          }
        } else if (msg.type === "media_state" && isRecruiterView && msg.sender_role === "student") {
          setStudentOnline(true);
          setRemoteMediaState((prev) => ({ ...prev, ...(msg.media_state || {}) }));
          if (msg.media_state?.screen_on === false) { setRemoteScreenLive(false); setWsRemoteScreen(""); }
          if (msg.media_state?.webcam_on === false) { setRemoteCamLive(false); setWsRemoteCam(""); }
        } else if (msg.type === "face_status" && isRecruiterView && msg.sender_role === "student") {
          setStudentOnline(true);
          setRemoteFaceCount(msg.face_count ?? 0);
          setRemoteFaceState(msg.face_state || "init");
          setRemoteFaceWarning(msg.warning || "");
        } else if (msg.type === "screen_frame" && isRecruiterView && msg.sender_role === "student" && typeof msg.data === "string") {
          setStudentOnline(true);
          setWsRemoteScreen(msg.data);
          setLastRemoteFrameAt(Date.now());
        } else if (msg.type === "cam_frame" && isRecruiterView && msg.sender_role === "student" && typeof msg.data === "string") {
          setStudentOnline(true);
          setWsRemoteCam(msg.data);
        } else if (msg.type === "chat") {
          setChat((c) => [...c, msg]);
        } else if (msg.type === "code_update" && msg.sender_id !== user?.id) {
          if (isRecruiterView) {
            setCode(msg.code);
            setLiveCodeReceivedAt(new Date().toLocaleTimeString());
          }
        } else if (msg.type === "proctor_event" && isRecruiterView) {
          if (typeof msg.tab_switch_count === "number") setTabSwitches(msg.tab_switch_count);
          if (typeof msg.paste_count === "number") setPasteAttempts(msg.paste_count);
          if (typeof msg.fullscreen_exit_count === "number") setFullscreenExits(msg.fullscreen_exit_count);
          if (msg.payload?.detail) {
            setProctorAlert(msg.payload.detail);
            setTimeout(() => setProctorAlert(""), 6000);
          }
        } else if (msg.type === "exam_terminated") {
          terminatedRef.current = true;
          setTerminatedInfo({
            reason: msg.reason || "tab_switch",
            detail: msg.detail || "Exam terminated due to proctoring violation.",
            at: msg.terminated_at,
          });
          setTabSwitches((prev) => Math.max(prev, msg.tab_switch_count ?? 0));
          setRemoteCamLive(false);
          setRemoteScreenLive(false);
          setWsRemoteCam("");
          setWsRemoteScreen("");
          if (!isRecruiterView) {
            stopLocalMedia();
            closeAllPcs();
          }
          setIv((prev: any) => (prev ? { ...prev, status: "terminated", technical_score: 0 } : prev));
        }
      } catch {
        // Ignore malformed frame
      }
    };

    const sock = createReconnectingSocket({
      url: () => buildInterviewWsUrl(interviewId, getToken() || token),
      onOpen: (ws) => {
        wsRef.current = ws;
        if (!isRecruiterView) sendMediaState();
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
      if (streamRetryTimerRef.current) window.clearTimeout(streamRetryTimerRef.current);
      streamRetryTimerRef.current = null;
      closeAllPcs();
      sock.stop();
      wsRef.current = null;
    };
  }, [interviewId, isPractice, isRecruiterView, user?.id]);

  // UNBREAKABLE 4-Layer Tab-Switch & Focus Termination (Student only, after consent)
  useEffect(() => {
    if (isPractice || !interviewId || isRecruiterView) return;

    const isActiveExam = () =>
      consentOkRef.current &&
      !terminatedRef.current &&
      !pickingScreenRef.current &&
      ivStatusRef.current !== "submitted" &&
      ivStatusRef.current !== "completed" &&
      ivStatusRef.current !== "terminated";

    const inFsGrace = () => Date.now() < fsGraceUntilRef.current;

    const onVisibility = () => {
      if (!isActiveExam() || inFsGrace()) return;
      if (document.hidden || document.visibilityState === "hidden") {
        terminateExam("tab_switch", "Candidate switched browser tab or minimized the exam window.");
      }
    };

    const onPageHide = () => {
      if (!isActiveExam()) return;
      terminateExam("tab_switch", "Candidate navigated away from or closed the exam tab.");
    };

    const onBlur = () => {
      if (!isActiveExam() || inFsGrace()) return;
      if (blurTimerRef.current) window.clearTimeout(blurTimerRef.current);
      blurTimerRef.current = window.setTimeout(() => {
        if (isActiveExam() && !inFsGrace() && (!document.hasFocus() || document.hidden)) {
          terminateExam("window_blur", "Candidate left the exam window (Alt+Tab / switched tab or app).");
        }
      }, 150);
    };

    const onFocus = () => {
      if (blurTimerRef.current) {
        window.clearTimeout(blurTimerRef.current);
        blurTimerRef.current = null;
      }
    };

    const onFsChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreen(active);
      sendMediaState({ fullscreen: active });
      if (!active && isActiveExam() && !inFsGrace()) {
        setFullscreenExits((n) => n + 1);
        setProctorAlert("Warning: Exited fullscreen mode — logged for examiner review.");
        setTimeout(() => setProctorAlert(""), 6000);
        apiFetch(`/api/interviews/${interviewId}/event`, {
          method: "POST",
          body: JSON.stringify({ event_type: "fullscreen_exit", severity: "warning", payload: { detail: "Exited fullscreen mode during live exam." } }),
        }).catch(() => {});
      }
    };

    // Layer 4: Watchdog every 350ms catches any dropped tab/focus event!
    const watchdog = window.setInterval(() => {
      if (!isActiveExam() || inFsGrace()) return;
      if (document.hidden || document.visibilityState === "hidden") {
        terminateExam("tab_switch", "Candidate switched browser tab or minimized the exam window.");
      } else if (!document.hasFocus()) {
        terminateExam("window_blur", "Candidate switched focus away from the exam window.");
      }
    }, 350);

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    document.addEventListener("fullscreenchange", onFsChange);
    return () => {
      window.clearInterval(watchdog);
      if (blurTimerRef.current) window.clearTimeout(blurTimerRef.current);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("fullscreenchange", onFsChange);
    };
  }, [interviewId, isPractice, isRecruiterView]);

  // Student media setup handlers
  const enableWebcam = async () => {
    setMediaError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setMediaError(
        window.isSecureContext
          ? "Your browser does not support webcam capture."
          : "Camera & Screen Share require http://localhost:5173 or HTTPS."
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 } }, audio: true });
      camStreamRef.current?.getTracks().forEach((t) => t.stop());
      camStreamRef.current = stream;
      if (captureCamRef.current) {
        captureCamRef.current.srcObject = stream;
        captureCamRef.current.play().catch(() => {});
      }
      setCamReady(true);
      setMicOn(true);
      sendMediaState({ webcam_on: true, mic_on: true });
      await broadcastStreamsToExaminers(["webcam"]);
    } catch (e: any) {
      setMediaError(`Webcam permission denied or unavailable: ${e?.message || "Allow camera & microphone in browser settings."}`);
    }
  };

  const enableScreenShare = async () => {
    setMediaError("");
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setMediaError(
        window.isSecureContext
          ? "Your browser does not support screen sharing."
          : "Screen Share requires http://localhost:5173 or HTTPS."
      );
      return;
    }
    pickingScreenRef.current = true;
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { cursor: "always" } as MediaTrackConstraints,
        audio: false,
      });
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = stream;
      if (captureScreenRef.current) {
        captureScreenRef.current.srcObject = stream;
        captureScreenRef.current.play().catch(() => {});
      }
      setScreenReady(true);

      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          setScreenReady(false);
          sendMediaState({ screen_on: false });
          Object.keys(pcsRef.current).filter((k) => k.endsWith(":screen")).forEach(closePc);
          if (consentOkRef.current && !terminatedRef.current) {
            setProctorAlert("Screen sharing stopped! Click 'Re-share Screen' immediately so the examiner can monitor you.");
            apiFetch(`/api/interviews/${interviewId}/event`, {
              method: "POST",
              body: JSON.stringify({ event_type: "screen_share_stopped", severity: "warning", payload: { detail: "Candidate stopped screen sharing during exam." } }),
            }).catch(() => {});
          }
        };
      }
      sendMediaState({ screen_on: true });
      await broadcastStreamsToExaminers(["screen"]);
    } catch (e: any) {
      setMediaError(`Screen share canceled or denied: ${e?.message || "Please share your screen to start the exam."}`);
    } finally {
      fsGraceUntilRef.current = Date.now() + 800;
      pickingScreenRef.current = false;
    }
  };

  const toggleMic = () => {
    const stream = camStreamRef.current;
    if (!stream) return;
    const next = !micOn;
    stream.getAudioTracks().forEach((t) => { t.enabled = next; });
    setMicOn(next);
    sendMediaState({ mic_on: next });
  };

  const enterFullscreen = () => {
    fsGraceUntilRef.current = Date.now() + 900;
    document.documentElement.requestFullscreen?.().catch(() => {});
  };

  const handleCodeChange = (v: string) => {
    if (terminatedInfo) return;
    setCode(v);
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "code_update", code: v }));
    }
  };

  const canStartExam =
    camReady &&
    screenReady &&
    consentChecked &&
    (faceModelStatus !== "ready" || faceCount === 1);

  const acceptConsentAndStart = async () => {
    if (!isPractice && (!camReady || !screenReady)) {
      setMediaError("Enable both Webcam & Screen Share before starting the monitored exam.");
      return;
    }
    if (!isPractice && faceModelStatus === "ready" && faceCount !== 1) {
      setMediaError(
        faceCount === 0
          ? "No face detected in webcam. Position your face clearly in the camera before starting."
          : `${faceCount} people detected in webcam. Only the student may be in front of the camera.`
      );
      return;
    }
    fsGraceUntilRef.current = Date.now() + 1200;
    if (interviewId && !isPractice) {
      await apiFetch(`/api/interviews/${interviewId}/consent`, { method: "POST" });
    }
    setConsentOk(true);
    consentOkRef.current = true;
    noFaceStreakRef.current = 0;
    movedStreakRef.current = 0;
    multiFaceStreakRef.current = 0;
    enterFullscreen();
    setTimeout(() => {
      sendMediaState();
      broadcastStreamsToExaminers(["webcam", "screen"]);
    }, 250);
  };

  const runCode = async () => {
    if (terminatedInfo) return;
    const res = await apiFetch("/api/interviews/compiler/execute", {
      method: "POST",
      body: JSON.stringify({ language, code, stdin }),
    });
    setRunOut(res);
  };

  const submitSolution = async () => {
    if (!interviewId || isPractice || terminatedInfo) return;
    setSubmitting(true);
    try {
      const res = await apiFetch(`/api/interviews/${interviewId}/submit-code`, {
        method: "POST",
        body: JSON.stringify({
          language,
          code,
          time_taken_seconds: Math.max(1, elapsed),
          tab_switch_count: tabSwitches,
          paste_count: pasteAttempts,
          fullscreen_exit_count: fullscreenExits,
        }),
      });
      setRunOut(res);
      sendMediaState({ screen_on: false, webcam_on: false, mic_on: false });
      stopLocalMedia();
      closeAllPcs();
      loadInterview();
    } catch (e: any) {
      setProctorAlert(e?.message || "Submission failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const askFollowups = async () => {
    if (!interviewId || isPractice) return;
    const res = await apiFetch(`/api/interviews/${interviewId}/ai-followup`, {
      method: "POST",
      body: JSON.stringify({ code, context: iv?.question?.title || "" }),
    });
    setAiFollowups(res.questions || []);
  };

  const sendChat = () => {
    if (!chatInput.trim() || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(JSON.stringify({ type: "chat", text: chatInput }));
    setChatInput("");
  };

  const saveEvaluation = async () => {
    if (!interviewId || isPractice) return;
    setEvalSavedMsg("");
    await apiFetch(`/api/interviews/${interviewId}/evaluate`, {
      method: "POST",
      body: JSON.stringify({
        technical_score: Number(evalTech),
        communication_score: Number(evalComm),
        summary: evalSummary,
        recommendation: Number(evalTech) >= 75 ? "hire" : Number(evalTech) === 0 ? "terminated_failed" : "needs_more_evidence",
      }),
    });
    setEvalSavedMsg("Final score saved (overriding AI / termination status where adjusted) & student notified!");
    loadInterview();
  };

  const examinerTerminate = async () => {
    if (!interviewId || !window.confirm("Terminate this student's exam right now and mark FAILED (0/100)?")) return;
    await terminateExam("examiner_terminated", "Terminated by examiner during live WebRTC monitoring.");
  };

  const allocSeconds = (iv?.duration_minutes || 45) * 60;
  const remainingSeconds = Math.max(0, allocSeconds - elapsed);
  const latestSub = iv?.submissions?.[0];
  const aiEval = latestSub?.ai_evaluation || iv?.evaluation_report?.ai_auto_evaluation;
  const isLocked = Boolean(terminatedInfo) && !isRecruiterView;
  const showingRemoteScreen = remoteScreenLive || Boolean(wsRemoteScreen);
  const examEnded = Boolean(terminatedInfo) || ["submitted", "completed", "terminated"].includes(iv?.status || "");

  // Examiner view: state of the student's screen share as it reaches this examiner
  const { status: remoteShareStatus, interruption: remoteShareInterruption } = useShareStatus({
    socketState,
    studentOnline,
    screenOn: Boolean(remoteMediaState?.screen_on),
    webrtcLive: remoteScreenLive,
    pcState: remoteScreenPcState,
    lastFrameAt: lastRemoteFrameAt,
    ended: examEnded,
  });

  // Student view: state of the student's own outgoing screen share
  const ownShareStatus: ShareStatus =
    examEnded || !screenReady || socketState === "closed"
      ? "disconnected"
      : socketState === "reconnecting"
        ? "reconnecting"
        : socketState === "connecting"
          ? "connecting"
          : Object.values(studentPcStates).some((st) => st === "failed" || st === "disconnected") &&
              !Object.values(studentPcStates).some((st) => st === "connected")
            ? "reconnecting"
            : "sharing";
  const shareStatus = isRecruiterView ? remoteShareStatus : ownShareStatus;
  const showingRemoteCam = remoteCamLive || Boolean(wsRemoteCam);
  const myFaceBadge = faceBadgeInfo(faceState, faceCount);
  const examinerFaceBadge = faceBadgeInfo(remoteFaceState, remoteFaceCount);

  return (
    <div className="min-h-screen graph-paper text-ink flex flex-col">
      {/* Always-mounted tiny offscreen capture videos for Student (Face AI + WS fallback never drop frames!) */}
      {!isPractice && !isRecruiterView && (
        <div style={{ position: "fixed", width: 1, height: 1, opacity: 0, pointerEvents: "none", overflow: "hidden", left: -10, top: -10 }}>
          <video ref={captureCamRef} autoPlay playsInline muted />
          <video ref={captureScreenRef} autoPlay playsInline muted />
        </div>
      )}

      <header
        className="border-b-[2.5px] border-ink px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-30"
        style={{ backgroundColor: "#FFFFFF" }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <Link to={isRecruiterView ? "/recruiter/exams" : "/student/interviews"} className="sb-btn-secondary py-1.5 px-3 text-xs whitespace-nowrap">
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </Link>
          <div className="min-w-0">
            <h1 className="font-display font-bold text-sm truncate flex items-center gap-2">
              {isPractice ? "Open Coding Compiler Sandbox" : iv?.title || "Live Monitored Coding Exam"}
              {!isPractice && !terminatedInfo && (
                <span className={`inline-flex items-center gap-1 rounded-full border-2 border-ink px-2 py-0.5 text-[10px] font-bold ${wsConnected ? "bg-peacock-200" : "bg-stone"}`}>
                  {wsConnected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                  {wsConnected ? "LIVE MONITOR" : socketState === "reconnecting" ? "RECONNECTING" : socketState === "closed" ? "DISCONNECTED" : "CONNECTING"}
                </span>
              )}
              {!isPractice && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full border-2 border-ink px-2 py-0.5 text-[10px] font-bold ${SHARE_STATUS_CLASS[shareStatus]}`}
                  role="status"
                  aria-live="polite"
                  title="Screen sharing status"
                >
                  <Monitor className="h-3 w-3" /> {SHARE_STATUS_LABEL[shareStatus]}
                </span>
              )}
              {terminatedInfo && (
                <span className="inline-flex items-center gap-1 rounded-full border-2 border-ink px-2 py-0.5 text-[10px] font-black text-white" style={{ backgroundColor: "#FF3D8B" }}>
                  TERMINATED · FAILED
                </span>
              )}
            </h1>
            <div className="text-[11px] font-bold flex flex-wrap items-center gap-2 text-ink/70 mt-0.5">
              <span className="inline-flex items-center gap-1 rounded-md border-2 border-ink bg-haldi-200 px-2 py-0.5 font-mono">
                <Clock className="h-3 w-3" /> Time: {fmtTime(iv?.time_taken_seconds && (isRecruiterView || terminatedInfo) ? iv.time_taken_seconds : elapsed)}
              </span>
              {!isPractice && !isRecruiterView && !terminatedInfo && (
                <span className="rounded-md border-2 border-ink bg-bsky-100 px-2 py-0.5 font-mono">
                  Left: {fmtTime(remainingSeconds)}
                </span>
              )}
              {!isPractice && (
                <span className={`rounded-md border-2 border-ink px-2 py-0.5 font-mono ${tabSwitches > 0 ? "bg-rani-200" : "bg-peacock-100"}`}>
                  <Eye className="h-3 w-3 inline mr-1" />
                  Tab Switches: {tabSwitches}
                </span>
              )}
              {!isPractice && (
                <span className={`rounded-md border-2 border-ink px-2 py-0.5 font-mono ${(isRecruiterView ? examinerFaceBadge : myFaceBadge).cls}`}>
                  <Users className="h-3 w-3 inline mr-1" />
                  {(isRecruiterView ? examinerFaceBadge : myFaceBadge).label}
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!isPractice && !isRecruiterView && consentOk && !terminatedInfo && !screenReady && (
            <button onClick={enableScreenShare} className="sb-btn-secondary py-1.5 text-xs" style={{ backgroundColor: "#FFE0EC" }}>
              <Monitor className="h-3.5 w-3.5" /> Re-share Screen
            </button>
          )}
          {!isPractice && !isRecruiterView && consentOk && !terminatedInfo && !isFullscreen && (
            <button onClick={enterFullscreen} className="sb-btn-secondary py-1.5 text-xs">
              <Maximize2 className="h-3.5 w-3.5" /> Fullscreen
            </button>
          )}
          <select className="sb-input py-1.5 text-xs w-28" value={language} onChange={(e) => setLanguage(e.target.value)} disabled={isLocked}>
            <option value="python">Python</option>
            <option value="c">C</option>
            <option value="cpp">C++</option>
            <option value="java">Java</option>
          </select>
          <button onClick={runCode} disabled={isLocked} className="sb-btn-secondary py-1.5 text-xs whitespace-nowrap disabled:opacity-50">
            <Play className="h-3.5 w-3.5" /> Run
          </button>
          {!isPractice && !isRecruiterView && (
            <button
              onClick={submitSolution}
              disabled={submitting || isLocked || iv?.status === "submitted" || iv?.status === "completed"}
              className="sb-btn-primary py-1.5 text-xs whitespace-nowrap disabled:opacity-50"
            >
              {terminatedInfo ? "Exam Terminated" : submitting ? "AI Grading…" : "Submit Exam"}
            </button>
          )}
        </div>
      </header>

      {(proctorAlert || faceAlert || (isRecruiterView && remoteFaceWarning)) && !terminatedInfo && (
        <div className="border-b-[2.5px] border-ink px-5 py-2 text-xs font-bold flex items-center gap-2" style={{ backgroundColor: "#FF3D8B", color: "#FFFFFF" }}>
          <AlertTriangle className="h-4 w-4 shrink-0" /> {faceAlert || (isRecruiterView ? remoteFaceWarning : "") || proctorAlert}
        </div>
      )}

      {/* Global Terminated Banner */}
      {terminatedInfo && (
        <div
          className="border-b-[3px] border-ink px-5 py-4 flex flex-wrap items-center justify-between gap-3"
          style={{ backgroundColor: "#FF3D8B", color: "#FFFFFF" }}
        >
          <div className="flex items-start gap-3">
            <AlertOctagon className="h-6 w-6 shrink-0 mt-0.5" />
            <div>
              <div className="font-display font-black text-base">EXAM TERMINATED — RESULT: FAILED (0 / 100)</div>
              <div className="text-xs font-bold opacity-95 mt-0.5">{terminatedInfo.detail}</div>
              {terminatedInfo.at && (
                <div className="text-[11px] font-mono opacity-85 mt-0.5">
                  Terminated at: {new Date(terminatedInfo.at).toLocaleString()} · Tab switches: {tabSwitches} · Reason: {terminatedInfo.reason}
                </div>
              )}
            </div>
          </div>
          {!isRecruiterView && (
            <Link to="/student/interviews" className="rounded-xl border-2 border-ink bg-white px-4 py-2 text-xs font-bold text-ink shadow-sticker-sm">
              Return to My Exams
            </Link>
          )}
        </div>
      )}

      {/* Student Pre-Exam Consent + Mandatory Webcam, Face Check & Screen Share */}
      {!consentOk && !terminatedInfo && (
        <div className="max-w-3xl mx-auto my-8 px-4 w-full">
          <div className="sb-card p-6 sm:p-7 space-y-5 bg-paper">
            <div className="space-y-1">
              <div className="flex items-center gap-2 font-display font-bold text-lg">
                <ShieldCheck className="h-5 w-5" /> Live AI-Proctored Exam Setup &amp; Strict Rules
              </div>
              <p className="text-xs font-medium text-ink/75">
                Connect your <b>Webcam + Mic</b> (with AI face check) and <b>Entire Screen Share</b>. The examiner monitors both live via WebRTC + WebSocket fallback.
              </p>
            </div>

            <div className="rounded-xl border-[2.5px] border-ink p-3.5 text-xs font-bold flex items-start gap-2.5" style={{ backgroundColor: "#FFE0EC" }}>
              <AlertOctagon className="h-5 w-5 shrink-0 text-ink mt-0.5" />
              <div>
                <div className="font-display font-black text-sm">STRICT AUTO-TERMINATION RULES (FAILED 0/100)</div>
                <ul className="font-medium mt-1 list-disc list-inside space-y-0.5">
                  <li><b>Tab switch / Alt+Tab / minimizing window</b> → IMMEDIATE termination &amp; FAIL.</li>
                  <li><b>2 or more people detected</b> in front of webcam → IMMEDIATE termination &amp; FAIL.</li>
                  <li><b>Moving away / leaving camera view</b> for ~3 seconds → IMMEDIATE termination &amp; FAIL.</li>
                </ul>
              </div>
            </div>

            {!window.isSecureContext && (
              <div className="rounded-xl border-2 border-ink bg-haldi-200 p-3 text-xs font-bold">
                Note: Browsers only allow Webcam &amp; Screen Share on <b>http://localhost:5173</b> or <b>HTTPS</b>. Open this app on localhost or HTTPS to grant permissions.
              </div>
            )}

            {mediaError && (
              <div className="rounded-xl border-2 border-ink bg-rani-200 p-3 text-xs font-bold text-ink">{mediaError}</div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Step 1: Webcam + Face Check */}
              <div className="rounded-2xl border-2 border-ink bg-stone p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-xs flex items-center gap-1.5"><Camera className="h-4 w-4" /> 1. Webcam &amp; AI Face Check</span>
                  <span className={`rounded-full border border-ink px-2 py-0.5 text-[10px] font-bold ${camReady ? "bg-peacock-200" : "bg-paper"}`}>
                    {camReady ? "CAM READY ✓" : "REQUIRED"}
                  </span>
                </div>
                <div className="relative aspect-video rounded-xl border-2 border-ink bg-ink overflow-hidden flex items-center justify-center">
                  <video ref={localCamVideoRef} autoPlay playsInline muted className={`w-full h-full object-cover ${camReady ? "opacity-100" : "opacity-0 pointer-events-none"}`} />
                  {!camReady && <span className="absolute text-[11px] font-bold text-white/65">Camera preview will appear here</span>}
                  {camReady && (
                    <span className={`absolute bottom-2 left-2 rounded border border-ink px-2 py-0.5 text-[10px] font-mono font-bold ${myFaceBadge.cls}`}>
                      {faceModelStatus === "loading" ? "Loading Face AI…" : faceModelStatus === "error" ? "Face AI unavailable" : myFaceBadge.label}
                    </span>
                  )}
                </div>
                <button type="button" onClick={enableWebcam} className="sb-btn-secondary w-full py-2 text-xs">
                  <Camera className="h-4 w-4" /> {camReady ? "Re-connect Webcam & Mic" : "Enable Webcam & Mic"}
                </button>
              </div>

              {/* Step 2: Screen Share */}
              <div className="rounded-2xl border-2 border-ink bg-stone p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-xs flex items-center gap-1.5"><Monitor className="h-4 w-4" /> 2. Share Entire Screen</span>
                  <span className={`rounded-full border border-ink px-2 py-0.5 text-[10px] font-bold ${screenReady ? "bg-peacock-200" : "bg-paper"}`}>
                    {screenReady ? "SHARING ✓" : "REQUIRED"}
                  </span>
                </div>
                <div className="relative aspect-video rounded-xl border-2 border-ink bg-ink overflow-hidden flex items-center justify-center">
                  <video ref={localScreenVideoRef} autoPlay playsInline muted className={`w-full h-full object-contain ${screenReady ? "opacity-100" : "opacity-0 pointer-events-none"}`} />
                  {!screenReady && <span className="absolute text-[11px] font-bold text-white/65">Choose “Entire Screen” when prompted</span>}
                </div>
                <button type="button" onClick={enableScreenShare} className="sb-btn-secondary w-full py-2 text-xs">
                  <Monitor className="h-4 w-4" /> {screenReady ? "Change Shared Screen" : "Share Entire Screen"}
                </button>
              </div>
            </div>

            <label className="flex items-start gap-2.5 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
                className="mt-0.5 h-4 w-4"
              />
              <span>
                I consent to live webcam, microphone, screen sharing, and local AI face monitoring during this exam, and I understand that <b>switching tabs, leaving the seat, or having a 2nd person in frame</b> will immediately terminate the exam and record a <b>FAILED (0/100)</b> score.
              </span>
            </label>

            <button
              onClick={acceptConsentAndStart}
              disabled={!canStartExam}
              className="sb-btn-primary w-full py-3 text-xs disabled:opacity-45"
            >
              {!camReady
                ? "Step 1: Enable Webcam & Mic"
                : !screenReady
                  ? "Step 2: Share Your Entire Screen"
                  : faceModelStatus === "ready" && faceCount !== 1
                    ? faceCount === 0
                      ? "Position Your Face Clearly in Webcam"
                      : `${faceCount} People Detected — Stay Alone to Start`
                    : !consentChecked
                      ? "Tick Consent Checkbox Above"
                      : "I Consent — Start Monitored Exam (Fullscreen)"}
            </button>
          </div>
        </div>
      )}

      {/* Locked Student Screen after Termination */}
      {isLocked && (
        <main className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-xl w-full sb-card p-8 text-center space-y-4" style={{ backgroundColor: "#FFE0EC" }}>
            <AlertOctagon className="h-14 w-14 mx-auto text-ink" />
            <h2 className="font-display font-black text-2xl">Exam Terminated — You Failed</h2>
            <p className="text-sm font-bold text-ink/85">{terminatedInfo?.detail}</p>
            <div className="grid grid-cols-3 gap-2 text-xs font-mono">
              <div className="rounded-xl border-2 border-ink bg-paper p-3">
                <div className="text-[10px] font-bold">RESULT</div>
                <div className="font-black text-base" style={{ color: "#E0303A" }}>FAILED</div>
              </div>
              <div className="rounded-xl border-2 border-ink bg-paper p-3">
                <div className="text-[10px] font-bold">SCORE</div>
                <div className="font-black text-base">0 / 100</div>
              </div>
              <div className="rounded-xl border-2 border-ink bg-paper p-3">
                <div className="text-[10px] font-bold">REASON</div>
                <div className="font-black text-[11px] uppercase">{terminatedInfo?.reason}</div>
              </div>
            </div>
            <p className="text-xs font-medium text-ink/75">
              Further code edits and submissions are locked. Your examiner has been notified immediately. Only an examiner can review and override this record.
            </p>
            <Link to="/student/interviews" className="sb-btn-primary inline-flex text-xs px-6 py-2.5">
              Back to My Exams
            </Link>
          </div>
        </main>
      )}

      {/* Main Active Workspace (Student Exam OR Examiner Live Monitor) */}
      {consentOk && !isLocked && (
        <main className="flex-1 p-4 lg:p-6 space-y-5 max-w-[1600px] w-full mx-auto">
          {/* Examiner Live WebRTC + WS Monitoring Panel */}
          {isRecruiterView && !isPractice && (
            <section className="sb-card p-4 space-y-3" style={{ backgroundColor: "#FFFFFF" }}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-display font-bold text-sm flex flex-wrap items-center gap-2">
                  <Monitor className="h-4 w-4" /> Examiner Live Monitoring (WebRTC + WebSocket)
                  <span className={`rounded-full border-2 border-ink px-2 py-0.5 text-[10px] font-bold ${studentOnline ? "bg-peacock-200" : "bg-stone"}`}>
                    {studentOnline ? "STUDENT ONLINE" : "WAITING FOR STUDENT"}
                  </span>
                  <span className={`rounded-full border-2 border-ink px-2 py-0.5 text-[10px] font-bold ${examinerFaceBadge.cls}`}>
                    {examinerFaceBadge.label}
                  </span>
                  {liveCodeReceivedAt && (
                    <span className="rounded-full border-2 border-ink bg-bsky-100 px-2 py-0.5 text-[10px] font-mono">
                      Code synced {liveCodeReceivedAt}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" onClick={() => requestStudentStreams()} className="sb-btn-secondary py-1 px-2.5 text-xs">
                    <RefreshCw className="h-3.5 w-3.5" /> Reconnect Video
                  </button>
                  <button type="button" onClick={() => setRemoteMuted((m) => !m)} className="sb-btn-secondary py-1 px-2.5 text-xs">
                    {remoteMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                    {remoteMuted ? "Unmute Mic" : "Mute Mic"}
                  </button>
                  {!terminatedInfo && (
                    <button
                      type="button"
                      onClick={examinerTerminate}
                      className="rounded-xl border-2 border-ink px-3 py-1 text-xs font-bold text-white"
                      style={{ backgroundColor: "#FF3D8B" }}
                    >
                      Terminate Exam (Fail)
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                {/* Student Screen Share */}
                <div className="lg:col-span-2 relative rounded-xl border-2 border-ink bg-ink overflow-hidden aspect-video max-h-[360px]">
                  <video
                    ref={remoteScreenVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className={`w-full h-full object-contain transition-opacity ${remoteScreenLive ? "opacity-100" : "opacity-0 pointer-events-none"}`}
                  />
                  {!remoteScreenLive && wsRemoteScreen && (
                    <img src={wsRemoteScreen} alt="Student live screen share" className="absolute inset-0 w-full h-full object-contain" />
                  )}
                  {!showingRemoteScreen && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-white/75 text-xs font-bold gap-1.5">
                      <Monitor className="h-7 w-7" />
                      <span>{studentOnline ? "Waiting for student screen share stream…" : "Waiting for student to start screen share"}</span>
                    </div>
                  )}
                  <div className="absolute top-2 left-2 rounded border border-white/40 bg-black/75 px-2 py-0.5 text-[10px] font-mono text-white flex items-center gap-1">
                    <Monitor className="h-3 w-3" /> {remoteScreenLive ? "SCREEN LIVE (WebRTC)" : wsRemoteScreen ? "SCREEN LIVE (WS)" : "SCREEN OFF"}
                  </div>
                  {remoteShareInterruption && (
                    <div className="absolute inset-x-2 bottom-10 rounded border-2 border-ink bg-rani-200 px-2 py-1 text-[11px] font-bold text-ink text-center" role="alert">
                      {remoteShareInterruption}
                    </div>
                  )}
                  {showingRemoteScreen && (
                    <button
                      type="button"
                      onClick={() => setExpandedRemote("screen")}
                      className="absolute bottom-2 right-2 rounded border border-white/40 bg-black/75 p-1.5 text-white"
                      title="Expand screen share"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {/* Student Webcam */}
                <div className="relative rounded-xl border-2 border-ink bg-ink overflow-hidden aspect-video lg:aspect-auto min-h-[200px] max-h-[360px]">
                  <video
                    ref={remoteCamVideoRef}
                    autoPlay
                    playsInline
                    muted={remoteMuted}
                    className={`w-full h-full object-cover transition-opacity ${remoteCamLive ? "opacity-100" : "opacity-0 pointer-events-none"}`}
                  />
                  {!remoteCamLive && wsRemoteCam && (
                    <img src={wsRemoteCam} alt="Student live webcam" className="absolute inset-0 w-full h-full object-cover" />
                  )}
                  {!showingRemoteCam && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-white/75 text-xs font-bold gap-1.5 p-3 text-center">
                      <Camera className="h-7 w-7" />
                      <span>{studentOnline ? "Waiting for student webcam stream…" : "Waiting for student webcam"}</span>
                    </div>
                  )}
                  <div className="absolute top-2 left-2 rounded border border-white/40 bg-black/75 px-2 py-0.5 text-[10px] font-mono text-white flex items-center gap-1">
                    <Camera className="h-3 w-3" /> {remoteCamLive ? "WEBCAM LIVE" : wsRemoteCam ? "WEBCAM (WS)" : "WEBCAM OFF"}
                  </div>
                  <div className="absolute bottom-2 left-2 rounded border border-white/40 bg-black/75 px-2 py-0.5 text-[10px] font-mono text-white">
                    FS: {remoteMediaState.fullscreen ? "ON" : "OFF"} · Mic: {remoteMediaState.mic_on ? "ON" : "OFF"}
                  </div>
                  {showingRemoteCam && (
                    <button
                      type="button"
                      onClick={() => setExpandedRemote("webcam")}
                      className="absolute bottom-2 right-2 rounded border border-white/40 bg-black/75 p-1.5 text-white"
                      title="Expand webcam"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </section>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
            <div className="xl:col-span-2 space-y-4">
              {iv?.question && (
                <div className="sb-card p-4 space-y-1 text-xs">
                  <div className="font-display font-bold text-sm flex flex-wrap items-center gap-2">
                    {iv.question.title}
                    <span className="rounded-full border-2 border-ink bg-haldi-200 px-2 py-0.5 text-[10px] uppercase">{iv.question.difficulty}</span>
                    {iv.status && <span className="rounded-full border-2 border-ink bg-peacock-100 px-2 py-0.5 text-[10px] uppercase">{iv.status}</span>}
                  </div>
                  <p className="text-ink/80 font-medium">{iv.question.prompt}</p>
                </div>
              )}

              <CodeEditorPanel
                language={language}
                value={code}
                readOnly={isLocked}
                onChange={handleCodeChange}
                onPasteAttempt={() => {
                  if (!isPractice && !isRecruiterView && interviewId && !terminatedRef.current) {
                    setPasteAttempts((n) => n + 1);
                    setProctorAlert("Paste attempt inside editor logged for examiner review.");
                    setTimeout(() => setProctorAlert(""), 5000);
                    apiFetch(`/api/interviews/${interviewId}/event`, {
                      method: "POST",
                      body: JSON.stringify({ event_type: "paste_attempt", severity: "warning", payload: { detail: "Paste attempt inside code editor." } }),
                    }).catch(() => {});
                  }
                }}
              />

              {/* AI Auto-Evaluation Score Card */}
              {(runOut?.ai_evaluation || aiEval) && (
                <div className="sb-card p-5 space-y-3" style={{ backgroundColor: "#CCF0ED" }}>
                  <div className="flex flex-wrap justify-between items-center gap-2">
                    <div className="font-display font-bold text-sm flex items-center gap-2">
                      <Sparkles className="h-4 w-4" /> AI Automatic Exam Grading
                    </div>
                    <span className="font-display text-2xl font-black font-mono">
                      {(runOut?.ai_auto_score ?? aiEval.ai_auto_score)}/100
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center text-xs">
                    <div className="rounded-xl border-2 border-ink bg-paper p-2">
                      <div className="text-[10px] font-bold">Tests (55%)</div>
                      <div className="font-mono font-black text-base">{(runOut?.ai_evaluation || aiEval).breakdown?.test_correctness}</div>
                    </div>
                    <div className="rounded-xl border-2 border-ink bg-paper p-2">
                      <div className="text-[10px] font-bold">Timing (15%)</div>
                      <div className="font-mono font-black text-base">{(runOut?.ai_evaluation || aiEval).breakdown?.timing_efficiency}</div>
                    </div>
                    <div className="rounded-xl border-2 border-ink bg-paper p-2">
                      <div className="text-[10px] font-bold">Code Quality (30%)</div>
                      <div className="font-mono font-black text-base">{(runOut?.ai_evaluation || aiEval).breakdown?.code_quality}</div>
                    </div>
                  </div>
                  <p className="text-xs font-medium">{(runOut?.ai_evaluation || aiEval).feedback}</p>
                  <div className="text-[11px] font-bold rounded-lg border-2 border-ink bg-paper px-3 py-1.5">
                    Proctoring Summary: {(runOut?.ai_evaluation || aiEval).proctoring_summary}
                  </div>
                  <div className="text-[10px] font-mono opacity-75">Graded by: {(runOut?.ai_evaluation || aiEval).provider_used}</div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="sb-card p-4 space-y-2">
                  <label className="text-xs font-bold">Custom Stdin</label>
                  <textarea className="sb-input font-mono text-xs h-24" value={stdin} onChange={(e) => setStdin(e.target.value)} />
                </div>
                <div className="sb-card p-4 space-y-2">
                  <div className="flex justify-between items-center text-xs">
                    <span className="font-bold">Execution Output</span>
                    {runOut && <span className="font-mono text-[10px]">{runOut.sandbox_backend} · {runOut.execution_time_ms}ms</span>}
                  </div>
                  {runOut ? (
                    runOut.test_results ? (
                      <div className="space-y-1 text-xs">
                        <div className="font-bold">Tests: {runOut.passed_tests}/{runOut.total_tests} passed ({runOut.score}%)</div>
                        {runOut.test_results.map((tr: any) => (
                          <div key={tr.case} className="font-mono text-[11px] flex justify-between">
                            <span>Case {tr.case} {tr.is_hidden ? "(hidden)" : ""}</span>
                            <span className="font-bold" style={{ color: tr.passed ? "#00A396" : "#E0303A" }}>{tr.passed ? "PASS" : tr.status}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <pre className="rounded-lg border-2 border-ink bg-ink p-2.5 text-[11px] font-mono text-haldi max-h-28 overflow-auto whitespace-pre-wrap">
                        {runOut.stdout || runOut.stderr || "(no output)"}
                      </pre>
                    )
                  ) : (
                    <p className="text-xs text-ink/60">Click Run to test inside the isolated Python sandbox.</p>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-4">
              {!isPractice && (
                <>
                  {/* Student Live Self-Preview Card */}
                  {!isRecruiterView && (
                    <div className="sb-card p-4 space-y-2.5 text-xs">
                      <div className="flex items-center justify-between font-bold">
                        <span className="flex items-center gap-1.5"><Camera className="h-4 w-4" /> Your Live AI Monitor</span>
                        <span className={`rounded-full border border-ink px-2 py-0.5 text-[10px] font-bold ${myFaceBadge.cls}`}>
                          {myFaceBadge.label}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div className="relative rounded-lg border-2 border-ink bg-ink overflow-hidden aspect-video">
                          <video ref={pipCamVideoRef} autoPlay playsInline muted className={`w-full h-full object-cover ${camReady ? "opacity-100" : "opacity-0"}`} />
                          {!camReady && <div className="absolute inset-0 flex items-center justify-center text-[10px] text-white/70">Cam off</div>}
                          <span className="absolute bottom-1 left-1 rounded bg-black/75 px-1 text-[9px] text-white font-mono">CAM</span>
                        </div>
                        <div className="relative rounded-lg border-2 border-ink bg-ink overflow-hidden aspect-video">
                          <video ref={pipScreenVideoRef} autoPlay playsInline muted className={`w-full h-full object-contain ${screenReady ? "opacity-100" : "opacity-0"}`} />
                          {!screenReady && <div className="absolute inset-0 flex items-center justify-center text-[10px] text-white/70">Screen off</div>}
                          <span className="absolute bottom-1 left-1 rounded bg-black/75 px-1 text-[9px] text-white font-mono">SCREEN</span>
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button type="button" onClick={toggleMic} className="sb-btn-secondary flex-1 py-1.5 text-[11px]">
                          {micOn ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
                          {micOn ? "Mute Mic" : "Unmute Mic"}
                        </button>
                        <button type="button" onClick={enableScreenShare} className="sb-btn-secondary flex-1 py-1.5 text-[11px]">
                          <Monitor className="h-3.5 w-3.5" /> {screenReady ? "Switch Screen" : "Share Screen"}
                        </button>
                      </div>
                      <div className="rounded-lg border-2 border-ink bg-haldi-200 px-2.5 py-1.5 text-[10px] font-bold">
                        Stay centered &amp; alone in view. Tab switching, leaving seat, or 2+ people instantly terminate this exam (FAILED 0/100).
                      </div>
                    </div>
                  )}

                  <div className="sb-card p-4 space-y-2 text-xs">
                    <div className="flex items-center justify-between font-bold">
                      <span className="flex items-center gap-1.5"><Eye className="h-4 w-4" /> Integrity Telemetry</span>
                      <span className={`rounded-full border border-ink px-2 py-0.5 text-[10px] ${terminatedInfo ? "bg-rani text-white" : "bg-peacock-200"}`}>
                        {terminatedInfo ? "FAILED" : "STRICT"}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-center font-mono text-[11px]">
                      <div className={`rounded-lg border-2 border-ink p-1.5 ${tabSwitches > 0 ? "bg-rani-200" : "bg-stone"}`}>
                        <div className="text-[9px] font-bold">TABS</div>
                        <div className="font-black text-sm">{tabSwitches}</div>
                      </div>
                      <div className="rounded-lg border-2 border-ink bg-stone p-1.5">
                        <div className="text-[9px] font-bold">PASTES</div>
                        <div className="font-black text-sm">{pasteAttempts}</div>
                      </div>
                      <div className="rounded-lg border-2 border-ink bg-stone p-1.5">
                        <div className="text-[9px] font-bold">FS EXIT</div>
                        <div className="font-black text-sm">{fullscreenExits}</div>
                      </div>
                    </div>
                  </div>

                  {isRecruiterView && (
                    <div className="sb-card p-4 space-y-3" style={{ backgroundColor: "#FFF1C2" }}>
                      <div className="font-display font-bold text-xs flex items-center gap-1.5">
                        <CheckCircle2 className="h-4 w-4" /> Examiner Final Marks (Override)
                      </div>
                      <p className="text-[11px] font-medium">
                        AI Auto-Score: <b>{iv?.ai_auto_score ?? "Not submitted yet"}</b>. Keep it, or adjust marks (including overturning a false-positive termination).
                      </p>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <label className="font-bold">Final Tech Score
                          <input type="number" min={0} max={100} className="sb-input mt-1 py-1 text-xs font-mono" value={evalTech} onChange={(e) => setEvalTech(Number(e.target.value))} />
                        </label>
                        <label className="font-bold">Comm Score
                          <input type="number" min={0} max={100} className="sb-input mt-1 py-1 text-xs font-mono" value={evalComm} onChange={(e) => setEvalComm(Number(e.target.value))} />
                        </label>
                      </div>
                      <textarea className="sb-input text-xs h-20" placeholder="Examiner notes / reason for override…" value={evalSummary} onChange={(e) => setEvalSummary(e.target.value)} />
                      <button onClick={saveEvaluation} className="sb-btn-primary w-full text-xs">Save Final Score &amp; Notify Student</button>
                      {evalSavedMsg && <div className="text-[11px] font-bold text-ink">{evalSavedMsg}</div>}
                    </div>
                  )}

                  <div className="sb-card p-4 space-y-2">
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-xs flex items-center gap-1"><Sparkles className="h-3.5 w-3.5" /> AI Follow-Up Prompts</span>
                      <button onClick={askFollowups} className="text-xs font-bold underline">Generate</button>
                    </div>
                    {aiFollowups.map((q, i) => (
                      <div key={i} className="rounded-lg border-2 border-ink bg-bsky-100 p-2.5 text-xs font-medium">{q}</div>
                    ))}
                  </div>

                  <div className="sb-card p-4 space-y-2">
                    <div className="font-bold text-xs">Live Exam Chat</div>
                    <div className="h-28 overflow-y-auto space-y-1.5 text-xs">
                      {chat.map((c, i) => (
                        <div key={i} className="rounded-lg border border-ink/20 bg-stone px-2.5 py-1.5">
                          <b>{c.sender_name}:</b> {c.text}
                        </div>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <input className="sb-input text-xs py-1.5" value={chatInput} onChange={(e) => setChatInput(e.target.value)} placeholder="Type message…" onKeyDown={(e) => e.key === "Enter" && sendChat()} />
                      <button onClick={sendChat} className="sb-btn-primary py-1.5 px-3"><Send className="h-3.5 w-3.5" /></button>
                    </div>
                  </div>
                </>
              )}

              <div className="rounded-xl border-2 border-ink bg-paper p-3 text-[11px] font-medium flex gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                Python runs inside an isolated `-I` subprocess with AST safety checks &amp; timeout. Configure `SANDBOX_URL` for C, C++ &amp; Java.
              </div>
            </div>
          </div>
        </main>
      )}

      {/* Expanded Remote Feed Modal (Examiner) */}
      {expandedRemote && (
        <div className="fixed inset-0 z-[999] flex items-center justify-center p-4" style={{ backgroundColor: "rgba(27,20,70,0.85)" }}>
          <div className="w-full max-w-5xl rounded-2xl border-[3px] border-ink bg-ink p-4 space-y-3 shadow-sticker-lg">
            <div className="flex items-center justify-between text-white text-sm font-bold">
              <span>Live Student {expandedRemote === "screen" ? "Screen Share" : "Webcam"}</span>
              <button type="button" onClick={() => setExpandedRemote(null)} className="rounded-lg border-2 border-white px-3 py-1 text-xs">Close</button>
            </div>
            {(expandedRemote === "screen" ? remoteScreenLive : remoteCamLive) ? (
              <video
                autoPlay
                playsInline
                muted={expandedRemote === "screen" ? true : remoteMuted}
                ref={(el) => {
                  if (el) {
                    el.srcObject = expandedRemote === "screen" ? remoteScreenStreamRef.current : remoteCamStreamRef.current;
                    el.play().catch(() => {});
                  }
                }}
                className="w-full max-h-[75vh] object-contain rounded-xl bg-black"
              />
            ) : (
              <img
                src={expandedRemote === "screen" ? wsRemoteScreen : wsRemoteCam}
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
