import { useAppStore } from '../store/useAppStore';
import type { VoiceParticipant } from '../store/useAppStore';
import { api } from './api';
import { socketClient } from './socket';
import type { WebRtcSignalPayload } from './socket';
import { playVoiceJoinSound, playVoiceLeaveSound, stopRingtone } from './sound';

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' }
];

if (import.meta.env.VITE_TURN_URL) {
  ICE_SERVERS.push({
    urls: import.meta.env.VITE_TURN_URL,
    username: import.meta.env.VITE_TURN_USER || undefined,
    credential: import.meta.env.VITE_TURN_PASS || undefined
  });
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: ICE_SERVERS
};

interface PeerEntry {
  pc: RTCPeerConnection;
  audioEl: HTMLAudioElement;
  screenAudioEl?: HTMLAudioElement;
  gainNode?: GainNode;
  analyser?: AnalyserNode;
  source?: MediaStreamAudioSourceNode;
  remoteStream?: MediaStream;
  cameraSenders: RTCRtpSender[];
  screenSenders: RTCRtpSender[];
  pendingCandidates: RTCIceCandidateInit[];
  makingOffer: boolean;
  polite: boolean;
}

class VoiceManager {
  private localStream: MediaStream | null = null;
  private processedStream: MediaStream | null = null;
  private micFilterNodes: {
    source: MediaStreamAudioSourceNode;
    gain: GainNode;
    hp: BiquadFilterNode;
    comp: DynamicsCompressorNode;
    dest: MediaStreamAudioDestinationNode;
  } | null = null;
  private localCameraStream: MediaStream | null = null;
  private localScreenStream: MediaStream | null = null;
  private remoteCameraStreams = new Map<string, MediaStream>();
  private remoteScreenStreams = new Map<string, MediaStream>();
  private peerStreamKinds = new Map<string, Record<string, 'camera' | 'screen'>>();
  private screenWatchers = new Set<string>();
  private watchRetryTimer: ReturnType<typeof setInterval> | null = null;
  private audioCtx: AudioContext | null = null;
  private localAnalyser: AnalyserNode | null = null;
  private peers = new Map<string, PeerEntry>();
  private meterInterval: ReturnType<typeof setInterval> | null = null;
  private statsInterval: ReturnType<typeof setInterval> | null = null;
  private cachedIceServers: RTCIceServer[] | null = null;
  private cachedIceAt = 0;
  private pttActive = false;
  private lastKnownChannelId: string | null = null;
  private lastKnownPeerIds = new Set<string>();

