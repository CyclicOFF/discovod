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
  gainNode?: GainNode;
  analyser?: AnalyserNode;
  source?: MediaStreamAudioSourceNode;
  remoteStream?: MediaStream;
  cameraSenders: RTCRtpSender[];
  screenSenders: RTCRtpSender[];
}

class VoiceManager {
  private localStream: MediaStream | null = null;
  private localCameraStream: MediaStream | null = null;
  private localScreenStream: MediaStream | null = null;
  private remoteVideoStreams = new Map<string, MediaStream>();
  private audioCtx: AudioContext | null = null;
  private localAnalyser: AnalyserNode | null = null;
  private peers = new Map<string, PeerEntry>();
  private meterInterval: ReturnType<typeof setInterval> | null = null;
  private statsInterval: ReturnType<typeof setInterval> | null = null;
  private cachedIceServers: RTCIceServer[] | null = null;
  private cachedIceAt = 0;
  private pttActive = false;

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

  getVideoStreamForUser(userId: string): MediaStream | null {
    const myId = useAppStore.getState().currentUser?.id;
    if (userId === myId) {
      return this.localScreenStream || this.localCameraStream;
    }
    return this.remoteVideoStreams.get(userId) || null;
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
      return this.audioCtx;
    } catch {
      return null;
    }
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

    const deviceId = store.audioSettings.inputDeviceId;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: deviceId && deviceId !== 'default' ? { ideal: deviceId } : undefined,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });
      this.localStream = stream;
      const ctx = this.ensureAudioContext();
      if (ctx) {
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        this.localAnalyser = analyser;
      }
    } catch (err) {
      console.warn('[Voice] Microphone unavailable, joining in listen-only mode:', err);
      this.localStream = null;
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

  private cleanupMediaAndPeers() {
    if (this.localCameraStream) {
      this.localCameraStream.getTracks().forEach((t) => t.stop());
      this.localCameraStream = null;
    }
    if (this.localScreenStream) {
      this.localScreenStream.getTracks().forEach((t) => t.stop());
      this.localScreenStream = null;
    }
    this.remoteVideoStreams.clear();
    this.cleanupPeers();
    useAppStore.getState().setLocalMediaState({ isCameraOn: false, isScreenSharing: false });
  }

  private async renegotiatePeer(peerUserId: string, channelId: string) {
    const entry = this.peers.get(peerUserId);
    if (!entry) return;
    try {
      const offer = await entry.pc.createOffer();
      await entry.pc.setLocalDescription(offer);
      socketClient.sendWebRtcSignal(peerUserId, channelId, { type: 'offer', sdp: offer });
    } catch (err) {
      console.error('[Voice] Renegotiate failed:', err);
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

  async startScreenShare(opts: { resolution: '720p' | '1080p'; fps: 30 | 60 }) {
    const store = useAppStore.getState();
    const chId = store.activeVoiceChannelId;
    if (!chId) return;

    if (this.localScreenStream) {
      await this.stopScreenShare();
    }

    const height = opts.resolution === '1080p' ? 1080 : 720;
    const width = opts.resolution === '1080p' ? 1920 : 1280;

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { width: { ideal: width }, height: { ideal: height }, frameRate: { ideal: opts.fps } },
        audio: true
      });
      this.localScreenStream = stream;
      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          this.stopScreenShare();
        };
      }
      for (const [peerId, entry] of this.peers.entries()) {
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

    if (chId) {
      for (const [peerId, entry] of this.peers.entries()) {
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

  private applyLocalTrackEnabled() {
    if (!this.localStream) return;
    const { isMuted, isDeafened, audioSettings } = useAppStore.getState();
    const allowedByMode = audioSettings.inputMode === 'vad' || this.pttActive;
    const enabled = !isMuted && !isDeafened && allowedByMode;
    this.localStream.getAudioTracks().forEach((t) => {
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

  updatePeerVolume(userId: string, volume: number) {
    useAppStore.getState().setUserVolume(userId, volume);
    this.applyPeerGain(userId);
  }

  applyAllOutputSettings() {
    const { audioSettings } = useAppStore.getState();
    for (const [peerId, entry] of this.peers.entries()) {
      this.applyPeerGain(peerId);
      const el = entry.audioEl as any;
      if (typeof el.setSinkId === 'function' && audioSettings.outputDeviceId && audioSettings.outputDeviceId !== 'default') {
        el.setSinkId(audioSettings.outputDeviceId).catch(() => {});
      }
    }
  }

  private applyPeerGain(userId: string) {
    const entry = this.peers.get(userId);
    if (!entry) return;
    const { isDeafened, userVolumes, audioSettings } = useAppStore.getState();
    const userVol = (userVolumes[userId] ?? 100) / 100;
    const masterVol = (audioSettings.outputVolume ?? 100) / 100;
    const finalGain = isDeafened ? 0 : userVol * masterVol;

    if (entry.gainNode) {
      entry.gainNode.gain.value = finalGain;
    } else {
      entry.audioEl.volume = Math.min(1, finalGain);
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

    const entry: PeerEntry = { pc, audioEl, cameraSenders: [], screenSenders: [] };
    this.peers.set(peerUserId, entry);

    if (this.localStream) {
      this.localStream.getTracks().forEach((track) => {
        pc.addTrack(track, this.localStream!);
      });
    }
    if (this.localCameraStream) {
      this.localCameraStream.getTracks().forEach((track) => {
        entry.cameraSenders.push(pc.addTrack(track, this.localCameraStream!));
      });
    }
    if (this.localScreenStream) {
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
      const stream = ev.streams[0];
      if (!stream) return;

      if (ev.track.kind === 'video') {
        this.remoteVideoStreams.set(peerUserId, stream);
        useAppStore.getState().bumpMediaVersion();
        ev.track.onended = () => {
          if (this.remoteVideoStreams.get(peerUserId) === stream) {
            this.remoteVideoStreams.delete(peerUserId);
            useAppStore.getState().bumpMediaVersion();
          }
        };
        return;
      }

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
    if (!myId || !chId) return;

    const participants = voiceStates[chId] || [];
    const peerIds = new Set(participants.filter((p) => p.userId !== myId).map((p) => p.userId));

    for (const [peerId, entry] of this.peers.entries()) {
      if (!peerIds.has(peerId)) {
        try {
          entry.pc.close();
          entry.audioEl.pause();
          entry.audioEl.srcObject = null;
          entry.audioEl.remove();
        } catch {
          // ignore
        }
        this.peers.delete(peerId);
        this.remoteVideoStreams.delete(peerId);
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
          socketClient.sendWebRtcSignal(peerId, chId, { type: 'offer', sdp: offer });
        } catch (err) {
          console.error('[Voice] Failed to create offer:', err);
        }
      }
    }
  }

  private async handleSignal(fromUserId: string, channelId: string, signal: WebRtcSignalPayload) {
    const store = useAppStore.getState();
    if (store.activeVoiceChannelId !== channelId) return;

    let entry = this.peers.get(fromUserId);
    if (!entry) {
      entry = this.createPeerConnection(fromUserId, channelId);
    }

    try {
      if (signal.type === 'offer' && signal.sdp) {
        await entry.pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
        const answer = await entry.pc.createAnswer();
        await entry.pc.setLocalDescription(answer);
        socketClient.sendWebRtcSignal(fromUserId, channelId, { type: 'answer', sdp: answer });
      } else if (signal.type === 'answer' && signal.sdp) {
        await entry.pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
      } else if (signal.type === 'ice' && signal.candidate) {
        await entry.pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
      }
    } catch (err) {
      console.error('[Voice] Signal error:', err);
    }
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
