import { useEffect, useRef, useState } from 'react';
import { Headphones, Mic } from 'lucide-react';
import { cn } from '../../lib/utils';
import { voiceManager } from '../../lib/webrtc';
import { useAppStore } from '../../store/useAppStore';

export function VoiceSettingsTab() {
  const { audioSettings, setAudioSettings } = useAppStore();
  const [inputs, setInputs] = useState<MediaDeviceInfo[]>([]);
  const [outputs, setOutputs] = useState<MediaDeviceInfo[]>([]);
  const [testingMic, setTestingMic] = useState(false);
  const [micLoopback, setMicLoopback] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [recordingKey, setRecordingKey] = useState(false);
  const [deviceError, setDeviceError] = useState<string | null>(null);

  const testStreamRef = useRef<MediaStream | null>(null);
  const testCtxRef = useRef<AudioContext | null>(null);
  const testSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const loadDevices = async () => {
      if (!navigator.mediaDevices?.enumerateDevices) return;
      try {
        const list = await navigator.mediaDevices.enumerateDevices();
        setInputs(list.filter((d) => d.kind === 'audioinput'));
        setOutputs(list.filter((d) => d.kind === 'audiooutput'));
      } catch {
        // ignore
      }
    };
    loadDevices();
    return () => stopMicTest();
  }, []);

  useEffect(() => {
    if (!recordingKey) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setAudioSettings({ pttKey: e.code || e.key });
      setRecordingKey(false);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [recordingKey, setAudioSettings]);

  const stopMicTest = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (testStreamRef.current) {
      testStreamRef.current.getTracks().forEach((t) => t.stop());
      testStreamRef.current = null;
    }
    if (testSourceRef.current) {
      try {
        testSourceRef.current.disconnect();
      } catch {
        // ignore
      }
      testSourceRef.current = null;
    }
    if (testCtxRef.current) {
      testCtxRef.current.close().catch(() => {});
      testCtxRef.current = null;
    }
    setTestingMic(false);
    setMicLoopback(false);
    setMicLevel(0);
  };

  useEffect(() => {
    const src = testSourceRef.current;
    const ctx = testCtxRef.current;
    if (!src || !ctx) return;
    if (micLoopback) {
      try {
        src.connect(ctx.destination);
      } catch {
        // ignore
      }
    } else {
      try {
        src.disconnect(ctx.destination);
      } catch {
        // ignore
      }
    }
  }, [micLoopback]);

  const toggleMicTest = async () => {
    if (testingMic) {
      stopMicTest();
      return;
    }
    setDeviceError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: audioSettings.inputDeviceId !== 'default'
          ? { deviceId: { ideal: audioSettings.inputDeviceId } }
          : true
      });
      testStreamRef.current = stream;
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new Ctx();
      testCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      testSourceRef.current = src;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      if (micLoopback) {
        src.connect(ctx.destination);
      }

      // Refresh labels once permission is granted
      const list = await navigator.mediaDevices.enumerateDevices();
      setInputs(list.filter((d) => d.kind === 'audioinput'));
      setOutputs(list.filter((d) => d.kind === 'audiooutput'));

      const data = new Uint8Array(analyser.frequencyBinCount);
      setTestingMic(true);

      const tick = () => {
        analyser.getByteFrequencyData(data);
        const avg = data.reduce((a, b) => a + b, 0) / data.length;
        setMicLevel(Math.min(100, Math.round((avg / 100) * 100)));
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      setDeviceError('Не удалось получить доступ к микрофону. Проверьте разрешения браузера.');
    }
  };

  return (
    <div className="animate-in fade-in slide-in-from-right-4 duration-300">
      <h2 className="text-xl font-bold text-white mb-6">Голос и видео</h2>

      {deviceError && (
        <div className="mb-4 px-3 py-2 rounded bg-red-500/15 border border-red-500/40 text-red-300 text-sm">
          {deviceError}
        </div>
      )}

      <div className="flex gap-6 mb-8 flex-col sm:flex-row">
        <div className="flex-1">
          <div className="text-xs font-bold text-discord-gray-400 uppercase mb-2">Устройство ввода</div>
          <select
            value={audioSettings.inputDeviceId}
            onChange={(e) => {
              setAudioSettings({ inputDeviceId: e.target.value });
              setTimeout(() => voiceManager.switchInputDevice(), 0);
            }}
            className="w-full h-10 bg-[#1e1f22] text-gray-200 px-3 rounded border border-discord-gray-900/50 outline-none text-sm"
          >
            <option value="default">По умолчанию</option>
            {inputs.map((d, i) => (
              <option key={d.deviceId || i} value={d.deviceId}>
                {d.label || `Микрофон ${i + 1}`}
              </option>
            ))}
          </select>
          <div className="mt-3 flex justify-between text-xs text-discord-gray-400 font-bold uppercase">
            <span>Громкость ввода</span>
            <span className="text-white">{audioSettings.inputVolume}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={200}
            value={audioSettings.inputVolume}
            onChange={(e) => {
              setAudioSettings({ inputVolume: Number(e.target.value) });
              setTimeout(() => voiceManager.updateInputVolume(), 0);
            }}
            className="mt-2 w-full accent-discord-blue cursor-pointer"
          />
        </div>

        <div className="flex-1">
          <div className="text-xs font-bold text-discord-gray-400 uppercase mb-2">Устройство вывода</div>
          <select
            value={audioSettings.outputDeviceId}
            onChange={(e) => {
              setAudioSettings({ outputDeviceId: e.target.value });
              setTimeout(() => voiceManager.applyAllOutputSettings(), 0);
            }}
            className="w-full h-10 bg-[#1e1f22] text-gray-200 px-3 rounded border border-discord-gray-900/50 outline-none text-sm"
          >
            <option value="default">По умолчанию</option>
            {outputs.map((d, i) => (
              <option key={d.deviceId || i} value={d.deviceId}>
                {d.label || `Динамики ${i + 1}`}
              </option>
            ))}
          </select>
          <div className="mt-3 flex justify-between text-xs text-discord-gray-400 font-bold uppercase">
            <span>Громкость вывода</span>
            <span className="text-white">{audioSettings.outputVolume}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={200}
            value={audioSettings.outputVolume}
            onChange={(e) => {
              setAudioSettings({ outputVolume: Number(e.target.value) });
              setTimeout(() => voiceManager.applyAllOutputSettings(), 0);
            }}
            className="mt-2 w-full accent-discord-blue cursor-pointer"
          />
          <div className="mt-4 flex justify-between text-xs text-discord-gray-400 font-bold uppercase">
            <span>Громкость саундборда</span>
            <span className="text-white">{audioSettings.soundboardVolume ?? 70}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={audioSettings.soundboardVolume ?? 70}
            onChange={(e) => setAudioSettings({ soundboardVolume: Number(e.target.value) })}
            className="mt-2 w-full accent-discord-blue cursor-pointer"
          />
        </div>
      </div>

      {/* Mic Test */}
      <div className="mb-8 border-t border-discord-gray-700/50 pt-6">
        <div className="text-xs font-bold text-discord-gray-400 uppercase mb-3">Проверка микрофона</div>
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={toggleMicTest}
            className={cn(
              'flex items-center gap-2 px-4 py-2 rounded text-sm font-medium text-white cursor-pointer transition-colors flex-shrink-0',
              testingMic ? 'bg-red-500 hover:bg-red-600' : 'bg-discord-blue hover:bg-[#4752C4]'
            )}
          >
            <Mic className="w-4 h-4" />
            {testingMic ? 'Остановить' : 'Проверить'}
          </button>
          <div className="flex-1 h-3 bg-[#1e1f22] rounded-full overflow-hidden border border-discord-gray-700/50 relative">
            <div
              className={cn('h-full transition-all duration-75', micLevel > audioSettings.vadThreshold ? 'bg-green-500' : 'bg-yellow-500')}
              style={{ width: `${micLevel}%` }}
            />
            {audioSettings.inputMode === 'vad' && (
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-white/80"
                style={{ left: `${audioSettings.vadThreshold}%` }}
                title="Порог активации"
              />
            )}
          </div>
        </div>
        <label className="mt-3 inline-flex items-center gap-2 text-xs text-discord-gray-300 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={micLoopback}
            onChange={(e) => setMicLoopback(e.target.checked)}
            className="accent-discord-blue cursor-pointer"
          />
          <Headphones className="w-3.5 h-3.5 text-discord-gray-400" />
          <span>Слышать себя (проверка звука)</span>
        </label>
      </div>

      {/* Noise Suppression, Echo Cancellation & AGC */}
      <div className="mb-8 border-t border-discord-gray-700/50 pt-6 flex flex-col gap-2.5">
        <div className="text-xs font-bold text-discord-gray-400 uppercase mb-1">Обработка звука</div>
        <label className="flex items-center justify-between gap-4 cursor-pointer p-3.5 rounded-xl bg-[#1e1f22] border border-white/[0.06]">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-white">Шумоподавление (фильтр голоса)</div>
            <div className="text-xs text-discord-gray-400 mt-0.5">
              Подавляет низкочастотный гул (85 Гц) и выравнивает громкость речи с помощью компрессора
            </div>
          </div>
          <input
            type="checkbox"
            checked={audioSettings.noiseSuppression !== false}
            onChange={(e) => {
              setAudioSettings({ noiseSuppression: e.target.checked });
              setTimeout(() => voiceManager.applyMicConstraints(), 0);
            }}
            className="w-4 h-4 accent-discord-blue cursor-pointer flex-shrink-0"
          />
        </label>
        <label className="flex items-center justify-between gap-4 cursor-pointer p-3.5 rounded-xl bg-[#1e1f22] border border-white/[0.06]">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-white">Эхоподавление (Echo Cancellation)</div>
            <div className="text-xs text-discord-gray-400 mt-0.5">
              Убирает эхо и звук собеседников из колонок, попадающий обратно в микрофон
            </div>
          </div>
          <input
            type="checkbox"
            checked={audioSettings.echoCancellation !== false}
            onChange={(e) => {
              setAudioSettings({ echoCancellation: e.target.checked });
              setTimeout(() => voiceManager.applyMicConstraints(), 0);
            }}
            className="w-4 h-4 accent-discord-blue cursor-pointer flex-shrink-0"
          />
        </label>
        <label className="flex items-center justify-between gap-4 cursor-pointer p-3.5 rounded-xl bg-[#1e1f22] border border-white/[0.06]">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-white">Авторегулировка усиления (AGC)</div>
            <div className="text-xs text-discord-gray-400 mt-0.5">
              Автоматически подстраивает чувствительность микрофона под громкость вашей речи
            </div>
          </div>
          <input
            type="checkbox"
            checked={audioSettings.autoGainControl !== false}
            onChange={(e) => {
              setAudioSettings({ autoGainControl: e.target.checked });
              setTimeout(() => voiceManager.applyMicConstraints(), 0);
            }}
            className="w-4 h-4 accent-discord-blue cursor-pointer flex-shrink-0"
          />
        </label>
      </div>

      {/* Input mode */}
      <div className="border-t border-discord-gray-700/50 pt-6">
        <div className="text-xs font-bold text-discord-gray-400 uppercase mb-4">Режим ввода</div>
        <div className="flex flex-col gap-3 mb-5">
          <button
            type="button"
            onClick={() => {
              setAudioSettings({ inputMode: 'vad' });
              setTimeout(() => voiceManager.syncMuteDeafen(), 0);
            }}
            className="flex items-center gap-3 cursor-pointer text-gray-200 hover:text-white text-left"
          >
            <div className={cn('w-5 h-5 rounded-full border-2 flex items-center justify-center', audioSettings.inputMode === 'vad' ? 'border-discord-blue' : 'border-discord-gray-500')}>
              {audioSettings.inputMode === 'vad' && <div className="w-2.5 h-2.5 bg-discord-blue rounded-full" />}
            </div>
            <span className="text-[15px] font-medium">Активация по голосу</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setAudioSettings({ inputMode: 'ptt' });
              setTimeout(() => voiceManager.syncMuteDeafen(), 0);
            }}
            className="flex items-center gap-3 cursor-pointer text-gray-200 hover:text-white text-left"
          >
            <div className={cn('w-5 h-5 rounded-full border-2 flex items-center justify-center', audioSettings.inputMode === 'ptt' ? 'border-discord-blue' : 'border-discord-gray-500')}>
              {audioSettings.inputMode === 'ptt' && <div className="w-2.5 h-2.5 bg-discord-blue rounded-full" />}
            </div>
            <span className="text-[15px] font-medium">Режим рации (Push to Talk)</span>
          </button>
        </div>

        {audioSettings.inputMode === 'vad' ? (
          <div>
            <div className="flex justify-between text-xs font-bold uppercase text-discord-gray-400 mb-1">
              <span>Порог чувствительности</span>
              <span className="text-white">{audioSettings.vadThreshold}</span>
            </div>
            <input
              type="range"
              min={5}
              max={80}
              value={audioSettings.vadThreshold}
              onChange={(e) => setAudioSettings({ vadThreshold: Number(e.target.value) })}
              className="w-full accent-green-500 cursor-pointer"
            />
          </div>
        ) : (
          <div>
            <div className="text-xs font-bold uppercase text-discord-gray-400 mb-2">Клавиша активации</div>
            <button
              type="button"
              onClick={() => setRecordingKey(true)}
              className={cn(
                'px-4 py-2 rounded border text-sm font-mono cursor-pointer transition-colors',
                recordingKey
                  ? 'bg-red-500/20 border-red-500 text-red-200 animate-pulse'
                  : 'bg-[#1e1f22] border-discord-gray-700 text-white hover:border-discord-blue'
              )}
            >
              {recordingKey ? 'Нажмите любую клавишу...' : audioSettings.pttKey}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