  constructor() {
    socketClient.setVoiceHandlers(
      (voiceStates) => this.handleVoiceStatesSync(voiceStates),
      (fromUserId, channelId, signal) => this.handleSignal(fromUserId, channelId, signal)
    );

    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', (e) => {
        const { audioSettings, activeVoiceChannelId } = useAppStore.getState();
        if (!activeVoiceChannelId || audioSettings.inputMode !== 'ptt') return;
        if (e.code === audioSettings.pttKey || e.key === audioSettings.pttKey) {
          this.pttActive = true;
          this.applyLocalTrackEnabled();
        }
      });
      window.addEventListener('keyup', (e) => {
        const { audioSettings, activeVoiceChannelId } = useAppStore.getState();
        if (!activeVoiceChannelId || audioSettings.inputMode !== 'ptt') return;
        if (e.code === audioSettings.pttKey || e.key === audioSettings.pttKey) {
          this.pttActive = false;
          this.applyLocalTrackEnabled();
        }
      });
    }
  }

  setPttActive(active: boolean) {
    const { audioSettings, activeVoiceChannelId } = useAppStore.getState();
    if (!activeVoiceChannelId || audioSettings.inputMode !== 'ptt') return;
    if (this.pttActive === active) return;
    this.pttActive = active;
    this.applyLocalTrackEnabled();
  }

  getCameraStreamForUser(userId: string): MediaStream | null {
    const myId = useAppStore.getState().currentUser?.id;
    if (userId === myId) {
      return this.localCameraStream;
    }
    return this.remoteCameraStreams.get(userId) || null;
  }

  getScreenStreamForUser(userId: string): MediaStream | null {
    const myId = useAppStore.getState().currentUser?.id;
    if (userId === myId) {
      return this.localScreenStream;
    }
    return this.remoteScreenStreams.get(userId) || null;
  }

  getVideoStreamForUser(userId: string): MediaStream | null {
    return this.getScreenStreamForUser(userId) || this.getCameraStreamForUser(userId);
  }

  private buildLocalStreamKinds(): Record<string, 'camera' | 'screen'> {
    const kinds: Record<string, 'camera' | 'screen'> = {};
    if (this.localCameraStream) {
      kinds[this.localCameraStream.id] = 'camera';
    }
    if (this.localScreenStream) {
      kinds[this.localScreenStream.id] = 'screen';
    }
    return kinds;
  }

  private ensureAudioContext(): AudioContext | null {
    try {
      if (!this.audioCtx) {
        const Ctx = window.AudioContext || (window as any).webkitAudioContext;
        if (!Ctx) return null;
        this.audioCtx = new Ctx();
      }
      if (this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().catch(() => {});
      }
      const { outputDeviceId } = useAppStore.getState().audioSettings;
      if (outputDeviceId && outputDeviceId !== 'default') {
        const ctxAny = this.audioCtx as any;
        if (typeof ctxAny.setSinkId === 'function') {
          ctxAny.setSinkId(outputDeviceId).catch(() => {});
        }
      }
      return this.audioCtx;
    } catch {
      return null;
    }
  }

  private buildMicPipeline(stream: MediaStream) {
    const ctx = this.ensureAudioContext();
    if (this.micFilterNodes) {
      try {
        this.micFilterNodes.source.disconnect();
        this.micFilterNodes.gain.disconnect();
        this.micFilterNodes.hp.disconnect();
        this.micFilterNodes.comp.disconnect();
      } catch {
        // ignore
      }
      this.micFilterNodes = null;
    }
    if (!ctx) {
      this.processedStream = null;
      this.localAnalyser = null;
      return;
    }
    const { inputVolume } = useAppStore.getState().audioSettings;
    const src = ctx.createMediaStreamSource(stream);
    const gain = ctx.createGain();
    gain.gain.value = Math.max(0, Math.min(2, (inputVolume ?? 100) / 100));

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 85;
    hp.Q.value = 0.7;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -24;
    comp.knee.value = 24;
    comp.ratio.value = 6;
    comp.attack.value = 0.005;
    comp.release.value = 0.2;

    const dest = ctx.createMediaStreamDestination();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;

    src.connect(gain);
    gain.connect(hp);
    hp.connect(comp);
    comp.connect(dest);
    comp.connect(analyser);

    this.micFilterNodes = { source: src, gain, hp, comp, dest };
    this.processedStream = dest.stream;
    this.localAnalyser = analyser;
  }

  private async acquireMicStream(): Promise<MediaStream | null> {
    const s = useAppStore.getState().audioSettings;
    const deviceId = s.inputDeviceId;
    const ec = s.echoCancellation !== false;
    const ns = s.noiseSuppression !== false;
    const agc = s.autoGainControl !== false;
    const attempts: MediaStreamConstraints[] = [];
    if (deviceId && deviceId !== 'default') {
      attempts.push({
        audio: {
          deviceId: { ideal: deviceId },
          echoCancellation: ec,
          noiseSuppression: ns,
          autoGainControl: agc
        }
      });
    }
    attempts.push({
      audio: {
        echoCancellation: ec,
        noiseSuppression: ns,
        autoGainControl: agc
      }
    });
    attempts.push({ audio: true });

    for (const constraints of attempts) {
      try {
        return await navigator.mediaDevices.getUserMedia(constraints);
      } catch (err) {
        console.warn('[Voice] getUserMedia attempt failed:', constraints, err);
      }
    }
    return null;
  }

  private async ensureIceServers(): Promise<RTCIceServer[]> {
    const now = Date.now();
    if (this.cachedIceServers && now - this.cachedIceAt < 10 * 60 * 1000) {
      return this.cachedIceServers;
    }
    try {
      const res = await api.getIceServers();
      if (Array.isArray(res.iceServers) && res.iceServers.length > 0) {
        this.cachedIceServers = res.iceServers;
        this.cachedIceAt = now;
        return res.iceServers;
      }
    } catch {
      // Fallback to static config
    }
    return ICE_SERVERS;
  }

  async joinChannel(channelId: string) {
    const store = useAppStore.getState();
    if (store.activeVoiceChannelId === channelId) return;

    stopRingtone();
    if (store.incomingCall?.dmId === channelId) {
      store.setIncomingCall(null);
    }

    await this.ensureIceServers();

    if (store.activeVoiceChannelId) {
      this.cleanupMediaAndPeers();
    }

    const stream = await this.acquireMicStream();
    if (stream) {
      this.localStream = stream;
      this.buildMicPipeline(stream);
    } else {
      console.warn('[Voice] Microphone unavailable, joining in listen-only mode');
      this.localStream = null;
      this.processedStream = null;
      this.localAnalyser = null;
    }

    store.setActiveVoiceChannelId(channelId);
    this.applyLocalTrackEnabled();
    socketClient.joinVoice(channelId);
    this.syncMuteDeafen();
    this.startMeters();
    playVoiceJoinSound();
  }

  leaveChannel() {
    const store = useAppStore.getState();
    if (!store.activeVoiceChannelId) return;

    this.stopMeters();
    this.cleanupMediaAndPeers();
    if (this.micFilterNodes) {
      try {
        this.micFilterNodes.source.disconnect();
        this.micFilterNodes.hp.disconnect();
        this.micFilterNodes.comp.disconnect();
      } catch {
        // ignore
      }
      this.micFilterNodes = null;
    }
    this.processedStream = null;
    if (this.localStream) {
      this.localStream.getTracks().forEach((t) => t.stop());
      this.localStream = null;
    }
    this.localAnalyser = null;
    if (store.currentUser) {
      store.setUserSpeaking(store.currentUser.id, false);
    }

    store.setActiveVoiceChannelId(null);
    store.setVoicePingMs(null);
    store.setLocalMediaState({ isCameraOn: false, isScreenSharing: false });
    socketClient.leaveVoice();
    playVoiceLeaveSound();
  }

  private clearWatchRetryTimer() {
    if (this.watchRetryTimer) {
      clearInterval(this.watchRetryTimer);
      this.watchRetryTimer = null;
    }
  }

  private cleanupMediaAndPeers() {
    this.clearWatchRetryTimer();
    if (this.localCameraStream) {
      this.localCameraStream.getTracks().forEach((t) => t.stop());
      this.localCameraStream = null;
    }
    if (this.localScreenStream) {
      this.localScreenStream.getTracks().forEach((t) => t.stop());
      this.localScreenStream = null;
    }
    this.remoteCameraStreams.clear();
    this.remoteScreenStreams.clear();
    this.peerStreamKinds.clear();
    this.screenWatchers.clear();
    this.cleanupPeers();
    const store = useAppStore.getState();
    store.setWatchedStreamUserId(null);
    store.setLocalMediaState({ isCameraOn: false, isScreenSharing: false });
  }

  private async renegotiatePeer(peerUserId: string, channelId: string) {
    const entry = this.peers.get(peerUserId);
    if (!entry) return;
    entry.makingOffer = true;
    try {
      const offer = await entry.pc.createOffer();
      await entry.pc.setLocalDescription(offer);
      socketClient.sendWebRtcSignal(peerUserId, channelId, {
        type: 'offer',
        sdp: offer,
        streamKinds: this.buildLocalStreamKinds()
      });
    } catch (err) {
      console.error('[Voice] Renegotiate failed:', err);
    } finally {
      entry.makingOffer = false;
    }
  }

  async toggleCamera() {
    const store = useAppStore.getState();
    const chId = store.activeVoiceChannelId;
    if (!chId) return;

    if (this.localCameraStream) {
      this.localCameraStream.getTracks().forEach((t) => t.stop());
      this.localCameraStream = null;
      for (const [peerId, entry] of this.peers.entries()) {
        for (const s of entry.cameraSenders) {
          try {
            entry.pc.removeTrack(s);
          } catch {
            // ignore
          }
        }
        entry.cameraSenders = [];
        await this.renegotiatePeer(peerId, chId);
      }
      store.setLocalMediaState({ isCameraOn: false });
      this.syncMuteDeafen();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }
      });
      this.localCameraStream = stream;
      const track = stream.getVideoTracks()[0];
      if (track) {
        track.onended = () => {
          if (this.localCameraStream) this.toggleCamera();
        };
      }
      for (const [peerId, entry] of this.peers.entries()) {
        const senders: RTCRtpSender[] = [];
        stream.getTracks().forEach((t) => senders.push(entry.pc.addTrack(t, stream)));
        entry.cameraSenders = senders;
        await this.renegotiatePeer(peerId, chId);
      }
      store.setLocalMediaState({ isCameraOn: true });
      this.syncMuteDeafen();
    } catch (err) {
      console.warn('[Voice] Camera unavailable:', err);
    }
  }

  async startScreenShare(opts: { resolution?: '720p' | '1080p' | 'source'; fps?: 15 | 30 | 60; audio?: boolean } = {}) {
    const store = useAppStore.getState();
    const chId = store.activeVoiceChannelId;
    if (!chId) return;

    if (this.localScreenStream) {
      await this.stopScreenShare();
    }

    const res = opts.resolution || '1080p';
    const fps = opts.fps || 30;
    const videoConstraint: MediaTrackConstraints =
      res === 'source'
        ? { frameRate: { ideal: fps } }
        : res === '1080p'
          ? { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: fps } }
          : { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: fps } };

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: videoConstraint,
        audio: opts.audio !== false
      });
      this.localScreenStream = stream;
      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          this.stopScreenShare();
        };
      }
      for (const [peerId, entry] of this.peers.entries()) {
        if (!this.screenWatchers.has(peerId)) continue;
        const senders: RTCRtpSender[] = [];
        stream.getTracks().forEach((t) => senders.push(entry.pc.addTrack(t, stream)));
        entry.screenSenders = senders;
        await this.renegotiatePeer(peerId, chId);
      }
      store.setLocalMediaState({ isScreenSharing: true });
      this.syncMuteDeafen();
    } catch (err) {
      console.warn('[Voice] Screen share canceled/unavailable:', err);
    }
  }

  async stopScreenShare() {
    const store = useAppStore.getState();
    const chId = store.activeVoiceChannelId;
    if (!this.localScreenStream) return;

    this.localScreenStream.getTracks().forEach((t) => t.stop());
    this.localScreenStream = null;
    this.screenWatchers.clear();

    if (chId) {
      for (const [peerId, entry] of this.peers.entries()) {
        if (entry.screenSenders.length === 0) continue;
        for (const s of entry.screenSenders) {
          try {
            entry.pc.removeTrack(s);
          } catch {
            // ignore
          }
        }
        entry.screenSenders = [];
        await this.renegotiatePeer(peerId, chId);
      }
    }
    store.setLocalMediaState({ isScreenSharing: false });
    this.syncMuteDeafen();
  }

  watchStream(streamerUserId: string) {
    const store = useAppStore.getState();
    const chId = store.activeVoiceChannelId;
    const myId = store.currentUser?.id;
    if (!chId || !streamerUserId || streamerUserId === myId) return;

    if (store.watchedStreamUserId && store.watchedStreamUserId !== streamerUserId) {
      this.stopWatchingStream();
    }

    this.clearWatchRetryTimer();
    store.setWatchedStreamUserId(streamerUserId);
    socketClient.sendWebRtcSignal(streamerUserId, chId, { type: 'stream-watch' });

    let attempts = 0;
    this.watchRetryTimer = setInterval(() => {
      const cur = useAppStore.getState();
      if (
        cur.activeVoiceChannelId !== chId ||
        cur.watchedStreamUserId !== streamerUserId ||
        this.remoteScreenStreams.has(streamerUserId) ||
        attempts >= 3
      ) {
        this.clearWatchRetryTimer();
        return;
      }
      attempts++;
      socketClient.sendWebRtcSignal(streamerUserId, chId, { type: 'stream-watch' });
    }, 2000);
  }

  stopWatchingStream() {
    this.clearWatchRetryTimer();
    const store = useAppStore.getState();
    const prev = store.watchedStreamUserId;
    const chId = store.activeVoiceChannelId;
    if (!prev) return;

    store.setWatchedStreamUserId(null);
    this.remoteScreenStreams.delete(prev);
    const entry = this.peers.get(prev);
    if (entry?.screenAudioEl) {
      try {
        entry.screenAudioEl.pause();
        entry.screenAudioEl.srcObject = null;
        entry.screenAudioEl.remove();
      } catch {
        // ignore
      }
      entry.screenAudioEl = undefined;
    }
    store.bumpMediaVersion();

    if (chId) {
      socketClient.sendWebRtcSignal(prev, chId, { type: 'stream-unwatch' });
    }
  }

  private getOutgoingAudioStream(): MediaStream | null {
    const useNs = useAppStore.getState().audioSettings.noiseSuppression !== false;
    if (useNs && this.processedStream && this.processedStream.getAudioTracks().length > 0) {
      return this.processedStream;
    }
    return this.localStream;
  }

  async updateNoiseSuppression() {
    const track = this.getOutgoingAudioStream()?.getAudioTracks()[0] || null;
    if (!track) return;
    this.applyLocalTrackEnabled();
    for (const entry of this.peers.values()) {
      const sender = entry.pc
        .getSenders()
        .find((s) => s.track?.kind === 'audio' && !entry.screenSenders.includes(s));
      if (sender) {
        try {
          await sender.replaceTrack(track);
        } catch {
          // ignore
        }
      }
    }
  }

  private applyLocalTrackEnabled() {
    const { isMuted, isDeafened, audioSettings, activeVoiceChannelId, voiceStates, currentUser } = useAppStore.getState();
    const myParticipant = activeVoiceChannelId
      ? (voiceStates[activeVoiceChannelId] || []).find((p) => p.userId === currentUser?.id)
      : undefined;
    const blockedByStage = myParticipant?.stageSpeaker === false;
    const allowedByMode = audioSettings.inputMode === 'vad' || this.pttActive;
    const enabled = !isMuted && !isDeafened && !blockedByStage && allowedByMode;
    this.localStream?.getAudioTracks().forEach((t) => {
      t.enabled = enabled;
    });
    this.processedStream?.getAudioTracks().forEach((t) => {
      t.enabled = enabled;
    });
  }

  syncMuteDeafen() {
    this.applyLocalTrackEnabled();
    const { isMuted, isDeafened, isCameraOn, isScreenSharing, activeVoiceChannelId } = useAppStore.getState();
    for (const [peerId] of this.peers.entries()) {
      this.applyPeerGain(peerId);
    }
    if (activeVoiceChannelId) {
      socketClient.updateVoiceState({
        muted: isMuted,
        deafened: isDeafened,
        camera: isCameraOn,
        screen: isScreenSharing
      });
    }
  }

  updateInputVolume() {
    const { inputVolume } = useAppStore.getState().audioSettings;
    if (this.micFilterNodes?.gain) {
      this.micFilterNodes.gain.gain.value = Math.max(0, Math.min(2, (inputVolume ?? 100) / 100));
    }
  }

  async switchInputDevice() {
    if (!useAppStore.getState().activeVoiceChannelId) return;
    const newStream = await this.acquireMicStream();
    if (!newStream) return;
    const oldStream = this.localStream;
    this.localStream = newStream;
    this.buildMicPipeline(newStream);
    await this.updateNoiseSuppression();
    if (oldStream) {
      oldStream.getTracks().forEach((t) => t.stop());
    }
  }

  async applyMicConstraints() {
    const s = useAppStore.getState().audioSettings;
    const track = this.localStream?.getAudioTracks()[0];
    if (track?.applyConstraints) {
      try {
        await track.applyConstraints({
          echoCancellation: s.echoCancellation !== false,
          noiseSuppression: s.noiseSuppression !== false,
          autoGainControl: s.autoGainControl !== false
        });
      } catch {
        // ignore unsupported constraints
      }
    }
    await this.updateNoiseSuppression();
  }

  toggleLocalMute(userId: string) {
    useAppStore.getState().toggleLocalMuteUser(userId);
    this.applyPeerGain(userId);
  }

  updatePeerVolume(userId: string, volume: number) {
    useAppStore.getState().setUserVolume(userId, volume);
    this.applyPeerGain(userId);
  }

  updateStreamVolume(userId: string, volume: number) {
    useAppStore.getState().setStreamVolume(userId, volume);
    this.applyPeerGain(userId);
  }

  applyAllOutputSettings() {
    const { audioSettings } = useAppStore.getState();
    const sinkId = !audioSettings.outputDeviceId || audioSettings.outputDeviceId === 'default'
      ? ''
      : audioSettings.outputDeviceId;

    if (this.audioCtx) {
      const ctxAny = this.audioCtx as any;
      if (typeof ctxAny.setSinkId === 'function') {
        ctxAny.setSinkId(sinkId).catch(() => {});
      }
    }

    for (const [peerId, entry] of this.peers.entries()) {
      this.applyPeerGain(peerId);
      const el = entry.audioEl as any;
      if (typeof el.setSinkId === 'function') {
        el.setSinkId(sinkId).catch(() => {});
      }
      if (entry.screenAudioEl) {
        const sEl = entry.screenAudioEl as any;
        if (typeof sEl.setSinkId === 'function') {
          sEl.setSinkId(sinkId).catch(() => {});
        }
      }
    }
  }

  private applyPeerGain(userId: string) {
    const entry = this.peers.get(userId);
    if (!entry) return;
    const { isDeafened, userVolumes, localMutedUserIds, streamVolumes, audioSettings } = useAppStore.getState();
    const isLocallyMuted = Boolean(localMutedUserIds[userId]);
    const userVol = (userVolumes[userId] ?? 100) / 100;
    const streamVol = (streamVolumes[userId] ?? 100) / 100;
    const masterVol = (audioSettings.outputVolume ?? 100) / 100;
    const finalGain = isDeafened || isLocallyMuted ? 0 : userVol * masterVol;
    const finalStreamGain = isDeafened ? 0 : streamVol * masterVol;

    if (entry.gainNode) {
      entry.gainNode.gain.value = finalGain;
    } else {
      entry.audioEl.volume = Math.min(1, finalGain);
    }
    if (entry.screenAudioEl) {
      entry.screenAudioEl.muted = isDeafened;
      entry.screenAudioEl.volume = Math.min(1, finalStreamGain);
    }
  }

  private cleanupPeers() {
    const store = useAppStore.getState();
    for (const [peerId, entry] of this.peers.entries()) {
      try {
        entry.pc.close();
        entry.audioEl.pause();
        entry.audioEl.srcObject = null;
        entry.audioEl.remove();
        if (entry.screenAudioEl) {
          entry.screenAudioEl.pause();
          entry.screenAudioEl.srcObject = null;
          entry.screenAudioEl.remove();
        }
      } catch {
        // ignore
      }
      store.setUserSpeaking(peerId, false);
    }
    this.peers.clear();
  }

  private createPeerConnection(peerUserId: string, channelId: string): PeerEntry {
    const pc = new RTCPeerConnection({
      iceServers: this.cachedIceServers || RTC_CONFIG.iceServers
    });
    const audioEl = document.createElement('audio');
    audioEl.autoplay = true;
    (audioEl as any).playsInline = true;
    document.body.appendChild(audioEl);

    const { audioSettings } = useAppStore.getState();
    if (typeof (audioEl as any).setSinkId === 'function' && audioSettings.outputDeviceId !== 'default') {
      (audioEl as any).setSinkId(audioSettings.outputDeviceId).catch(() => {});
    }

    const myId = useAppStore.getState().currentUser?.id || '';
    const entry: PeerEntry = {
      pc,
      audioEl,
      cameraSenders: [],
      screenSenders: [],
      pendingCandidates: [],
      makingOffer: false,
      polite: myId < peerUserId
    };
    this.peers.set(peerUserId, entry);

    const outgoingAudio = this.getOutgoingAudioStream();
    if (outgoingAudio) {
      outgoingAudio.getTracks().forEach((track) => {
        pc.addTrack(track, outgoingAudio);
      });
    } else {
      pc.addTransceiver('audio', { direction: 'recvonly' });
    }
    if (this.localCameraStream) {
      this.localCameraStream.getTracks().forEach((track) => {
        entry.cameraSenders.push(pc.addTrack(track, this.localCameraStream!));
      });
    }
    if (this.localScreenStream && this.screenWatchers.has(peerUserId)) {
      this.localScreenStream.getTracks().forEach((track) => {
        entry.screenSenders.push(pc.addTrack(track, this.localScreenStream!));
      });
    }

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        socketClient.sendWebRtcSignal(peerUserId, channelId, {
          type: 'ice',
          candidate: ev.candidate
        });
      }
    };

    pc.ontrack = (ev) => {
      const incomingStream = ev.streams[0];
      const streamId = incomingStream?.id;
      const knownKind = streamId ? this.peerStreamKinds.get(peerUserId)?.[streamId] : undefined;

      if (ev.track.kind === 'video') {
        const videoStream = new MediaStream([ev.track]);
        const store = useAppStore.getState();
        let kind: 'camera' | 'screen' = knownKind || 'camera';
        if (!knownKind) {
          const p = (store.voiceStates[channelId] || []).find((x) => x.userId === peerUserId);
          if (
            p?.screen &&
            store.watchedStreamUserId === peerUserId &&
            (!p.camera || this.remoteCameraStreams.has(peerUserId))
          ) {
            kind = 'screen';
          }
        }

        if (kind === 'screen') {
          this.remoteScreenStreams.set(peerUserId, videoStream);
          if (store.watchedStreamUserId === peerUserId) {
            this.clearWatchRetryTimer();
          }
        } else {
          this.remoteCameraStreams.set(peerUserId, videoStream);
        }
        store.bumpMediaVersion();

        ev.track.onended = () => {
          if (this.remoteScreenStreams.get(peerUserId) === videoStream) {
            this.remoteScreenStreams.delete(peerUserId);
            useAppStore.getState().bumpMediaVersion();
          }
          if (this.remoteCameraStreams.get(peerUserId) === videoStream) {
            this.remoteCameraStreams.delete(peerUserId);
            useAppStore.getState().bumpMediaVersion();
          }
        };
        return;
      }

      if (knownKind === 'screen') {
        const screenAudioStream = new MediaStream([ev.track]);
        if (!entry.screenAudioEl) {
          const sa = document.createElement('audio');
          sa.autoplay = true;
          (sa as any).playsInline = true;
          document.body.appendChild(sa);
          entry.screenAudioEl = sa;
        }
        entry.screenAudioEl.srcObject = screenAudioStream;
        entry.screenAudioEl.muted = useAppStore.getState().isDeafened;
        entry.screenAudioEl.play().catch(() => {});
        return;
      }

      const stream = incomingStream || new MediaStream([ev.track]);
      entry.remoteStream = stream;
      audioEl.srcObject = stream;
      audioEl.play().catch(() => {});

      const ctx = this.ensureAudioContext();
      if (ctx && !entry.source) {
        try {
          const source = ctx.createMediaStreamSource(stream);
          const gainNode = ctx.createGain();
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(gainNode);
          gainNode.connect(analyser);
          analyser.connect(ctx.destination);
          entry.source = source;
          entry.gainNode = gainNode;
          entry.analyser = analyser;
          audioEl.muted = true;
          this.applyPeerGain(peerUserId);
        } catch {
          this.applyPeerGain(peerUserId);
        }
      } else {
        this.applyPeerGain(peerUserId);
      }
    };

    return entry;
  }

  private async handleVoiceStatesSync(voiceStates: Record<string, VoiceParticipant[]>) {
    const store = useAppStore.getState();
    const myId = store.currentUser?.id;
    const chId = store.activeVoiceChannelId;
    if (!myId || !chId) {
      this.lastKnownChannelId = null;
      this.lastKnownPeerIds.clear();
      return;
    }

    const participants = voiceStates[chId] || [];
    const peerIds = new Set(participants.filter((p) => p.userId !== myId).map((p) => p.userId));

    if (this.lastKnownChannelId === chId && !store.isDeafened) {
      let someoneJoined = false;
      let someoneLeft = false;
      for (const id of peerIds) {
        if (!this.lastKnownPeerIds.has(id)) someoneJoined = true;
      }
      for (const id of this.lastKnownPeerIds) {
        if (!peerIds.has(id)) someoneLeft = true;
      }
      if (someoneJoined) playVoiceJoinSound();
      else if (someoneLeft) playVoiceLeaveSound();
    }
    this.lastKnownChannelId = chId;
    this.lastKnownPeerIds = new Set(peerIds);

    if (store.watchedStreamUserId) {
      const watchedP = participants.find((p) => p.userId === store.watchedStreamUserId);
      if (!watchedP || !watchedP.screen) {
        this.remoteScreenStreams.delete(store.watchedStreamUserId);
        store.setWatchedStreamUserId(null);
        store.bumpMediaVersion();
      }
    }

    for (const [peerId, entry] of this.peers.entries()) {
      if (!peerIds.has(peerId)) {
        try {
          entry.pc.close();
          entry.audioEl.pause();
          entry.audioEl.srcObject = null;
          entry.audioEl.remove();
          if (entry.screenAudioEl) {
            entry.screenAudioEl.pause();
            entry.screenAudioEl.srcObject = null;
            entry.screenAudioEl.remove();
          }
        } catch {
          // ignore
        }
        this.peers.delete(peerId);
        this.remoteCameraStreams.delete(peerId);
        this.remoteScreenStreams.delete(peerId);
        this.peerStreamKinds.delete(peerId);
        this.screenWatchers.delete(peerId);
        store.setUserSpeaking(peerId, false);
        store.bumpMediaVersion();
      }
    }

    for (const peerId of peerIds) {
      if (this.peers.has(peerId)) continue;
      const entry = this.createPeerConnection(peerId, chId);
      if (myId < peerId) {
        try {
          const offer = await entry.pc.createOffer();
          await entry.pc.setLocalDescription(offer);
          socketClient.sendWebRtcSignal(peerId, chId, {
            type: 'offer',
            sdp: offer,
            streamKinds: this.buildLocalStreamKinds()
          });
        } catch (err) {
          console.error('[Voice] Failed to create offer:', err);
        }
      }
    }
  }

  private async handleSignal(fromUserId: string, channelId: string, signal: WebRtcSignalPayload) {
    const store = useAppStore.getState();
    if (store.activeVoiceChannelId !== channelId) return;

    if (signal.type === 'stream-watch') {
      this.screenWatchers.add(fromUserId);
      const entry = this.peers.get(fromUserId);
      if (this.localScreenStream && entry) {
        if (entry.screenSenders.length === 0) {
          const senders: RTCRtpSender[] = [];
          this.localScreenStream.getTracks().forEach((t) => senders.push(entry.pc.addTrack(t, this.localScreenStream!)));
          entry.screenSenders = senders;
        }
        await this.renegotiatePeer(fromUserId, channelId);
      }
      return;
    }

    if (signal.type === 'stream-unwatch') {
      this.screenWatchers.delete(fromUserId);
      const entry = this.peers.get(fromUserId);
      if (entry && entry.screenSenders.length > 0) {
        for (const s of entry.screenSenders) {
          try {
            entry.pc.removeTrack(s);
          } catch {
            // ignore
          }
        }
        entry.screenSenders = [];
        await this.renegotiatePeer(fromUserId, channelId);
      }
      return;
    }

    let entry = this.peers.get(fromUserId);
    if (!entry) {
      entry = this.createPeerConnection(fromUserId, channelId);
    }

    const flushPendingCandidates = async (target: PeerEntry) => {
      if (target.pendingCandidates.length === 0) return;
      const queued = target.pendingCandidates.splice(0, target.pendingCandidates.length);
      for (const c of queued) {
        try {
          await target.pc.addIceCandidate(new RTCIceCandidate(c));
        } catch {
          // ignore stale candidate
        }
      }
    };

    try {
      if (signal.type === 'offer' && signal.sdp) {
        const offerCollision = entry.makingOffer || entry.pc.signalingState !== 'stable';
        if (!entry.polite && offerCollision) {
          return;
        }
        if (signal.streamKinds) {
          this.peerStreamKinds.set(fromUserId, signal.streamKinds);
        }
        await entry.pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
        await flushPendingCandidates(entry);
        const answer = await entry.pc.createAnswer();
        await entry.pc.setLocalDescription(answer);
        socketClient.sendWebRtcSignal(fromUserId, channelId, { type: 'answer', sdp: answer });
      } else if (signal.type === 'answer' && signal.sdp) {
        if (signal.streamKinds) {
          this.peerStreamKinds.set(fromUserId, signal.streamKinds);
        }
        await entry.pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
        await flushPendingCandidates(entry);
      } else if (signal.type === 'ice' && signal.candidate) {
        if (!entry.pc.remoteDescription) {
          entry.pendingCandidates.push(signal.candidate);
        } else {
          await entry.pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
        }
      }
    } catch (err) {
      console.error('[Voice] Signal error:', err);
    }
  }

  async getVoiceDiagnostics(): Promise<{
    avgRttMs: number | null;
    packetLossPct: number | null;
    bitrateKbps: number | null;
    codec: string;
    peers: Array<{ userId: string; state: string; rttMs: number | null }>;
  }> {
    const peersOut: Array<{ userId: string; state: string; rttMs: number | null }> = [];
    const rtts: number[] = [];
    let totalPacketsLost = 0;
    let totalPacketsReceived = 0;
    let totalBytesSentOrRecv = 0;
    let codec = 'Opus 48kHz';

    for (const [userId, entry] of this.peers.entries()) {
      let peerRtt: number | null = null;
      try {
        const report = await entry.pc.getStats();
        report.forEach((stat: any) => {
          if (stat.type === 'candidate-pair' && stat.state === 'succeeded' && typeof stat.currentRoundTripTime === 'number') {
            peerRtt = Math.round(stat.currentRoundTripTime * 1000);
            rtts.push(peerRtt);
          }
          if (stat.type === 'inbound-rtp' && stat.kind === 'audio') {
            if (typeof stat.packetsLost === 'number') totalPacketsLost += Math.max(0, stat.packetsLost);
            if (typeof stat.packetsReceived === 'number') totalPacketsReceived += Math.max(0, stat.packetsReceived);
            if (typeof stat.bytesReceived === 'number') totalBytesSentOrRecv += stat.bytesReceived;
          }
          if (stat.type === 'outbound-rtp' && stat.kind === 'audio') {
            if (typeof stat.bytesSent === 'number') totalBytesSentOrRecv += stat.bytesSent;
          }
          if (stat.type === 'codec' && typeof stat.mimeType === 'string' && stat.mimeType.startsWith('audio/')) {
            const name = stat.mimeType.replace('audio/', '').toUpperCase();
            codec = stat.clockRate ? `${name} ${Math.round(stat.clockRate / 1000)}kHz` : name;
          }
        });
      } catch {
        // ignore stats error
      }
      peersOut.push({
        userId,
        state: entry.pc.connectionState || 'connecting',
        rttMs: peerRtt
      });
    }

    const totalPkts = totalPacketsLost + totalPacketsReceived;
    const packetLossPct = totalPkts > 0 ? Number(((totalPacketsLost / totalPkts) * 100).toFixed(2)) : 0;
    const avgRttMs = rtts.length > 0 ? Math.round(rtts.reduce((a, b) => a + b, 0) / rtts.length) : null;
    const bitrateKbps = totalBytesSentOrRecv > 0 ? Math.min(128, Math.max(16, Math.round((totalBytesSentOrRecv * 8) / 1000 / Math.max(1, this.peers.size * 10)))) : null;

    return { avgRttMs, packetLossPct, bitrateKbps, codec, peers: peersOut };
  }

  private startMeters() {
    if (this.meterInterval) return;
    const data = new Uint8Array(128);

    this.meterInterval = setInterval(() => {
      const store = useAppStore.getState();
      const myId = store.currentUser?.id;
      const threshold = Math.max(8, store.audioSettings.vadThreshold || 20);

      if (myId && this.localAnalyser && !store.isMuted && !store.isDeafened) {
        this.localAnalyser.getByteFrequencyData(data);
        const avg = data.reduce((a, b) => a + b, 0) / data.length;
        const active = store.audioSettings.inputMode === 'ptt' ? this.pttActive : avg > threshold;
        store.setUserSpeaking(myId, active && avg > 8);
      } else if (myId) {
        store.setUserSpeaking(myId, false);
      }

      for (const [peerId, entry] of this.peers.entries()) {
        if (!entry.analyser) continue;
        entry.analyser.getByteFrequencyData(data);
        const avg = data.reduce((a, b) => a + b, 0) / data.length;
        store.setUserSpeaking(peerId, avg > 12);
      }
    }, 90);

    if (!this.statsInterval) {
      this.statsInterval = setInterval(async () => {
        const store = useAppStore.getState();
        if (this.peers.size === 0) {
          store.setVoicePingMs(null);
          return;
        }
        const rtts: number[] = [];
        for (const entry of this.peers.values()) {
          try {
            const report = await entry.pc.getStats();
            report.forEach((stat: any) => {
              if (stat.type === 'candidate-pair' && stat.state === 'succeeded' && typeof stat.currentRoundTripTime === 'number') {
                rtts.push(stat.currentRoundTripTime * 1000);
              }
            });
          } catch {
            // ignore
          }
        }
        if (rtts.length > 0) {
          const avg = Math.round(rtts.reduce((a, b) => a + b, 0) / rtts.length);
          store.setVoicePingMs(avg);
        }
      }, 3000);
    }
  }

  private stopMeters() {
    if (this.meterInterval) {
      clearInterval(this.meterInterval);
      this.meterInterval = null;
    }
    if (this.statsInterval) {
      clearInterval(this.statsInterval);
      this.statsInterval = null;
    }
  }
}

export const voiceManager = new VoiceManager();
