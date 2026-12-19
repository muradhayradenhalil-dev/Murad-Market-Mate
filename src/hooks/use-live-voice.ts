import { claimMicrophone, releaseMicrophone } from "@/lib/microphone-session";
import { mediaProblem } from "@/lib/device-permissions";
import { useCallback, useEffect, useRef, useState } from "react";

export type LiveEvent = {
  type: string;
  reason?: string;
  error?: { message?: string };
  data?: string;
  mimeType?: string;
  [key: string]: unknown;
};

type LiveState = {
  status: "idle" | "connecting" | "connected" | "stopping" | "closed";
  error: string | null;
  hasConnected: boolean;
  finalized: boolean | null;
  muted: boolean;
  playbackBlocked: boolean;
};
const initialState: LiveState = { status: "idle", error: null, hasConnected: false, finalized: null, muted: false, playbackBlocked: false };

export function useLiveVoice(options: { url?: string; startPayload?: Record<string, string>; onEvent?: (event: LiveEvent) => void | Promise<void> } = {}) {
  const microphoneOwner = useRef(Symbol("live"));
  const audioRef = useRef<HTMLAudioElement>(null);
  const controller = useRef<ReturnType<typeof createLiveVoice> | null>(null);
  const mounted = useRef(false);
  const latest = useRef(options);
  const [call, setCall] = useState(initialState);
  useEffect(() => { latest.current = options; });
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; const voice = controller.current; controller.current = null; voice?.stop(); releaseMicrophone(microphoneOwner.current); };
  }, []);

  const start = useCallback(() => {
    if (!mounted.current || controller.current) return;
    let endpoint: URL;
    try {
      endpoint = new URL(latest.current.url ?? "/api/live", window.location.href);
      if (endpoint.protocol === "https:") endpoint.protocol = "wss:";
      if (endpoint.protocol === "http:") endpoint.protocol = "ws:";
    } catch { setCall((p) => ({ ...p, error: "Invalid voice connection URL." })); return; }
    if (!claimMicrophone(microphoneOwner.current)) { setCall((p) => ({ ...p, error: "mic:busy" })); return; }
    const voice = createLiveVoice({
      url: endpoint.href,
      startPayload: latest.current.startPayload ?? {},
      onEvent(event) {
        if (!mounted.current || controller.current !== voice) return;
        if (event.type === "app.connected") setCall((p) => ({ ...p, status: "connected", hasConnected: true }));
        else if (event.type === "app.stopping") setCall((p) => ({ ...p, status: "stopping", playbackBlocked: false }));
        else if (event.type === "app.closed") { releaseMicrophone(microphoneOwner.current); controller.current = null; setCall((p) => ({ ...p, status: "closed", muted: false, playbackBlocked: false })); }
        else if (event.type === "app.playback.blocked" || event.type === "app.playback.resumed") setCall((p) => ({ ...p, playbackBlocked: event.type === "app.playback.blocked" }));
        else if (["app.error", "error"].includes(event.type)) setCall((p) => ({ ...p, error: event.error?.message ?? "Voice request failed." }));
        try { void Promise.resolve(latest.current.onEvent?.(event)).catch(() => console.error("Live UI event handler failed")); }
        catch { console.error("Live UI event handler failed"); }
      },
    });
    controller.current = voice;
    setCall({ ...initialState, status: "connecting" });
    void voice.start();
  }, []);
  const stop = useCallback(() => controller.current?.stop(), []);
  const setMuted = useCallback((muted: boolean) => { if (controller.current?.setMuted(muted)) setCall((p) => ({ ...p, muted })); }, []);
  const resumePlayback = useCallback(() => { void controller.current?.resumePlayback(); }, []);
  return { ...call, audioRef, start, stop, setMuted, resumePlayback };
}

type LiveOptions = { url: string; startPayload: Record<string, string>; onEvent: (event: LiveEvent) => void };

function pcmBase64(input: Float32Array) {
  const bytes = new Uint8Array(input.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < input.length; i++) view.setInt16(i * 2, Math.max(-1, Math.min(1, input[i] ?? 0)) * 0x7fff, true);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 4096) binary += String.fromCharCode(...bytes.subarray(i, i + 4096));
  return btoa(binary);
}

function createLiveVoice(options: LiveOptions) {
  let state: "idle" | "starting" | "active" | "stopping" | "closed" = "idle";
  let socket: WebSocket | undefined;
  let context: AudioContext | undefined;
  let microphone: MediaStream | undefined;
  let source: MediaStreamAudioSourceNode | undefined;
  let processor: ScriptProcessorNode | undefined;
  let sink: GainNode | undefined;
  let muted = false;
  let nextAudioTime = 0;
  const playing = new Set<AudioBufferSourceNode>();

  function send(event: object) { if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(event)); }
  function stopAudio() {
    microphone?.getTracks().forEach((track) => track.stop());
    for (const item of playing) { try { item.stop(); } catch { /* already stopped */ } }
    playing.clear();
    processor?.disconnect(); source?.disconnect(); sink?.disconnect();
    if (context && context.state !== "closed") void context.close();
  }
  function release() {
    if (state === "closed") return;
    state = "closed";
    window.removeEventListener("pagehide", stop);
    stopAudio(); socket?.close();
    options.onEvent({ type: "app.closed" });
  }
  function stop() {
    if (state === "stopping" || state === "closed") return;
    state = "stopping";
    send({ type: "session.close" });
    options.onEvent({ type: "app.stopping" });
    setTimeout(release, 250);
  }
  function fail(message: string) {
    if (state === "stopping" || state === "closed") return;
    options.onEvent({ type: "app.error", error: { message } });
    stop();
  }
  async function resumePlayback() {
    if (!context) return;
    try { await context.resume(); options.onEvent({ type: "app.playback.resumed" }); }
    catch { options.onEvent({ type: "app.playback.blocked" }); }
  }
  function playAudio(data: string, mimeType = "audio/pcm;rate=24000") {
    if (!context || state === "stopping" || state === "closed") return;
    try {
      const binary = atob(data);
      const samples = Math.floor(binary.length / 2);
      const rate = Number(/rate=(\d+)/.exec(mimeType)?.[1]) || 24000;
      const buffer = context.createBuffer(1, samples, rate);
      const channel = buffer.getChannelData(0);
      for (let i = 0; i < samples; i++) channel[i] = ((binary.charCodeAt(i * 2) | (binary.charCodeAt(i * 2 + 1) << 8)) << 16 >> 16) / 0x8000;
      const item = context.createBufferSource();
      item.buffer = buffer; item.connect(context.destination);
      const when = Math.max(context.currentTime + 0.03, nextAudioTime);
      item.start(when); nextAudioTime = when + buffer.duration;
      playing.add(item); item.onended = () => { playing.delete(item); item.disconnect(); };
    } catch { options.onEvent({ type: "app.error", error: { message: "Voice audio could not be played" } }); }
  }

  async function start() {
    if (state !== "idle") return;
    state = "starting";
    window.addEventListener("pagehide", stop);
    try {
      microphone = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
      context = new AudioContext({ sampleRate: 16000 });
      await context.resume();
      source = context.createMediaStreamSource(microphone);
      processor = context.createScriptProcessor(4096, 1, 1);
      sink = context.createGain(); sink.gain.value = 0;
      source.connect(processor); processor.connect(sink); sink.connect(context.destination);
      processor.onaudioprocess = (event) => {
        if (state !== "active" || muted || socket?.readyState !== WebSocket.OPEN) return;
        send({ type: "app.audio", data: pcmBase64(event.inputBuffer.getChannelData(0)) });
      };
      socket = new WebSocket(options.url);
      socket.onopen = () => send({ ...options.startPayload, type: "app.start" });
      socket.onmessage = ({ data }) => {
        try {
          const event = JSON.parse(data) as LiveEvent;
          if (event.type === "app.connected") { state = "active"; options.onEvent(event); return; }
          if (event.type === "app.audio" && event.data) { playAudio(event.data, event.mimeType); return; }
          if (event.type === "app.interrupted") { for (const item of playing) item.stop(); playing.clear(); nextAudioTime = 0; return; }
          options.onEvent(event);
          if (event.type === "app.error") stop();
        } catch { fail("Invalid voice event"); }
      };
      socket.onerror = () => fail("Voice connection failed");
      socket.onclose = () => { if (state !== "stopping" && state !== "closed") fail("Voice connection closed"); else release(); };
    } catch (error) {
      // "mic:<problem>" lets the assistant show localized steps for allowing the microphone.
      const problem = mediaProblem(error, Boolean(navigator.mediaDevices?.getUserMedia));
      fail(problem !== "other" ? `mic:${problem}` : error instanceof Error ? error.message : "Microphone startup failed");
    }
  }
  function setMuted(value: boolean) {
    if (state !== "starting" && state !== "active") return false;
    muted = value; microphone?.getAudioTracks().forEach((track) => { track.enabled = !value; });
    return true;
  }
  return { start, stop, setMuted, resumePlayback };
}
